import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  AUTHOR_WORK_RESOURCES_MAX,
  mergeLocalizedAuthorWorkSuggestions,
  sanitizeAuthorWorksCollection,
} from '../lib/author-works.ts';
import {
  bibliographicAuthorsMatch,
  canonicalizeBibliographicTitle,
  deduplicateBibliographicWorks,
  hasItalianEdition,
  isLikelyPrimaryWork,
  isPlausiblePublicationYear,
  normalizeOpenLibraryWork,
  removeRedundantOmnibusWorks,
  selectBestBibliographicMatch,
  type BibliographicWorkCandidate,
  type OpenLibraryWorkEvidence,
} from '../lib/author-works-bibliography.ts';

const migration = readFileSync(
  new URL('../supabase/migrations/20260919145756_add_author_works_collections.sql', import.meta.url),
  'utf8',
);
const paveseSeedMatch = migration.match(/\$collection\$\s*([\s\S]*?)\s*\$collection\$/);
const paveseSeed = paveseSeedMatch ? JSON.parse(paveseSeedMatch[1]) : null;
const goldingFixture = JSON.parse(readFileSync(
  new URL('./fixtures/openlibrary-william-golding.json', import.meta.url),
  'utf8',
)) as {
  author: { name: string; birthDate: string };
  docs: OpenLibraryWorkEvidence[];
};

test('accepts a collection only for its explicitly linked author', () => {
  assert.ok(sanitizeAuthorWorksCollection(paveseSeed, '  CÉSARE   PAVESE '));
  assert.equal(sanitizeAuthorWorksCollection(paveseSeed, 'Italo Calvino'), null);
});

test('persisted Pavese seed keeps six original work years and real cover fallbacks', () => {
  const collection = sanitizeAuthorWorksCollection(paveseSeed, 'Cesare Pavese');
  assert.ok(collection);
  assert.deepEqual(
    collection.works.map((work) => [work.title, work.year]),
    [
      ['Dialoghi con Leucò', '1947'],
      ['Il mestiere di vivere', '1952'],
      ['La luna e i falò', '1950'],
      ['La casa in collina', '1948'],
      ['Paesi tuoi', '1941'],
      ['Verrà la morte e avrà i tuoi occhi', '1951'],
    ],
  );
  assert.equal(collection.works.filter((work) => work.cover).length, 4);
  assert.ok(collection.works.every((work) => work.openLibraryWorkId));
  assert.ok(collection.works.every((work) => work.resources === undefined));
});

test('valid reading resources survive collection sanitization', () => {
  const collection = sanitizeAuthorWorksCollection({
    authorName: 'Test Author',
    works: [{
      id: 'work', title: 'Work', resources: [
        { kind: 'read', provider: 'wikisource', url: 'https://it.wikisource.org/wiki/Opera', label: 'Testo integrale', verifiedAt: '2026-09-28' },
        { kind: 'audio', provider: 'librivox', url: 'https://librivox.org/work' },
      ],
    }],
  });
  assert.ok(collection);
  assert.deepEqual(collection.works[0].resources, [
    { kind: 'read', provider: 'wikisource', url: 'https://it.wikisource.org/wiki/Opera', label: 'Testo integrale', verifiedAt: '2026-09-28' },
    { kind: 'audio', provider: 'librivox', url: 'https://librivox.org/work', label: undefined, verifiedAt: undefined },
  ]);
});

test('invalid resources are discarded without rejecting their work', () => {
  const collection = sanitizeAuthorWorksCollection({
    authorName: 'Test Author',
    works: [{ id: 'work', title: 'Work', resources: [
      { kind: 'read', provider: 'wikisource', url: 'http://example.org/work' },
      { kind: 'purchase', provider: 'wikisource', url: 'https://example.org/work' },
      { kind: 'read', provider: 'unknown', url: 'https://example.org/work' },
    ] }],
  });
  assert.ok(collection);
  assert.equal(collection.works[0].resources, undefined);
});

