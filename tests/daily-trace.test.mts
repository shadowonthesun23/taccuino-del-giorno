import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  buildDailyTraceEventSignature,
  buildDailyTraceSearchIntents,
  buildGallicaQuery,
  MAX_DAILY_TRACE_REMOTE_REQUESTS,
  searchDailyTraceCandidates,
} from '../lib/server/daily-trace.ts';
import { isPreviewableTraceImage, normalizeDailyTraceCandidate } from '../lib/daily-trace-candidate.ts';

const dailyTraceSuggestionsSource = readFileSync(new URL('../app/editor/components/DailyTraceSuggestions.tsx', import.meta.url), 'utf8');
const dailyTraceSuggestionsRouteSource = readFileSync(new URL('../app/api/editor/daily-trace-suggestions/route.ts', import.meta.url), 'utf8');
const editorContentPanelSource = readFileSync(new URL('../app/editor/components/EditorContentPanel.tsx', import.meta.url), 'utf8');

const historicalContext = {
  dateIso: '2026-09-27',
  author: 'Grazia Deledda',
  events: [
    '1822: Jean-François Champollion annuncia di aver decifrato la Stele di Rosetta, svelando i geroglifici egizi.',
    '1905: Albert Einstein pubblica l’articolo "Ist die Trägheit eines Körpers von seinem Energieinhalt abhängig?", presentando la celebre formula E=mc².',
    '1940: Germania, Italia e Giappone firmano il Patto Tripartito a Berlino, formando l’Alleanza dell’Asse.',
    '1964: Viene reso pubblico il rapporto della Commissione Warren sull’assassinio del presidente statunitense John F. Kennedy.',
    '1998: Larry Page e Sergey Brin fondano ufficialmente Google Inc., rivoluzionando la ricerca sul web.',
  ],
  theme: 'Tempranza',
};

function sruRecord(ark: string, title: string, options: { date?: string; creator?: string; description?: string; subject?: string } = {}) {
  return `<record><recordData><dc:title>${title}</dc:title><dc:date>${options.date ?? ''}</dc:date><dc:creator>${options.creator ?? ''}</dc:creator><dc:description>${options.description ?? ''}</dc:description><dc:subject>${options.subject ?? ''}</dc:subject><dc:identifier>https://gallica.bnf.fr/ark:/12148/${ark}</dc:identifier><dc:rights>public domain</dc:rights></recordData></record>`;
}

function commonsPage(options: {
  pageid?: number;
  title?: string;
  year?: string;
  dateOriginal?: string;
  artist?: string;
  description?: string;
  categories?: string[];
  license?: string;
  image?: string;
  page?: string;
  timestamp?: string;
} = {}) {
  const pageid = options.pageid ?? 345_678;
  const image = options.image ?? `https://upload.wikimedia.org/wikipedia/commons/${pageid}/document.jpg`;
  return {
    pageid,
    title: options.title ?? 'File:Lettre à M. Dacier relative à l’alphabet des hiéroglyphes phonétiques.jpg',
    fullurl: options.page ?? `https://commons.wikimedia.org/wiki/File:Document_${pageid}.jpg`,
    categories: (options.categories ?? []).map((title) => ({ title: `Category:${title}` })),
    imageinfo: [{
      thumburl: image,
      url: image,
      timestamp: options.timestamp ?? '2021-09-27T12:00:00Z',
      descriptionurl: options.page ?? `https://commons.wikimedia.org/wiki/File:Document_${pageid}.jpg`,
      extmetadata: {
        LicenseShortName: { value: options.license ?? 'Public domain' },
        Artist: { value: options.artist ?? 'Jean-François Champollion' },
        ImageDescription: { value: options.description ?? 'Lettre à M. Dacier, hiéroglyphes, Rosetta, 1822' },
        DateTimeOriginal: { value: options.dateOriginal ?? options.year ?? '1822' },
      },
    }],
  };
}

async function withFetch(handler: (url: URL) => Response | Promise<Response>, run: () => Promise<void>, europeanaConfigured = false) {
  const originalFetch = globalThis.fetch;
  const originalEuropeanaKey = process.env.EUROPEANA_API_KEY;
  if (europeanaConfigured) process.env.EUROPEANA_API_KEY = 'test-only-key';
  else delete process.env.EUROPEANA_API_KEY;
  globalThis.fetch = async (input) => handler(new URL(String(input)));
  try {
    await run();
  } finally {
    globalThis.fetch = originalFetch;
    if (originalEuropeanaKey === undefined) delete process.env.EUROPEANA_API_KEY;
    else process.env.EUROPEANA_API_KEY = originalEuropeanaKey;
  }
}

function emptyCommons() {
  return new Response(JSON.stringify({ query: { pages: [] } }), { headers: { 'content-type': 'application/json' } });
}

