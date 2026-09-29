import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test, { afterEach, beforeEach } from 'node:test';
import { rankBibliographicWorks, type BibliographicWorkCandidate } from '../lib/author-works-bibliography.ts';

const require = createRequire(import.meta.url);
const { registerHooks } = require('node:module') as {
  registerHooks: (hooks: { resolve: (
    specifier: string,
    context: unknown,
    nextResolve: (specifier: string, context: unknown) => unknown,
  ) => unknown }) => void;
};
const rootUrl = new URL('..', import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) return nextResolve(new URL(`${specifier.slice(2)}.ts`, rootUrl).href, context);
    return nextResolve(specifier, context);
  },
});

const {
  clearAuthorWorkLocalizationCache,
  localizeAuthorWorksInItalian,
} = await import('../lib/server/author-work-localization.ts');

const authorId = 'Q229226';
const authorName = 'Elizabeth Cleghorn Gaskell';
const authorEntity = {
  id: authorId,
  labels: { en: { value: 'Elizabeth Gaskell' } },
  aliases: { en: [{ value: 'Elizabeth (Cleghorn) Gaskell' }] },
  claims: { P31: [{ mainsnak: { datavalue: { value: { id: 'Q5' } } } }] },
};

type Fixture = {
  originalTitle: string;
  localizedTitle: string;
  year: string;
  openLibraryWorkId: string;
  workId: string;
  editionId: string;
  googleBooksId: string;
  isbn13: string;
  linked?: boolean;
  editionAuthorId?: string;
  italianSitelink?: string;
  wikidataOpenLibraryWorkId?: string;
  wikidataYear?: string;
  googleBooksTitle?: string;
  omitOriginalTitleStatement?: boolean;
};

const gaskellFixtures: Fixture[] = [
  { originalTitle: 'North and South', localizedTitle: 'Nord e Sud', year: '1854', openLibraryWorkId: 'OL41059468W',
    wikidataOpenLibraryWorkId: 'OL19066208W', wikidataYear: '1855',
    workId: 'Q1853142', editionId: 'Q990001', googleBooksId: 'RoTPDwAAQBAJ', isbn13: '9788869939716' },
  { originalTitle: 'Wives and Daughters', localizedTitle: 'Mogli e figlie. Una storia di tutti i giorni', year: '1866',
    wikidataYear: '1864',
    openLibraryWorkId: 'OL1103200W', workId: 'Q2453239', editionId: 'Q990002', googleBooksId: 'OtWFzwEACAAJ',
    isbn13: '9788892762299', editionAuthorId: 'Q76370741' },
  { originalTitle: 'Cousin Phillis', localizedTitle: 'Mia cugina Phillis', year: '1865', openLibraryWorkId: 'OL1103198W',
    workId: 'Q3821985', editionId: 'Q990003', googleBooksId: 'XuAHPQAACAAJ', isbn13: '9788831762953' },
  { originalTitle: "Sylvia's Lovers", localizedTitle: 'Gli innamorati di Sylvia', year: '1863',
    openLibraryWorkId: 'OL30818121W', wikidataOpenLibraryWorkId: 'OL1103199W', wikidataYear: '1863',
    workId: 'Q14566477', editionId: 'Q990004', googleBooksId: 'qQcSEQAAQBAJ',
    isbn13: '9788892763616' },
  { originalTitle: 'Cranford', localizedTitle: 'Cranford, il paese delle nobili signore. Nuova ediz.', year: '1853',
    openLibraryWorkId: 'OL1103093W', workId: 'Q265100', editionId: 'Q990005', googleBooksId: 'rTI7DwAAQBAJ',
    isbn13: '9788869935060', googleBooksTitle: 'Cranford' },
];

function workCandidate(originalTitle: string, year = '1855', openLibraryWorkId = 'OL19066208W'):
BibliographicWorkCandidate {
  return {
    id: `canonical-${originalTitle.toLocaleLowerCase('en').replace(/[^a-z]+/gu, '-')}`,
    title: originalTitle,
    originalTitle,
    year,
    openLibraryWorkId,
    authorNames: [authorName],
    authorCount: 1,
    source: 'openlibrary',
  };
}

