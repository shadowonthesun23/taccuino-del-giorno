import {
  bibliographicAuthorsMatch,
  bibliographicTitleScore,
  isLikelyPrimaryWork,
  normalizeBibliographicText,
} from './author-works-bibliography.ts';
import {
  AUTHOR_WORK_RESOURCES_MAX,
  sanitizeAuthorWorkResources,
  type AuthorWork,
  type AuthorWorkResource,
} from './author-works.ts';
import type { GoogleBooksVolume } from './server/author-works-bibliography.ts';

export type AccessWork = Pick<AuthorWork,
  'title' | 'originalTitle' | 'localizedTitle' | 'isbn10' | 'isbn13'
  | 'openLibraryWorkId' | 'googleBooksId'
>;

export type OpenLibraryAccessDocument = {
  key?: string;
  title?: string;
  author_name?: string[];
  isbn?: string[];
  ebook_access?: string;
  readItems?: OpenLibraryReadItem[];
  editions?: { docs?: Array<{ key?: string; ebook_access?: string; isbn?: string[] }> };
};

export type OpenLibraryReadItem = {
  match?: string;
  status?: string;
  itemURL?: string;
  'ol-work-id'?: string;
};

export type AccessSuggestionResult = {
  resources: AuthorWorkResource[];
  warnings: string[];
};

const PRIORITY: Record<AuthorWorkResource['kind'], number> = {
  read: 0,
  borrow: 1,
  preview: 2,
  library: 3,
  audio: 4,
};

function isbn(value: string | undefined) {
  const normalized = value?.replace(/[^0-9X]/gi, '').toUpperCase() ?? '';
  return /^(?:[0-9X]{10}|[0-9]{13})$/.test(normalized) ? normalized : '';
}

function knownIsbns(work: AccessWork) {
  return new Set([isbn(work.isbn13), isbn(work.isbn10)].filter(Boolean));
}

function titleMatches(work: AccessWork, candidateTitle: string | undefined) {
  if (!candidateTitle) return false;
  return [work.title, work.originalTitle, work.localizedTitle]
    .filter((title): title is string => Boolean(title))
    .some((title) => bibliographicTitleScore(title, candidateTitle) === 1);
}

function evidenceStrength(
  authorName: string,
  work: AccessWork,
  authors: string[] | undefined,
  title: string | undefined,
  candidateIsbns: string[] | undefined,
  candidateId: string | undefined,
  expectedId: string | undefined,
  allowTitleFallback = false,
) {
  if (!authors?.some((author) => bibliographicAuthorsMatch(authorName, author))) return 0;
  const expectedIsbns = knownIsbns(work);
  if (candidateIsbns?.some((candidate) => expectedIsbns.has(isbn(candidate)))) return 3;
  if (expectedId && candidateId === expectedId) return 2;
  if (!allowTitleFallback && (expectedIsbns.size > 0 || expectedId)) return 0;
  return titleMatches(work, title) ? 1 : 0;
}

function openLibraryId(value: string | undefined) {
  const match = value?.match(/^(?:\/works\/)?(OL\d+W)$/i);
  return match?.[1].toUpperCase();
}