test('preserves a year at the start and creates progressive event queries', () => {
  const intents = buildDailyTraceSearchIntents(historicalContext);
  const eventIntents = intents.filter((intent) => intent.kind === 'event');
  assert.equal(eventIntents.length, 5);
  assert.ok(eventIntents.every((intent, index) => index === 0 || intent.weight < eventIntents[index - 1].weight));
  assert.match(eventIntents[0].variants?.[0] ?? '', /1822/u);
  assert.match(eventIntents[0].variants?.[0] ?? '', /Champollion/u);
  assert.match(eventIntents[0].variants?.[1] ?? '', /1822.*Champollion/u);
  assert.match(eventIntents[0].variants?.[2] ?? '', /Rosetta|Stele/u);
  assert.equal(eventIntents[0].anchor, 'Champollion');
  assert.ok(eventIntents[0].exactDateVariants?.some((phrase) => phrase.includes('27 september 1822')));
  assert.ok(eventIntents[0].exactDateVariants?.some((phrase) => phrase.includes('27 septembre 1822')));
  assert.ok(eventIntents[0].exactDateVariants?.some((phrase) => phrase.includes('27 settembre 1822')));
  assert.ok(eventIntents[0].exactDateVariants?.some((phrase) => phrase.includes('27 09 1822')));
  assert.ok(eventIntents[0].distinctive?.includes('geroglifici'));
  assert.doesNotMatch((eventIntents[0].distinctive ?? []).join(' '), /aver|svelando/u);
});

test('keeps an event year in the middle of the sentence', () => {
  const [intent] = buildDailyTraceSearchIntents({
    ...historicalContext,
    events: ['Nel 1830 viene pubblicata a Firenze la prima edizione dei Canti di Giacomo Leopardi'],
    author: '',
    theme: '',
  });
  assert.match(intent.variants?.[0] ?? '', /1830/u);
  assert.match(intent.variants?.[0] ?? '', /Firenze|Canti|Leopardi/u);
  const [otherDateIntent] = buildDailyTraceSearchIntents({
    ...historicalContext,
    dateIso: '1830-03-04',
    events: ['1830: Pubblicazione dei Canti di Leopardi'],
    author: '',
    theme: '',
  });
  assert.ok(otherDateIntent.exactDateVariants?.some((phrase) => phrase.includes('4 march 1830')));
});

test('keeps events before author and theme and caps the event list at twelve', () => {
  const manyEvents = Array.from({ length: 15 }, (_, index) => `${1800 + index}: Evento storico ${index + 1} distintivo`);
  const intents = buildDailyTraceSearchIntents({ ...historicalContext, events: manyEvents });
  assert.equal(intents.filter((intent) => intent.kind === 'event').length, 12);
  assert.ok(intents.findIndex((intent) => intent.kind === 'author') > intents.findLastIndex((intent) => intent.kind === 'event'));
  assert.ok(intents.findIndex((intent) => intent.kind === 'theme') > intents.findLastIndex((intent) => intent.kind === 'author'));
});

test('moves to the second event and can return a verified Commons fallback when Gallica is empty', async () => {
  const queries: { provider: string; query: string }[] = [];
  const context = {
    ...historicalContext,
    events: [historicalContext.events[0], historicalContext.events[1]],
    author: '',
    theme: '',
  };
  await withFetch((url) => {
    if (url.hostname === 'gallica.bnf.fr') {
      queries.push({ provider: 'gallica', query: url.searchParams.get('query') ?? '' });
      return new Response('<records/>');
    }
    queries.push({ provider: 'commons', query: url.searchParams.get('gsrsearch') ?? '' });
    const query = url.searchParams.get('gsrsearch') ?? '';
    return new Response(JSON.stringify({ query: { pages: query.includes('1905') ? [commonsPage({
      pageid: 190_500,
      title: 'File:Einstein Ist die Trägheit eines Körpers.jpg',
      year: '1905',
      artist: 'Albert Einstein',
      description: 'Albert Einstein Energieinhalt Trägheit Körper 1905',
      license: 'CC BY-SA 4.0',
      page: 'https://commons.wikimedia.org/wiki/File:Einstein_1905.jpg',
      image: 'https://upload.wikimedia.org/wikipedia/commons/e/e1/einstein.webp',
    })] : [] } }), { headers: { 'content-type': 'application/json' } });
  }, async () => {
    const result = await searchDailyTraceCandidates(context);
    assert.equal(result.candidates[0]?.provider, 'commons');
    assert.match(result.candidates[0]?.title ?? '', /Einstein/u);
    assert.equal(result.candidates[0]?.imageUrl, 'https://upload.wikimedia.org/wikipedia/commons/e/e1/einstein.webp');
  });
  assert.ok(queries.some(({ query }) => query.includes('1905')));
  assert.ok(queries.length <= MAX_DAILY_TRACE_REMOTE_REQUESTS);
});

test('Commons progresses from exact-date searches to event-only fallbacks', async () => {
  const commonsQueries: string[] = [];
  await withFetch((url) => {
    if (url.hostname === 'gallica.bnf.fr') return new Response('<records/>');
    const query = url.searchParams.get('gsrsearch') ?? '';
    commonsQueries.push(query);
    if (commonsQueries.length === 1) return emptyCommons();
    return new Response(JSON.stringify({ query: { pages: [commonsPage({
      pageid: 27_182_801,
      title: 'File:Extrait lettre Champollion novembre 1828.jpg',
      dateOriginal: '1828-11-30',
      description: 'Extrait d’une lettre de Jean-François Champollion au temple de Karnak.',
    })] } }), { headers: { 'content-type': 'application/json' } });
  }, async () => {
    const result = await searchDailyTraceCandidates({
      ...historicalContext,
      events: [historicalContext.events[0], historicalContext.events[1]],
      author: '',
      theme: '',
    });
    assert.match(result.candidates[0]?.title ?? '', /Extrait lettre Champollion/u);
    assert.match(result.candidates[0]?.relevanceReason ?? '', /figura di Jean-François Champollion/u);
    assert.doesNotMatch(result.candidates[0]?.relevanceReason ?? '', /27 settembre/u);
  });
  assert.equal(commonsQueries.length, 4);
  assert.match(commonsQueries[0], /27 september 1822/u);
  assert.match(commonsQueries[1], /27 september 1905/u);
  assert.match(commonsQueries[2], /Champollion/u);
  assert.match(commonsQueries[3], /Einstein/u);
  assert.doesNotMatch(commonsQueries[1], /27 september 1822/u);
});

