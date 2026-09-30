import { bibliographicAuthorsMatch, bibliographicTitleScore, isLikelyPrimaryWork, normalizeBibliographicText } from '../author-works-bibliography.ts';
import { normalizeAuthorWorkIsbn } from '../author-work-isbn.ts';
import { canCompleteAuthorWork, mergeAuthorWorkCatalogCompletion } from '../author-work-catalog-completion.ts';
import { sanitizeAuthorWork, type AuthorWork } from '../author-works.ts';
import { selectGoogleBooksResource } from '../author-work-access.ts';
import type { GoogleBooksVolume } from './author-works-bibliography.ts';

type Candidate = { work: AuthorWork; authors: string[]; isbns: string[]; language?: string; edition: boolean; originalYear?: string };
// Provider JSON is untrusted; only the explicitly validated fields enter AuthorWork.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;
type CatalogFetch = (url: string) => Promise<Json>;
export type CatalogCompletionResult = { work: AuthorWork; matchedProvider: string | null; warnings: string[] };

function isbns(values: unknown[]) {
  return [...new Set(values.flatMap(value => [normalizeAuthorWorkIsbn(value, 'isbn13'), normalizeAuthorWorkIsbn(value, 'isbn10')].filter((isbn): isbn is string => Boolean(isbn))))];
}
function description(value: unknown): string | undefined {
  const raw = typeof value === 'string' ? value : value && typeof value === 'object' ? (value as Json).value : undefined;
  return typeof raw === 'string' ? raw.replace(/<[^>]*>/gu, ' ').trim() : undefined;
}
function catalogWorkType(categories: string[] | undefined) {
  const text = categories?.filter(value => typeof value === 'string').join(' ') ?? '';
  if (/poetry|poesia|poems/iu.test(text)) return 'poesia';
  if (/short stor|racconti/iu.test(text)) return 'racconti';
  if (/essay|sagg|criticism/iu.test(text)) return 'saggio';
  if (/drama|theater|theatre|teatro/iu.test(text)) return 'teatro';
  if (/memoir|autobiograph/iu.test(text)) return 'memoir';
  if (/diar|journal/iu.test(text)) return 'diario';
  if (/\bfiction\b|romanzo|novel/iu.test(text)) return 'romanzo';
  return undefined;
}
function googleCandidate(volume: GoogleBooksVolume, author: string): Candidate | null {
  const info = volume.volumeInfo;
  if (typeof volume.id !== 'string' || typeof info?.title !== 'string' || !Array.isArray(info.authors)) return null;
  const ids = isbns((info.industryIdentifiers ?? []).map(item => item.identifier));
  const work: AuthorWork = {
    id: volume.id, title: info.title, source: 'manual', googleBooksId: volume.id,
    originalTitle: info.language && !['it', 'ita'].includes(info.language) ? info.title : undefined,
    year: info.publishedDate?.match(/^\d{4}/)?.[0],
    type: catalogWorkType(info.categories),
    cover: (info.imageLinks?.thumbnail ?? info.imageLinks?.smallThumbnail)?.replace(/^http:/u, 'https:'),
    sourceDescription: description(info.description),
    isbn10: ids.find(id => id.length === 10), isbn13: ids.find(id => id.length === 13),
  };
  const resource = selectGoogleBooksResource(author, work, [volume]);
  if (resource) work.resources = [resource];
  return { work, authors: info.authors.filter(name => typeof name === 'string'), isbns: ids, language: info.language, edition: true };
}