test('resources are deduplicated by provider, kind and URL and capped at eight', () => {
  const resources = Array.from({ length: AUTHOR_WORK_RESOURCES_MAX + 3 }, (_, index) => ({
    kind: 'preview', provider: 'googlebooks', url: `https://books.google.com/${index}`,
  }));
  resources.splice(1, 0, { ...resources[0] });
  const collection = sanitizeAuthorWorksCollection({
    authorName: 'Test Author', works: [{ id: 'work', title: 'Work', resources }],
  });
  assert.ok(collection);
  assert.equal(collection.works[0].resources?.length, AUTHOR_WORK_RESOURCES_MAX);
  assert.equal(collection.works[0].resources?.[1].url, 'https://books.google.com/1');
});

test('sanitizer preserves provenance but rejects unsafe cover URLs', () => {
  const collection = sanitizeAuthorWorksCollection({
    authorName: 'Test Author',
    works: [{
      id: 'work',
      title: 'Work',
      originalTitle: 'Original Work',
      localizedTitle: 'Opera',
      cover: 'http://example.com/unsafe.jpg',
      source: 'openlibrary',
      openLibraryWorkId: 'OL1W',
    }],
  }, 'Test Author');
  assert.ok(collection);
  assert.equal(collection.works[0].cover, undefined);
  assert.equal(collection.works[0].openLibraryWorkId, 'OL1W');
  assert.equal(collection.works[0].originalTitle, 'Original Work');
  assert.equal(collection.works[0].localizedTitle, 'Opera');
  assert.equal(collection.works[0].source, 'openlibrary');
});

test('Editor refresh replaces stale canonical draft titles with verified localizations', () => {
  const draftWorks = [
    {
      id: 'north-south', title: 'North and South', originalTitle: 'North and South',
      openLibraryWorkId: 'OL41059468W', source: 'openlibrary' as const, description: 'Curated description',
    },
    {
      id: 'cousin-phillis', title: 'Cousin Phillis', originalTitle: 'Cousin Phillis',
      openLibraryWorkId: 'OL1103198W', source: 'openlibrary' as const,
    },
    {
      id: 'cranford', title: 'Cranford', originalTitle: 'Cranford',
      openLibraryWorkId: 'OL1103093W', source: 'openlibrary' as const,
    },
  ];
  const serverSuggestions = [
    {
      title: 'Nord e Sud', originalTitle: 'North and South', localizedTitle: 'Nord e Sud',
      openLibraryWorkId: 'OL41059468W',
    },
    {
      title: 'La cugina Phillis', originalTitle: 'Cousin Phillis', localizedTitle: 'La cugina Phillis',
      openLibraryWorkId: 'OL1103198W',
    },
    { title: 'Cranford', originalTitle: 'Cranford', openLibraryWorkId: 'OL1103093W' },
  ];

  const refreshed = mergeLocalizedAuthorWorkSuggestions(draftWorks, serverSuggestions);
  const collection = sanitizeAuthorWorksCollection({ authorName: 'Elizabeth Gaskell', works: refreshed });
  assert.ok(collection);
  assert.deepEqual(collection.works.map(({ title, originalTitle, localizedTitle }) => (
    { title, originalTitle, localizedTitle }
  )), [
    { title: 'Nord e Sud', originalTitle: 'North and South', localizedTitle: 'Nord e Sud' },
    { title: 'La cugina Phillis', originalTitle: 'Cousin Phillis', localizedTitle: 'La cugina Phillis' },
    { title: 'Cranford', originalTitle: 'Cranford', localizedTitle: undefined },
  ]);
  assert.equal(collection.works[0].description, 'Curated description');
});

test('collection sanitizer preserves the server title instead of substituting the original title', () => {
  const collection = sanitizeAuthorWorksCollection({
    authorName: 'Elizabeth Gaskell',
    works: [{
      id: 'north-south', title: 'Nord e Sud', originalTitle: 'North and South',
      localizedTitle: 'Nord e Sud', openLibraryWorkId: 'OL41059468W',
    }],
  }, 'Elizabeth Gaskell');
  assert.equal(collection?.works[0].title, 'Nord e Sud');
  assert.equal(collection?.works[0].originalTitle, 'North and South');
  assert.equal(collection?.works[0].localizedTitle, 'Nord e Sud');
});