test('searches Gallica for exact dates first, then broad all fields, then broad any fields', async () => {
  const queries: string[] = [];
  const gallicaPaths: { pathname: string; suggest: string | null }[] = [];
  await withFetch((url) => {
    if (url.hostname === 'gallica.bnf.fr') {
      queries.push(url.searchParams.get('query') ?? '');
      gallicaPaths.push({ pathname: url.pathname, suggest: url.searchParams.get('suggest') });
      return new Response('<records/>');
    }
    return emptyCommons();
  }, async () => {
    await searchDailyTraceCandidates({ ...historicalContext, events: [historicalContext.events[0]], author: '', theme: '' });
  });
  assert.equal(queries.length, 3);
  assert.match(queries[0], /27 september 1822/u);
  assert.match(queries[0], /dc\.creator all/u);
  assert.match(queries[0], /dc\.title all/u);
  assert.match(queries[1], /dc\.creator all/u);
  assert.match(queries[1], /dc\.title all/u);
  assert.match(queries[2], /dc\.creator any/u);
  assert.ok(gallicaPaths.every(({ pathname, suggest }) => pathname === '/SRU' && suggest === '0'));
});

test('author query ladder stays independent from event names and terms', async () => {
  const queries: string[] = [];
  await withFetch((url) => {
    if (url.hostname === 'gallica.bnf.fr') {
      const query = url.searchParams.get('query') ?? '';
      queries.push(query);
      const records = query.includes('dc.creator all "Deledda"')
        ? sruRecord('bpt6kdeledda', 'Raccolta poetica', { creator: 'Grazia Deledda', date: '1905' })
        : '';
      return new Response(`<records>${records}</records>`);
    }
    return emptyCommons();
  }, async () => {
    const result = await searchDailyTraceCandidates({ ...historicalContext, events: [], theme: '' });
    assert.equal(result.candidates[0]?.title, 'Raccolta poetica');
  });
  assert.match(queries[0], /dc\.creator all "Grazia Deledda"/u);
  assert.match(queries[1], /Grazia Deledda/u);
  assert.match(queries[2], /dc\.creator all "Deledda"/u);
  for (const query of queries) {
    assert.doesNotMatch(query, /Jean|Champollion|Rosetta|Einstein|1905/u);
  }
});

test('Gallica query builder supports exact creator and broad any field searches', () => {
  assert.equal(buildGallicaQuery({ kind: 'author', phrase: 'Grazia Deledda', field: 'dc.creator' }), '(dc.creator all "Grazia Deledda")');
  assert.match(buildGallicaQuery({ kind: 'event', phrase: '1822 Champollion', scope: 'broad', operator: 'any' }), /dc\.creator any "1822 Champollion"/u);
});