function wdItem(id: string, title: string, year: string, openLibraryWorkId?: string,
  description = 'novel by Elizabeth Gaskell', omitOriginalTitleStatement = false) {
  return {
    id,
    labels: { en: { value: title } },
    descriptions: { en: { value: description } },
    sitelinks: {} as Record<string, { title: string }>,
    claims: {
      P50: [{ mainsnak: { datavalue: { value: { id: authorId } } } }],
      P31: [{ mainsnak: { datavalue: { value: { id: 'Q7725634' } } } }],
      P577: [{ mainsnak: { datavalue: { value: { time: `+${year}-01-01T00:00:00Z` } } } }],
      ...(openLibraryWorkId ? { P648: [{ mainsnak: { datavalue: { value: openLibraryWorkId } } }] } : {}),
      ...(!omitOriginalTitleStatement
        ? { P1476: [{ mainsnak: { datavalue: { value: { text: title, language: 'en' } } } }] }
        : {}),
    },
  };
}

function editionItem(fixture: Fixture) {
  const item: Record<string, unknown> = {
    id: fixture.editionId,
    labels: { it: { value: fixture.localizedTitle } },
    claims: {
      P407: [{ mainsnak: { datavalue: { value: { id: 'Q652' } } } }],
      P1476: [{ mainsnak: { datavalue: { value: { text: fixture.localizedTitle, language: 'it' } } } }],
      P212: [{ mainsnak: { datavalue: { value: fixture.isbn13 } } }],
    },
  };
  if (fixture.linked !== false) {
    (item.claims as Record<string, unknown>).P629 = [{ mainsnak: { datavalue: { value: { id: fixture.workId } } } }];
  } else {
    item.aliases = { en: [{ value: fixture.originalTitle }] };
  }
  if (fixture.editionAuthorId) {
    (item.claims as Record<string, unknown>).P50 = [{ mainsnak: { datavalue: { value: { id: fixture.editionAuthorId } } } }];
  }
  return item;
}

function googleVolume(fixture: Fixture, overrides: Record<string, unknown> = {}) {
  return {
    id: fixture.googleBooksId,
    volumeInfo: {
      title: fixture.googleBooksTitle ?? fixture.localizedTitle,
      authors: ['Elizabeth Gaskell'],
      language: 'it',
      industryIdentifiers: [{ type: 'ISBN_13', identifier: fixture.isbn13 }],
      ...overrides,
    },
  };
}

type MockOptions = {
  fixture?: Fixture;
  fixtures?: Fixture[];
  workItems?: Record<string, Record<string, unknown>>;
  editionItems?: Record<string, Record<string, unknown>>;
  googleResult?: 'match' | 'wrong-title' | 'wrong-author' | 'wrong-language' | 'empty' | 'error';
  googleVolumeOrder?: 'matching-first' | 'other-first';
  googleByIsbn?: boolean;
  failWikidata?: boolean;
  failEntityLookup?: boolean;
  authorEntityHuman?: boolean;
  extraWorkHits?: Array<{ id: string; title: string }>;
  observedWikidataQueries?: string[];
};