test('Open Library Italian edition leads while foreign-only works remain fallback', () => {
  const italian = normalizeOpenLibraryWork({
    key: '/works/OLITW', title: 'The Example', author_name: ['Autore'],
    editions: { docs: [{ title: 'L’esempio', language: ['ita'], cover_i: 91, isbn: ['9780000000001'] }] },
  });
  const foreign = normalizeOpenLibraryWork({ key: '/works/OLENW', title: 'Other Example', author_name: ['Autore'] });
  assert.ok(italian && foreign);
  assert.equal(italian.title, 'L’esempio');
  assert.equal(italian.cover, 'https://covers.openlibrary.org/b/id/91-L.jpg?default=false');
  assert.equal(italian.isbn13, '9780000000001');
  assert.equal(hasItalianEdition(italian), true);
  assert.equal(hasItalianEdition(foreign), false);
  assert.deepEqual([foreign, italian].sort((left, right) => Number(hasItalianEdition(right)) - Number(hasItalianEdition(left))), [italian, foreign]);
});

test('Google Books is restricted to Italian and merged Italian metadata wins', () => {
  const server = readFileSync(new URL('../lib/server/author-works-bibliography.ts', import.meta.url), 'utf8');
  assert.match(server, /set\('langRestrict', 'it'\)/u);
  assert.match(server, /set\('q', `inauthor:/u);
  const merged = deduplicateBibliographicWorks([
    { id: 'work-a', title: 'The Work', originalTitle: 'The Work', cover: 'https://example.com/en.jpg', isbn13: '9780000000002', authorNames: ['Autore'], source: 'openlibrary' },
    { id: 'work-b', title: 'L’opera', originalTitle: 'The Work', localizedTitle: 'L’opera', cover: 'https://example.com/it.jpg', isbn13: '9780000000001', authorNames: ['Autore'], source: 'googlebooks' },
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].title, 'L’opera');
  assert.equal(merged[0].cover, 'https://example.com/it.jpg');
  assert.equal(merged[0].isbn13, '9780000000001');
});

test('sanitizer preserves a curated manual cover data URL', () => {
  const cover = 'data:image/jpeg;base64,' + 'a'.repeat(64);
  const collection = sanitizeAuthorWorksCollection({
    authorName: 'Test Author',
    works: [{ id: 'work', title: 'Work', cover, source: 'manual' }],
  }, 'Test Author');
  assert.ok(collection);
  assert.equal(collection.works[0].cover, cover);
  assert.equal(collection.works[0].source, 'manual');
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

test('deduplication collapses translated catalogue entries for the same Open Library work', () => {
  const candidates: BibliographicWorkCandidate[] = [
    {
      id: 'original',
      title: 'Lord of the Flies',
      year: '1954',
      openLibraryWorkId: 'OL455327W',
      authorNames: ['William Golding'],
      source: 'openlibrary',
    },
    {
      id: 'translation',
      title: 'Il signore delle mosche',
      year: '2024',
      cover: 'https://example.test/cover.jpg',
      openLibraryWorkId: 'OL455327W',
      authorNames: ['William Golding'],
      source: 'openlibrary',
    },
  ];

  const works = deduplicateBibliographicWorks(candidates);
  assert.equal(works.length, 1);
  assert.equal(works[0].title, 'Lord of the Flies');
  assert.equal(works[0].year, '1954');
  assert.equal(works[0].cover, 'https://example.test/cover.jpg');
});

test('rejects catalogue years that predate an author while keeping credible first publication years', () => {
  assert.equal(isPlausiblePublicationYear('1874', '19 September 1911'), false);
  assert.equal(isPlausiblePublicationYear('1954', '19 September 1911'), true);
  assert.equal(isPlausiblePublicationYear(undefined, '19 September 1911'), true);
});

test('normalizes William Golding records into canonical works and original publication years', () => {
  const candidates = goldingFixture.docs
    .map((document) => normalizeOpenLibraryWork(document, goldingFixture.author.birthDate))
    .filter((work): work is BibliographicWorkCandidate => Boolean(work));
  const works = deduplicateBibliographicWorks(candidates);
  const yearsByOriginalTitle = new Map(works.map((work) => [work.originalTitle, work.year]));

  assert.equal(yearsByOriginalTitle.get('Lord of the Flies'), '1954');
  assert.equal(yearsByOriginalTitle.get('The Inheritors'), '1955');
  assert.equal(yearsByOriginalTitle.get('Pincher Martin'), '1956');
  assert.equal(yearsByOriginalTitle.get('Free Fall'), '1959');
  assert.equal(yearsByOriginalTitle.get('The Spire'), '1964');
  assert.equal(yearsByOriginalTitle.get('The Pyramid'), '1967');
  assert.equal(yearsByOriginalTitle.get('Rites of Passage'), '1980');
});

test('collapses Golding translations and keeps only a verified Italian public title', () => {
  const candidates = goldingFixture.docs
    .map((document) => normalizeOpenLibraryWork(document, goldingFixture.author.birthDate))
    .filter((work): work is BibliographicWorkCandidate => Boolean(work));
  const works = deduplicateBibliographicWorks(candidates);
  const lordOfTheFlies = works.find((work) => work.originalTitle === 'Lord of the Flies');

  assert.ok(lordOfTheFlies);
  assert.equal(lordOfTheFlies.title, 'Il signore delle mosche');
  assert.equal(lordOfTheFlies.localizedTitle, 'Il signore delle mosche');
  assert.equal(works.some((work) => work.originalTitle === 'Sa Majesté-des-Mouches'), false);
  assert.equal(works.filter((work) => (
    work.title.toLocaleLowerCase('it').includes('signore')
    || work.title.toLocaleLowerCase('fr').includes('majesté')
  )).length, 1);
});

test('canonicalizes safe catalogue title patterns without broad translation rewrites', () => {
  assert.equal(canonicalizeBibliographicTitle('Scorpion God, the'), 'The Scorpion God');
  assert.equal(canonicalizeBibliographicTitle('Double Tongue, the'), 'The Double Tongue');
  assert.equal(canonicalizeBibliographicTitle('Rites of passage', ['eng']), 'Rites of Passage');
  assert.equal(canonicalizeBibliographicTitle('Darkness visible', ['eng']), 'Darkness Visible');
  assert.equal(canonicalizeBibliographicTitle('The brass butterfly', ['eng']), 'The Brass Butterfly');
  assert.equal(canonicalizeBibliographicTitle('Il signore delle mosche', ['ita']), 'Il signore delle mosche');
  assert.equal(canonicalizeBibliographicTitle('Sa Majesté-des-Mouches'), 'Sa Majesté-des-Mouches');
});

test('chooses canonical Golding variants and removes a redundant omnibus', () => {
  const candidates = goldingFixture.docs
    .map((document) => normalizeOpenLibraryWork(document, goldingFixture.author.birthDate))
    .filter((work): work is BibliographicWorkCandidate => Boolean(work));
  const works = removeRedundantOmnibusWorks(deduplicateBibliographicWorks(candidates));
  const titles = new Set(works.map((work) => work.originalTitle));
  const titleToYear = new Map(works.map((work) => [work.originalTitle, work.year]));

  assert.equal(titleToYear.get('The Pyramid'), '1967');
  assert.equal(titleToYear.get('The Double Tongue'), '1995');
  assert.equal(titleToYear.get('The Paper Men'), '1984');
  assert.equal(titleToYear.get('The Scorpion God'), '1971');
  assert.equal(titleToYear.get('Rites of Passage'), '1980');
  assert.equal(titleToYear.get('Darkness Visible'), '1979');
  assert.equal(titles.has('The Paper Man'), false);
  assert.equal(titles.has('To the Ends of the Earth'), false);
  assert.equal(titles.has('Close Quarters'), true);
});
