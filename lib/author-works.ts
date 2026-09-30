import { normalizeAuthorWorkIsbn } from './author-work-isbn.ts';

export type AuthorWorkResourceKind = 'read' | 'preview' | 'borrow' | 'library' | 'audio';
export type AuthorWorkResourceProvider = 'googlebooks' | 'openlibrary' | 'sbn' | 'wikisource' | 'gutenberg' | 'librivox';

export type AuthorWorkResource = {
  kind: AuthorWorkResourceKind;
  provider: AuthorWorkResourceProvider;
  url: string;
  label?: string;
  verifiedAt?: string;
};

export type AuthorWork = {
  id: string;
  title: string;
  originalTitle?: string;
  localizedTitle?: string;
  year?: string;
  type?: string;
  cover?: string;
  description?: string;
  note?: string;
  sourceDescription?: string;
  openLibraryWorkId?: string;
  openLibraryCoverId?: number;
  isbn10?: string;
  isbn13?: string;
  googleBooksId?: string;
  source?: 'openlibrary' | 'googlebooks' | 'manual';
  resources?: AuthorWorkResource[];
};

export type AuthorWorksCollection = {
  authorName: string;
  subtitle?: string;
  quote?: string;
  featuredWorkId?: string;
  works: AuthorWork[];
};

export const AUTHOR_WORKS_MAX_WORKS = 12;
export const AUTHOR_WORK_RESOURCES_MAX = 8;

export function createManualAuthorWork(): AuthorWork {
  return { id: `manual-${crypto.randomUUID()}`, title: '', source: 'manual' };
}

