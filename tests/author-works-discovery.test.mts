import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { AUTHOR_WORKS_MAX_WORKS } from '../lib/author-works.ts';
import { rankBibliographicWorks, type BibliographicWorkCandidate } from '../lib/author-works-bibliography.ts';

const require = createRequire(import.meta.url);
const { registerHooks } = require('node:module') as {
  registerHooks: (hooks: { resolve: (
    specifier: string,
    context: unknown,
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
const { suggestAuthorWorks } = await import('../lib/server/author-works-bibliography.ts');

const titles = [
  ['Mary Barton', 1848, 70],
  ['Cranford', 1853, 473],
  ['Ruth', 1853, 16],
  ['North and South', 1855, 97],
  ["Sylvia's Lovers", 1863, 33],
  ['Wives and Daughters', 1866, 100],
  ['Cousin Phillis', 1865, 32],
] as const;
const author = {
  docs: [{ key: 'OL113828A', name: 'Elizabeth Cleghorn Gaskell',
    alternate_names: ['Elizabeth Gaskell'], birth_date: '29 September 1810',
    death_date: '12 November 1865', work_count: 1733 }],
};
const authorWorks = { size: titles.length, entries: titles.map(([title, year], index) => ({
  key: `/works/OL${index + 1}W`, title, first_publish_date: String(year),
  authors: [{ author: { key: '/authors/OL113828A' } }],
})) };
const search = { docs: titles.map(([title, year, editionCount], index) => ({
  key: `/works/OL${index + 1}W`, title, first_publish_year: year,
  edition_count: editionCount, author_name: ['Elizabeth Cleghorn Gaskell'],
  author_key: ['OL113828A'],
})) };

function mockFetch(responses: { google?: 'error' | 'translation'; openLibrary?: 'error' } = {}) {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input) => {
    const url = new URL(String(input));
    if (url.pathname === '/search/authors.json') return Response.json(author);
    if (url.pathname.endsWith('/works.json')) {
      if (responses.openLibrary === 'error') throw new Error('Open Library unavailable');
      return Response.json(authorWorks);
    }
    if (url.pathname === '/search.json') {
      if (responses.openLibrary === 'error') throw new Error('Open Library unavailable');
      return Response.json(search);
    }
    if (url.pathname === '/books/v1/volumes') {
      if (responses.google === 'error') throw new Error('Google Books unavailable');
      return Response.json({ items: responses.google === 'translation' ? [{
        id: 'italian-edition', volumeInfo: { title: 'Nord e Sud', authors: ['Elizabeth Gaskell'],
          language: 'it', industryIdentifiers: [{ type: 'ISBN_13', identifier: '9780000000001' }] },
      }] : [] });
    }
    throw new Error(`Unexpected URL: ${url.pathname}`);
  }) as typeof fetch;
  return () => { globalThis.fetch = original; };
}

test('Gaskell author bibliography survives absent cover, ISBN, resources and Google failure', async () => {
  const restore = mockFetch({ google: 'error' });
  const previousKey = process.env.GOOGLE_BOOKS_API_KEY;
  process.env.GOOGLE_BOOKS_API_KEY = 'test-key';
  try {
    const result = await suggestAuthorWorks('Elizabeth Gaskell');
    assert.equal(result.diagnostics.openLibraryAuthorWorks, 7);
    assert.equal(result.diagnostics.googleBooks, 0);
    assert.equal(result.works.length, 7);
    assert.deepEqual(new Set(result.works.map((work) => work.originalTitle)), new Set(titles.map(([title]) => title)));
    assert.ok(result.works.every((work) => !work.cover && !work.isbn10 && !work.isbn13 && !work.resources));
    assert.ok(result.warnings.some((warning) => warning.includes('Google Books unavailable')));
  } finally {
    restore();
    if (previousKey === undefined) delete process.env.GOOGLE_BOOKS_API_KEY;
    else process.env.GOOGLE_BOOKS_API_KEY = previousKey;
  }
});

test('Google candidates remain when Open Library works fail', async () => {
  const restore = mockFetch({ openLibrary: 'error', google: 'translation' });
  const previousKey = process.env.GOOGLE_BOOKS_API_KEY;
  process.env.GOOGLE_BOOKS_API_KEY = 'test-key';
  try {
    const result = await suggestAuthorWorks('Elizabeth Gaskell');
    assert.equal(result.works.length, 1);
    assert.equal(result.works[0].title, 'Nord e Sud');
    assert.equal(result.works[0].source, 'googlebooks');
  } finally {
    restore();
    if (previousKey === undefined) delete process.env.GOOGLE_BOOKS_API_KEY;
    else process.env.GOOGLE_BOOKS_API_KEY = previousKey;
  }
});

test('Italian edition enriches one English work and limit follows deduplication and ranking', () => {
  const candidates: BibliographicWorkCandidate[] = [
    ...Array.from({ length: 14 }, (_, index) => ({
      id: `work-${index}`, title: index === 0 ? 'North and South' : `Work ${index}`,
      originalTitle: index === 0 ? 'North and South' : `Work ${index}`,
      authorNames: ['Elizabeth Gaskell'], source: 'openlibrary' as const,
      editionCount: index === 0 ? 90 : 2, year: '1855',
      ...(index === 0 ? { isbn13: '9780000000001' } : {}),
    })),
    { id: 'translation', title: 'Nord e Sud', localizedTitle: 'Nord e Sud',
      isbn13: '9780000000001', authorNames: ['Elizabeth Gaskell'], source: 'googlebooks' },
    { id: 'guide', title: 'North and South Study Guide', cover: 'https://example.test/guide.jpg',
      authorNames: ['Elizabeth Gaskell'], source: 'googlebooks', editionCount: 100 },
    { id: 'summary', title: 'Ruth Summary and Critical Essays',
      authorNames: ['Elizabeth Gaskell'], source: 'googlebooks', editionCount: 100 },
  ];
  const ranked = rankBibliographicWorks(candidates);
  assert.equal(ranked.length, AUTHOR_WORKS_MAX_WORKS);
  assert.equal(ranked.filter((work) => work.originalTitle === 'North and South').length, 1);
  assert.equal(ranked[0].title, 'Nord e Sud');
  assert.equal(ranked[0].cover, undefined);
  assert.equal(ranked[0].resources, undefined);
  assert.ok(ranked.every((work) => !/study guide|summary|critical essays/iu.test(work.title)));
});

test('a highly catalogued collaborative anthology ranks below standalone works', () => {
  const candidates: BibliographicWorkCandidate[] = [
    { id: 'haunted', title: 'The Haunted House', originalTitle: 'The Haunted House',
      openLibraryWorkId: 'OL14869112W', authorNames: ['Charles Dickens', 'Elizabeth Cleghorn Gaskell'],
      authorCount: 2, editionCount: 261, year: '1859', cover: 'https://example.test/haunted.jpg',
      source: 'openlibrary' },
    ...Array.from({ length: 12 }, (_, index) => ({
      id: `solo-${index}`, title: `Standalone Work ${index}`, originalTitle: `Standalone Work ${index}`,
      authorNames: ['Elizabeth Cleghorn Gaskell'], authorCount: 1,
      editionCount: 35, year: '1855', source: 'openlibrary' as const,
    })),
  ];
  const ranked = rankBibliographicWorks(candidates, '12 November 1865');
  assert.equal(ranked.length, AUTHOR_WORKS_MAX_WORKS);
  assert.ok(!ranked.some((work) => work.openLibraryWorkId === 'OL14869112W'));
});
