import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { createClient } from '@supabase/supabase-js';
import * as manualDay from '../lib/manual-day.ts';
import * as editorialContent from '../lib/editorial-content.ts';
import { normalizeGuidingTheme } from '../lib/guiding-theme.ts';

const date = '2026-10-09';
const originalTheme = "Le radici e l'universale";
const editedTheme = "L'arte di inventare il vero";
type Route = { GET: (request: Request) => Promise<Response>; PUT: (request: Request) => Promise<Response>; POST: (request: Request) => Promise<Response> };

function fixture(mode: 'manual' | 'automatic' = 'manual') {
  let row = { ...manualDay.createManualDaySkeleton(date), generation_mode: mode, tema_guida: originalTheme,
    autore_giorno: 'Léopold Sédar Senghor', keyword_arte_en: 'roots',
    foto_autore_url: 'https://example.org/portrait.webp', opera_giorno: { titolo: 'Preservata' },
    music_tracks: [{ title: 'Preservato' }], author_works_collection: { title: 'Preservata' } };
  let overrides: editorialContent.EditorialContentOverrides = {};
  const writes: Array<{ table: string; method: string; payload: Record<string, unknown> }> = [];
  const client = createClient('https://example.supabase.co', 'test-key', { global: { fetch: async (input, options) => {
    const url = new URL(String(input));
    const table = url.pathname.split('/').at(-1)!;
    const method = options?.method ?? 'GET';
    if (table === 'author_works_collections') {
      assert.equal(method, 'GET');
      return Response.json([]);
    }
    const payload = options?.body ? JSON.parse(String(options.body)) : {};
    if (method === 'POST') assert.equal(payload.data, date);
    else assert.equal(url.searchParams.get('data'), `eq.${date}`);
    if (method !== 'GET') writes.push({ table, method, payload });
    if (table === 'editorial_media_overrides') {
      assert.equal(method, 'GET');
      return Response.json([]);
    }
    if (table === 'contenuti_giornalieri') {
      if (method === 'POST') {
        row = { ...row, ...payload };
        return new Response(null, { status: 201 });
      }
      if (method === 'PATCH') {
        assert.equal(url.searchParams.get('generation_mode'), 'eq.manual');
        assert.equal(payload.tema_guida, editedTheme);
        row = { ...row, ...payload };
      } else assert.equal(method, 'GET');
      const headers = new Headers(options?.headers);
      return Response.json(headers.get('Accept')?.includes('vnd.pgrst.object') ? row : [row]);
    }
    assert.equal(table, 'editorial_content_overrides');
    if (method === 'POST') {
      overrides = payload.overrides;
      return new Response(null, { status: 201 });
    }
    if (method === 'DELETE') {
      overrides = {};
      return new Response(null, { status: 204 });
    }
    return Response.json([{ overrides }]);
  } } });
  function route(path: string, authorized = true): Route {
    const code = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const exports = {};
    runInNewContext(code, {
      exports, Response, URL, console, process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'test-key', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-public-key' } },
      require: (name: string) => {
        if (name === 'next/server') return { NextResponse: { json: Response.json } };
        if (name === '@/lib/editor-auth') return { getEditorAuthorization: async () => authorized
          ? { ok: true } : { ok: false, status: 401, message: 'Non autorizzato' } };
        if (name === '@/lib/manual-day') return manualDay;
        if (name === '@/lib/editorial-content') return editorialContent;
        if (name === '@/lib/guiding-theme') return { normalizeGuidingTheme };
        if (name === '@/lib/editorial-day') return { resolvePublishedEditorialDay: (row: Record<string, unknown>, overrides: unknown) => {
          const content = row.generation_mode === 'manual' ? {} : editorialContent.sanitizeEditorialContentOverrides(overrides);
          return { data: row.generation_mode === 'manual' ? row : editorialContent.applyEditorialContentOverrides(row as never, content),
            media: {}, crops: {}, content };
        } };
        if (name === '@/lib/editorial-media') return {
          sanitizeEditorialMediaOverrides: () => ({}), sanitizeEditorialMediaCrops: () => ({}),
          getStoredEditorialShareReveals: () => ({}), getStoredEditorialShareStyles: () => ({}), getStoredQuotePortraitConfig: () => ({}),
        };
        if (name === '@/lib/author-metadata') return { getAuthorMetadata: async () => ({ imageUrl: null, birthDate: null, deathDate: null, gender: 'unknown' }) };
        if (name === '@/lib/author-works') return { normalizeAuthorWorksName: (name: string) => name, sanitizeAuthorWorksCollection: () => null };
        if (name === '@/lib/fallback-content') return { getFallbackContent: () => null };
        if (name === '@/lib/supabase/admin') return { createAdminClient: () => client };
        if (name === '@supabase/supabase-js') return { createClient: () => client };
        throw new Error(`Unexpected dependency: ${name}`);
      },
    });
    return exports as Route;
  }
  return { route, writes, row: () => row, overrides: () => overrides };
}