const resourceKinds = new Set<AuthorWorkResourceKind>(['read', 'preview', 'borrow', 'library', 'audio']);
const resourceProviders = new Set<AuthorWorkResourceProvider>([
  'googlebooks', 'openlibrary', 'sbn', 'wikisource', 'gutenberg', 'librivox',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown, maxLength: number) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function optionalText(value: unknown, maxLength: number) {
  return text(value, maxLength) || undefined;
}

function coverUrl(value: unknown) {
  const rawCover = typeof value === 'string' ? value.trim() : '';
  const cover = rawCover.startsWith('data:image/') ? rawCover : rawCover.slice(0, 2_000);
  if (!cover) return undefined;
  if (/^data:image\/jpe?g;base64,[a-z0-9+/=]+$/i.test(cover) && cover.length <= 700_000) return cover;
  if (/^data:image\/(?:png|webp);base64,[a-z0-9+/=]+$/i.test(cover) && cover.length <= 700_000) return cover;
  try {
    const url = new URL(cover);
    return url.protocol === 'https:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function positiveInteger(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined;
}

function resourceText(value: unknown, maxLength: number) {
  return optionalText(value, maxLength)?.replace(/[\u0000-\u001f\u007f<>]/gu, '').trim() || undefined;
}

export function sanitizeAuthorWorkResources(value: unknown): AuthorWorkResource[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const resources: AuthorWorkResource[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    if (!resourceKinds.has(entry.kind as AuthorWorkResourceKind)
      || !resourceProviders.has(entry.provider as AuthorWorkResourceProvider)) continue;
    const rawUrl = typeof entry.url === 'string' ? entry.url.trim() : '';
    if (!rawUrl.startsWith('https://') || rawUrl.length > 2_000 || /[\u0000-\u001f\u007f]/u.test(rawUrl)) continue;
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      continue;
    }
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) continue;
    const kind = entry.kind as AuthorWorkResourceKind;
    const provider = entry.provider as AuthorWorkResourceProvider;
    const key = `${provider}\u0000${kind}\u0000${url.toString()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    resources.push({
      kind,
      provider,
      url: url.toString(),
      label: resourceText(entry.label, 120),
      verifiedAt: resourceText(entry.verifiedAt, 80),
    });
    if (resources.length === AUTHOR_WORK_RESOURCES_MAX) break;
  }
  return resources;
}

export function sanitizeAuthorWork(value: unknown, allowEmptyTitle = false): AuthorWork | null {
  if (!isRecord(value)) return null;
  const id = text(value.id, 160);
  const title = text(value.title, 300);
  if (!id || (!title && !allowEmptyTitle)) return null;

  const source = value.source === 'openlibrary' || value.source === 'googlebooks' || value.source === 'manual'
    ? value.source
    : undefined;

  const resources = sanitizeAuthorWorkResources(value.resources);
  return {
    id,
    title,
    originalTitle: optionalText(value.originalTitle, 300),
    localizedTitle: optionalText(value.localizedTitle, 300),
    year: optionalText(value.year, 24),
    type: optionalText(value.type, 120),
    cover: coverUrl(value.cover),
    description: optionalText(value.description, 4_000),
    note: optionalText(value.note, 2_000),
    sourceDescription: optionalText(value.sourceDescription, 8_000),
    openLibraryWorkId: optionalText(value.openLibraryWorkId, 80),
    openLibraryCoverId: positiveInteger(value.openLibraryCoverId),
    isbn10: normalizeAuthorWorkIsbn(value.isbn10, 'isbn10'),
    isbn13: normalizeAuthorWorkIsbn(value.isbn13, 'isbn13'),
    googleBooksId: optionalText(value.googleBooksId, 160),
    source,
    resources: resources.length ? resources : undefined,
  };
}

export function normalizeAuthorWorksName(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('it')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

type AuthorWorkTitleSuggestion = Pick<
  AuthorWork,
  'title' | 'originalTitle' | 'localizedTitle' | 'openLibraryWorkId' | 'googleBooksId'
>;

function sameAuthorWorkIdentity(work: AuthorWork, suggestion: AuthorWorkTitleSuggestion) {
  if (work.openLibraryWorkId && suggestion.openLibraryWorkId) {
    return work.openLibraryWorkId === suggestion.openLibraryWorkId;
  }
  if (work.googleBooksId && suggestion.googleBooksId) {
    return work.googleBooksId === suggestion.googleBooksId;
  }
  return normalizeAuthorWorksName(work.originalTitle ?? work.title)
    === normalizeAuthorWorksName(suggestion.originalTitle ?? suggestion.title);
}

export function mergeLocalizedAuthorWorkSuggestions(
  works: AuthorWork[],
  suggestions: readonly AuthorWorkTitleSuggestion[],
): AuthorWork[] {
  return works.map((work) => {
    if (work.source === 'manual') return work;
    const suggestion = suggestions.find((candidate) => sameAuthorWorkIdentity(work, candidate));
    const localizedTitle = optionalText(suggestion?.localizedTitle, 300);
    if (!suggestion || !localizedTitle) return work;

    const currentTitle = normalizeAuthorWorksName(work.title);
    const knownTitles = [work.originalTitle, work.localizedTitle, suggestion.originalTitle]
      .map((title) => normalizeAuthorWorksName(title ?? ''))
      .filter(Boolean);
    if (!knownTitles.includes(currentTitle)) return work;

    return {
      ...work,
      title: localizedTitle,
      originalTitle: optionalText(suggestion.originalTitle, 300) ?? work.originalTitle,
      localizedTitle,
    };
  });
}

export function sanitizeAuthorWorksCollection(
  value: unknown,
  expectedAuthorName?: string,
): AuthorWorksCollection | null {
  if (!isRecord(value)) return null;
  const authorName = text(value.authorName, 240);
  if (!authorName) return null;
  if (
    expectedAuthorName
    && normalizeAuthorWorksName(authorName) !== normalizeAuthorWorksName(expectedAuthorName)
  ) return null;

  const seenIds = new Set<string>();
  const works = (Array.isArray(value.works) ? value.works : [])
    .map((work) => sanitizeAuthorWork(work))
    .filter((work): work is AuthorWork => Boolean(work))
    .filter((work) => {
      if (seenIds.has(work.id)) return false;
      seenIds.add(work.id);
      return true;
    })
    .slice(0, AUTHOR_WORKS_MAX_WORKS);
  if (works.length === 0) return null;

  const requestedFeaturedWorkId = text(value.featuredWorkId, 160);
  return {
    authorName,
    subtitle: optionalText(value.subtitle, 500),
    quote: optionalText(value.quote, 1_000),
    featuredWorkId: works.some((work) => work.id === requestedFeaturedWorkId)
      ? requestedFeaturedWorkId
      : works[0].id,
    works,
  };
}