function mockProviders(options: MockOptions = {}) {
  const originals = [globalThis.fetch];
  const fixtureList = options.fixtures ?? (options.fixture ? [options.fixture] : []);
  const workEntities = fixtureList.map((fixture) => {
    const work = wdItem(fixture.workId, fixture.originalTitle, fixture.wikidataYear ?? fixture.year,
      fixture.wikidataOpenLibraryWorkId ?? fixture.openLibraryWorkId, undefined, fixture.omitOriginalTitleStatement);
    if (fixture.italianSitelink) work.sitelinks = { itwiki: { title: fixture.italianSitelink } };
    if (fixture.linked !== false) {
      (work.claims as Record<string, unknown>).P747 = [{ mainsnak: { datavalue: { value: { id: fixture.editionId } } } }];
    }
    return [fixture.workId, work] as const;
  });
  const items: Record<string, Record<string, unknown>> = {
    [authorId]: options.authorEntityHuman === false
      ? { ...authorEntity, claims: { P31: [{ mainsnak: { datavalue: { value: { id: 'Q7725634' } } } }] } }
      : authorEntity,
    ...Object.fromEntries(workEntities),
    ...Object.fromEntries(fixtureList.map((fixture) => [fixture.editionId, editionItem(fixture)])),
    ...(options.workItems ?? {}),
    ...(options.editionItems ?? {}),
  };

  globalThis.fetch = (async (input) => {
    const url = new URL(String(input));
    if ((url.origin === 'https://www.wikidata.org' || url.origin === 'https://query.wikidata.org') && options.failWikidata) {
      throw new Error('Wikidata unavailable');
    }
    if (url.origin === 'https://www.wikidata.org' && options.failEntityLookup
      && url.searchParams.get('action') === 'wbgetentities') throw new Error('Wikidata entity lookup unavailable');
    if (url.origin === 'https://openlibrary.org' && url.pathname === '/authors/OL113828A.json') {
      return Response.json({ remote_ids: { wikidata: authorId } });
    }
    if (url.origin === 'https://query.wikidata.org' && url.pathname === '/sparql') {
      options.observedWikidataQueries?.push(url.searchParams.get('query') ?? '');
      const bindings: Array<Record<string, { type: string; value: string }>> = [{
        author: { type: 'uri', value: `http://www.wikidata.org/entity/${authorId}` },
        matchedAuthorName: { type: 'literal', value: authorName },
      }];
      for (const fixture of fixtureList) {
        bindings.push({
          author: { type: 'uri', value: `http://www.wikidata.org/entity/${authorId}` },
          matchedAuthorName: { type: 'literal', value: authorName },
          matchedItem: { type: 'uri', value: `http://www.wikidata.org/entity/${fixture.workId}` },
          matchedTitle: { type: 'literal', value: fixture.originalTitle },
          matchedOpenLibraryWorkId: { type: 'literal', value: fixture.wikidataOpenLibraryWorkId ?? fixture.openLibraryWorkId },
        });
      }
      for (const extra of options.extraWorkHits ?? []) {
        bindings.push({
          author: { type: 'uri', value: `http://www.wikidata.org/entity/${authorId}` },
          matchedAuthorName: { type: 'literal', value: authorName },
          matchedItem: { type: 'uri', value: `http://www.wikidata.org/entity/${extra.id}` },
          matchedTitle: { type: 'literal', value: extra.title },
        });
      }
      return Response.json({ results: { bindings } });
    }
    if (url.origin === 'https://www.wikidata.org' && url.searchParams.get('action') === 'wbgetentities') {
      const ids = (url.searchParams.get('ids') ?? '').split('|');
      return Response.json({ entities: Object.fromEntries(ids.flatMap((id) => items[id] ? [[id, items[id]]] : [])) });
    }
    if (url.origin === 'https://www.googleapis.com' && url.pathname === '/books/v1/volumes') {
      const result = options.googleResult ?? 'match';
      if (result === 'error') throw new Error('Google Books unavailable');
      const query = url.searchParams.get('q') ?? '';
      const byIsbn = query.startsWith('isbn:');
      const fixture = byIsbn
        ? fixtureList.find((candidate) => query === `isbn:${candidate.isbn13}`)
        : fixtureList.find((candidate) => query.includes(`intitle:"${candidate.localizedTitle}"`));
      if (byIsbn !== Boolean(options.googleByIsbn) && options.googleByIsbn) return Response.json({ items: [] });
      if (!fixture || result === 'empty') return Response.json({ items: [] });
      const overrides = result === 'wrong-title' ? { title: 'Another Gaskell book' }
        : result === 'wrong-author' ? { authors: ['Another author'] }
          : result === 'wrong-language' ? { language: 'en' } : {};
      const matchingVolume = googleVolume(fixture, overrides);
      const otherVolume = googleVolume(fixture, {
        ...overrides,
        industryIdentifiers: [{ type: 'ISBN_13', identifier: '9780000000000' }],
      });
      if (options.googleVolumeOrder && !byIsbn) {
        return Response.json({ items: options.googleVolumeOrder === 'matching-first'
          ? [matchingVolume, { ...otherVolume, id: 'A-unmatched-volume' }]
          : [{ ...otherVolume, id: 'A-unmatched-volume' }, matchingVolume] });
      }
      return Response.json({ items: [matchingVolume] });
    }
    throw new Error(`Unexpected URL: ${url.origin}${url.pathname}`);
  }) as typeof fetch;
  return () => { globalThis.fetch = originals[0]; };
}

const originalGoogleKey = process.env.GOOGLE_BOOKS_API_KEY;
beforeEach(() => {
  clearAuthorWorkLocalizationCache();
  process.env.GOOGLE_BOOKS_API_KEY = 'test-google-books-key';
});
afterEach(() => {
  clearAuthorWorkLocalizationCache();
  if (originalGoogleKey === undefined) delete process.env.GOOGLE_BOOKS_API_KEY;
  else process.env.GOOGLE_BOOKS_API_KEY = originalGoogleKey;
});