test('Commons candidate requires stable id, HTTPS file and page URLs, and reusable rights', async () => {
  await withFetch((url) => {
    if (url.hostname === 'commons.wikimedia.org') {
      return new Response(JSON.stringify({ query: { pages: [commonsPage({ license: 'CC BY-SA 4.0' })] } }), { headers: { 'content-type': 'application/json' } });
    }
    return new Response('<records/>');
  }, async () => {
    const result = await searchDailyTraceCandidates({ ...historicalContext, events: [historicalContext.events[0]], author: '', theme: '' });
    assert.equal(result.candidates[0]?.provider, 'commons');
    assert.match(result.candidates[0]?.id ?? '', /^commons:\d+$/u);
    assert.match(result.candidates[0]?.linkUrl ?? '', /^https:\/\/commons\.wikimedia\.org\//u);
    assert.match(result.candidates[0]?.imageUrl ?? '', /^https:\/\//u);
  });

  await withFetch((url) => {
    if (url.hostname === 'commons.wikimedia.org') {
      return new Response(JSON.stringify({ query: { pages: [commonsPage({ license: 'CC BY-NC 4.0' })] } }), { headers: { 'content-type': 'application/json' } });
    }
    return new Response('<records/>');
  }, async () => {
    const result = await searchDailyTraceCandidates({ ...historicalContext, events: [historicalContext.events[0]], author: '', theme: '' });
    assert.equal(result.candidates.some((candidate) => candidate.provider === 'commons'), false);
  });
});

test('same day, month and event year rank above same-year and wrong-day records', async () => {
  const records = [
    sruRecord('bpt6kExact1822', 'Lettre à M. Dacier relative aux hiéroglyphes', {
      date: '27 septembre 1822',
      creator: 'Jean-François Champollion',
      description: 'Lettre sur la pierre de Rosette et les hiéroglyphes.',
    }),
    sruRecord('bpt6kWrongDay1822', 'Lettre de Champollion sur la pierre de Rosette', {
      date: '26 septembre 1822',
      creator: 'Jean-François Champollion',
      description: 'Hiéroglyphes, Rosetta, document d’archive.',
    }),
    sruRecord('bpt6kYear1822', 'Document d’archive de Champollion', {
      date: '1822',
      creator: 'Jean-François Champollion',
    }),
  ].join('');
  await withFetch((url) => url.hostname === 'gallica.bnf.fr'
    ? new Response(`<records>${records}</records>`)
    : emptyCommons(), async () => {
    const result = await searchDailyTraceCandidates({
      ...historicalContext,
      events: [historicalContext.events[0]],
      author: '',
      theme: '',
    });
    assert.match(result.candidates[0]?.title ?? '', /Lettre à M\. Dacier/u);
    assert.match(result.candidates[0]?.relevanceReason ?? '', /27 settembre 1822/u);
    assert.equal(result.candidates[0]?.dateLabel, '27 settembre 1822');
    assert.equal(result.candidates[0]?.relevanceLevel, 'exact-date');
    assert.ok(result.candidates.some((candidate) => candidate.dateLabel === '26 settembre 1822'));
    const wrongDay = result.candidates.find((candidate) => candidate.dateLabel === '26 settembre 1822');
    assert.equal(wrongDay?.relevanceReason, 'Collegato all’avvenimento del giorno');
    assert.equal(wrongDay?.relevanceLevel, 'event');
    assert.ok(result.candidates.some((candidate) => candidate.relevanceReason === 'Datato nel 1822, anno dell’avvenimento'));
    assert.ok(result.candidates.some((candidate) => candidate.relevanceLevel === 'year'));
    assert.equal(result.candidates.some((candidate) => candidate.relevanceReason?.includes('direttamente al 27 settembre 1822')
      && candidate.dateLabel === '26 settembre 1822'), false);
  });
});

test('shared topic terms do not overstate a later work as direct evidence of the day event', async () => {
  const record = sruRecord('bpt6kDictionary1841', 'Dictionnaire égyptien en écriture hiéroglyphique par Champollion', {
    date: '1841',
    creator: 'Jean-François Champollion',
  });
  await withFetch((url) => url.hostname === 'gallica.bnf.fr'
    ? new Response(`<records>${record}</records>`)
    : emptyCommons(), async () => {
    const result = await searchDailyTraceCandidates({
      ...historicalContext,
      events: [historicalContext.events[0]],
      author: '',
      theme: '',
    });
    assert.equal(result.candidates[0]?.type, 'Altro');
    assert.equal(result.candidates[0]?.dateLabel, '1841');
    assert.equal(result.candidates[0]?.relevanceReason, 'Collegato alla figura di Jean-François Champollion');
  });
});

test('a dated archival trace ranks above a modern Champollion bust and the bust remains a person fallback', async () => {
  const pages = [
    commonsPage({
      pageid: 27_182_201,
      title: 'File:Lettre à M. Dacier relative à l’alphabet des hiéroglyphes phonétiques.jpg',
      dateOriginal: 'date QS:P571,+2021-09-27T00:00:00Z/11',
      artist: 'Jean-François Champollion',
      description: 'Lettre présentée le 27 septembre 1822 par Champollion sur Rosetta et les hiéroglyphes.',
    }),
    commonsPage({
      pageid: 27_182_202,
      title: 'File:Bust of Jean-François Champollion.jpg',
      dateOriginal: '2021-09-27T12:00:00Z',
      artist: 'Jean-François Champollion',
      description: 'Modern museum photograph of a bust of the French Egyptologist.',
      categories: ['Jean-François Champollion', 'Busts in museums'],
    }),
  ];
  await withFetch((url) => url.hostname === 'commons.wikimedia.org'
    ? new Response(JSON.stringify({ query: { pages } }), { headers: { 'content-type': 'application/json' } })
    : new Response('<records/>'), async () => {
    const result = await searchDailyTraceCandidates({
      ...historicalContext,
      events: [historicalContext.events[0]],
      author: '',
      theme: '',
    });
    assert.equal(result.candidates[0]?.provider, 'commons');
    assert.match(result.candidates[0]?.title ?? '', /Lettre à M\. Dacier/u);
    assert.equal(result.candidates[0]?.type, 'Manoscritto');
    assert.equal(result.candidates[0]?.dateLabel, '27 settembre 1822');
    assert.match(result.candidates[0]?.relevanceReason ?? '', /direttamente al 27 settembre 1822/u);
    const bust = result.candidates.find((candidate) => candidate.title.includes('Bust of'));
    assert.equal(bust, undefined, 'weak modern context is omitted when an archival trace exists');
  });
});

test('Commons dates come from interpretable historical text, not technical or upload metadata', async () => {
  const pages = [
    commonsPage({
      pageid: 27_182_211,
      title: 'File:Champollion manuscript.jpg',
      dateOriginal: 'date QS:P571,+2021-09-27T12:00:00Z/11',
      description: 'Manuscript presented on 27 September 1822.',
    }),
    commonsPage({
      pageid: 27_182_212,
      title: 'File:Bust of Champollion.jpg',
      dateOriginal: 'Copyrighted 2021; uploaded 2021-09-27',
      description: 'Portrait bust of Jean-François Champollion.',
      timestamp: '2021-09-27T12:00:00Z',
    }),
    commonsPage({
      pageid: 27_182_213,
      title: 'File:Angelelli Franco-Tuscan Expedition to Egypt.jpg',
      dateOriginal: '2021-01-01',
      artist: 'Thomas Lebée',
      description: 'Itinerary reconstruction of the Franco-Tuscan expedition to Egypt (1828–1829).',
      categories: ['Jean-François Champollion'],
    }),
  ];
  await withFetch((url) => url.hostname === 'commons.wikimedia.org'
    ? new Response(JSON.stringify({ query: { pages } }), { headers: { 'content-type': 'application/json' } })
    : new Response('<records/>'), async () => {
    const result = await searchDailyTraceCandidates({
      ...historicalContext,
      events: [historicalContext.events[0]],
      author: '',
      theme: '',
    });
    const manuscript = result.candidates.find((candidate) => candidate.title.includes('manuscript'));
    const bust = result.candidates.find((candidate) => candidate.title.includes('Bust'));
    const itinerary = result.candidates.find((candidate) => candidate.title.includes('Expedition'));
    assert.equal(manuscript?.dateLabel, '27 settembre 1822');
    assert.equal(bust?.dateLabel, '');
    assert.doesNotMatch(bust?.dateLabel ?? '', /QS|2021|Copyright|upload/iu);
    assert.equal(itinerary?.type, 'Altro', 'the word expedition is not documentary evidence');
  });
});

test('biographical fallbacks are diversified behind available documentary traces', async () => {
  const documents = Array.from({ length: 3 }, (_, index) => commonsPage({
    pageid: 27_182_301 + index,
    title: `File:Letter ${index + 1} by Champollion archive.jpg`,
    dateOriginal: '1822',
    description: `Letter dated 27 September 1822 about Rosetta and hieroglyphs, archival document ${index + 1}.`,
  }));
  const portraits = Array.from({ length: 5 }, (_, index) => commonsPage({
    pageid: 27_182_401 + index,
    title: `File:Portrait bust of Champollion ${index + 1}.jpg`,
    dateOriginal: '2021-09-27T12:00:00Z',
    description: 'Modern museum photograph of the portrait bust of Champollion.',
  }));
  await withFetch((url) => url.hostname === 'commons.wikimedia.org'
    ? new Response(JSON.stringify({ query: { pages: [...documents, ...portraits] } }), { headers: { 'content-type': 'application/json' } })
    : new Response('<records/>'), async () => {
    const result = await searchDailyTraceCandidates({
      ...historicalContext,
      events: [historicalContext.events[0]],
      author: '',
      theme: '',
    });
    assert.ok(result.candidates.slice(0, 3).every((candidate) => /letter/i.test(candidate.title)));
    assert.ok(result.candidates.filter((candidate) => /portrait|bust/i.test(candidate.title)).length <= 2);
  });
});

test('deduplicates the same archival document found by Gallica and Commons', async () => {
  await withFetch((url) => {
    if (url.hostname === 'gallica.bnf.fr') {
      return new Response(`<records>${sruRecord('bpt6kDacier', 'Lettre à M. Dacier relative à l’alphabet des hiéroglyphes phonétiques', {
        date: '1822', creator: 'Jean-François Champollion', description: 'Rosetta, alphabet, hiéroglyphes',
      })}</records>`);
    }
    return new Response(JSON.stringify({ query: { pages: [commonsPage({ year: '1822' })] } }), { headers: { 'content-type': 'application/json' } });
  }, async () => {
    const result = await searchDailyTraceCandidates({ ...historicalContext, events: [historicalContext.events[0]], author: '', theme: '' });
    assert.equal(result.candidates.filter((candidate) => candidate.title.includes('Lettre à M. Dacier')).length, 1);
  });
});

test('ranking prefers a dated event match over author and theme matches', async () => {
  await withFetch((url) => {
    if (url.hostname !== 'gallica.bnf.fr') return emptyCommons();
    const query = url.searchParams.get('query') ?? '';
    if (query.includes('Champollion')) return new Response(`<records>${sruRecord('bpt6kEvent', 'Champollion event document', { date: '1822', creator: 'Jean-François Champollion' })}</records>`);
    if (query.includes('dc.creator all "Grazia Deledda"')) return new Response(`<records>${sruRecord('bpt6kAuthor', 'Grazia Deledda archive', { date: '1930', creator: 'Grazia Deledda' })}</records>`);
    if (query.includes('Tempranza')) return new Response(`<records>${sruRecord('bpt6kTheme', 'Tempranza archive', { date: '1950', subject: 'Tempranza' })}</records>`);
    return new Response('<records/>');
  }, async () => {
    const result = await searchDailyTraceCandidates({
      ...historicalContext,
      events: [historicalContext.events[0]],
    });
    assert.deepEqual(result.candidates.map((candidate) => candidate.title), [
      'Champollion event document', 'Grazia Deledda archive',
    ]);
    assert.deepEqual(result.candidates.map((candidate) => candidate.relevanceLevel), ['year', 'person']);
  });
});

test('provider statuses distinguish zero results, failures, and unconfigured Europeana', async () => {
  await withFetch((url) => url.hostname === 'gallica.bnf.fr' ? new Response('<records/>') : emptyCommons(), async () => {
    const result = await searchDailyTraceCandidates({ ...historicalContext, events: [historicalContext.events[0]], author: '', theme: '' });
    assert.equal(result.candidates.length, 0);
    assert.deepEqual(result.providers, { gallica: 'ok', europeana: 'not-configured', commons: 'ok' });
  });

  await withFetch(() => new Response('unavailable', { status: 503 }), async () => {
    const result = await searchDailyTraceCandidates({ ...historicalContext, events: [historicalContext.events[0]], author: '', theme: '' });
    assert.equal(result.candidates.length, 0);
    assert.equal(result.providers.gallica, 'failed');
    assert.equal(result.providers.commons, 'failed');
    assert.equal(result.providers.europeana, 'not-configured');
  });
});

test('provider status is partial when requests fail and later requests succeed', async () => {
  let gallicaRequests = 0;
  let commonsRequests = 0;
  await withFetch((url) => {
    if (url.hostname === 'gallica.bnf.fr') {
      gallicaRequests += 1;
      return gallicaRequests === 1
        ? new Response('temporarily unavailable', { status: 503 })
        : new Response('<records/>');
    }
    commonsRequests += 1;
    if (commonsRequests === 1) return new Response('temporarily unavailable', { status: 503 });
    return emptyCommons();
  }, async () => {
    const result = await searchDailyTraceCandidates({
      ...historicalContext,
      events: [historicalContext.events[0]],
      author: '',
      theme: '',
    });
    assert.equal(result.providers.gallica, 'partial');
    assert.equal(result.providers.commons, 'partial');
    assert.equal(result.providers.europeana, 'not-configured');
  });
  assert.ok(gallicaRequests > 1, 'a later Gallica request must succeed after the initial failure');
  assert.ok(commonsRequests > 1, 'a later Commons request must succeed after the initial failure');
});

test('Editor provider diagnostics name available, partial, failed, and unconfigured states', () => {
  assert.ok(dailyTraceSuggestionsSource.includes("if (status === 'ok') return `${label}: disponibile`;"));
  assert.ok(dailyTraceSuggestionsSource.includes("if (status === 'partial') return `${label}: risultati parziali`;"));
  assert.ok(dailyTraceSuggestionsSource.includes("if (status === 'failed') return `${label}: temporaneamente non disponibile`;"));
  assert.ok(dailyTraceSuggestionsSource.includes("if (status === 'not-configured') return `${label}: non configurata`;"));
});

test('Editor suggestions expose every relevance level and explain the meaning once', () => {
  for (const label of ['DATA ESATTA', 'COLLEGATO ALL’EVENTO', 'STESSO ANNO DELL’EVENTO', 'FIGURA COLLEGATA', 'TEMA COLLEGATO']) {
    assert.ok(dailyTraceSuggestionsSource.includes(label), `missing relevance label: ${label}`);
  }
  assert.ok(dailyTraceSuggestionsSource.includes('Solo “DATA ESATTA” indica una corrispondenza con giorno, mese e anno dell’avvenimento; gli altri badge segnalano legami progressivamente meno diretti.'));
});

test('active traces and suggestions stay independent', () => {
  assert.doesNotMatch(dailyTraceSuggestionsRouteSource, /hasDailyTrace\(effectiveContent\.traccia_giorno\)/u);
  assert.ok(dailyTraceSuggestionsRouteSource.includes('searchDailyTraceCandidates({'));
  assert.ok(dailyTraceSuggestionsRouteSource.includes('author: effectiveContent.autore_giorno'));
  assert.ok(dailyTraceSuggestionsSource.includes('void loadSuggestions();'));
  assert.ok(dailyTraceSuggestionsSource.includes('La Traccia selezionata è già pronta. Puoi cercare alternative solo se vuoi sostituirla.'));
  assert.doesNotMatch(dailyTraceSuggestionsSource, /setCandidates\(\[\]\)/u);
  assert.ok(dailyTraceSuggestionsSource.includes('Aggiorna alternative'));
  assert.ok(editorContentPanelSource.includes('<DailyTraceSuggestions\n              key={[date, value.autore_giorno, value.avvenimenti.join'));
});

test('bounds the worst-case provider request count across twelve events and all fallbacks', async () => {
  let requestCount = 0;
  let inFlight = 0;
  let maximumInFlight = 0;
  let issueReturned = false;
  await withFetch((url) => {
    requestCount += 1;
    inFlight += 1;
    maximumInFlight = Math.max(maximumInFlight, inFlight);
    return new Promise<Response>((resolve) => setTimeout(() => {
      inFlight -= 1;
      if (url.hostname === 'api.europeana.eu') {
        resolve(new Response(JSON.stringify({ items: [] }), { headers: { 'content-type': 'application/json' } }));
      } else if (url.hostname === 'commons.wikimedia.org') {
        resolve(emptyCommons());
      } else if (url.pathname.endsWith('/Issues')) {
        resolve(new Response('<issues/>'));
      } else if (!issueReturned) {
        issueReturned = true;
        resolve(new Response('<records><record><recordData><dc:title>Fascicolo non pertinente</dc:title><dc:identifier>https://gallica.bnf.fr/ark:/12148/bpt6kBudget/date/1822/01/01</dc:identifier></recordData></record></records>'));
      } else {
        resolve(new Response('<records/>'));
      }
    }, 3));
  }, async () => {
    const events = Array.from({ length: 12 }, (_, index) => `${1800 + index}: Nome storico ${index + 1} evento distintivo`);
    await searchDailyTraceCandidates({ ...historicalContext, events });
  }, true);
  assert.equal(requestCount, MAX_DAILY_TRACE_REMOTE_REQUESTS, 'worst-case fixture should consume, but never exceed, the shared budget');
  assert.ok(maximumInFlight <= 4, `${maximumInFlight} concurrent requests exceeded the concurrency cap`);
  assert.ok(maximumInFlight > 1, 'fixture should exercise bounded concurrency');
});

test('early stop prevents provider and fallback requests once enough event candidates are found', async () => {
  let requestCount = 0;
  await withFetch((url) => {
    requestCount += 1;
    if (url.hostname !== 'gallica.bnf.fr') return emptyCommons();
    const records = Array.from({ length: 3 }, (_, index) => sruRecord(`bpt6kEarly${index}`, `Letter by Champollion about Rosetta and hieroglyphs ${index + 1}`, {
      date: '27 September 1822', creator: 'Jean-François Champollion',
    })).join('');
    return new Response(`<records>${records}</records>`);
  }, async () => {
    const events = [historicalContext.events[0]];
    const result = await searchDailyTraceCandidates({ ...historicalContext, events });
    assert.equal(result.candidates.length, 3);
    assert.equal(result.providers.commons, 'not-searched');
  });
  assert.equal(requestCount, 1, 'three strong documents stop the search before another provider is queried');
});

test('real-date fixture preserves Champollion and later event queries without author contamination', async () => {
  const gallicaQueries: string[] = [];
  const commonsQueries: string[] = [];
  await withFetch((url) => {
    if (url.hostname === 'gallica.bnf.fr') {
      gallicaQueries.push(url.searchParams.get('query') ?? '');
      return new Response('<records/>');
    }
    const query = url.searchParams.get('gsrsearch') ?? '';
    commonsQueries.push(query);
    return new Response(JSON.stringify({ query: { pages: query.includes('1822') ? [commonsPage()] : [] } }), { headers: { 'content-type': 'application/json' } });
  }, async () => {
    const result = await searchDailyTraceCandidates(historicalContext);
    assert.equal(result.candidates[0]?.provider, 'commons');
    assert.match(result.candidates[0]?.title ?? '', /Dacier/u);
  });
  assert.ok(gallicaQueries.some((query) => /1822/u.test(query) && /Champollion/u.test(query)));
  assert.ok(gallicaQueries.some((query) => /1905/u.test(query) && /Einstein/u.test(query)));
  assert.ok(commonsQueries.some((query) => /Champollion/u.test(query) && /Rosetta/u.test(query)));
  assert.ok(gallicaQueries.some((query) => /dc\.creator all "Grazia Deledda"/u.test(query)));
  const authorQueries = gallicaQueries.filter((query) => /Grazia|Deledda/u.test(query));
  assert.ok(authorQueries.length > 0);
  for (const query of authorQueries) assert.doesNotMatch(query, /Jean|Champollion|Rosetta|Einstein/u);
  assert.ok(gallicaQueries.length + commonsQueries.length <= MAX_DAILY_TRACE_REMOTE_REQUESTS);
});

test('candidate pipeline accepts a renderable HTTPS alternate image format and rejects unsafe URLs', () => {
  const base = {
    id: 'commons:99', provider: 'commons', title: 'Lettre historique', type: 'Documento',
    imageUrl: 'https://upload.wikimedia.org/document.avif',
    linkUrl: 'https://commons.wikimedia.org/wiki/File:Document.avif',
    provenance: 'https://commons.wikimedia.org/wiki/File:Document.avif',
    rights: 'Public domain',
  };
  const valid = normalizeDailyTraceCandidate(base);
  assert.ok(valid.candidate);
  assert.equal(valid.candidate.imageUrl, base.imageUrl);
  const validLevel = normalizeDailyTraceCandidate({ ...base, relevanceLevel: 'event' });
  assert.equal(validLevel.candidate?.relevanceLevel, 'event');
  const unknownLevel = normalizeDailyTraceCandidate({ ...base, relevanceLevel: 'unexpected' });
  assert.ok(unknownLevel.candidate);
  assert.equal('relevanceLevel' in (unknownLevel.candidate ?? {}), false);
  const invalid = normalizeDailyTraceCandidate({ ...base, imageUrl: 'http://upload.wikimedia.org/document.avif' });
  assert.equal(invalid.rejectionReason, 'unsafe-image-url');
});

test('event signature derives bounded multilingual aliases from event entities', () => {
  const signature = buildDailyTraceEventSignature('2026-09-29', '1941: Massacro di Babyn Yar a Kyiv');
  assert.equal(signature.year, '1941');
  assert.ok(signature.locations.includes('babi yar'));
  assert.ok(signature.locations.includes('kiev'));
  assert.ok(signature.alternateNames.includes('massacre'));
});

test('generic country maps lose to dated event evidence and specific operation maps remain', async () => {
  const context = {
    dateIso: '2026-09-29', author: '', theme: '',
    events: ['1918: Armistizio di Salonicco e resa della Bulgaria'],
  };
  const pages = [
    commonsPage({ pageid: 101, title: 'File:Map of Bulgaria.jpg', description: 'Political map of Bulgaria', artist: '' }),
    commonsPage({ pageid: 102, title: 'File:Bulgarian armistice delegation, 29 September 1918.jpg', description: 'Photograph of the Bulgarian armistice delegation at Salonika, 29 September 1918.', artist: '' }),
    commonsPage({ pageid: 103, title: 'File:Map of the Vardar Offensive, September 1918.jpg', description: 'Map of the Vardar offensive leading to the armistice of Salonika.', artist: '' }),
  ];
  await withFetch((url) => url.hostname === 'commons.wikimedia.org'
    ? new Response(JSON.stringify({ query: { pages } })) : new Response('<records/>'), async () => {
    const result = await searchDailyTraceCandidates(context);
    assert.equal(result.candidates[0]?.id, 'commons:102');
    assert.equal(result.candidates.some((candidate) => candidate.id === 'commons:101'), false);
    assert.equal(result.candidates.find((candidate) => candidate.id === 'commons:103')?.type, 'Mappa dell’evento');
    assert.ok((result.diagnostics?.excludedGenericMaps ?? 0) > 0);
  });
});

test('Babyn Yar evidence beats a Kyiv map', async () => {
  const pages = [
    commonsPage({ pageid: 201, title: 'File:Map of Kyiv.jpg', description: 'Map of Kiev', artist: '' }),
    commonsPage({ pageid: 202, title: 'File:Babi Yar massacre, 29 September 1941.jpg', description: 'Archival photograph of the Babi Yar massacre at Kyiv.', artist: '' }),
  ];
  await withFetch((url) => url.hostname === 'commons.wikimedia.org'
    ? new Response(JSON.stringify({ query: { pages } })) : new Response('<records/>'), async () => {
    const result = await searchDailyTraceCandidates({ dateIso: '2026-09-29', author: '', theme: '', events: ['1941: Massacro di Babyn Yar a Kyiv'] });
    assert.equal(result.candidates[0]?.id, 'commons:202');
    assert.equal(result.candidates.some((candidate) => candidate.id === 'commons:201'), false);
  });
});

test('figure metadata is normalized and HTML source pages are never previews', () => {
  const base = { id: 'commons:12', provider: 'commons', title: 'Photograph of delegation', type: 'Fotografia',
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/photo.jpg',
    thumbnailUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/photo.jpg',
    sourcePageUrl: 'https://commons.wikimedia.org/wiki/File:photo.jpg',
    linkUrl: 'https://commons.wikimedia.org/wiki/File:photo.jpg', provenance: 'https://commons.wikimedia.org/wiki/File:photo.jpg', rights: 'Public domain' };
  const candidate = normalizeDailyTraceCandidate(base).candidate;
  assert.equal(candidate?.imageUrl, base.imageUrl);
  assert.equal(candidate?.thumbnailUrl, base.thumbnailUrl);
  assert.equal(normalizeDailyTraceCandidate({ ...base, type: 'figure' }).candidate?.type, 'Altro');
  assert.equal(candidate?.sourcePageUrl, base.sourcePageUrl);
  assert.equal(isPreviewableTraceImage(base.sourcePageUrl, 'commons'), false);
  assert.equal(normalizeDailyTraceCandidate({ ...base, imageUrl: base.sourcePageUrl, thumbnailUrl: '' }).candidate, null);
});

test('Europeana figure with photographic metadata becomes Fotografia and keeps a real thumbnail', async () => {
  await withFetch((url) => {
    if (url.hostname === 'api.europeana.eu') return new Response(JSON.stringify({ items: [{
      id: '/9200000/photo-babi-yar', title: ['Photograph of Babi Yar massacre, 1941'],
      type: ['figure'], dcDescription: ['Archival photograph of the Babi Yar massacre in Kyiv, 1941'],
      year: ['1941'], rights: ['http://creativecommons.org/publicdomain/mark/1.0/'],
      edmPreview: ['https://api.europeana.eu/thumbnail/v3/photo-babi-yar'],
      edmIsShownAt: ['https://www.europeana.eu/item/9200000/photo-babi-yar'],
    }] }));
    return url.hostname === 'commons.wikimedia.org' ? emptyCommons() : new Response('<records/>');
  }, async () => {
    const result = await searchDailyTraceCandidates({ dateIso: '2026-09-29', author: '', theme: '', events: ['1941: Massacro di Babi Yar a Kiev'] });
    const candidate = result.candidates.find((item) => item.provider === 'europeana');
    assert.equal(candidate?.type, 'Fotografia');
    assert.equal(candidate?.thumbnailUrl, 'https://api.europeana.eu/thumbnail/v3/photo-babi-yar');
    assert.equal(candidate?.sourcePageUrl, 'https://www.europeana.eu/item/9200000/photo-babi-yar');
  }, true);
});

test('three size variants of the same event map become one candidate', async () => {
  const pages = [600, 900, 1200].map((size) => commonsPage({
    pageid: size,
    title: `File:Map of the Vardar Offensive ${size}px.jpg`,
    description: 'Map of the Vardar Offensive in September 1918.',
    artist: '',
  }));
  await withFetch((url) => url.hostname === 'commons.wikimedia.org'
    ? new Response(JSON.stringify({ query: { pages } })) : new Response('<records/>'), async () => {
    const result = await searchDailyTraceCandidates({ dateIso: '2026-09-29', author: '', theme: '', events: ['1918: Offensiva del Vardar'] });
    assert.equal(result.candidates.filter((candidate) => candidate.type === 'Mappa dell’evento').length, 1);
    assert.ok((result.diagnostics?.deduplicated ?? 0) >= 2);
    const score = result.candidates[0]?.scoreBreakdown;
    assert.equal(Object.values(score ?? {}).reduce((sum, value) => sum + value, 0), result.candidates[0]?.score);
  });
});
