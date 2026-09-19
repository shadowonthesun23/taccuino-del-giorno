import 'server-only';

import {
  deduplicateBibliographicWorks,
  isPlausiblePublicationYear,
  normalizeBibliographicText,
  selectBestBibliographicMatch,
  type BibliographicWorkCandidate,
} from '@/lib/author-works-bibliography';

const OPEN_LIBRARY_API = 'https://openlibrary.org';
const OPEN_LIBRARY_COVERS = 'https://covers.openlibrary.org';
const GOOGLE_BOOKS_API = 'https://www.googleapis.com/books/v1';
const DEFAULT_TIMEOUT_MS = 8_000;

type OpenLibraryAuthorDocument = {
  key?: string;
  name?: string;
  alternate_names?: string[];
  birth_date?: string;
  death_date?: string;
  work_count?: number;
};

type OpenLibraryWorkDocument = {
  key?: string;
  title?: string;
  author_name?: string[];
  author_key?: string[];
  first_publish_year?: number;
  cover_i?: number;
  isbn?: string[];
};

type GoogleBooksVolume = {
  id?: string;
  volumeInfo?: {
    title?: string;
    authors?: string[];
    publishedDate?: string;
    description?: string;
    industryIdentifiers?: Array<{ type?: string; identifier?: string }>;
    imageLinks?: Record<string, string>;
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

async function fetchJson<T>(url: URL, headers?: HeadersInit): Promise<T> {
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

function openLibraryHeaders() {
  return { Accept: 'application/json', 'User-Agent': bibliographyUserAgent() };
}

function cleanOpenLibraryId(value: string | undefined) {
  return value?.replace(/^\/(?:authors|works)\//, '');
}

function isbnPair(isbns: string[] = []) {
  return {
    isbn10: isbns.find((isbn) => /^[0-9X]{10}$/i.test(isbn)),
    isbn13: isbns.find((isbn) => /^\d{13}$/.test(isbn)),
  };
}

function slugify(value: string) {
  return normalizeBibliographicText(value).replace(/\s+/g, '-');
}

function normalizeOpenLibraryWork(document: OpenLibraryWorkDocument): BibliographicWorkCandidate | null {
  const title = document.title?.trim();
  const workId = cleanOpenLibraryId(document.key);
  const authorNames = document.author_name?.filter(Boolean) ?? [];
  if (!title || !workId || authorNames.length === 0) return null;

  const coverId = Number.isFinite(document.cover_i) ? document.cover_i : undefined;
  return {
    id: `${slugify(title)}-${workId.toLocaleLowerCase('en')}`,
    title,
    originalTitle: title,
    year: document.first_publish_year ? String(document.first_publish_year) : undefined,
    cover: coverId
      ? `${OPEN_LIBRARY_COVERS}/b/id/${coverId}-L.jpg?default=false`
      : undefined,
    openLibraryWorkId: workId,
    openLibraryCoverId: coverId,
    ...isbnPair(document.isbn),
    authorNames,
    source: 'openlibrary',
  };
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
  return {
    id: `${slugify(title)}-${volume.id.toLocaleLowerCase('en')}`,
    title,
    originalTitle: title,
    year: info?.publishedDate?.match(/^\d{4}/)?.[0],
    cover: secureGoogleCover(info?.imageLinks),
    sourceDescription: info?.description,
    isbn10: identifiers.find((identifier) => identifier.type === 'ISBN_10')?.identifier,
    isbn13: identifiers.find((identifier) => identifier.type === 'ISBN_13')?.identifier,
    googleBooksId: volume.id,
    authorNames,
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

export async function fetchOpenLibraryWorks(authorName: string, authorKeys: string[]) {
  const url = new URL('/search.json', OPEN_LIBRARY_API);
  url.searchParams.set('author', authorName);
  url.searchParams.set(
    'fields',
    'key,title,author_name,author_key,first_publish_year,cover_i,isbn',
  );
  url.searchParams.set('limit', '200');
  const response = await fetchJson<{ docs?: OpenLibraryWorkDocument[] }>(url, openLibraryHeaders());
  const acceptedAuthorKeys = new Set(authorKeys);

  return deduplicateBibliographicWorks(
    (response.docs ?? [])
      .filter((document) => document.author_key?.some((key) => acceptedAuthorKeys.has(key)))
      .map(normalizeOpenLibraryWork)
      .filter((work): work is BibliographicWorkCandidate => Boolean(work)),
  );
}

export async function searchGoogleBooksByAuthor(authorName: string) {
  const apiKey = process.env.GOOGLE_BOOKS_API_KEY?.trim();
  if (!apiKey) return [];

  const url = new URL('/books/v1/volumes', GOOGLE_BOOKS_API);
  url.searchParams.set('q', `inauthor:"${authorName}"`);
  url.searchParams.set('maxResults', '40');
  url.searchParams.set('printType', 'books');
  url.searchParams.set('key', apiKey);
  const response = await fetchJson<{ items?: GoogleBooksVolume[] }>(url, { Accept: 'application/json' });
  return (response.items ?? [])
    .map(normalizeGoogleBook)
    .filter((work): work is BibliographicWorkCandidate => Boolean(work));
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
      const fetchedWorks = await fetchOpenLibraryWorks(authorName, authors.map((author) => author.key));
      const birthDates = authors.map((author) => author.birthDate).filter(Boolean);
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
    : enrichedWorks;

  return { authorName, authors, works, warnings };
}
