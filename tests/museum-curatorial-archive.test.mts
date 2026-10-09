import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import {
  getLegacyMuseumCuratorialDetails,
  museumCuratorialDetailToObservation,
  museumCuratorialDetailToDatabase,
  museumCuratorialDetailsToBundle,
  sameMuseumCuratorialContent,
  validateMuseumCuratorialImport,
  withMuseumCuratorialPrototypes,
  type MuseumCuratorialDetail,
} from '../lib/museum-curatorial-archive.ts';
import { MUSEUM_GUIDED_OBSERVATIONS } from '../lib/museum-guided-observation.ts';
import { EMPTY_SEASONAL_ARTWORK_CONFIG, getAllSeasonalArtworkCatalog, getSeasonalArtworkById } from '../lib/seasonal-artwork.ts';

const example = JSON.parse(readFileSync(new URL('../docs/examples/museum-curatorial-details.v1.json', import.meta.url), 'utf8')) as unknown;
const catalog = getAllSeasonalArtworkCatalog(EMPTY_SEASONAL_ARTWORK_CONFIG);
const legacy = getLegacyMuseumCuratorialDetails();

test('the versioned example exactly preserves the three approved prototype notes and measurements', () => {
  const preview = validateMuseumCuratorialImport(example, catalog, []);
  assert.deepEqual(preview.errors, []);
  assert.deepEqual(preview.warnings, []);
  assert.equal(preview.details.length, 3);
  assert.equal(preview.newCount, 3);
  assert.equal(preview.changeCount, 3);
  for (const detail of legacy) {
    const fromBundle = preview.details.find((item) => item.artworkId === detail.artworkId);
    const original = MUSEUM_GUIDED_OBSERVATIONS[detail.artworkId];
    assert.ok(fromBundle);
    assert.equal(fromBundle.id, detail.id);
    assert.equal(fromBundle.title, original.title);
    assert.equal(fromBundle.note, original.note);
    assert.deepEqual(fromBundle.sources, [{ label: original.sourceLabel, url: original.sourceUrl }]);
    assert.deepEqual(fromBundle.focus, original.focus);
    assert.deepEqual(fromBundle.irisRadii, original.irisRadii);
    assert.deepEqual(fromBundle.referenceImage, original.referenceImage);
  }
});

test('re-import is idempotent by stable UUID, and edits are counted as updates', () => {
  const first = validateMuseumCuratorialImport(example, catalog, []);
  const second = validateMuseumCuratorialImport(example, catalog, first.details);
  assert.deepEqual(second.errors, []);
  assert.equal(second.newCount, 0);
  assert.equal(second.updateCount, 0);
  assert.equal(second.unchangedCount, 3);
  assert.equal(second.changeCount, 0);
  const changedBundle = structuredClone(example) as { schemaVersion: number; details: Array<Record<string, unknown>> };
  changedBundle.details[0]!.note = `${String(changedBundle.details[0]!.note)} Correzione curatoriale.`;
  const changed = validateMuseumCuratorialImport(changedBundle, catalog, first.details);
  assert.deepEqual(changed.errors, []);
  assert.equal(changed.updateCount, 1);
  assert.equal(changed.unchangedCount, 2);
  assert.equal(changed.changeCount, 1);
  assert.equal(sameMuseumCuratorialContent(first.details[0]!, changed.details[0]!), false);
  const orderedTranslationsA = { ...first.details[0]!, translations: { EN: { title: 'Title' }, FR: { note: 'Note' } } };
  const orderedTranslationsB = { ...first.details[0]!, translations: { FR: { note: 'Note' }, EN: { title: 'Title' } } };
  assert.equal(sameMuseumCuratorialContent(orderedTranslationsA, orderedTranslationsB), true);
});

test('local prototypes do not count as saved updates and disappear per artwork after saving', () => {
  const fresh = validateMuseumCuratorialImport(example, catalog, []);
  const saved = [fresh.details[0]!];
  assert.equal(validateMuseumCuratorialImport(example, catalog, []).newCount, 3);
  assert.equal(validateMuseumCuratorialImport(example, catalog, saved).newCount, 2);
  assert.equal(validateMuseumCuratorialImport(example, catalog, saved).unchangedCount, 1);
  const visible = withMuseumCuratorialPrototypes(saved);
  assert.equal(visible.length, 3);
  assert.equal(visible.filter((detail) => detail.artworkId === saved[0]!.artworkId).length, 1);
  assert.equal(visible.filter((detail) => detail.origin === 'legacy').length, 2);
  const draft = { ...saved[0]!, status: 'draft' as const };
  assert.equal(withMuseumCuratorialPrototypes([draft]).find((detail) => detail.artworkId === draft.artworkId)?.status, 'draft');
});

