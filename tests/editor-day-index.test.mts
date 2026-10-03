import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { createClient } from '@supabase/supabase-js';

const source = readFileSync(new URL('../app/api/editor/day-index/route.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

function routeFor(fetch: typeof globalThis.fetch, authorized = true) {
  let adminCalls = 0;
  const exports: { GET?: (request: Request) => Promise<Response> } = {};
  runInNewContext(code, { exports, Response, AbortSignal, require: (name: string) => {
    if (name === 'next/server') return { NextResponse: { json: Response.json } };
    if (name === '@/lib/editor-auth') return { getEditorAuthorization: async () => authorized
      ? { ok: true, userId: 'editor' } : { ok: false, status: 401, message: 'Sessione non valida.' } };
    if (name === '@/lib/supabase/admin') return { createAdminClient: () => {
      adminCalls++;
      return createClient('https://example.supabase.co', 'test-server-key', { global: { fetch } });
    } };
    throw new Error(`Unexpected import: ${name}`);
  } });
  return { get: () => exports.GET!(new Request('http://localhost/api/editor/day-index')), adminCalls: () => adminCalls };
}

test('index requires Editor authorization before creating a database client', async () => {
  const route = routeFor(async () => { throw new Error('Database must not be reached'); }, false);
  const response = await route.get();
  assert.equal(response.status, 401);
  assert.equal(route.adminCalls(), 0);
});

test('index paginates past 1000 rows, includes future days, and returns only date and author', async () => {
  const rows = Array.from({ length: 1201 }, (_, i) => ({ data: new Date(Date.UTC(2029, 0, 1 - i)).toISOString().slice(0, 10), autore_giorno: ` Autore ${i} ` }));
  const urls: URL[] = [];
  const route = routeFor(async (input) => {
    const url = new URL(String(input));
    urls.push(url);
    const start = Number(url.searchParams.get('offset'));
    const count = Number(url.searchParams.get('limit'));
    return Response.json(rows.slice(start, start + count));
  });
  const response = await route.get();
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(data.length, 1201);
  assert.deepEqual(data[0], { data: '2029-01-01', autore_giorno: 'Autore 0' });
  assert.equal(data.at(-1).data, rows.at(-1)!.data);
  assert.equal(urls.length, 3);
  for (const url of urls) {
    assert.equal(url.pathname, '/rest/v1/contenuti_giornalieri');
    assert.equal(url.searchParams.get('select'), 'data,autore_giorno');
    assert.equal(url.searchParams.get('order'), 'data.desc');
    assert.equal(url.searchParams.has('data'), false);
  }
  assert.ok(data.every((row: object) => Object.keys(row).join(',') === 'data,autore_giorno'));
});

test('a failed later page returns an error rather than a misleading partial index', async () => {
  let calls = 0;
  const route = routeFor(async () => ++calls === 1
    ? Response.json(Array.from({ length: 500 }, () => ({ data: '2026-10-03', autore_giorno: 'Thomas Wolfe' })))
    : Response.json({ message: 'upstream unavailable' }, { status: 503 }));
  const response = await route.get();
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: 'Indice delle giornate non disponibile.' });
});