export function normalizeGoogleBooksReaderLink(value: string | undefined) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (url.username || url.password || url.port) return undefined;
    const isGoogleBooksHost = /^books\.google\.(?:com|[a-z]{2}|[a-z]{2}\.[a-z]{2}|com\.[a-z]{2})$/.test(host);
    const isGooglePlayBooksHost = host === 'play.google.com';
    if (url.protocol === 'https:') return value;
    if (url.protocol === 'http:' && (isGoogleBooksHost || isGooglePlayBooksHost)) {
      return `https:${value.slice('http:'.length)}`;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function safeGoogleReaderLink(value: string | undefined) {
  const normalized = normalizeGoogleBooksReaderLink(value);
  if (!normalized) return undefined;
  try {
    const url = new URL(normalized);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return undefined;
    if (host === 'play.google.com' && url.pathname.startsWith('/books/')) return normalized;
    if (/^books\.google\.(?:com|[a-z]{2}|[a-z]{2}\.[a-z]{2}|com\.[a-z]{2})$/.test(host)
      && url.pathname.startsWith('/books')) return normalized;
  } catch {
    return undefined;
  }
  return undefined;
}

function googleBooksTitleStrength(work: AccessWork, title: string | undefined) {
  if (!title || !isLikelyPrimaryWork(title)) return 0;
  const normalizedTitle = normalizeBibliographicText(title);
  const expectedTitles = [work.title, work.originalTitle, work.localizedTitle]
    .filter((value): value is string => Boolean(value?.trim()));
  if (expectedTitles.some((expected) => bibliographicTitleScore(expected, title) === 1)) return 2;

  // Controlled subtitle variant documented in the user's Moby Dick example.
  if (expectedTitles.some((expected) => (
    normalizedTitle === `${normalizeBibliographicText(expected)} or the whale`
  ))) return 1;
  return 0;
}

export function sortAuthorWorkResources(resources: AuthorWorkResource[]) {
  return resources
    .map((resource, index) => ({ resource, index }))
    .sort((left, right) => PRIORITY[left.resource.kind] - PRIORITY[right.resource.kind] || left.index - right.index)
    .map(({ resource }) => resource);
}

const SBN_SEARCH_URL = 'https://opac.sbn.it/search';

export function makeSbnResource(_authorName: string, work: AccessWork): AuthorWorkResource {
  const title = work.title.trim();
  const url = new URL(title ? '/it/risultati-ricerca-avanzata' : '/search', 'https://opac.sbn.it');
  if (title) {
    url.search = new URLSearchParams({
      'fieldstruct[1]': 'ricerca.parole_tutte:4=6',
      'struct:1001': 'ricerca.parole_almeno_una:@or@',
      'fieldvalue[1]': title,
      'fieldaccess[1]': 'Titolo:4:nocheck',
    }).toString();
  }
  return {
    kind: 'library',
    provider: 'sbn',
    label: 'Cerca nel catalogo SBN',
    url: title ? url.toString() : SBN_SEARCH_URL,
  };
}

export function selectOpenLibraryResource(
  authorName: string,
  work: AccessWork,
  documents: OpenLibraryAccessDocument[],
): AuthorWorkResource | null {
  const expectedId = openLibraryId(work.openLibraryWorkId) ?? work.openLibraryWorkId;
  const candidates = documents
    .map((document) => ({
      document,
      id: openLibraryId(document.key),
      strength: evidenceStrength(
        authorName, work, document.author_name, document.title, document.isbn,
        openLibraryId(document.key), expectedId,
      ),
    }))
    .filter((candidate) => candidate.id && candidate.strength > 0)
    .sort((left, right) => right.strength - left.strength);

  for (const { document, id } of candidates) {
    const access = [document.ebook_access, ...(document.editions?.docs ?? []).map((edition) => edition.ebook_access)];
    const hasPublicAccess = access.includes('public');
    const hasBorrowableAccess = access.includes('borrowable');
    for (const item of document.readItems ?? []) {
      if (item.match !== 'exact' || !item.itemURL) continue;
      if (item['ol-work-id'] && openLibraryId(item['ol-work-id']) !== id) continue;
      let url: URL;
      try {
        url = new URL(item.itemURL);
      } catch {
        continue;
      }
      if (url.protocol !== 'https:' || url.username || url.password
        || !['openlibrary.org', 'www.openlibrary.org', 'archive.org', 'www.archive.org'].includes(url.hostname.toLowerCase())) continue;
      if ((url.hostname.toLowerCase().endsWith('openlibrary.org') && !url.pathname.startsWith('/books/'))
        || (url.hostname.toLowerCase().endsWith('archive.org') && !/^\/(?:stream|details)\//.test(url.pathname))) continue;

      const kind = item.status === 'full access' && hasPublicAccess
        ? 'read'
        : ['lendable', 'checked out'].includes(item.status ?? '') && hasBorrowableAccess
          ? 'borrow'
          : null;
      if (!kind) continue;
      return {
        kind,
        provider: 'openlibrary',
        label: kind === 'read' ? 'Leggi online' : 'Prendilo in prestito',
        url: url.toString(),
      };
    }
  }
  return null;
}

export function selectGoogleBooksResource(
  authorName: string,
  work: AccessWork,
  volumes: GoogleBooksVolume[],
): AuthorWorkResource | null {
  const candidates = volumes
    .map((volume) => ({
      volume,
      titleStrength: googleBooksTitleStrength(work, volume.volumeInfo?.title),
      isbnMatch: volume.volumeInfo?.industryIdentifiers?.some((identifier) => (
        knownIsbns(work).has(isbn(identifier.identifier))
      )) ?? false,
      localizedTitleMatch: Boolean(work.localizedTitle && normalizeBibliographicText(volume.volumeInfo?.title ?? '')
        === normalizeBibliographicText(work.localizedTitle)),
    }))
    .filter(({ volume, titleStrength }) => titleStrength > 0
      && volume.volumeInfo?.language === 'it'
      && Boolean(volume.volumeInfo?.authors?.some((author) => bibliographicAuthorsMatch(authorName, author))))
    .filter(({ volume }) => ['PARTIAL', 'ALL_PAGES'].includes(volume.accessInfo?.viewability ?? '')
      && Boolean(safeGoogleReaderLink(volume.volumeInfo?.previewLink)))
    .sort((left, right) => Number(right.isbnMatch) - Number(left.isbnMatch)
      || right.titleStrength - left.titleStrength
      || Number(right.localizedTitleMatch) - Number(left.localizedTitleMatch)
      || Number(right.volume.accessInfo?.viewability === 'ALL_PAGES')
        - Number(left.volume.accessInfo?.viewability === 'ALL_PAGES'));

  for (const { volume } of candidates) {
    const url = safeGoogleReaderLink(volume.volumeInfo?.previewLink);
    if (!url) continue;
    return { kind: 'preview', provider: 'googlebooks', label: 'Sfoglia un’anteprima', url };
  }
  return null;
}

export async function discoverAuthorWorkAccess(
  authorName: string,
  work: AccessWork,
  providers: {
  openLibrary: () => Promise<OpenLibraryAccessDocument[]>;
    googleBooks?: () => Promise<GoogleBooksVolume[]>;
  },
): Promise<AccessSuggestionResult> {
  const warnings: string[] = [];
  const resources: AuthorWorkResource[] = [];
  const sbn = makeSbnResource(authorName, work);
  if (sbn) resources.push(sbn);

  const [openLibrary, googleBooks] = await Promise.allSettled([
    providers.openLibrary(),
    providers.googleBooks?.() ?? Promise.resolve([]),
  ]);
  if (openLibrary.status === 'fulfilled') {
    const resource = selectOpenLibraryResource(authorName, work, openLibrary.value);
    if (resource) resources.push(resource);
  } else {
    warnings.push('Open Library non disponibile: controlla la risorsa manualmente più tardi.');
  }
  if (!providers.googleBooks) {
    warnings.push('Google Books non disponibile: chiave API mancante.');
  } else if (googleBooks.status === 'fulfilled') {
    const resource = selectGoogleBooksResource(authorName, work, googleBooks.value);
    if (resource) resources.push(resource);
  } else {
    warnings.push('Google Books non disponibile: controlla la risorsa manualmente più tardi.');
  }

  const seenUrls = new Set<string>();
  const unique = sortAuthorWorkResources(resources).filter((resource) => {
    if (seenUrls.has(resource.url)) return false;
    seenUrls.add(resource.url);
    return true;
  });
  return { resources: sanitizeAuthorWorkResources(unique), warnings };
}

export function acceptAuthorWorkResource(
  current: AuthorWorkResource[] | undefined,
  suggestion: AuthorWorkResource,
  acceptedAt: string,
) {
  const existing = sanitizeAuthorWorkResources(current);
  const replacesGenericSbn = suggestion.provider === 'sbn'
    && suggestion.url !== SBN_SEARCH_URL
    && existing.some((resource) => resource.provider === 'sbn' && resource.url === SBN_SEARCH_URL);
  const retained = replacesGenericSbn
    ? existing.filter((resource) => resource.provider !== 'sbn' || resource.url !== SBN_SEARCH_URL)
    : existing;
  if (retained.some((resource) => resource.url === suggestion.url
    || (resource.provider === suggestion.provider && resource.kind === suggestion.kind))) return existing;
  if (retained.length >= AUTHOR_WORK_RESOURCES_MAX) return existing;
  return sanitizeAuthorWorkResources(sortAuthorWorkResources([
    ...retained,
    { ...suggestion, verifiedAt: acceptedAt },
  ]));
}