test('one import supports several details on one work and a group spanning works', () => {
  const base = validateMuseumCuratorialImport(example, catalog, []).details;
  const chaseExtra: MuseumCuratorialDetail = {
    ...base[0]!, id: '00000000-0000-4000-8000-000000000004', title: 'Il secchiello rosso',
    note: 'Una nuova osservazione visiva del dettaglio nell’immagine.', evidence: 'visual', status: 'draft',
    isPrimary: false, contentClass: 'descriptive', origin: 'json',
    focus: { ...base[0]!.focus, focusX: base[0]!.focus.focusX + 0.02 },
  };
  const incoming = [base[0]!, chaseExtra, base[1]!, base[2]!];
  const preview = validateMuseumCuratorialImport({ schemaVersion: 1, details: incoming }, catalog, []);
  assert.deepEqual(preview.errors, []);
  assert.equal(preview.details.length, 4);
  assert.equal(preview.newCount, 4);
});

test('strict validation rejects unknown artwork ids, malformed text, bad sources, radii, duplicate ids and duplicate content', () => {
  const original = (example as { details: Array<Record<string, unknown>> }).details[0]!;
  const unknownArtwork = structuredClone(original); unknownArtwork.artworkId = 'not-in-the-catalog';
  const badSource = structuredClone(original); badSource.sources = [{ label: 'Source', url: 'http://insecure.example' }];
  const badFocus = structuredClone(original); badFocus.focus = { focusX: 1.2, focusY: 0.5, radiusX: 0.1, radiusY: 0.1 };
  const badIris = structuredClone(original); badIris.irisRadii = { radiusX: 0.3, radiusY: 0.3 };
  const badNote = structuredClone(original); badNote.note = '';
  const badStatus = structuredClone(original); badStatus.status = 'active';
  const noPrimary = structuredClone(original); delete noPrimary.isPrimary;
  for (const entry of [unknownArtwork, badSource, badFocus, badIris, badNote, badStatus, noPrimary]) {
    const result = validateMuseumCuratorialImport({ schemaVersion: 1, details: [entry] }, catalog, []);
    assert.ok(result.errors.length > 0);
  }
  assert.ok(validateMuseumCuratorialImport({ schemaVersion: 2, details: [original] }, catalog, []).errors.length > 0);
  assert.ok(validateMuseumCuratorialImport({ schemaVersion: 1, details: [] }, catalog, []).errors.length > 0);
  const duplicateId = validateMuseumCuratorialImport({ schemaVersion: 1, details: [original, structuredClone(original)] }, catalog, []);
  assert.ok(duplicateId.errors.some((error) => error.includes('id duplicato')));
  const duplicateContent = structuredClone(original); duplicateContent.id = '00000000-0000-4000-8000-000000000004';
  const duplicateSemantic = validateMuseumCuratorialImport({ schemaVersion: 1, details: [original, duplicateContent] }, catalog, []);
  assert.ok(duplicateSemantic.errors.some((error) => error.includes('record duplicato')));
});

test('a primary transfer must include the current primary in the same atomic bundle', () => {
  const existing = validateMuseumCuratorialImport(example, catalog, []).details[0]!;
  const replacement: MuseumCuratorialDetail = {
    ...existing, id: '00000000-0000-4000-8000-000000000004', title: 'Un altro particolare',
    focus: { ...existing.focus, focusX: existing.focus.focusX + 0.04 }, origin: 'json',
  };
  const conflict = validateMuseumCuratorialImport({ schemaVersion: 1, details: [replacement] }, catalog, [existing]);
  assert.ok(conflict.errors.some((error) => error.includes('esiste già un dettaglio principale attivo')));
  const transfer = validateMuseumCuratorialImport({ schemaVersion: 1, details: [
    { ...existing, status: 'draft' }, replacement,
  ] }, catalog, [existing]);
  assert.deepEqual(transfer.errors, []);
  assert.equal(transfer.updateCount, 1);
  assert.equal(transfer.newCount, 1);
});

