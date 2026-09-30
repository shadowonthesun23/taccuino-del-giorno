import { normalizeBibliographicText } from './author-works-bibliography.ts';
import { normalizeAuthorWorkIsbn } from './author-work-isbn.ts';
import { sanitizeAuthorWork, sanitizeAuthorWorkResources, type AuthorWork } from './author-works.ts';

export function canCompleteAuthorWork(work: AuthorWork) {
  return work.source === 'manual' && Boolean(normalizeAuthorWorkIsbn(work.isbn13, 'isbn13')
    || normalizeAuthorWorkIsbn(work.isbn10, 'isbn10') || normalizeBibliographicText(work.title).length >= 2);
}

export function mergeAuthorWorkCatalogCompletion(work: AuthorWork, additions: Partial<AuthorWork>): AuthorWork {
  const next = { ...work };
  for (const key of ['title', 'originalTitle', 'year', 'type', 'cover', 'sourceDescription', 'googleBooksId', 'openLibraryWorkId', 'isbn10', 'isbn13'] as const) {
    if (!next[key]?.trim() && additions[key]?.trim()) next[key] = additions[key];
  }
  next.resources = sanitizeAuthorWorkResources([...(work.resources ?? []), ...(additions.resources ?? [])]);
  next.source = 'manual';
  return sanitizeAuthorWork(next, true) ?? work;
}
