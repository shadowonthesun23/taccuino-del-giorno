import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import {
  museumCuratorialDetailToDatabase,
  museumCuratorialRowFromDatabase,
  validateMuseumCuratorialImport,
  type MuseumCuratorialDetail,
} from '../lib/museum-curatorial-archive.ts';
import {
  getMuseumCuratorialImportImpactSignature,
  saveMuseumCuratorialDetailsAndReadBack,
} from '../lib/museum-curatorial-editor.ts';
import { EMPTY_SEASONAL_ARTWORK_CONFIG, getAllSeasonalArtworkCatalog } from '../lib/seasonal-artwork.ts';

test('server requires a fresh explicit impact confirmation before an obsolete UUID bundle can overwrite saved state', async () => {
  const source = readFileSync(new URL('../app/api/editor/museum-curatorial-details/route.ts', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const api = {} as Record<string, (...args: never[]) => unknown>;
  const catalog = getAllSeasonalArtworkCatalog(EMPTY_SEASONAL_ARTWORK_CONFIG);
  const example = JSON.parse(readFileSync(new URL('../docs/examples/museum-curatorial-details.v1.json', import.meta.url), 'utf8')) as { details: MuseumCuratorialDetail[] };
  const saved = { ...example.details[0]!, status: 'published' as const, origin: 'json' as const };
  const actor = '00000000-0000-4000-8000-000000000100';
  const initialRow = museumCuratorialDetailToDatabase(saved, actor) as Record<string, unknown>;
  let rows: Array<Record<string, unknown>> = [initialRow];
  let rpcCalls = 0;
  const table = {
    select() { return this; },
    order: async () => ({ data: rows, error: null }),
    then(resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) {
      return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
    },
  };
  const dependencies: Record<string, unknown> = {
    'next/server': { NextResponse: { json: (value: unknown, init?: ResponseInit) => new Response(JSON.stringify(value), init) } },
    '@/lib/editor-auth': { getEditorAuthorization: async () => ({ ok: true, userId: actor }) },
    '@/lib/museum-curatorial-archive': await import('../lib/museum-curatorial-archive.ts'),
    '@/lib/museum-curatorial-editor': await import('../lib/museum-curatorial-editor.ts'),
    '@/lib/seasonal-artwork': await import('../lib/seasonal-artwork.ts'),
    '@/lib/seasonal-artwork-server': { readSeasonalArtworkConfig: async () => ({ config: EMPTY_SEASONAL_ARTWORK_CONFIG, storageReady: true }) },
    '@/lib/supabase/admin': { createAdminClient: () => ({
      from: () => table,
      rpc: async (name: string, args: { p_rows: Array<Record<string, unknown>> }) => {
        assert.equal(name, 'import_museum_curatorial_details');
        rpcCalls += 1;
        rows = [...rows.filter((row) => !args.p_rows.some((incoming) => incoming.id === row.id)), ...args.p_rows];
        return { data: args.p_rows, error: null };
      },
    }) },
  };
  runInNewContext(code, { exports: api, Response, URL, require: (name: string) => dependencies[name] });

  const obsolete = {
    ...saved,
    status: 'draft' as const,
    focus: { ...saved.focus, focusX: Math.min(0.9, saved.focus.focusX + 0.07) },
  };
  const preview = validateMuseumCuratorialImport({ schemaVersion: 1, details: [obsolete] }, catalog, [saved]);
  assert.deepEqual(preview.errors, []);
  const body = JSON.stringify({ schemaVersion: 1, details: [obsolete] });
  const url = 'https://local.test/api/editor/museum-curatorial-details';
  const post = (signature?: string) => (api.POST as (request: Request) => Promise<Response>)(new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(signature ? { 'X-Confirm-Existing-Curatorial-Impact': signature } : {}) },
    body,
  }));

  const firstAttempt = await post();
  assert.equal(firstAttempt.status, 409);
  const warning = await firstAttempt.json() as { impacts: Array<{ status?: unknown; geometry: boolean }> };
  assert.equal(warning.impacts[0]?.geometry, true);
  assert.deepEqual(warning.impacts[0]?.status, { from: 'published', to: 'draft' });
  assert.equal(rpcCalls, 0);
  assert.equal(museumCuratorialRowFromDatabase(rows[0]!)?.status, 'published');

  const staleAcknowledgement = await post('outdated-review');
  assert.equal(staleAcknowledgement.status, 409);
  assert.equal(rpcCalls, 0);

  const signature = getMuseumCuratorialImportImpactSignature(preview.details, [saved]);
  const confirmed = await post(signature);
  assert.equal(confirmed.status, 200);
  assert.equal(rpcCalls, 1);
  const persisted = museumCuratorialRowFromDatabase(rows[0]!);
  assert.equal(persisted?.status, 'draft');
  assert.equal(persisted?.focus.focusX, obsolete.focus.focusX);

  const published = { ...obsolete, status: 'published' as const, focus: { ...obsolete.focus, focusX: 0.41, focusY: 0.62 } };
  const transport = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const request = new Request(new URL(String(input), url), {
      method,
      headers: init?.headers,
      ...(method === 'GET' ? {} : { body: init?.body as BodyInit | null }),
    });
    return (api[method] as (request: Request) => Promise<Response>)(request);
  }) as typeof fetch;
  const readback = await saveMuseumCuratorialDetailsAndReadBack(transport, [published], published.id);
  assert.equal(readback.publicationVerified, true);
  const verified = museumCuratorialRowFromDatabase(rows[0]!);
  assert.equal(verified?.status, 'published');
  assert.equal(verified?.focus.focusX, 0.41);
  assert.equal(verified?.focus.focusY, 0.62);
  assert.equal(rpcCalls, 2);
});