test('translations are optional and only valid authored language fields are accepted', () => {
  const details = validateMuseumCuratorialImport(example, catalog, []).details;
  const translated = { ...details[0]!, translations: { EN: { title: 'Beside the parasol' } } };
  const converted = museumCuratorialDetailToObservation(translated, translated.referenceImage.src);
  assert.equal(converted?.translations?.EN?.title, 'Beside the parasol');
  const invalid = { ...details[0]!, translations: { XX: { note: 'Unknown locale' } } };
  const preview = validateMuseumCuratorialImport({ schemaVersion: 1, details: [invalid] }, catalog, []);
  assert.ok(preview.errors.some((error) => error.includes('translations')));
  const dbRow = museumCuratorialDetailToDatabase(details[0]!, '00000000-0000-4000-8000-000000000100');
  assert.equal(dbRow.artwork_id, details[0]!.artworkId);
  assert.deepEqual(dbRow.translations, {});
});

test('replaced artwork images produce a verification warning and cannot activate stale measurements', () => {
  const detail = validateMuseumCuratorialImport(example, catalog, []).details[0]!;
  const replacedCatalog = catalog.map((artwork) => artwork.id === detail.artworkId
    ? { ...artwork, imageUrl: '/images/seasonal/replaced-image.webp' }
    : artwork);
  const preview = validateMuseumCuratorialImport({ schemaVersion: 1, details: [detail] }, replacedCatalog, []);
  assert.deepEqual(preview.errors, []);
  assert.ok(preview.warnings.some((warning) => warning.includes('richiede verifica')));
  assert.equal(museumCuratorialDetailToObservation(detail, '/images/seasonal/replaced-image.webp'), undefined);
  assert.equal(museumCuratorialDetailToObservation({ ...detail, status: 'draft' }, detail.referenceImage.src), undefined);
  assert.equal(museumCuratorialDetailToObservation({ ...detail, isPrimary: false }, detail.referenceImage.src), undefined);
});

test('exports omit database audit timestamps and round-trip temporary prototype rows', () => {
  const original = legacy[0]!;
  const withAudit = { ...original, createdAt: '2026-10-09T12:00:00.000Z', updatedAt: '2026-10-09T12:00:00.000Z' };
  const exported = museumCuratorialDetailsToBundle([withAudit]);
  assert.equal(exported.details[0]?.origin, 'json');
  assert.equal('createdAt' in (exported.details[0] ?? {}), false);
  assert.equal('updatedAt' in (exported.details[0] ?? {}), false);
  const roundTrip = validateMuseumCuratorialImport(exported, catalog, []);
  assert.deepEqual(roundTrip.errors, []);
  assert.equal(roundTrip.details[0]?.note, original.note);
});

test('the Editor preview remains usable while persistent GET and save are disabled if the table is missing', async () => {
  const routeSource = readFileSync(new URL('../app/api/editor/museum-curatorial-details/route.ts', import.meta.url), 'utf8');
  const routeCode = ts.transpileModule(routeSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const api = {} as Record<string, (...args: never[]) => unknown>;
  let rpcCalled = false;
  let authorized = true;
  const databaseError = new Error('relation does not exist');
  const dependencies: Record<string, unknown> = {
    'next/server': { NextResponse: { json: (value: unknown, init?: ResponseInit) => new Response(JSON.stringify(value), init) } },
    '@/lib/editor-auth': { getEditorAuthorization: async () => authorized
      ? ({ ok: true, userId: '00000000-0000-4000-8000-000000000100' })
      : ({ ok: false, status: 401, message: 'Editor authentication required.' }) },
    '@/lib/museum-curatorial-archive': await import('../lib/museum-curatorial-archive.ts'),
    '@/lib/seasonal-artwork': await import('../lib/seasonal-artwork.ts'),
    '@/lib/seasonal-artwork-server': { readSeasonalArtworkConfig: async () => ({ config: EMPTY_SEASONAL_ARTWORK_CONFIG, storageReady: true }) },
    '@/lib/supabase/admin': { createAdminClient: () => ({
      from: () => ({
        select() { return this; },
        order: async () => ({ data: null, error: databaseError }),
        then(resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) {
          return Promise.resolve({ data: null, error: databaseError }).then(resolve, reject);
        },
      }),
      rpc: async () => { rpcCalled = true; return { data: [], error: null }; },
    }) },
  };
  runInNewContext(routeCode, { exports: api, Response, URL, require: (name: string) => dependencies[name] });
  const response = await (api.GET as (request: Request) => Promise<Response>)(new Request('https://local.test/api/editor/museum-curatorial-details'));
  const payload = await response.json() as { available: boolean; catalogReady: boolean; records: unknown[]; message: string };
  assert.equal(response.status, 200);
  assert.equal(payload.available, false);
  assert.equal(payload.catalogReady, true);
  assert.equal(payload.records.length, 3);
  assert.match(payload.message, /validare e vedere l’anteprima JSON/u);
  const postResponse = await (api.POST as (request: Request) => Promise<Response>)(new Request('https://local.test/api/editor/museum-curatorial-details', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(example),
  }));
  assert.equal(postResponse.status, 503);
  assert.equal(rpcCalled, false);
  authorized = false;
  const unauthorized = await (api.POST as (request: Request) => Promise<Response>)(new Request('https://local.test/api/editor/museum-curatorial-details', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(example),
  }));
  assert.equal(unauthorized.status, 401);
  assert.equal(rpcCalled, false);
});