test('verifies six Gaskell title cases and preserves canonical identity and ranking data', async () => {
  const observedWikidataQueries: string[] = [];
  const restore = mockProviders({ fixtures: gaskellFixtures, observedWikidataQueries });
  const originals = [...gaskellFixtures.map((fixture) => workCandidate(fixture.originalTitle, fixture.year, fixture.openLibraryWorkId)),
    workCandidate('Mary Barton', '1848', 'OL1103204W')];
  try {
    const ranked = rankBibliographicWorks(originals);
    const result = await localizeAuthorWorksInItalian(ranked, authorName);
    const expected = new Map(gaskellFixtures
      .filter((fixture) => fixture.originalTitle !== 'Cranford')
      .map((fixture) => [fixture.originalTitle, fixture.localizedTitle]));
    expected.set('Mary Barton', 'Mary Barton');
    expected.set('Cranford', 'Cranford');
    assert.deepEqual(result.works.map((work) => work.title), ranked.map((work) => expected.get(work.originalTitle!) ?? work.originalTitle));
    assert.deepEqual(result.works.map((work) => work.id), ranked.map((work) => work.id));
    assert.deepEqual(result.works.map((work) => work.openLibraryWorkId), ranked.map((work) => work.openLibraryWorkId));
    assert.deepEqual(result.works.map((work) => work.originalTitle), ranked.map((work) => work.originalTitle));
    assert.deepEqual(result.works.map((work) => work.year), ranked.map((work) => work.year));
    assert.equal(result.evidence.filter((entry) => entry.status === 'localized').length, 4);
    assert.match(observedWikidataQueries[0] ?? '', /IN \("[^"]+", "[^"]+"/u);
    assert.match(observedWikidataQueries[0] ?? '', /\?matchedItem rdfs:label \?matchedTitle/u);
    assert.match(observedWikidataQueries[0] ?? '', /\?matchedItem skos:altLabel \?matchedTitle/u);
    assert.match(observedWikidataQueries[0] ?? '', /\?matchedItem wdt:P648 \?matchedOpenLibraryWorkId/u);
    const wivesEvidence = result.evidence.find((entry) => entry.originalTitle === 'Wives and Daughters');
    assert.equal(wivesEvidence?.googleBooksId, 'OtWFzwEACAAJ');
    assert.equal(wivesEvidence?.isbn13, '9788892762299');
    assert.ok(result.evidence.every((entry) => entry.status === 'localized' || entry.title === entry.originalTitle));
  } finally {
    restore();
  }
});

test('does not accept an unlinked Italian edition alias as the work localization candidate', async () => {
  const fixture = { ...gaskellFixtures[1], linked: false, editionAuthorId: 'Q999999' };
  const restore = mockProviders({ fixture });
  try {
    const result = await localizeAuthorWorksInItalian([workCandidate(fixture.originalTitle, fixture.year, fixture.openLibraryWorkId)], authorName);
    assert.equal(result.works[0].title, fixture.originalTitle);
    assert.equal(result.requests.googleBooks, 0);
    assert.match(result.evidence[0].reason, /non espone un titolo italiano collegato/u);
  } finally {
    restore();
  }
});

test('validates an Open Library author name through Wikidata exact alias match when entity labels differ', async () => {
  const fixture = gaskellFixtures[0];
  const restore = mockProviders({ fixture });
  try {
    const result = await localizeAuthorWorksInItalian(
      [workCandidate(fixture.originalTitle, fixture.year, fixture.openLibraryWorkId)],
      authorName,
    );
    assert.equal(result.works[0].title, fixture.localizedTitle);
    assert.equal(result.evidence[0].wikidataWorkId, fixture.workId);
    assert.ok(result.requests.googleBooks > 0);
  } finally {
    restore();
  }
});

test('matches an exact English Wikidata label when the formal original-title claim is absent', async () => {
  const fixture = { ...gaskellFixtures[0], wikidataOpenLibraryWorkId: gaskellFixtures[0].openLibraryWorkId,
    omitOriginalTitleStatement: true };
  const restore = mockProviders({ fixture });
  try {
    const result = await localizeAuthorWorksInItalian(
      [workCandidate(fixture.originalTitle, fixture.year, fixture.openLibraryWorkId)],
      authorName,
    );
    assert.equal(result.works[0].title, fixture.localizedTitle);
    assert.equal(result.evidence[0].wikidataWorkId, fixture.workId);
  } finally {
    restore();
  }
});

test('uses the Open Library author cross-reference as the structured Wikidata identity', async () => {
  const fixture = gaskellFixtures[0];
  const restore = mockProviders({ fixture });
  try {
    const result = await localizeAuthorWorksInItalian(
      [workCandidate(fixture.originalTitle, fixture.year, fixture.openLibraryWorkId)],
      authorName,
      [],
      'OL113828A',
    );
    assert.equal(result.works[0].title, fixture.localizedTitle);
    assert.equal(result.requests.openLibrary, 1);
    assert.ok(result.requests.wikidata <= 3);
  } finally {
    restore();
  }
});

test('rejects a Wikidata author item that is not a human', async () => {
  const fixture = gaskellFixtures[0];
  const restore = mockProviders({ fixture, authorEntityHuman: false });
  try {
    const result = await localizeAuthorWorksInItalian(
      [workCandidate(fixture.originalTitle, fixture.year, fixture.openLibraryWorkId)],
      authorName,
    );
    assert.equal(result.works[0].title, fixture.originalTitle);
    assert.equal(result.requests.googleBooks, 0);
    assert.match(result.evidence[0].reason, /non supera la verifica di identità/u);
  } finally {
    restore();
  }
});

test('rejects an Italian edition explicitly linked to a different Wikidata work', async () => {
  const fixture = gaskellFixtures[0];
  const unrelatedEdition = editionItem(fixture);
  (unrelatedEdition.claims as Record<string, Array<{ mainsnak: { datavalue: { value: { id: string } } } }>>).P629[0]
    .mainsnak.datavalue.value.id = 'Q999999';
  const restore = mockProviders({ fixture, editionItems: { [fixture.editionId]: unrelatedEdition } });
  try {
    const result = await localizeAuthorWorksInItalian([workCandidate(fixture.originalTitle, fixture.year, fixture.openLibraryWorkId)], authorName);
    assert.equal(result.works[0].title, fixture.originalTitle);
    assert.equal(result.requests.googleBooks, 0);
  } finally {
    restore();
  }
});

test('uses the ISBN lookup when the Google Books title lookup has no hit', async () => {
  const fixture = gaskellFixtures[0];
  const restore = mockProviders({ fixture, googleByIsbn: true });
  try {
    const result = await localizeAuthorWorksInItalian([workCandidate(fixture.originalTitle, fixture.year, fixture.openLibraryWorkId)], authorName);
    assert.equal(result.works[0].title, fixture.localizedTitle);
    assert.equal(result.evidence[0].isbn13, fixture.isbn13);
    assert.equal(result.requests.googleBooks, 2);
  } finally {
    restore();
  }
});

test('uses a localized Wikidata sitelink as a candidate, with Google Books as the edition check', async () => {
  const fixture = { ...gaskellFixtures[0], italianSitelink: 'Nord e Sud (Gaskell)' };
  const restore = mockProviders({ fixture });
  try {
    const result = await localizeAuthorWorksInItalian([workCandidate(fixture.originalTitle, fixture.year, fixture.openLibraryWorkId)], authorName);
    assert.equal(result.works[0].title, 'Nord e Sud');
    assert.equal(result.evidence[0].wikidataWorkId, fixture.workId);
  } finally {
    restore();
  }
});

test('preserves the original when Wikidata returns multiple compatible works without an Open Library ID match', async () => {
  const fixture = { ...gaskellFixtures[0], openLibraryWorkId: 'OL_UNRELATED_W' };
  const secondId = 'Q987654';
  const duplicatedWork = wdItem(secondId, fixture.originalTitle, fixture.year, undefined);
  const restore = mockProviders({
    fixture,
    workItems: { [fixture.workId]: wdItem(fixture.workId, fixture.originalTitle, fixture.year), [secondId]: duplicatedWork },
    extraWorkHits: [{ id: secondId, title: fixture.originalTitle }],
  });
  try {
    const result = await localizeAuthorWorksInItalian([workCandidate(fixture.originalTitle, fixture.year, fixture.openLibraryWorkId)], authorName);
    assert.equal(result.works[0].title, fixture.originalTitle);
    assert.match(result.evidence[0].reason, /più opere compatibili/u);
    assert.equal(result.requests.googleBooks, 0);
  } finally {
    restore();
  }
});

test('rejects a Wikidata item attributed to another author, even with a matching title and year', async () => {
  const fixture = gaskellFixtures[0];
  const wrongAuthorItem = wdItem(fixture.workId, fixture.originalTitle, fixture.year, fixture.openLibraryWorkId);
  (wrongAuthorItem.claims.P50[0].mainsnak!.datavalue!.value as { id: string }).id = 'Q123';
  const restore = mockProviders({ fixture, workItems: { [fixture.workId]: wrongAuthorItem } });
  try {
    const result = await localizeAuthorWorksInItalian([workCandidate(fixture.originalTitle, fixture.year, fixture.openLibraryWorkId)], authorName);
    assert.equal(result.works[0].title, fixture.originalTitle);
    assert.match(result.evidence[0].reason, /Nessun item Wikidata/u);
    assert.equal(result.requests.googleBooks, 0);
  } finally {
    restore();
  }
});

test('rejects an anthology contamination candidate', async () => {
  const fixture = gaskellFixtures[0];
  const anthology = wdItem(fixture.workId, fixture.originalTitle, fixture.year, fixture.openLibraryWorkId,
    'anthology of short stories by Elizabeth Gaskell');
  const restore = mockProviders({ fixture, workItems: { [fixture.workId]: anthology } });
  try {
    const result = await localizeAuthorWorksInItalian([workCandidate(fixture.originalTitle, fixture.year, fixture.openLibraryWorkId)], authorName);
    assert.equal(result.works[0].title, fixture.originalTitle);
    assert.equal(result.requests.googleBooks, 0);
  } finally {
    restore();
  }
});

test('rejects a different same-author work whose title is merely returned by the search', async () => {
  const fixture = gaskellFixtures[0];
  const unrelated = wdItem(fixture.workId, 'Another Gaskell novel', fixture.year, fixture.openLibraryWorkId);
  const restore = mockProviders({ fixture, workItems: { [fixture.workId]: unrelated } });
  try {
    const result = await localizeAuthorWorksInItalian([workCandidate(fixture.originalTitle, fixture.year, fixture.openLibraryWorkId)], authorName);
    assert.equal(result.works[0].title, fixture.originalTitle);
    assert.equal(result.requests.googleBooks, 0);
  } finally {
    restore();
  }
});

for (const googleResult of ['empty', 'wrong-title', 'wrong-author', 'wrong-language', 'error'] as const) {
  test(`preserves the original when Google Books cannot verify the Italian edition (${googleResult})`, async () => {
    const fixture = gaskellFixtures[0];
    const restore = mockProviders({ fixture, googleResult });
    try {
      const result = await localizeAuthorWorksInItalian([workCandidate(fixture.originalTitle, fixture.year, fixture.openLibraryWorkId)], authorName);
      assert.equal(result.works[0].title, fixture.originalTitle);
      assert.equal(result.works[0].localizedTitle, undefined);
      assert.equal(result.evidence[0].status, 'original-fallback');
    } finally {
      restore();
    }
  });
}

test('fails soft when Wikidata is unavailable and does not duplicate an unchanged title', async () => {
  const work = workCandidate(gaskellFixtures[0].originalTitle);
  const restore = mockProviders({ fixture: gaskellFixtures[0], failWikidata: true });
  try {
    const result = await localizeAuthorWorksInItalian([work], authorName);
    assert.equal(result.works[0].title, work.originalTitle);
    assert.equal(result.requests.googleBooks, 0);
  } finally {
    restore();
  }

  const alreadyItalian = { ...work, title: 'Mary Barton', originalTitle: 'Mary Barton', localizedTitle: 'Mary Barton' };
  let unexpectedCalls = 0;
  globalThis.fetch = (async () => {
    unexpectedCalls += 1;
    throw new Error('No providers should be queried for an unchanged title');
  }) as typeof fetch;
  try {
    const result = await localizeAuthorWorksInItalian([alreadyItalian], authorName);
    assert.equal(result.works[0].title, 'Mary Barton');
    assert.equal(result.works.length, 1);
    assert.equal(unexpectedCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('reports an unavailable Wikidata entity lookup as a provider failure, not an identity mismatch', async () => {
  const fixture = gaskellFixtures[0];
  const restore = mockProviders({ fixture, failEntityLookup: true });
  try {
    const result = await localizeAuthorWorksInItalian(
      [workCandidate(fixture.originalTitle, fixture.year, fixture.openLibraryWorkId)],
      authorName,
      ['Elizabeth Gaskell'],
    );
    assert.equal(result.works[0].title, fixture.originalTitle);
    assert.match(result.evidence[0].reason, /Wikidata non disponibile per la verifica dell’autore/u);
    assert.equal(result.requests.googleBooks, 0);
  } finally {
    restore();
  }
});

test('selects the same verified Google Books edition when provider result order changes', async () => {
  const fixture = gaskellFixtures[0];
  const selectedVolumeIds: string[] = [];
  for (const googleVolumeOrder of ['matching-first', 'other-first'] as const) {
    clearAuthorWorkLocalizationCache();
    const restore = mockProviders({ fixture, googleVolumeOrder });
    try {
      const result = await localizeAuthorWorksInItalian(
        [workCandidate(fixture.originalTitle, fixture.year, fixture.openLibraryWorkId)],
        authorName,
      );
      assert.equal(result.works[0].title, fixture.localizedTitle);
      selectedVolumeIds.push(result.evidence[0].googleBooksId ?? '');
    } finally {
      restore();
    }
  }
  assert.deepEqual(selectedVolumeIds, [fixture.googleBooksId, fixture.googleBooksId]);
});

test('prioritizes an exact Open Library work ID before the Wikidata candidate cap', async () => {
  const base = gaskellFixtures[0];
  const fixture = { ...base, wikidataOpenLibraryWorkId: base.openLibraryWorkId };
  const unrelatedHits = Array.from({ length: 8 }, (_, index) => ({
    id: `Q${String(index + 1).padStart(7, '0')}`,
    title: fixture.originalTitle,
  }));
  for (const extraWorkHits of [unrelatedHits, [...unrelatedHits].reverse()]) {
    clearAuthorWorkLocalizationCache();
    const restore = mockProviders({ fixture, extraWorkHits });
    try {
      const result = await localizeAuthorWorksInItalian(
        [workCandidate(fixture.originalTitle, fixture.year, fixture.openLibraryWorkId)],
        authorName,
      );
      assert.equal(result.works[0].title, fixture.localizedTitle);
      assert.equal(result.evidence[0].wikidataWorkId, fixture.workId);
    } finally {
      restore();
    }
  }
});

test('uses the response cache and never localizes more than the ranked 12 works', async () => {
  const fixture = gaskellFixtures[0];
  const restore = mockProviders({ fixture });
  try {
    const first = await localizeAuthorWorksInItalian([workCandidate(fixture.originalTitle, fixture.year, fixture.openLibraryWorkId)], authorName);
    const second = await localizeAuthorWorksInItalian([workCandidate(fixture.originalTitle, fixture.year, fixture.openLibraryWorkId)], authorName);
    assert.ok(first.requests.wikidata > 0 && first.requests.googleBooks > 0);
    assert.equal(second.requests.wikidata, 0);
    assert.equal(second.requests.googleBooks, 0);
    assert.ok(second.requests.cacheHits > 0);

    const capped = await localizeAuthorWorksInItalian(Array.from({ length: 13 }, (_, index) =>
      workCandidate(`Unmapped ${index}`, '1855', `OL${index}W`)), authorName);
    assert.equal(capped.works.length, 12);
    assert.equal(capped.evidence.length, 12);
  } finally {
    restore();
  }
});

test('does not query providers without Google Books configuration', async () => {
  delete process.env.GOOGLE_BOOKS_API_KEY;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    throw new Error('Providers should not be queried without Google Books configuration');
  }) as typeof fetch;
  try {
    const original = workCandidate(gaskellFixtures[0].originalTitle);
    const result = await localizeAuthorWorksInItalian([original], authorName);
    assert.equal(result.works[0].title, original.originalTitle);
    assert.equal(result.requests.wikidata, 0);
    assert.equal(result.requests.googleBooks, 0);
    assert.equal(calls, 0);
  } finally {
    process.env.GOOGLE_BOOKS_API_KEY = 'test-google-books-key';
    globalThis.fetch = originalFetch;
  }
});

const originalFetch = globalThis.fetch;
