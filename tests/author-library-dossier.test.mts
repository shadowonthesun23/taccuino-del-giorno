import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { parseAuthorLibraryDossier, exportAuthorLibraryDossier } from '../lib/author-library-dossier.ts';
import { sanitizeAuthorWorksCollection } from '../lib/author-works.ts';

const dossier = {
  schemaVersion: 1, type: 'author-library', authorName: 'Denis Diderot',
  subtitle: 'Una biblioteca curata', quote: 'Citazione', featuredWorkId: 'second',
  works: [
    { id: 'first', title: 'Jacques il fatalista', originalTitle: 'Jacques le fataliste', localizedTitle: 'Jacques il fatalista',
      year: '1765–1784', type: 'romanzo', description: 'Descrizione', note: 'Nota', isbn10: '0142437301', isbn13: '9780142437308',
      cover: 'https://covers.openlibrary.org/b/id/123-L.jpg', resources: [{ kind: 'library', provider: 'sbn', url: 'https://opac.sbn.it/search', label: 'Cerca nel catalogo SBN' }] },
    { id: 'second', title: 'Il nipote di Rameau', cover: 'data:image/jpeg;base64,YQ==' },
  ],
};
test('export/import retains sanitized collection, metadata, covers, resources and featured work', () => {
  const collection = sanitizeAuthorWorksCollection(dossier)!;
  const serialized = exportAuthorLibraryDossier(collection, dossier.authorName);
  assert.deepEqual(parseAuthorLibraryDossier(serialized, 'Dénis Diderot'), collection);
  const exported = JSON.parse(serialized);
  assert.equal(exported.schemaVersion, 1);
  assert.equal(exported.type, 'author-library');
  assert.equal(exported.featuredWorkId, 'second');
});
test('different author, schema, type and invalid JSON are rejected', () => {
  assert.throws(() => parseAuthorLibraryDossier(dossier, 'Voltaire'));
  assert.throws(() => parseAuthorLibraryDossier({ ...dossier, schemaVersion: 2 }, dossier.authorName));
  assert.throws(() => parseAuthorLibraryDossier({ ...dossier, type: 'daily-dossier' }, dossier.authorName));
  assert.throws(() => parseAuthorLibraryDossier('{', dossier.authorName));
});
test('invalid ISBN values and types are rejected before sanitization', () => {
  for (const isbn of ['123', '9780142437309', 9780142437308, null]) {
    assert.throws(() => parseAuthorLibraryDossier({ ...dossier, works: [{ ...dossier.works[0], isbn13: isbn }] }, dossier.authorName));
  }
  assert.throws(() => parseAuthorLibraryDossier({ ...dossier, works: [{ ...dossier.works[0], isbn10: '0142437300' }] }, dossier.authorName));
});
test('accepts twelve works, rejects overflow, invalid and duplicate entries', () => {
  const works = Array.from({ length: 12 }, (_, id) => ({ id: String(id), title: 'Titolo' }));
  assert.equal(parseAuthorLibraryDossier({ ...dossier, works }, dossier.authorName).works.length, 12);
  assert.throws(() => parseAuthorLibraryDossier({ ...dossier, works: [...works, { id: '13', title: 'Titolo' }] }, dossier.authorName));
  assert.throws(() => parseAuthorLibraryDossier({ ...dossier, works: [works[0], works[0]] }, dossier.authorName));
  assert.throws(() => parseAuthorLibraryDossier({ ...dossier, works: [{ id: 'empty' }] }, dossier.authorName));
});
test('unknown fields are removed and missing data is not invented', () => {
  const parsed = parseAuthorLibraryDossier({ ...dossier, secret: true, works: [{ id: 'a', title: 'Titolo', secret: true, cover: 'http://evil.test/a' }] }, dossier.authorName);
  assert.ok(!('secret' in parsed));
  assert.ok(!('secret' in parsed.works[0]));
  assert.equal(parsed.works[0].cover, undefined);
  assert.equal(parsed.works[0].year, undefined);
  const exported = JSON.parse(exportAuthorLibraryDossier({ ...parsed, secret: true }, dossier.authorName));
  assert.ok(!('secret' in exported));
});
test('invalid featured work falls back to first imported work', () => {
  assert.equal(parseAuthorLibraryDossier({ ...dossier, featuredWorkId: 'absent' }, dossier.authorName).featuredWorkId, 'first');
});
test('editor imports locally, exposes one compact disclosure and keeps existing actions', () => {
  const editor = readFileSync(new URL('../app/editor/components/AuthorWorksEditor.tsx', import.meta.url), 'utf8');
  const importHandler = editor.slice(editor.indexOf('async function importLibrary('), editor.indexOf('function exportLibrary('));
  assert.match(importHandler, /setDraftWorks\(imported.works\)/);
  assert.match(importHandler, /setEditorOpen\(true\)/);
  assert.match(importHandler, /window.confirm/);
  assert.match(importHandler, /authorWorkCoverTargets\(imported.works\)/);
  assert.equal((importHandler.match(/fetch\('/g) ?? []).length, 1);
  assert.match(importHandler, /\/api\/editor\/author-works\/covers/);
  assert.doesNotMatch(importHandler, /PUT|saveCollection\(|requestWorkAccess|requestSuggestions/);
  assert.equal((editor.match(/<summary>JSON biblioteca<\/summary>/g) ?? []).length, 1);
  assert.match(editor, /<details className=\{styles.libraryJson\}>/);
  assert.match(editor, /type="file" hidden accept=".json,application\/json"/);
  assert.doesNotMatch(editor, /Incolla JSON/);
  for (const label of ['Completa dai cataloghi', 'Cerca opere', 'Cerca accessi', 'Prepara descrizioni', 'Salva raccolta']) assert.ok(editor.includes(label));
  const save = editor.slice(editor.indexOf('async function saveCollection()'), editor.indexOf('async function removeCollection()'));
  assert.match(save, /method: 'PUT'/);
  assert.match(save, /currentLibrary\(\)/);
});
