import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { createClient } from '@supabase/supabase-js';
import { isValidIsoDate } from '../lib/manual-day.ts';
import { editorialQualityWindowStart } from '../lib/editorial-quality.ts';
import * as history from '../lib/editorial-quality-history.ts';

const source = readFileSync(new URL('../app/api/editor/editorial-quality-context/route.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

function routeFor(fetch: typeof globalThis.fetch, options: { authorized?: boolean; setupFailure?: boolean; fastTimeout?: boolean } = {}) {
  let adminCalls = 0;
  const timeouts: number[] = [];
  const exports: { GET?: (request: Request) => Promise<Response> } = {};
  runInNewContext(code, { exports, Response, URL, AbortSignal: {
    timeout(milliseconds: number) { timeouts.push(milliseconds); return AbortSignal.timeout(options.fastTimeout ? 5 : milliseconds); },
  }, require: (name: string) => {
    if (name === 'next/server') return { NextResponse: { json: Response.json } };
    if (name === '@/lib/editor-auth') return { getEditorAuthorization: async () => options.authorized === false
      ? { ok: false, status: 401, message: 'Sessione non valida.' } : { ok: true, userId: 'editor' } };
    if (name === '@/lib/manual-day') return { isValidIsoDate };
    if (name === '@/lib/editorial-quality') return { editorialQualityWindowStart };
    if (name === '@/lib/editorial-quality-history') return history;
    if (name === '@/lib/supabase/admin') return { createAdminClient: () => {
      adminCalls++;
      if (options.setupFailure) throw new Error('Configuration absent');
      return createClient('https://example.supabase.co', 'test-server-key', { db: { retry: false }, global: { fetch } });
    } };
    throw new Error(`Unexpected import: ${name}`);
  } });
  return { get: (date = '2026-10-04') => exports.GET!(new Request(`http://localhost/api/editor/editorial-quality-context?data=${date}`)), adminCalls: () => adminCalls, timeouts };
}

test('quality history requires authorization before database access and stays private on failure', async () => {
  const route = routeFor(async () => { throw new Error('Unexpected DB request'); }, { authorized: false });
  const response = await route.get();
  assert.equal(response.status, 401);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(route.adminCalls(), 0);
});

test('quality history rejects an invalid date before constructing a database client', async () => {
  const route = routeFor(async () => { throw new Error('Unexpected DB request'); });
  const response = await route.get('2026-02-30');
  assert.equal(response.status, 400);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(route.adminCalls(), 0);
});

test('quality history performs two bounded compact projections and respects saved editorial overrides', async () => {
  const urls: URL[] = [];
  const route = routeFor(async (input) => {
    const url = new URL(String(input)); urls.push(url);
    return Response.json(url.pathname.endsWith('/editorial_content_overrides')
      ? [{ data: '2026-10-03', word: 'Retaggio', poet: null, poem_source: 'Nuova poesia', quote_text: '', quote_author: null, avvenimenti: [] }]
      : [{ data: '2026-10-03', autore_giorno: 'Thomas Wolfe', word: 'Memoria', poet: 'Walt Whitman', poem_source: 'Vecchia poesia', quote_text: 'Vecchia citazione', quote_author: 'Thomas Wolfe', avvenimenti: ['1900 — Un evento'], music_title: 'Brano', music_author: 'Compositore', music_genre: 'Jazz' }]);
  });
  const response = await route.get();
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(body.recentWords, [{ date: '2026-10-03', word: 'Retaggio' }]);
  assert.deepEqual(body.recentPoems, [{ date: '2026-10-03', author: 'Walt Whitman', source: 'Nuova poesia' }]);
  assert.deepEqual(body.recentQuotes, []);
  assert.deepEqual(body.recentEvents, []);
  assert.equal(body.recentMusic[0].genre, 'Jazz');
  assert.equal(urls.length, 2);
  assert.deepEqual(route.timeouts, [8_000]);
  for (const url of urls) {
    assert.deepEqual(url.searchParams.getAll('data'), ['gte.2026-07-06', 'lt.2026-10-04']);
    assert.equal(url.searchParams.get('limit'), '90');
    assert.equal(url.searchParams.get('order'), 'data.desc');
    assert.doesNotMatch(url.searchParams.get('select')!, /bibbia|poesia->>testo|poesia->>nota|imageUrl|motivo|definizione/u);
  }
});

test('quality history returns compact empties when there are no previous days', async () => {
  const route = routeFor(async () => Response.json([]));
  const response = await route.get();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { date: '2026-10-04', recentMusic: [], recentWords: [], recentPoems: [], recentAuthors: [], recentQuotes: [], recentEvents: [] });
});

for (const failingTable of ['contenuti_giornalieri', 'editorial_content_overrides']) test(`a failed ${failingTable} query does not present partial history as complete`, async () => {
  const route = routeFor(async (input) => String(input).includes(`/rest/v1/${failingTable}`)
    ? Response.json({ message: 'Unavailable' }, { status: 500 }) : Response.json([]));
  const response = await route.get();
  assert.equal(response.status, 502);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.match(await response.text(), /Storico editoriale non disponibile/u);
});

test('quality history contains configuration and request exceptions without exposing secrets', async () => {
  const route = routeFor(async () => { throw new Error('PRIVATE_SETUP_DETAIL'); }, { setupFailure: true });
  const response = await route.get();
  assert.equal(response.status, 502);
  assert.doesNotMatch(await response.text(), /PRIVATE_|Configuration/u);
});

test('quality history gives hanging reads a shared abort deadline', async () => {
  const route = routeFor(async (_input, init) => new Promise((_resolve, reject) => {
    const abort = () => reject(new DOMException('Aborted', 'AbortError'));
    if (init?.signal?.aborted) abort();
    else init?.signal?.addEventListener('abort', abort, { once: true });
  }), { fastTimeout: true });
  const keepAlive = setTimeout(() => {}, 100);
  try {
    const response = await route.get();
    assert.equal(response.status, 502);
    assert.deepEqual(route.timeouts, [8_000]);
  } finally { clearTimeout(keepAlive); }
});
