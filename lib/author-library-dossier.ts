import { AUTHOR_WORKS_MAX_WORKS, sanitizeAuthorWorksCollection, type AuthorWorksCollection } from './author-works.ts';
import { normalizeAuthorWorkIsbn } from './author-work-isbn.ts';

export type AuthorLibraryDossier = AuthorWorksCollection & { schemaVersion: 1; type: 'author-library' };

export function parseAuthorLibraryDossier(value: unknown, expectedAuthorName: string): AuthorWorksCollection {
  let raw: unknown = value;
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch { throw new Error('File JSON non valido.'); }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Biblioteca JSON non valida.');
  const dossier = raw as Record<string, unknown>;
  if (dossier.schemaVersion !== 1 || dossier.type !== 'author-library') throw new Error('Formato biblioteca non supportato.');
  if (!expectedAuthorName.trim()) throw new Error('Autore non valido.');
  if (!Array.isArray(dossier.works) || !dossier.works.length || dossier.works.length > AUTHOR_WORKS_MAX_WORKS) {
    throw new Error('La biblioteca deve contenere da 1 a 12 opere.');
  }
  for (const rawWork of dossier.works) {
    if (!rawWork || typeof rawWork !== 'object' || Array.isArray(rawWork)) throw new Error('Opera non valida.');
    const work = rawWork as Record<string, unknown>;
    for (const kind of ['isbn10', 'isbn13'] as const) {
      if (work[kind] !== undefined && work[kind] !== '' && !normalizeAuthorWorkIsbn(work[kind], kind)) {
        throw new Error('ISBN-10 o ISBN-13 non valido.');
      }
    }
  }
  const collection = sanitizeAuthorWorksCollection(dossier, expectedAuthorName);
  if (!collection) throw new Error('Biblioteca non valida o autore diverso da quello corrente.');
  if (collection.works.length !== dossier.works.length) throw new Error('Controlla titoli e identificativi delle opere.');
  return collection;
}

export function exportAuthorLibraryDossier(value: unknown, expectedAuthorName: string): string {
  const collection = sanitizeAuthorWorksCollection(value, expectedAuthorName);
  if (!collection) throw new Error('Nessuna biblioteca valida da esportare.');
  const dossier: AuthorLibraryDossier = { schemaVersion: 1, type: 'author-library', ...collection };
  return JSON.stringify(dossier, null, 2);
}
