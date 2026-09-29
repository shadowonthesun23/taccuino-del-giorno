import 'server-only';

import {
  deduplicateBibliographicWorks,
  hasItalianEdition,
  isPlausiblePublicationYear,
  isLikelyPrimaryWork,
  normalizeOpenLibraryWork,
  normalizeOpenLibraryAuthorWork,
  normalizeBibliographicText,
  rankBibliographicWorks,
  removeRedundantOmnibusWorks,
  selectBestBibliographicMatch,
  type BibliographicWorkCandidate,
  type OpenLibraryWorkEvidence,
  type OpenLibraryAuthorWorkEvidence,
} from '@/lib/author-works-bibliography';
import {
  localizeAuthorWorksInItalian,
  type WorkLocalizationEvidence,
} from '@/lib/server/author-work-localization';
import {
  discoverItalianEditionCandidates,
  hasDirectOriginalTitleEvidence,
  type MediumItalianEditionSuggestion,
} from '@/lib/server/author-work-medium';
import { saveOrGetAuthorWorkLocalization } from '@/lib/server/author-work-localization-cache';

export const OPEN_LIBRARY_API = 'https://openlibrary.org';
export const GOOGLE_BOOKS_API = 'https://www.googleapis.com/books/v1';
const DEFAULT_TIMEOUT_MS = 8_000;

type OpenLibraryAuthorDocument = {
  key?: string;
  name?: string;
  alternate_names?: string[];
  birth_date?: string;
  death_date?: string;
  work_count?: number;
};

export type GoogleBooksVolume = {
  id?: string;
  volumeInfo?: {
    title?: string;
    authors?: string[];
    publishedDate?: string;
    description?: string;
    industryIdentifiers?: Array<{ type?: string; identifier?: string }>;
    imageLinks?: Record<string, string>;
    language?: string;
    previewLink?: string;
    categories?: string[];
  };
  accessInfo?: {
    viewability?: string;
    webReaderLink?: string;
  };
};

export type OpenLibraryAuthorCandidate = {
  key: string;
  name: string;
  alternateNames: string[];
  birthDate?: string;
  deathDate?: string;
  workCount: number;
};

export type AuthorWorksSuggestionResult = {
  authorName: string;
  authors: OpenLibraryAuthorCandidate[];
  works: BibliographicWorkCandidate[];
  mediumSuggestions: MediumItalianEditionSuggestion[];
  warnings: string[];
  diagnostics: {
    openLibraryAuthorWorks: number;
    openLibrarySearch: number;
    googleBooks: number;
    normalized: number;
    deduplicated: number;
    localization: {
      openLibraryRequests: number;
      wikidataRequests: number;
      googleBooksRequests: number;
      cacheHits: number;
      responseCacheHits: number;
      liveLocalizationAttempts: number;
      liveLocalizationsPersisted: number;
      originalFallbacks: number;
      cacheReadErrors: number;
      cacheWriteErrors: number;
      durationMs: number;
      evidence: WorkLocalizationEvidence[];
    };
  };
};

function bibliographyUserAgent() {
  const contact = process.env.DAY_ATLAS_BIBLIOGRAPHY_CONTACT?.trim();
  return contact
    ? `Day Atlas/1.0 (bibliographic curation; ${contact})`
    : 'Day Atlas/1.0 (bibliographic curation)';
}

function inferWorkType(categories: string[] | undefined) {
  const text = categories?.join(' ').toLocaleLowerCase('it') ?? '';
  if (/poetry|poesia|poems/u.test(text)) return 'poesia';
  if (/diar|journal|memoir|autobiograph/u.test(text)) return text.includes('memoir') ? 'memoir' : 'diario';
  if (/essay|sagg|criticism/u.test(text)) return 'saggio';
  if (/drama|theater|theatre|teatro|play/u.test(text)) return 'teatro';
  if (/short stor|racconti/u.test(text)) return 'raccolta di racconti';
  if (/fiction|novel|romanzo/u.test(text)) return 'romanzo';
  return undefined;
}

