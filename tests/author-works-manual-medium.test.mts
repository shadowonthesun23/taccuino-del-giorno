import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  AUTHOR_WORKS_MAX_WORKS,
  createManualAuthorWork,
  mergeLocalizedAuthorWorkSuggestions,
  sanitizeAuthorWorksCollection,
} from '../lib/author-works.ts';
import { hasInvalidAuthorWorkIsbn, normalizeAuthorWorkIsbn } from '../lib/author-work-isbn.ts';

const require = createRequire(import.meta.url);
const { registerHooks } = require('node:module') as {
  registerHooks: (hooks: { resolve: (
    specifier: string, context: unknown,
    nextResolve: (specifier: string, context: unknown) => unknown,
  ) => unknown }) => void;
};
const root = new URL('..', import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'server-only') return { url: 'data:text/javascript,export default {}', shortCircuit: true };
    if (specifier.startsWith('@/')) return nextResolve(new URL(`${specifier.slice(2)}.ts`, root).href, context);
    return nextResolve(specifier, context);
  },
});
const { discoverItalianEditionCandidates, hasDirectOriginalTitleEvidence, hasPlausibleMediumTitleRelation } = await import('../lib/server/author-work-medium.ts');

test('manual title-only works get unique IDs and survive save, reload and refresh unchanged', () => {
  const first = { ...createManualAuthorWork(), title: 'Opera senza catalogo' };
  const second = { ...createManualAuthorWork(), title: 'Opera senza catalogo' };
  assert.notEqual(first.id, second.id);
  assert.match(first.id, /^manual-[0-9a-f-]{36}$/u);
  assert.equal(first.source, 'manual');
  const cover = 'data:image/jpeg;base64,' + 'a'.repeat(64);
  const saved = sanitizeAuthorWorksCollection({ authorName: 'Autore', works: [{ ...first, cover }, second] }, 'Autore');
  assert.ok(saved);
  const reloaded = sanitizeAuthorWorksCollection(JSON.parse(JSON.stringify(saved)), 'Autore');
  assert.deepEqual(reloaded, saved);
  const refreshed = mergeLocalizedAuthorWorkSuggestions(reloaded!.works, [{ title: 'Altro', originalTitle: first.title, localizedTitle: 'Altro' }]);
  assert.deepEqual(refreshed, reloaded!.works);
  assert.equal(refreshed[0].cover, cover);
  const edited = [{ ...refreshed[0], note: 'Nota editoriale' }, refreshed[1]];
  assert.equal(sanitizeAuthorWorksCollection({ authorName: 'Autore', works: edited })?.works[0].note, 'Nota editoriale');
  const reordered = [edited[1], edited[0]];
  assert.equal(sanitizeAuthorWorksCollection({ authorName: 'Autore', works: reordered })?.featuredWorkId, second.id);
  assert.equal(sanitizeAuthorWorksCollection({ authorName: 'Autore', works: reordered.slice(1) })?.works.length, 1);
});

test('manual collection remains capped at 12 and ISBNs normalize only with valid checksums', () => {
  const works = Array.from({ length: AUTHOR_WORKS_MAX_WORKS + 1 }, (_, index) => ({
    ...createManualAuthorWork(), title: `Opera ${index + 1}`,
  }));
  assert.equal(sanitizeAuthorWorksCollection({ authorName: 'Autore', works })?.works.length, 12);
  assert.equal(normalizeAuthorWorkIsbn('978-88 317 1499-0', 'isbn13'), '9788831714990');
  assert.equal(normalizeAuthorWorkIsbn('0-306-40615-2', 'isbn10'), '0306406152');
  assert.equal(normalizeAuthorWorkIsbn('9788831714991', 'isbn13'), undefined);
  assert.equal(normalizeAuthorWorkIsbn('030640615X', 'isbn10'), undefined);
  assert.equal(hasInvalidAuthorWorkIsbn([{ isbn13: '9788831714991' }]), true);
  assert.equal(hasInvalidAuthorWorkIsbn([{ isbn13: '' }]), false);
  const collection = sanitizeAuthorWorksCollection({ authorName: 'Autore', works: [{
    ...works[0], isbn13: '978-88 317 1499-0', isbn10: 'invalid',
  }] });
  assert.equal(collection?.works[0].isbn13, '9788831714990');
  assert.equal(collection?.works[0].isbn10, undefined);
});