test('manual API saves the title through the existing PUT and reads it after reopening', async () => {
  const f = fixture();
  const route = f.route('../app/api/editor/manual-day/route.ts');
  const before = f.row();
  const response = await route.PUT(new Request('https://example.org/api/editor/manual-day', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: date, content: { ...before, tema_guida: editedTheme } }),
  }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).content.tema_guida, editedTheme);
  const reopened = await f.route('../app/api/editor/manual-day/route.ts').GET(new Request(`https://example.org/api/editor/manual-day?data=${date}`));
  assert.equal(reopened.status, 200);
  assert.equal((await reopened.json()).content.tema_guida, editedTheme);
  assert.equal(f.writes.length, 1);
  assert.equal(f.writes[0].method, 'PATCH');
  assert.deepEqual(f.row().opera_giorno, before.opera_giorno);
  assert.deepEqual(f.row().music_tracks, before.music_tracks);
  assert.deepEqual(f.row().author_works_collection, before.author_works_collection);
  assert.equal(f.row().foto_autore_url, before.foto_autore_url);
});

test('automatic API saves overrides, explicit empty and reset without writing the underlying day', async () => {
  const f = fixture('automatic');
  const before = JSON.stringify(f.row());
  const route = f.route('../app/api/editorial-content/route.ts');
  for (const [overrides, expected] of [[{ tema_guida: editedTheme }, editedTheme], [{ tema_guida: '' }, null], [{}, originalTheme]] as const) {
    const response = await route.POST(new Request('https://example.org/api/editorial-content', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: date, overrides }),
    }));
    assert.equal(response.status, 200);
    const content = { data_odierna: f.row().data_odierna, ...manualDay.sanitizeManualDayContent(f.row()) };
    assert.equal(editorialContent.applyEditorialContentOverrides(content, f.overrides()).tema_guida, expected);
    const publicResponse = await f.route('../app/api/oggi/route.ts').GET(new Request(`https://example.org/api/oggi?data=${date}`));
    assert.equal(publicResponse.status, 200, publicResponse.status === 200 ? '' : await publicResponse.text());
    assert.equal((await publicResponse.json()).tema_guida, expected);
  }
  assert.equal(JSON.stringify(f.row()), before);
  assert.ok(f.writes.every(write => write.table === 'editorial_content_overrides'));
  assert.deepEqual(f.writes.map(write => write.method), ['POST', 'POST', 'DELETE']);
});

test('public manual-day response ignores stale theme overrides', async () => {
  const f = fixture();
  const overrideRoute = f.route('../app/api/editorial-content/route.ts');
  await overrideRoute.POST(new Request('https://example.org/api/editorial-content', {
    method: 'POST', body: JSON.stringify({ data: date, overrides: { tema_guida: editedTheme } }),
  }));
  const response = await f.route('../app/api/oggi/route.ts').GET(new Request(`https://example.org/api/oggi?data=${date}`));
  assert.equal(response.status, 200, response.status === 200 ? '' : await response.text());
  const content = await response.json();
  assert.equal(content.tema_guida, originalTheme);
  assert.deepEqual(content.editorial_content, {});
});

test('theme writes still require editor authentication', async () => {
  const f = fixture();
  const request = () => new Request('https://example.org/api/editorial-content', {
    method: 'POST', body: JSON.stringify({ data: date, overrides: { tema_guida: editedTheme } }),
  });
  assert.equal((await f.route('../app/api/editorial-content/route.ts', false).POST(request())).status, 401);
  assert.equal((await f.route('../app/api/editor/manual-day/route.ts', false).PUT(request())).status, 401);
  assert.equal(f.writes.length, 0);
});

test('snapshot restore normalizes included titles and preserves titles when older snapshots omit them', async () => {
  for (const content of [{ tema_guida: ` “${editedTheme}” ` }, {}]) {
    const f = fixture();
    const response = await f.route('../app/api/editor/restore/route.ts').POST(new Request('https://example.org/api/editor/restore', {
      method: 'POST', body: JSON.stringify({ data: date, contenuto: content }),
    }));
    assert.equal(response.status, 200);
    assert.equal(f.row().tema_guida, Object.hasOwn(content, 'tema_guida') ? editedTheme : originalTheme);
    assert.deepEqual(f.row().opera_giorno, { titolo: 'Preservata' });
    assert.equal(f.writes.length, 1);
    assert.deepEqual(Object.keys(f.writes[0].payload).sort(), Object.hasOwn(content, 'tema_guida') ? ['data', 'tema_guida'] : ['data']);
  }
});
