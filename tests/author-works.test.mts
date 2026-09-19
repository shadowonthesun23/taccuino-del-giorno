import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PAVESE_WORKS_COLLECTION,
  getAuthorWorksCollection,
} from '../lib/author-works.ts';
import {
  bibliographicAuthorsMatch,
  deduplicateBibliographicWorks,
  isLikelyPrimaryWork,
  selectBestBibliographicMatch,
  type BibliographicWorkCandidate,
} from '../lib/author-works-bibliography.ts';

test('resolves author works only for an explicitly curated author', () => {
  assert.equal(getAuthorWorksCollection('Cesare Pavese'), PAVESE_WORKS_COLLECTION);
  assert.equal(getAuthorWorksCollection('  CÉSARE   PAVESE '), PAVESE_WORKS_COLLECTION);
  assert.equal(getAuthorWorksCollection('Italo Calvino'), undefined);
});

test('Pavese collection keeps six original work years and real cover fallbacks', () => {
  assert.deepEqual(
    PAVESE_WORKS_COLLECTION.works.map((work) => [work.title, work.year]),
    [
      ['Dialoghi con Leucò', '1947'],
      ['Il mestiere di vivere', '1952'],
      ['La luna e i falò', '1950'],
      ['La casa in collina', '1948'],
      ['Paesi tuoi', '1941'],
      ['Verrà la morte e avrà i tuoi occhi', '1951'],
    ],
  );
  assert.equal(PAVESE_WORKS_COLLECTION.works.filter((work) => work.cover).length, 4);
  assert.ok(PAVESE_WORKS_COLLECTION.works.every((work) => work.openLibraryWorkId));
});

test('author matching accepts catalogue surname-first form but rejects other authors', () => {
  assert.equal(bibliographicAuthorsMatch('Cesare Pavese', 'Pavese, Cesare.'), true);
  assert.equal(bibliographicAuthorsMatch('Cesare Pavese', 'Natalia Ginzburg'), false);
});

test('safe matching rejects guides and selects the primary work by title and author', () => {
  const candidates: BibliographicWorkCandidate[] = [
    {
      id: 'guide',
      title: 'Guida alla lettura di La luna e i falò',
      year: '2021',
      authorNames: ['Mario Rossi'],
      source: 'googlebooks',
    },
    {
      id: 'work',
      title: 'La luna e i falò',
      year: '1950',
      authorNames: ['Pavese, Cesare.'],
      source: 'openlibrary',
    },
  ];

  assert.equal(isLikelyPrimaryWork(candidates[0].title), false);
  assert.equal(selectBestBibliographicMatch('La luna e i falò', 'Cesare Pavese', candidates)?.id, 'work');
});

test('deduplication prefers the earliest work record over a covered modern reprint', () => {
  const candidates: BibliographicWorkCandidate[] = [
    {
      id: 'reprint',
      title: 'La casa in collina',
      year: '1990',
      cover: 'https://example.test/cover.jpg',
      authorNames: ['Cesare Pavese'],
      source: 'openlibrary',
    },
    {
      id: 'original',
      title: 'La casa in collina',
      year: '1948',
      authorNames: ['Cesare Pavese'],
      source: 'openlibrary',
    },
  ];

  const [work] = deduplicateBibliographicWorks(candidates);
  assert.equal(work.id, 'original');
  assert.equal(work.year, '1948');
  assert.equal(work.cover, 'https://example.test/cover.jpg');
});
