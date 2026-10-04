import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { createClient } from '@supabase/supabase-js';
import { isValidIsoDate } from '../lib/manual-day.ts';
import { LEGACY_MUSIC_TRACK, serializeMusicTracks } from '../lib/music-tracks.ts';

const source = readFileSync(new URL('../app/api/music-tracks/route.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

function routeFor(fetch: typeof globalThis.fetch, authorized = true) {
  let databaseClients = 0;
  const exports: { POST?: (request: Request) => Promise<Response> } = {};
  runInNewContext(code, {
    exports, Response, AbortSignal, console,
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'test-server-key' } },
    require: (name: string) => {
      if (name === 'next/server') return { NextResponse: { json: Response.json } };
      if (name === '@/lib/editor-auth') return { getEditorAuthorization: async () => authorized
        ? { ok: true, userId: 'editor' } : { ok: false, status: 401, message: 'Sessione non valida.' } };
      if (name === '@/lib/manual-day') return { isValidIsoDate };
      if (name === '@/lib/music-tracks') return { serializeMusicTracks };
      if (name === '@supabase/supabase-js') return { createClient: () => {
        databaseClients++;
        return createClient('https://example.supabase.co', 'test-server-key', { global: { fetch } });
      } };
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return {
    post: (payload: unknown) => exports.POST!(new Request('http://localhost/api/music-tracks', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    })),
    databaseClients: () => databaseClients,
  };
}

test('music saving requires Editor authorization before creating any database client', async () => {
  const route = routeFor(async () => { throw new Error('Database must not be reached'); }, false);
  assert.equal((await route.post({ data: '2026-10-04', tracks: [LEGACY_MUSIC_TRACK] })).status, 401);
  assert.equal(route.databaseClients(), 0);
});

test('invalid dates, URLs and duplicate tracks are rejected before a database write', async () => {
  const route = routeFor(async () => { throw new Error('Database must not be reached'); });
  for (const payload of [null, { data: '2026-02-30', tracks: [] }, { data: '2026-10-04' },
    { data: '2026-10-04', tracks: [{ ...LEGACY_MUSIC_TRACK, audioUrl: 'javascript:alert(1)' }] },
    { data: '2026-10-04', tracks: [LEGACY_MUSIC_TRACK, LEGACY_MUSIC_TRACK] }]) {
    assert.equal((await route.post(payload)).status, 400);
  }
  assert.equal(route.databaseClients(), 0);
});

test('Editor saves the ordered collection by PATCH of only music_tracks for the exact selected date', async () => {
  const collection = [LEGACY_MUSIC_TRACK, { ...LEGACY_MUSIC_TRACK, id: 'synthetic-evening', title: 'Synthetic evening', moment: 'La mia sera', sourceUrl: 'https://example.org/evening' }];
  let calls = 0;
  const route = routeFor(async (input, options) => {
    calls++;
    const url = new URL(String(input));
    assert.equal(url.pathname, '/rest/v1/contenuti_giornalieri');
    assert.equal(url.searchParams.get('data'), 'eq.2026-10-04');
    assert.equal(url.searchParams.get('select'), 'data');
    assert.equal(options?.method, 'PATCH');
    assert.deepEqual(JSON.parse(String(options?.body)), { music_tracks: collection });
    assert.ok(options?.signal);
    return Response.json([{ data: '2026-10-04' }]);
  });
  const response = await route.post({ data: ' 2026-10-04 ', tracks: collection });
  assert.equal(response.status, 200);
  assert.equal(calls, 1);
  assert.deepEqual(await response.json(), { ok: true, data: '2026-10-04', tracks: collection });
});

test('removing the final moment persists an explicit empty collection', async () => {
  const route = routeFor(async (_input, options) => {
    assert.deepEqual(JSON.parse(String(options?.body)), { music_tracks: [] });
    return Response.json([{ data: '2026-10-04' }]);
  });
  const response = await route.post({ data: '2026-10-04', tracks: [] });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).tracks, []);
});

test('a missing day is reported without inserting or upserting one', async () => {
  let calls = 0;
  const route = routeFor(async (_input, options) => {
    calls++;
    assert.equal(options?.method, 'PATCH');
    return Response.json([]);
  });
  const response = await route.post({ data: '2026-10-04', tracks: [LEGACY_MUSIC_TRACK] });
  assert.equal(response.status, 404);
  assert.match(await response.text(), /Crea prima la giornata/);
  assert.equal(calls, 1);
});

test('an unapplied migration produces an actionable Editor error', async () => {
  const route = routeFor(async () => Response.json({ code: 'PGRST204', message: 'Missing music_tracks column', details: null, hint: null }, { status: 400 }));
  const response = await route.post({ data: '2026-10-04', tracks: [LEGACY_MUSIC_TRACK] });
  assert.equal(response.status, 503);
  assert.match(await response.text(), /Applica prima la migration/);
});
