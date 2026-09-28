import 'server-only';

import {
  deduplicateBibliographicWorks,
  hasItalianEdition,
  isPlausiblePublicationYear,
  isLikelyPrimaryWork,
  normalizeOpenLibraryWork,
  normalizeBibliographicText,
  removeRedundantOmnibusWorks,
  selectBestBibliographicMatch,
  type BibliographicWorkCandidate,
  type OpenLibraryWorkEvidence,
} from '@/lib/author-works-bibliography';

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
  warnings: string[];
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
      'publish_year', 'publish_date', 'cover_i', 'isbn',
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
  let openLibraryWorks: BibliographicWorkCandidate[] = [];

  try {
    authors = await searchOpenLibraryAuthors(authorName);
    if (authors.length === 0) warnings.push('Nessun autore Open Library verificabile trovato.');
    else {
      const primaryAuthor = authors[0];
      const fetchedWorks = await fetchOpenLibraryWorks(
        authorName,
        [primaryAuthor.key],
        primaryAuthor.birthDate,
      );
      const birthDates = primaryAuthor.birthDate ? [primaryAuthor.birthDate] : [];
      openLibraryWorks = fetchedWorks.filter((work) => (
        birthDates.length === 0
        || birthDates.some((birthDate) => isPlausiblePublicationYear(work.year, birthDate))
      ));
    }
  } catch (error) {
    warnings.push(error instanceof Error ? error.message : 'Open Library non disponibile.');
  }

  const openLibrarySelection = selectedTitles.length > 0
    ? selectedTitles.flatMap((title) => {
      const match = selectBestBibliographicMatch(title, authorName, openLibraryWorks);
      return match ? [match] : [];
    })
    : openLibraryWorks;

  const missingMetadata = openLibrarySelection.length === 0
    || openLibrarySelection.length < selectedTitles.length
    || openLibrarySelection.some(
    (work) => !work.cover || !work.year || !work.sourceDescription,
  );
  let googleBooksWorks: BibliographicWorkCandidate[] = [];
  if (missingMetadata && process.env.GOOGLE_BOOKS_API_KEY) {
    try {
      googleBooksWorks = await searchGoogleBooksByAuthor(authorName);
    } catch (error) {
      warnings.push(error instanceof Error ? error.message : 'Google Books non disponibile.');
    }
  }

  const targetTitles = selectedTitles.length > 0
    ? selectedTitles
    : openLibrarySelection.map((work) => work.title);
  const enrichedWorks = targetTitles.flatMap((title) => {
    const work = selectBestBibliographicMatch(title, authorName, openLibrarySelection);
    const fallback = selectBestBibliographicMatch(title, authorName, googleBooksWorks);
    if (!work) return fallback ? [fallback] : [];
    if (!fallback) return [work];
    return [{
      ...work,
      cover: work.cover ?? fallback.cover,
      year: work.year ?? fallback.year,
      sourceDescription: work.sourceDescription ?? fallback.sourceDescription,
      isbn10: work.isbn10 ?? fallback.isbn10,
      isbn13: work.isbn13 ?? fallback.isbn13,
      googleBooksId: fallback.googleBooksId,
    }];
  });

  const works = selectedTitles.length === 0 && openLibrarySelection.length === 0
    ? deduplicateBibliographicWorks(googleBooksWorks)
    : deduplicateBibliographicWorks(enrichedWorks);

  return { authorName, authors, works, warnings };
}