test('the Museum route serves the matching local demo note if its table has not been migrated', async () => {
  const routeSource = readFileSync(new URL('../app/api/museum/curatorial-detail/route.ts', import.meta.url), 'utf8');
  const routeCode = ts.transpileModule(routeSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const api = {} as Record<string, (...args: never[]) => unknown>;
  const query = {
    select() { return this; }, eq() { return this; },
    then(resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) {
      return Promise.resolve({ data: null, error: new Error('relation does not exist') }).then(resolve, reject);
    },
  };
  const dependencies: Record<string, unknown> = {
    'next/server': { NextResponse: { json: (value: unknown, init?: ResponseInit) => new Response(JSON.stringify(value), init) } },
    '@/lib/museum-curatorial-archive': await import('../lib/museum-curatorial-archive.ts'),
    '@/lib/museum-guided-observation': await import('../lib/museum-guided-observation.ts'),
    '@/lib/seasonal-artwork': { getSeasonalArtworkById },
    '@/lib/seasonal-artwork-server': { readSeasonalArtworkConfig: async () => ({ config: EMPTY_SEASONAL_ARTWORK_CONFIG, storageReady: true }) },
    '@/lib/supabase/admin': { createAdminClient: () => ({ from: () => query }) },
  };
  runInNewContext(routeCode, { exports: api, Response, URL, require: (name: string) => dependencies[name] });
  const response = await (api.GET as (request: Request) => Promise<Response>)(new Request('https://local.test/api/museum/curatorial-detail?artworkId=chase-gathering-autumn-flowers'));
  const payload = await response.json() as { available: boolean; detail: MuseumCuratorialDetail | null };
  assert.equal(response.status, 200);
  assert.equal(payload.available, false);
  assert.equal(payload.detail?.note, MUSEUM_GUIDED_OBSERVATIONS['chase-gathering-autumn-flowers']?.note);
  const noPrototype = await (api.GET as (request: Request) => Promise<Response>)(new Request('https://local.test/api/museum/curatorial-detail?artworkId=botticelli-primavera'));
  const emptyPayload = await noPrototype.json() as { detail: unknown };
  assert.equal(emptyPayload.detail, null);
});

test('isolated Editor route mock distinguishes prototypes, saved rows, re-imports and write protection', async () => {
  const source = readFileSync(new URL('../app/api/editor/museum-curatorial-details/route.ts', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const api = {} as Record<string, (...args: never[]) => unknown>;
  const actor = '00000000-0000-4000-8000-000000000100';
  let authorized = true;
  let rows: Array<Record<string, unknown>> = [];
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
    '@/lib/editor-auth': { getEditorAuthorization: async () => authorized
      ? ({ ok: true, userId: actor }) : ({ ok: false, status: 401, message: 'Unauthorized' }) },
    '@/lib/museum-curatorial-archive': await import('../lib/museum-curatorial-archive.ts'),
    '@/lib/seasonal-artwork': await import('../lib/seasonal-artwork.ts'),
    '@/lib/seasonal-artwork-server': { readSeasonalArtworkConfig: async () => ({ config: EMPTY_SEASONAL_ARTWORK_CONFIG, storageReady: true }) },
    '@/lib/supabase/admin': { createAdminClient: () => ({
      from: () => table,
      rpc: async (_name: string, args: { p_rows: Array<Record<string, unknown>> }) => {
        rpcCalls += 1;
        rows = [...rows.filter((row) => !args.p_rows.some((incoming) => incoming.id === row.id)), ...args.p_rows];
        return { data: args.p_rows, error: null };
      },
    }) },
  };
  runInNewContext(code, { exports: api, Response, URL, require: (name: string) => dependencies[name] });
  const url = 'https://local.test/api/editor/museum-curatorial-details';
  const get = async () => (await (api.GET as (request: Request) => Promise<Response>)(new Request(url))).json() as Promise<{ records: MuseumCuratorialDetail[] }>;
  const write = async (method: 'POST' | 'PUT', body: unknown) => (api[method] as (request: Request) => Promise<Response>)(new Request(url, {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }));
  assert.equal((await get()).records.filter((record) => record.origin === 'legacy').length, 3);
  assert.equal((await write('POST', example)).status, 200);
  assert.equal(rows.length, 3);
  assert.equal((await get()).records.filter((record) => record.origin === 'legacy').length, 0);
  assert.equal((await write('POST', example)).status, 200);
  assert.equal(rows.length, 3);
  const edited = structuredClone(example) as { schemaVersion: number; details: MuseumCuratorialDetail[] };
  edited.details[0]!.note += ' Revisione di prova.';
  assert.equal((await write('PUT', { schemaVersion: 1, details: [edited.details[0]] })).status, 200);
  assert.equal((await get()).records.find((record) => record.id === edited.details[0]!.id)?.note, edited.details[0]!.note);
  const conflict = { ...edited.details[0]!, id: '00000000-0000-4000-8000-000000000004', title: 'Secondo principale' };
  assert.equal((await write('POST', { schemaVersion: 1, details: [conflict] })).status, 400);
  assert.equal(rows.length, 3);
  authorized = false;
  assert.equal((await write('POST', example)).status, 401);
  assert.equal(rpcCalls, 3);
});

test('Museum route uses the prototype only for an artwork with no saved rows', async () => {
  const source = readFileSync(new URL('../app/api/museum/curatorial-detail/route.ts', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const api = {} as Record<string, (...args: never[]) => unknown>;
  let rows: Array<Record<string, unknown>> = [];
  const table = {
    select() { return this; }, eq() { return this; },
    then(resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) {
      return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
    },
  };
  const dependencies: Record<string, unknown> = {
    'next/server': { NextResponse: { json: (value: unknown, init?: ResponseInit) => new Response(JSON.stringify(value), init) } },
    '@/lib/museum-curatorial-archive': await import('../lib/museum-curatorial-archive.ts'),
    '@/lib/museum-guided-observation': await import('../lib/museum-guided-observation.ts'),
    '@/lib/seasonal-artwork': { getSeasonalArtworkById },
    '@/lib/seasonal-artwork-server': { readSeasonalArtworkConfig: async () => ({ config: EMPTY_SEASONAL_ARTWORK_CONFIG, storageReady: true }) },
    '@/lib/supabase/admin': { createAdminClient: () => ({ from: () => table }) },
  };
  runInNewContext(code, { exports: api, Response, URL, require: (name: string) => dependencies[name] });
  const get = async () => {
    const response = await (api.GET as (request: Request) => Promise<Response>)(new Request('https://local.test/api/museum/curatorial-detail?artworkId=chase-gathering-autumn-flowers'));
    return response.json() as Promise<{ available: boolean; detail: MuseumCuratorialDetail | null }>;
  };
  assert.equal((await get()).detail?.origin, 'legacy');
  const saved = validateMuseumCuratorialImport(example, catalog, []).details[0]!;
  rows = [museumCuratorialDetailToDatabase({ ...saved, status: 'draft' }, '00000000-0000-4000-8000-000000000100')];
  assert.equal((await get()).detail, null);
  rows = [museumCuratorialDetailToDatabase(saved, '00000000-0000-4000-8000-000000000100')];
  assert.equal((await get()).detail?.origin, 'json');
  assert.equal((await get()).available, true);
});

test('the migration keeps the catalog singular and protects one active primary with RLS and one RPC', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261009120000_create_museum_curatorial_details.sql', import.meta.url), 'utf8');
  assert.match(sql, /artwork_id text not null/u);
  assert.doesNotMatch(sql, /create table[^;]*artworks/u);
  assert.match(sql, /where status = 'published' and is_primary/u);
  assert.match(sql, /enable row level security/u);
  assert.match(sql, /revoke all on table[^;]*from public, anon, authenticated/u);
  assert.match(sql, /function public\.import_museum_curatorial_details\(p_rows jsonb, p_actor uuid\)/u);
  assert.match(sql, /on conflict \(id\) do update/u);
  assert.match(sql, /grant execute on function public\.import_museum_curatorial_details[^;]*to service_role/u);
});
