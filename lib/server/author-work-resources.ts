import 'server-only';

import {
  discoverAuthorWorkAccess,
  selectOpenLibraryResource,
  type AccessWork,
  type OpenLibraryAccessDocument,
} from '@/lib/author-work-access';
import {
  fetchJson,
  GOOGLE_BOOKS_API,
  OPEN_LIBRARY_API,
  openLibraryHeaders,
  type GoogleBooksVolume,
} from '@/lib/server/author-works-bibliography';

const OPEN_LIBRARY_FIELDS = [
  'key', 'title', 'author_name', 'isbn', 'ebook_access',
  'editions', 'editions.key', 'editions.ebook_access', 'editions.isbn',
].join(',');
function validIsbn(value: string | undefined) {
  const normalized = value?.replace(/[^0-9X]/gi, '').toUpperCase() ?? '';
  return /^(?:[0-9X]{10}|[0-9]{13})$/.test(normalized) ? normalized : '';
}

async function fetchOpenLibraryAccess(authorName: string, work: AccessWork) {
  const isbnQueries = [validIsbn(work.isbn13), validIsbn(work.isbn10)]
    .filter(Boolean)
    .map((value) => ({ q: `isbn:${value}` }));
  const titleQuery = { q: '' };
  const queries = work.openLibraryWorkId
    ? [titleQuery, ...isbnQueries]
    : [...isbnQueries, titleQuery];
  const documents: OpenLibraryAccessDocument[] = [];

  for (const query of queries) {
    const url = new URL('/search.json', OPEN_LIBRARY_API);
    if (query.q) url.searchParams.set('q', query.q);
    else {
      url.searchParams.set('title', work.originalTitle || work.title);
      url.searchParams.set('author', authorName);
    }
    url.searchParams.set('fields', OPEN_LIBRARY_FIELDS);
    url.searchParams.set('limit', '8');
    const response = await fetchJson<{ docs?: OpenLibraryAccessDocument[] }>(url, openLibraryHeaders());
    documents.push(...(response.docs ?? []));
    if (selectOpenLibraryResource(authorName, work, documents)) break;
  }

  const identifiers = [...new Set([validIsbn(work.isbn13), validIsbn(work.isbn10)].filter(Boolean))];
  for (const identifier of identifiers) {
    const url = new URL(`/api/volumes/brief/isbn/${encodeURIComponent(identifier)}.json`, OPEN_LIBRARY_API);
    let items: NonNullable<OpenLibraryAccessDocument['readItems']>;
    try {
      const response = await fetchJson<{ items?: NonNullable<OpenLibraryAccessDocument['readItems']> }>(url, openLibraryHeaders());
      items = response.items ?? [];
    } catch {
      continue;
    }
    const matchedDocs = documents.filter((document) => [
      ...(document.isbn ?? []),
      ...(document.editions?.docs ?? []).flatMap((edition) => edition.isbn ?? []),
    ].some((value) => validIsbn(value) === identifier));
    for (const document of matchedDocs) document.readItems = items;
    if (selectOpenLibraryResource(authorName, work, documents)) break;
  }
  return documents;
}

async function fetchGoogleBooksAccess(authorName: string, work: AccessWork, apiKey: string) {
  const volumes: GoogleBooksVolume[] = [];

  if (work.googleBooksId && /^[a-zA-Z0-9_-]{1,120}$/.test(work.googleBooksId)) {
    const url = new URL(`/books/v1/volumes/${encodeURIComponent(work.googleBooksId)}`, GOOGLE_BOOKS_API);
    url.searchParams.set('fields', 'id,volumeInfo(title,authors,industryIdentifiers,language,previewLink),accessInfo(viewability,webReaderLink,country)');
    url.searchParams.set('key', apiKey);
    try {
      volumes.push(await fetchJson<GoogleBooksVolume>(url, { Accept: 'application/json' }));
    } catch {
      // A stale volume ID must not prevent the ISBN or title/author searches.
    }
  }

  for (const identifier of [validIsbn(work.isbn13), validIsbn(work.isbn10)].filter(Boolean)) {
    const url = new URL('/books/v1/volumes', GOOGLE_BOOKS_API);
    url.searchParams.set('q', `isbn:${identifier}`);
    url.searchParams.set('maxResults', '10');
    url.searchParams.set('printType', 'books');
    url.searchParams.set('fields', 'items(id,volumeInfo(title,authors,industryIdentifiers,language,previewLink),accessInfo(viewability,webReaderLink,country))');
    url.searchParams.set('key', apiKey);
    const response = await fetchJson<{ items?: GoogleBooksVolume[] }>(url, { Accept: 'application/json' });
    volumes.push(...(response.items ?? []));
  }

  const url = new URL('/books/v1/volumes', GOOGLE_BOOKS_API);
  url.searchParams.set('q', `intitle:"${work.originalTitle || work.title}" inauthor:"${authorName}"`);
  url.searchParams.set('maxResults', '10');
  url.searchParams.set('printType', 'books');
  url.searchParams.set('langRestrict', 'it');
  url.searchParams.set('fields', 'items(id,volumeInfo(title,authors,industryIdentifiers,language,previewLink),accessInfo(viewability,webReaderLink,country))');
  url.searchParams.set('key', apiKey);
  const response = await fetchJson<{ items?: GoogleBooksVolume[] }>(url, { Accept: 'application/json' });
  volumes.push(...(response.items ?? []));
  return [...new Map(volumes.filter((volume) => volume.id).map((volume) => [volume.id, volume])).values()];
}

export async function suggestAuthorWorkResources(authorName: string, work: AccessWork) {
  const apiKey = process.env.GOOGLE_BOOKS_API_KEY?.trim();
  return discoverAuthorWorkAccess(authorName, work, {
    openLibrary: () => fetchOpenLibraryAccess(authorName, work),
    googleBooks: apiKey ? () => fetchGoogleBooksAccess(authorName, work, apiKey) : undefined,
  });
}
