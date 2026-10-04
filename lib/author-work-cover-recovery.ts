import { normalizeAuthorWorkIsbn } from './author-work-isbn.ts';
import { trustedImageUrl } from './remote-images.ts';
import type { AuthorWork } from './author-works.ts';

export type AuthorWorkCoverTarget = { id: string; isbn13?: string; isbn10?: string };
export type RecoveredAuthorWorkCover = { id: string; cover: string; provider: 'googlebooks' | 'openlibrary' };
export type AuthorWorkCoverRecoveryResult = { covers: RecoveredAuthorWorkCover[]; warnings: string[] };

export function authorWorkCoverTargets(works: readonly AuthorWork[]): AuthorWorkCoverTarget[] {
  return works.filter(work => !work.cover).flatMap(work => {
    const isbn13 = normalizeAuthorWorkIsbn(work.isbn13, 'isbn13');
    const isbn10 = normalizeAuthorWorkIsbn(work.isbn10, 'isbn10');
    return isbn13 || isbn10 ? [{ id: work.id, isbn13, isbn10 }] : [];
  });
}

// Object identity protects every intervening edit, including removal of a manual cover.
export function mergeRecoveredAuthorWorkCovers(
  current: AuthorWork[], imported: readonly AuthorWork[], covers: readonly RecoveredAuthorWorkCover[],
): AuthorWork[] {
  const snapshots = new Map(imported.map(work => [work.id, work]));
  const recovered = new Map(covers.map(item => [item.id, item.cover]));
  return current.map(work => {
    const cover = recovered.get(work.id);
    return !work.cover && work === snapshots.get(work.id) && cover && trustedImageUrl(cover)
      ? { ...work, cover } : work;
  });
}

export function parseAuthorWorkCoverRequest(value: unknown): { authorName: string; works: AuthorWorkCoverTarget[] } | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).some(key => !['authorName', 'works'].includes(key))
    || typeof raw.authorName !== 'string' || !raw.authorName.trim() || raw.authorName.length > 240
    || !Array.isArray(raw.works) || raw.works.length > 12) return null;
  const works: AuthorWorkCoverTarget[] = [];
  const seen = new Set<string>();
  for (const item of raw.works) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const work = item as Record<string, unknown>;
    if (Object.keys(work).some(key => !['id', 'isbn13', 'isbn10'].includes(key))
      || typeof work.id !== 'string' || !work.id.trim() || work.id.length > 160 || seen.has(work.id.trim())) return null;
    const isbn13 = normalizeAuthorWorkIsbn(work.isbn13, 'isbn13');
    const isbn10 = normalizeAuthorWorkIsbn(work.isbn10, 'isbn10');
    if ((!isbn13 && !isbn10) || (work.isbn13 !== undefined && !isbn13) || (work.isbn10 !== undefined && !isbn10)) return null;
    seen.add(work.id.trim());
    works.push({ id: work.id.trim(), isbn13, isbn10 });
  }
  return { authorName: raw.authorName.trim(), works };
}
