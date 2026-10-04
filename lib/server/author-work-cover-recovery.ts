import { bibliographicAuthorsMatch } from '../author-works-bibliography.ts';
import { normalizeAuthorWorkIsbn } from '../author-work-isbn.ts';
import { trustedImageUrl } from '../remote-images.ts';
import { parseAuthorWorkCoverRequest, type AuthorWorkCoverRecoveryResult } from '../author-work-cover-recovery.ts';

type CatalogFetch = (url: string, signal: AbortSignal) => Promise<unknown>;
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function googleCover(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (!(host === 'books.google.com' || host.endsWith('.books.google.com')
      || host === 'googleusercontent.com' || host.endsWith('.googleusercontent.com'))) return undefined;
    if (url.protocol === 'http:') url.protocol = 'https:';
    return trustedImageUrl(url.toString())?.toString();
  } catch { return undefined; }
}

export async function recoverAuthorWorkCovers(
  payload: unknown, fetchCatalog?: CatalogFetch,
): Promise<AuthorWorkCoverRecoveryResult> {
  const request = parseAuthorWorkCoverRequest(payload);
  if (!request) throw new Error('Richiesta copertine non valida.');
  const { authorName, works } = request;
  const deadline = Date.now() + 40_000;
  const warnings: string[] = [];
  const fetchJson: CatalogFetch = fetchCatalog ?? (async (url, signal) => {
    const response = await fetch(url, { signal, cache: 'no-store', redirect: 'error', headers: { Accept: 'application/json' } });
    if (response.status === 404) return {};
    if (!response.ok) throw new Error('Catalogo non disponibile');
    return response.json();
  });
  async function read(url: string, provider: string, id: string): Promise<Record<string, unknown>> {
    if (Date.now() >= deadline) { warnings.push(`${id}: tempo di recupero esaurito.`); return {}; }
    try {
      return record(await fetchJson(url, AbortSignal.timeout(Math.max(1, Math.min(4_000, deadline - Date.now())))));
    } catch { warnings.push(`${id}: ${provider} non disponibile.`); return {}; }
  }
  const results: Array<AuthorWorkCoverRecoveryResult['covers'][number] | undefined> = new Array(works.length);
  let cursor = 0;
  async function worker() {
    while (cursor < works.length) {
      const index = cursor++;
      const work = works[index];
      const isbns = [work.isbn13, work.isbn10].filter((isbn): isbn is string => Boolean(isbn));
      for (const isbn of isbns) {
        const params = new URLSearchParams({ q: `isbn:${isbn}`, maxResults: '10', printType: 'books' });
        const apiKey = process.env.GOOGLE_BOOKS_API_KEY?.trim();
        if (apiKey) params.set('key', apiKey);
        const google = await read(`https://www.googleapis.com/books/v1/volumes?${params}`, 'Google Books', work.id);
        for (const item of Array.isArray(google.items) ? google.items : []) {
          const info = record(record(item).volumeInfo);
          const identifiers = Array.isArray(info.industryIdentifiers) ? info.industryIdentifiers : [];
          if (!identifiers.some(item => {
            const identifier = record(item).identifier;
            return isbns.includes(normalizeAuthorWorkIsbn(identifier, 'isbn13') ?? normalizeAuthorWorkIsbn(identifier, 'isbn10') ?? '');
          })) continue;
          if (info.authors !== undefined && (!Array.isArray(info.authors) || !info.authors.some(
            author => typeof author === 'string' && bibliographicAuthorsMatch(authorName, author),
          ))) continue;
          const links = record(info.imageLinks);
          const cover = ['extraLarge', 'large', 'medium', 'small', 'thumbnail', 'smallThumbnail']
            .map(size => googleCover(links[size])).find(Boolean);
          if (cover) { results[index] = { id: work.id, cover, provider: 'googlebooks' }; break; }
        }
        if (results[index]) break;
      }
      if (results[index]) continue;
      for (const isbn of isbns) {
        const edition = await read(`https://openlibrary.org/isbn/${isbn}.json`, 'Open Library', work.id);
        // Exact ISBN lookup only; never search by title or traverse to another edition.
        const identifiers = [...(Array.isArray(edition.isbn_13) ? edition.isbn_13 : []), ...(Array.isArray(edition.isbn_10) ? edition.isbn_10 : [])];
        if (identifiers.length && !identifiers.some(value => (
          normalizeAuthorWorkIsbn(value, 'isbn13') ?? normalizeAuthorWorkIsbn(value, 'isbn10')
        ) === isbn)) continue;
        const coverId = (Array.isArray(edition.covers) ? edition.covers : []).find(
          id => typeof id === 'number' && Number.isSafeInteger(id) && id > 0,
        );
        if (coverId) {
          const cover = trustedImageUrl(`https://covers.openlibrary.org/b/id/${coverId}-L.jpg`)?.toString();
          if (cover) { results[index] = { id: work.id, cover, provider: 'openlibrary' }; break; }
        }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, works.length) }, () => worker()));
  return { covers: results.filter(item => item !== undefined), warnings: [...new Set(warnings)] };
}
