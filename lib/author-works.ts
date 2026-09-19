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
};

export type AuthorWorksCollection = {
  authorName: string;
  subtitle?: string;
  quote?: string;
  featuredWorkId?: string;
  works: AuthorWork[];
};

export const AUTHOR_WORKS_MAX_WORKS = 12;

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

function sanitizeAuthorWork(value: unknown): AuthorWork | null {
  if (!isRecord(value)) return null;
  const id = text(value.id, 160);
  const title = text(value.title, 300);
  if (!id || !title) return null;

  const source = value.source === 'openlibrary' || value.source === 'googlebooks' || value.source === 'manual'
    ? value.source
    : undefined;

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
    isbn10: optionalText(value.isbn10, 20),
    isbn13: optionalText(value.isbn13, 20),
    googleBooksId: optionalText(value.googleBooksId, 160),
    source,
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
    .map(sanitizeAuthorWork)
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