export async function completeAuthorWorkFromCatalogs(authorName: string, rawWork: unknown, fetchCatalog?: CatalogFetch): Promise<CatalogCompletionResult> {
  const work = sanitizeAuthorWork(rawWork, true);
  const author = authorName.trim().slice(0, 240);
  if (!author || !work || !canCompleteAuthorWork(work)) throw new Error('Autore o opera manuale non validi.');
  const warnings: string[] = [];
  const deadline = Date.now() + 45_000;
  const request: CatalogFetch = fetchCatalog ?? (async url => {
    const response = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'Day Atlas/1.0 (bibliographic curation)' }, signal: AbortSignal.timeout(Math.max(1, Math.min(8000, deadline - Date.now()))), cache: 'no-store' });
    if (response.status === 404) return {};
    if (!response.ok) throw new Error('Catalogo non disponibile');
    return response.json();
  });
  const read = async (url: string) => {
    if (Date.now() >= deadline) { warnings.push('Tempo di ricerca esaurito: risultati parziali.'); return {}; }
    try { return await request(url); }
    catch { const provider = url.includes('googleapis.com') ? 'Google Books' : 'Open Library'; warnings.push(`${provider}: richiesta non disponibile.`); return {}; }
  };
  const expectedIsbns = isbns([work.isbn13, work.isbn10]);
  const titles = [...new Set([work.title, work.originalTitle].filter((title): title is string => Boolean(title?.trim())).map(title => title.trim()))];
  const italianEdition = (candidate: Candidate) => ['it', 'ita'].includes(candidate.language ?? '')
    || (Boolean(work.title) && (!work.originalTitle || normalizeBibliographicText(work.title) !== normalizeBibliographicText(work.originalTitle))
      && bibliographicTitleScore(work.title, candidate.work.title) >= 0.95);
  const editionPriority = (a: Candidate, b: Candidate) => Number(italianEdition(b)) - Number(italianEdition(a))
    || Number(Boolean(b.work.googleBooksId)) - Number(Boolean(a.work.googleBooksId))
    || Number(Boolean(b.work.isbn13 ?? b.work.isbn10)) - Number(Boolean(a.work.isbn13 ?? a.work.isbn10))
    || Number(Boolean(b.work.sourceDescription)) - Number(Boolean(a.work.sourceDescription));
  const reliable = (candidate: Candidate) => candidate.isbns.some(isbn => expectedIsbns.includes(isbn))
    || (isLikelyPrimaryWork(candidate.work.title) && candidate.authors.some(name => bibliographicAuthorsMatch(author, name))
      && titles.some(title => bibliographicTitleScore(title, candidate.work.title) >= 0.8));
  const google: Candidate[] = [];
  const open: Candidate[] = [];
  const googleSearch = async (q: string, italian = false) => {
    const params = new URLSearchParams({ q, maxResults: '10', printType: 'books' });
    const apiKey = process.env.GOOGLE_BOOKS_API_KEY?.trim();
    if (apiKey) params.set('key', apiKey);
    if (italian) params.set('langRestrict', 'it');
    const result = await read(`https://www.googleapis.com/books/v1/volumes?${params}`);
    if (Array.isArray(result.items)) for (const volume of result.items) {
      try {
        const candidate = googleCandidate(volume, author);
        if (candidate && reliable(candidate)) {
          if (italianEdition(candidate) && !candidate.work.resources?.length) {
            const resource = selectGoogleBooksResource(author, candidate.work, [{ ...volume, volumeInfo: { ...volume.volumeInfo, language: 'it' } }]);
            if (resource) candidate.work.resources = [resource];
          }
          google.push(candidate);
        }
      } catch { /* Ignore malformed catalogue records. */ }
    }
  };
  const openDocument = async (doc: Json, edition = false, exactIsbn?: string) => {
    if (typeof doc.title !== 'string') return;
    let names = Array.isArray(doc.author_name) ? doc.author_name.filter((name: unknown) => typeof name === 'string') : [];
    if (edition && Array.isArray(doc.authors)) {
      names = (await Promise.all(doc.authors.slice(0, 4).map(async (item: Json) => {
        if (!/^\/authors\/OL\d+A$/u.test(item.key ?? '')) return '';
        return (await read(`https://openlibrary.org${item.key}.json`)).name ?? '';
      }))).filter((name: unknown) => typeof name === 'string' && Boolean(name));
    }
    const ids = isbns([...(Array.isArray(doc.isbn) ? doc.isbn : []), ...(Array.isArray(doc.isbn_10) ? doc.isbn_10 : []), ...(Array.isArray(doc.isbn_13) ? doc.isbn_13 : [])]);
    // /isbn/<ISBN>.json identifies the queried edition even when identifiers are omitted.
    if (exactIsbn) ids.push(exactIsbn);
    const key = edition ? doc.works?.[0]?.key : doc.key;
    const cover = doc.cover_i ?? doc.covers?.[0];
    const languages = Array.isArray(doc.languages) ? doc.languages.map((item: Json) => item?.key?.split('/').at(-1)) : [];
    const candidate: Candidate = { authors: names, isbns: ids, edition,
      language: languages.includes('ita') ? 'ita' : languages[0],
      originalYear: !edition && typeof doc.first_publish_year === 'number' ? String(doc.first_publish_year) : undefined,
      work: {
      id: 'catalog', title: doc.title, source: 'manual',
      openLibraryWorkId: /^\/works\/OL\d+W$/u.test(key ?? '') ? key.slice(7) : undefined,
      year: String(doc.first_publish_year ?? doc.publish_date?.match?.(/\d{4}/u)?.[0] ?? '') || undefined,
      cover: typeof cover === 'number' && cover > 0 ? `https://covers.openlibrary.org/b/id/${cover}-L.jpg` : undefined,
      sourceDescription: description(doc.description),
      // Work search ISBN lists aggregate editions; only an edition can supply identifiers.
      isbn10: edition ? ids.find(id => id.length === 10) : undefined,
      isbn13: edition ? ids.find(id => id.length === 13) : undefined,
    } };
    if (reliable(candidate)) open.push(candidate);
  };
  for (const isbn of expectedIsbns) {
    await googleSearch(`isbn:${isbn}`);
    await openDocument(await read(`https://openlibrary.org/isbn/${isbn}.json`), true, isbn);
  }
  {
    for (const title of titles) {
      const q = `intitle:"${title.replace(/"/gu, '')}" inauthor:"${author.replace(/"/gu, '')}"`;
      await googleSearch(q, true);
      if (!google.some(candidate => italianEdition(candidate) && candidate.work.sourceDescription)) await googleSearch(q);
    }
  }
  const bestGoogle = google.sort(editionPriority)[0];
  if (!open.length && bestGoogle) {
    const isbn = bestGoogle.work.isbn13 ?? bestGoogle.work.isbn10;
    if (isbn) {
      // The Google edition already passed identity checks; ISBN connects it to its work.
      expectedIsbns.push(isbn);
      await openDocument(await read(`https://openlibrary.org/isbn/${isbn}.json`), true, isbn);
    }
  }
  for (const title of titles) {
    const params = new URLSearchParams({ title, author, limit: '10', fields: 'key,title,author_name,first_publish_year,isbn,cover_i' });
    const result = await read(`https://openlibrary.org/search.json?${params}`);
    if (Array.isArray(result.docs)) for (const doc of result.docs) await openDocument(doc);
  }
  const bestOpen = open.find(candidate => !candidate.edition) ?? open[0];
  let originalYear = open.find(candidate => candidate.originalYear && candidate.work.openLibraryWorkId === bestOpen?.work.openLibraryWorkId)?.originalYear;
  if (bestOpen?.work.openLibraryWorkId) {
    const details = await read(`https://openlibrary.org/works/${bestOpen.work.openLibraryWorkId}.json`);
    bestOpen.work.sourceDescription ??= description(details.description);
    bestOpen.work.originalTitle = typeof details.title === 'string' ? details.title : undefined;
    originalYear ??= typeof details.first_publish_date === 'string' ? details.first_publish_date.match(/\b\d{4}\b/u)?.[0] : undefined;
  }
  if (!bestGoogle && !bestOpen) return { work, matchedProvider: null, warnings: [...new Set([...warnings, 'Nessuna corrispondenza affidabile trovata.'])] };
  const editions = [...google, ...open.filter(candidate => candidate.edition)].sort(editionPriority);
  const edition = editions[0]?.work;
  const sourceDescription = [...google, ...open].sort(editionPriority).find(candidate => candidate.work.sourceDescription)?.work.sourceDescription;
  const completed = mergeAuthorWorkCatalogCompletion(work, {
    title: edition?.title ?? bestOpen?.work.title,
    originalTitle: bestOpen?.work.originalTitle ?? edition?.originalTitle,
    year: originalYear,
    type: edition?.type,
    sourceDescription,
    openLibraryWorkId: bestOpen?.work.openLibraryWorkId,
    // Keep all edition-level identifiers/media together; never fill Italian gaps from an English edition.
    isbn10: edition?.isbn10, isbn13: edition?.isbn13, googleBooksId: edition?.googleBooksId,
    cover: edition?.cover ?? (!editions.length ? bestOpen?.work.cover : undefined),
    resources: edition?.resources,
  });
  return { work: completed, matchedProvider: [bestGoogle && 'Google Books', bestOpen && 'Open Library'].filter(Boolean).join(' + '), warnings: [...new Set(warnings)] };
}
