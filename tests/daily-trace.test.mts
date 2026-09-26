import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDailyTraceSearchIntents, buildGallicaQuery, searchDailyTraceCandidates } from '../lib/server/daily-trace.ts';

const context = { dateIso: '2026-09-26', author: 'Giacomo Leopardi', events: ['Nel 1830 viene pubblicata a Firenze la prima edizione dei Canti di Giacomo Leopardi'], theme: 'memoria' };

function sruRecord(ark: string, title: string) {
  return `<record><recordData><dc:title>${title}</dc:title><dc:identifier>https://gallica.bnf.fr/ark:/12148/${ark}</dc:identifier><dc:rights>public domain</dc:rights></recordData></record>`;
}

async function withFetch(handler: (url: URL) => Response, run: () => Promise<void>) {
  const original = globalThis.fetch;
  globalThis.fetch = async (input) => handler(new URL(String(input)));
  try { await run(); } finally { globalThis.fetch = original; }
}

test('event intent uses year and strong terms; no bilingual date', () => {
  const intents = buildDailyTraceSearchIntents(context);
  assert.equal(intents[0].phrase, '1830 firenze edizione canti');
  assert.deepEqual(intents.map((intent) => intent.kind), ['event', 'author', 'theme']);
  assert.equal(intents[2].phrase, 'memoria');
});

test('full name on dc.creator precedes surname fallback', async () => {
  const queries: string[] = [];
  await withFetch((url) => {
    const query = url.searchParams.get('query') ?? '';
    queries.push(query);
    return new Response(query.includes('dc.creator all "Leopardi"') ? `<records>${sruRecord('bpt6k123', 'Canti')}</records>` : '<records/>');
  }, async () => {
    const result = await searchDailyTraceCandidates({ ...context, events: [], theme: '' });
    assert.equal(result.candidates.length, 1);
    assert.equal(result.candidates[0].imageUrl, 'https://gallica.bnf.fr/iiif/ark:/12148/bpt6k123/f1/full/600,/0/native.jpg');
  });
  assert.match(queries[0], /dc\.creator all "Giacomo Leopardi"/u);
  assert.match(queries[1], /dc\.creator all "Leopardi"/u);
});

test('permissive any fallback is attempted before zero results', async () => {
  const queries: string[] = [];
  await withFetch((url) => {
    const query = url.searchParams.get('query') ?? '';
    queries.push(query);
    return new Response(query.includes(' any ') ? `<records>${sruRecord('bpt6k456', 'Documento')}</records>` : '<records/>');
  }, async () => {
    const result = await searchDailyTraceCandidates({ ...context, author: '', theme: '' });
    assert.equal(result.candidates.length, 1);
  });
  assert.equal(queries.length, 2);
  assert.match(queries[1], / any /u);
});

test('ranking prefers event to author and deduplicates a document', async () => {
  await withFetch((url) => {
    const query = url.searchParams.get('query') ?? '';
    const record = query.includes('1830') ? `${sruRecord('bpt6k1', 'Evento')}${sruRecord('bpt6k2', 'Comune')}` : `${sruRecord('bpt6k2', 'Comune')}${sruRecord('bpt6k3', 'Autore')}`;
    return new Response(`<records>${record}</records>`);
  }, async () => {
    const result = await searchDailyTraceCandidates({ ...context, theme: '' });
    assert.equal(result.candidates.length, 3);
    assert.deepEqual(result.candidates.slice(0, 2).map((candidate) => candidate.title), ['Evento', 'Comune']);
  });
});

test('zero follows all author fallbacks; provider failure is fail soft', async () => {
  const queries: string[] = [];
  await withFetch((url) => { queries.push(url.searchParams.get('query') ?? ''); return new Response('<records/>'); }, async () => {
    assert.equal((await searchDailyTraceCandidates({ ...context, events: [], theme: '' })).candidates.length, 0);
  });
  assert.equal(queries.length, 3);
  await withFetch(() => new Response('broken', { status: 503 }), async () => {
    const result = await searchDailyTraceCandidates({ ...context, events: [], theme: '' });
    assert.equal(result.candidates.length, 0);
    assert.equal(result.providers.gallica, 'failed');
  });
});

test('query builder supports exact and broad field scopes', () => {
  assert.equal(buildGallicaQuery({ kind: 'author', phrase: 'Giacomo Leopardi', field: 'dc.creator' }), '(dc.creator all "Giacomo Leopardi")');
  assert.match(buildGallicaQuery({ kind: 'event', phrase: '1830 canti', operator: 'any' }), /dc\.subject any "1830 canti"/u);
});