test('MEDIUM is returned only after an exact ISBN lookup confirms the same Italian volume and author', async () => {
  const originalFetch = globalThis.fetch;
  const volume = { id: 'book-123456', volumeInfo: {
    title: 'La marcia di Radetzky', authors: ['Joseph Roth'], language: 'it',
    publisher: 'Adelphi', publishedDate: '2018-04-01',
    industryIdentifiers: [{ type: 'ISBN_13', identifier: '9788845970139' }],
  } };
  const queries: string[] = [];
  globalThis.fetch = (async (input) => {
    const query = new URL(String(input)).searchParams.get('q') ?? '';
    queries.push(query);
    if (query.startsWith('isbn:')) return Response.json({ items: [volume] });
    if (query.startsWith('intitle:')) return Response.json({ items: [] });
    return Response.json({ items: [volume] });
  }) as typeof fetch;
  try {
    const found = await discoverItalianEditionCandidates([{
      id: 'roth-work', title: 'Radetzkymarsch', originalTitle: 'Radetzkymarsch',
      openLibraryWorkId: 'OL123W', authorNames: ['Joseph Roth'], source: 'openlibrary',
    }], 'Joseph Roth', 'test-key');
    assert.equal(found.length, 1);
    assert.equal(found[0].confidence, 'medium');
    assert.equal(found[0].workId, 'roth-work');
    assert.equal(found[0].isbn13, '9788845970139');
    assert.equal(found[0].publisher, 'Adelphi');
    assert.ok(queries.some((query) => query === 'isbn:9788845970139'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('MEDIUM never reaches the cache without the Editor confirmation action', () => {
  const search = readFileSync(new URL('../app/api/editor/author-works/search/route.ts', import.meta.url), 'utf8');
  const confirmation = readFileSync(new URL('../app/api/editor/author-works/confirm-localization/route.ts', import.meta.url), 'utf8');
  const editor = readFileSync(new URL('../app/editor/components/AuthorWorksEditor.tsx', import.meta.url), 'utf8');
  const finder = readFileSync(new URL('../lib/server/author-work-medium.ts', import.meta.url), 'utf8');
  assert.match(search, /mediumSuggestions: result\.mediumSuggestions/u);
  assert.doesNotMatch(finder, /saveOrGetAuthorWorkLocalization|author_work_localizations/u);
  assert.match(confirmation, /getEditorAuthorization/u);
  assert.match(confirmation, /verifyMediumItalianEdition/u);
  assert.match(confirmation, /confidence: 'editor_verified'/u);
  assert.match(editor, /window\.confirm\(/u);
  assert.match(editor, /work\.id === suggestion\.workId/u);
  assert.match(editor, /setIgnoredMedium/u);
});

test('title relation filter keeps Roth cognates and rejects a same-author different work', () => {
  assert.equal(hasPlausibleMediumTitleRelation('Hiob', 'Giobbe'), true);
  assert.equal(hasPlausibleMediumTitleRelation('Radetzkymarsch', 'La Marcia di Radetzky'), true);
  assert.equal(hasPlausibleMediumTitleRelation('Die Legende vom heiligen Trinker', 'La leggenda del santo bevitore'), true);
  assert.equal(hasPlausibleMediumTitleRelation('Tarabas', 'Ombre folli'), false);
  assert.equal(hasDirectOriginalTitleEvidence({ originalTitle: 'Hotel Savoy', title: 'Hotel Savoy. Testo originale a fronte' }), true);
  assert.equal(hasDirectOriginalTitleEvidence({ originalTitle: 'Hiob', title: 'Giobbe' }), false);
});
