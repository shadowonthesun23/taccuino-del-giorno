import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDailyTraceSearchIntents,
  buildGallicaQuery,
  MAX_DAILY_TRACE_REMOTE_REQUESTS,
  searchDailyTraceCandidates,
} from '../lib/server/daily-trace.ts';
import { normalizeDailyTraceCandidate } from '../lib/daily-trace-candidate.ts';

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

function commonsPage(options: { pageid?: number; title?: string; year?: string; artist?: string; description?: string; license?: string; image?: string; page?: string } = {}) {
  return {
    pageid: options.pageid ?? 345_678,
    title: options.title ?? 'File:Lettre à M. Dacier relative à l’alphabet des hiéroglyphes phonétiques.jpg',
    fullurl: options.page ?? 'https://commons.wikimedia.org/wiki/File:Lettre_a_M_Dacier.jpg',
    imageinfo: [{
      thumburl: options.image ?? 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/document.jpg/640px-document.jpg',
      url: options.image ?? 'https://upload.wikimedia.org/wikipedia/commons/a/ab/document.jpg',
      descriptionurl: options.page ?? 'https://commons.wikimedia.org/wiki/File:Lettre_a_M_Dacier.jpg',
      extmetadata: {
        LicenseShortName: { value: options.license ?? 'Public domain' },
        Artist: { value: options.artist ?? 'Jean-François Champollion' },
        ImageDescription: { value: options.description ?? 'Lettre à M. Dacier, hiéroglyphes, Rosetta, 1822' },
        DateTimeOriginal: { value: options.year ?? '1822' },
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

test('searches Gallica with precise queries, then broad all fields, then broad any fields', async () => {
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
  assert.match(queries[0], /dc\.title all/u);
  assert.doesNotMatch(queries[0], /dc\.creator all/u);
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
      'Champollion event document', 'Grazia Deledda archive', 'Tempranza archive',
    ]);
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
    const records = Array.from({ length: 3 }, (_, index) => sruRecord(`bpt6kEarly${index}`, `Champollion Rosetta archival record ${index + 1}`, {
      date: '1822', creator: 'Jean-François Champollion',
    })).join('');
    return new Response(`<records>${records}</records>`);
  }, async () => {
    const events = [historicalContext.events[0], ...Array.from({ length: 11 }, (_, index) => `${1900 + index}: Nome storico ${index + 1} evento distintivo`)];
    const result = await searchDailyTraceCandidates({ ...historicalContext, events });
    assert.equal(result.candidates.length, 3);
    assert.equal(result.providers.commons, 'not-searched');
  });
  assert.equal(requestCount, 4, 'the first bounded batch is the only in-flight batch at the early-stop point');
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
  const invalid = normalizeDailyTraceCandidate({ ...base, imageUrl: 'http://upload.wikimedia.org/document.avif' });
  assert.equal(invalid.rejectionReason, 'unsafe-image-url');
});