export async function fetchJson<T>(url: URL, headers?: HeadersInit): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      cache: 'no-store',
      headers,
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Bibliographic request failed with ${response.status}`);
    return await response.json() as T;
  } finally {
    clearTimeout(timeout);
  }
}

export function openLibraryHeaders() {
  return { Accept: 'application/json', 'User-Agent': bibliographyUserAgent() };
}

function cleanOpenLibraryId(value: string | undefined) {
  return value?.replace(/^\/(?:authors|works)\//, '');
}

function slugify(value: string) {
  return normalizeBibliographicText(value).replace(/\s+/g, '-');
}

function secureGoogleCover(imageLinks: Record<string, string> | undefined) {
  const cover = imageLinks?.extraLarge
    ?? imageLinks?.large
    ?? imageLinks?.medium
    ?? imageLinks?.small
    ?? imageLinks?.thumbnail
    ?? imageLinks?.smallThumbnail;
  return cover?.replace(/^http:/, 'https:');
}

function normalizeGoogleBook(volume: GoogleBooksVolume): BibliographicWorkCandidate | null {
  const info = volume.volumeInfo;
  const title = info?.title?.trim();
  const authorNames = info?.authors?.filter(Boolean) ?? [];
  if (!volume.id || !title || authorNames.length === 0) return null;

  const identifiers = info?.industryIdentifiers ?? [];
  const isItalian = info?.language === 'it' || info?.language === 'ita';
  const identityIsbns = identifiers
    .map((identifier) => identifier.identifier?.replace(/[^0-9X]/gi, '').toUpperCase())
    .filter((isbn): isbn is string => Boolean(isbn));
  return {
    id: `${slugify(title)}-${volume.id.toLocaleLowerCase('en')}`,
    title,
    originalTitle: isItalian ? undefined : title,
    localizedTitle: isItalian ? title : undefined,
    year: info?.publishedDate?.match(/^\d{4}/)?.[0],
    type: inferWorkType(info?.categories),
    cover: secureGoogleCover(info?.imageLinks),
    sourceDescription: info?.description,
    isbn10: identifiers.find((identifier) => identifier.type === 'ISBN_10')?.identifier,
    isbn13: identifiers.find((identifier) => identifier.type === 'ISBN_13')?.identifier,
    googleBooksId: volume.id,
    authorNames,
    identityIsbns,
    titleAliases: [title],
    source: 'googlebooks',
  };
}

export async function searchOpenLibraryAuthors(authorName: string) {
  const url = new URL('/search/authors.json', OPEN_LIBRARY_API);
  url.searchParams.set('q', authorName);
  url.searchParams.set('limit', '12');
  const response = await fetchJson<{ docs?: OpenLibraryAuthorDocument[] }>(url, openLibraryHeaders());
  const expectedName = normalizeBibliographicText(authorName);

  return (response.docs ?? [])
    .flatMap((author): OpenLibraryAuthorCandidate[] => {
      const key = cleanOpenLibraryId(author.key);
      const name = author.name?.trim();
      const alternateNames = author.alternate_names?.filter(Boolean) ?? [];
      const knownNames = [name, ...alternateNames].filter((value): value is string => Boolean(value));
      const isMatchingName = knownNames.some((value) => {
        const normalized = normalizeBibliographicText(value);
        const reversed = value.includes(',')
          ? normalizeBibliographicText(value.split(',').reverse().join(' '))
          : normalized;
        return normalized === expectedName || reversed === expectedName;
      });
      if (!key || !name || !isMatchingName) return [];
      return [{
        key,
        name,
        alternateNames,
        birthDate: author.birth_date,
        deathDate: author.death_date,
        workCount: author.work_count ?? 0,
      }];
    })
    .sort((left, right) => right.workCount - left.workCount)
    .slice(0, 6);
}

export async function fetchOpenLibraryWorks(
  authorName: string,
  authorKeys: string[],
  birthDate?: string,
) {
  const url = new URL('/search.json', OPEN_LIBRARY_API);
  url.searchParams.set('author', authorName);
  url.searchParams.set(
    'fields',
    [
      'key', 'title', 'author_name', 'author_key', 'first_publish_year',
      'publish_year', 'publish_date', 'cover_i', 'isbn', 'edition_count',
      'editions', 'editions.key', 'editions.title', 'editions.language',
      'editions.cover_i', 'editions.isbn',
    ].join(','),
  );
  url.searchParams.set('lang', 'it');
  url.searchParams.set('limit', '200');
  const response = await fetchJson<{ docs?: OpenLibraryWorkEvidence[] }>(url, openLibraryHeaders());
  const acceptedAuthorKeys = new Set(authorKeys);

  const works = removeRedundantOmnibusWorks(deduplicateBibliographicWorks(
    (response.docs ?? [])
      .filter((document) => document.author_key?.some((key) => acceptedAuthorKeys.has(key)))
      .map((document) => normalizeOpenLibraryWork(document, birthDate))
      .filter((work): work is BibliographicWorkCandidate => (
        Boolean(work) && isLikelyPrimaryWork(work?.originalTitle ?? work?.title ?? '')
      )),
  ));
  return works.sort((left, right) => Number(hasItalianEdition(right)) - Number(hasItalianEdition(left)));
}

export async function fetchOpenLibraryAuthorWorks(author: OpenLibraryAuthorCandidate) {
  const pageSize = 500;
  const maxPages = 4;
  const fetchPage = (offset: number) => {
    const url = new URL(`/authors/${encodeURIComponent(author.key)}/works.json`, OPEN_LIBRARY_API);
    url.searchParams.set('limit', String(pageSize));
    url.searchParams.set('offset', String(offset));
    return fetchJson<{ entries?: OpenLibraryAuthorWorkEvidence[]; size?: number }>(url, openLibraryHeaders());
  };
  const first = await fetchPage(0);
  const pageCount = Math.min(maxPages, Math.ceil((first.size ?? first.entries?.length ?? 0) / pageSize));
  const remaining = await Promise.allSettled(
    Array.from({ length: Math.max(0, pageCount - 1) }, (_, index) => fetchPage((index + 1) * pageSize)),
  );
  const entries = [
    ...(first.entries ?? []),
    ...remaining.flatMap((page) => page.status === 'fulfilled' ? page.value.entries ?? [] : []),
  ];
  return entries.map((entry) => normalizeOpenLibraryAuthorWork(entry, author.name, author.birthDate))
    .filter((work): work is BibliographicWorkCandidate => Boolean(work));
}

export async function searchGoogleBooksByAuthor(authorName: string) {
  const apiKey = process.env.GOOGLE_BOOKS_API_KEY?.trim();
  if (!apiKey) return [];

  const url = new URL('/books/v1/volumes', GOOGLE_BOOKS_API);
  url.searchParams.set('q', `inauthor:"${authorName}"`);
  url.searchParams.set('maxResults', '40');
  url.searchParams.set('printType', 'books');
  url.searchParams.set('langRestrict', 'it');
  url.searchParams.set('key', apiKey);
  const response = await fetchJson<{ items?: GoogleBooksVolume[] }>(url, { Accept: 'application/json' });
  return (response.items ?? [])
    .map(normalizeGoogleBook)
    .filter((work): work is BibliographicWorkCandidate => Boolean(work));
}

export async function fetchOpenLibraryWorkDescriptions(workIds: string[]) {
  const uniqueIds = [...new Set(workIds.map((id) => id.trim()).filter(Boolean))].slice(0, 12);
  const entries = await Promise.all(uniqueIds.map(async (workId) => {
    try {
      const url = new URL(`/works/${encodeURIComponent(workId)}.json`, OPEN_LIBRARY_API);
      const work = await fetchJson<{ description?: string | { value?: string } }>(url, openLibraryHeaders());
      const description = typeof work.description === 'string' ? work.description : work.description?.value;
      return description?.trim() ? [workId, description.trim()] as const : null;
    } catch {
      return null;
    }
  }));
  return new Map(entries.filter((entry): entry is readonly [string, string] => Boolean(entry)));
}

export async function suggestAuthorWorks(
  authorName: string,
  selectedTitles: string[] = [],
): Promise<AuthorWorksSuggestionResult> {
  const warnings: string[] = [];
  let authors: OpenLibraryAuthorCandidate[] = [];
  let authorWorks: BibliographicWorkCandidate[] = [];
  let searchWorks: BibliographicWorkCandidate[] = [];

  try {
    authors = await searchOpenLibraryAuthors(authorName);
    if (authors.length === 0) warnings.push('Nessun autore Open Library verificabile trovato.');
    else {
      const primaryAuthor = authors[0];
      try {
        authorWorks = await fetchOpenLibraryAuthorWorks(primaryAuthor);
      } catch (error) {
        warnings.push(error instanceof Error ? error.message : 'Bibliografia Open Library non disponibile.');
      }
      try {
        searchWorks = await fetchOpenLibraryWorks(authorName, [primaryAuthor.key], primaryAuthor.birthDate);
      } catch (error) {
        warnings.push(error instanceof Error ? error.message : 'Ricerca Open Library non disponibile.');
      }
    }
  } catch (error) {
    warnings.push(error instanceof Error ? error.message : 'Open Library non disponibile.');
  }

  let googleBooksWorks: BibliographicWorkCandidate[] = [];
  if (process.env.GOOGLE_BOOKS_API_KEY) {
    try {
      googleBooksWorks = await searchGoogleBooksByAuthor(authorName);
    } catch (error) {
      warnings.push(error instanceof Error ? error.message : 'Google Books non disponibile.');
    }
  }

  const candidates = [...authorWorks, ...searchWorks, ...googleBooksWorks]
    .filter((work) => work.authorNames.some((name) => (
      normalizeBibliographicText(name) === normalizeBibliographicText(authorName)
      || authors.some((author) => normalizeBibliographicText(name) === normalizeBibliographicText(author.name))
    )))
    .filter((work) => !authors[0]?.birthDate || isPlausiblePublicationYear(work.year, authors[0].birthDate));
  const deduplicated = removeRedundantOmnibusWorks(deduplicateBibliographicWorks(
    candidates.filter((work) => isLikelyPrimaryWork(work.originalTitle ?? work.title)),
  ));
  const matching = selectedTitles.length > 0
    ? selectedTitles.flatMap((title) => {
      const match = selectBestBibliographicMatch(title, authors[0]?.name ?? authorName, deduplicated);
      return match ? [match] : [];
    })
    : deduplicated;
  const rankedWorks = rankBibliographicWorks(matching, authors[0]?.deathDate);
  const [localized, mediumSuggestions] = await Promise.all([
    localizeAuthorWorksInItalian(
      rankedWorks,
      authors[0]?.name ?? authorName,
      authors[0]?.alternateNames ?? [],
      authors[0]?.key,
    ),
    discoverItalianEditionCandidates(rankedWorks, authors[0]?.name ?? authorName),
  ]);
  const highPersistenceStartedAt = Date.now();
  for (const suggestion of mediumSuggestions.filter((item) => item.confidence === 'high' && hasDirectOriginalTitleEvidence(item))) {
    const work = localized.works.find((entry) => entry.id === suggestion.workId
      && entry.openLibraryWorkId === suggestion.openLibraryWorkId && !entry.localizedTitle);
    if (!work) continue;
    const record = {
      openLibraryWorkId: suggestion.openLibraryWorkId,
      originalTitle: suggestion.originalTitle,
      localizedTitle: suggestion.title,
      language: 'it',
      authorName,
      googleBooksId: suggestion.googleBooksId,
      isbn10: suggestion.isbn10,
      isbn13: suggestion.isbn13,
      source: 'openlibrary_google_books_title',
      confidence: 'verified',
      verifiedAt: new Date().toISOString(),
      evidence: {
        canonicalWorkId: suggestion.openLibraryWorkId,
        googleBooksId: suggestion.googleBooksId,
        isbn10: suggestion.isbn10,
        isbn13: suggestion.isbn13,
        isbnVerified: true,
        originalTitleInEditionTitle: true,
      },
    };
    try {
      const saved = await saveOrGetAuthorWorkLocalization(record);
      if (saved.record.localizedTitle !== suggestion.title) continue;
      localized.requests.liveLocalizationsPersisted += Number(saved.inserted);
    } catch {
      localized.requests.cacheWriteErrors += 1;
    }
    work.title = suggestion.title;
    work.localizedTitle = suggestion.title;
    work.googleBooksId = suggestion.googleBooksId;
    work.localizationSource = 'live';
    localized.evidence = localized.evidence.map((item) => item.openLibraryWorkId === suggestion.openLibraryWorkId
      ? { ...item, title: suggestion.title, localizedTitle: suggestion.title, googleBooksId: suggestion.googleBooksId,
        isbn10: suggestion.isbn10, isbn13: suggestion.isbn13, localizationSource: 'live', status: 'localized',
        reason: 'Titolo dell’opera canonica presente nel titolo dell’edizione italiana; autore, lingua e ISBN riverificati.' }
      : item);
  }
  localized.requests.originalFallbacks = localized.works.filter((work) => !work.localizedTitle).length;
  localized.requests.durationMs += Date.now() - highPersistenceStartedAt;
  const unresolvedWorkIds = new Set(localized.works.filter((work) => !work.localizedTitle).map((work) => work.id));

  return { authorName, authors, works: localized.works,
    mediumSuggestions: mediumSuggestions.filter((suggestion): suggestion is MediumItalianEditionSuggestion => (
      suggestion.confidence === 'medium' && unresolvedWorkIds.has(suggestion.workId)
    )),
    warnings, diagnostics: {
    openLibraryAuthorWorks: authorWorks.length,
    openLibrarySearch: searchWorks.length,
    googleBooks: googleBooksWorks.length,
    normalized: candidates.length,
    deduplicated: deduplicated.length,
    localization: {
      openLibraryRequests: localized.requests.openLibrary,
      wikidataRequests: localized.requests.wikidata,
      googleBooksRequests: localized.requests.googleBooks,
      cacheHits: localized.requests.cacheHits,
      responseCacheHits: localized.requests.responseCacheHits,
      liveLocalizationAttempts: localized.requests.liveLocalizationAttempts,
      liveLocalizationsPersisted: localized.requests.liveLocalizationsPersisted,
      originalFallbacks: localized.requests.originalFallbacks,
      cacheReadErrors: localized.requests.cacheReadErrors,
      cacheWriteErrors: localized.requests.cacheWriteErrors,
      durationMs: localized.requests.durationMs,
      evidence: localized.evidence,
    },
  } };
}
