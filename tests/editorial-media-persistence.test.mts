import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { createClient } from '@supabase/supabase-js';
import * as media from '../lib/editorial-media.ts';
import * as persistence from '../lib/editorial-media-persistence.ts';

const date = '2026-10-08';
const crop = { x: 30, y: 65, zoom: 1.2 };
const reveals = { saint: { mode: 'manual', variant: 'wide-reveal', imageOffsetX: 12, imageOffsetY: -7, imageScale: 1.1 } };
const styles = { poem: { classic: true, material: true, defaultStyle: 'material' } };
const portrait = { darkPreset: 'slide', signature: { mode: 'uploaded', imageUrl: 'data:image/png;base64,AA==', post: { x: 42, y: 68, scale: 1 } } };
const original = {
  data: date, updated_at: '2026-10-08T00:00:00.000Z',
  overrides: { autore: 'https://example.org/drawing.webp', autore_source: 'https://example.org/source.jpg',
    poesia: 'https://example.org/poet.jpg', poesia_artwork_author: 'Fotografo', _archive_portrait: { untouched: true } },
  crops: { tavola_autore: crop, autore_archivio: { x: 35, y: 70, zoom: 1.2 },
    share_reveals: reveals, share_styles: styles, quote_portrait: portrait, legacy_crop: { retained: true } },
};
type Row = { data: string; updated_at: string | null; overrides: Record<string, unknown>; crops: Record<string, unknown> };

function database(initial: Row | null = structuredClone(original), options: { concurrent?: boolean; conflict?: boolean; fail?: boolean } = {}) {
  let row = initial, reads = 0, barrierResolve: (() => void) | undefined;
  const barrier = new Promise<void>(resolve => { barrierResolve = resolve; });
  const writes: { method: string; url: URL; body: Row }[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(String(input)), method = init?.method ?? 'GET';
    if (options.fail) return Response.json({ message: 'Database unavailable' }, { status: 400 });
    if (url.pathname.endsWith('/contenuti_giornalieri')) return Response.json([{ autore_giorno: 'Figura' }]);
    assert.equal(url.searchParams.get('data'), method === 'POST' ? null : `eq.${date}`);
    if (method === 'GET') {
      const snapshot = structuredClone(row);
      reads++;
      if (options.concurrent && reads <= 2) {
        if (reads === 2) barrierResolve!();
        await barrier;
      }
      return Response.json(snapshot ? [snapshot] : []);
    }
    const body = JSON.parse(String(init?.body));
    writes.push({ method, url, body });
    if (method === 'POST') {
      if (row) return Response.json({ code: '23505', message: 'duplicate date' }, { status: 409 });
      row = body; return Response.json(null, { status: 201 });
    }
    assert.equal(method, 'PATCH', 'Empty resets retain a versioned row, never a DELETE or upsert.');
    const expected = row?.updated_at == null ? 'is.null' : `eq.${row.updated_at}`;
    if (options.conflict || url.searchParams.get('updated_at') !== expected) return Response.json([]);
    row = { ...row!, ...body }; return Response.json([{ data: date }]);
  };
  const client = createClient('https://example.supabase.co', 'test-service-key', { global: { fetch }, auth: { persistSession: false } });
  const save = (patch: media.EditorialMediaPatch) => persistence.persistEditorialMediaPatch(client, date, patch, AbortSignal.timeout(5000), async pending => pending);
  return { save, fetch, row: () => row, writes, reads: () => reads };
}

test('media publication preserves the complete share namespaces verbatim, including legacy fields', async () => {
  const fixture = structuredClone(original);
  Object.assign(fixture.crops.quote_portrait, { darkPreset: 'contours', future: 'preserved' });
  const db = database(fixture);
  await db.save({ overrides: { opera: 'https://example.org/art.jpg' }, crops: { tavola_santi: crop } });
  for (const key of ['share_reveals', 'share_styles', 'quote_portrait'] as const) assert.deepEqual(db.row()?.crops[key], fixture.crops[key]);
  assert.deepEqual(db.row()?.overrides, { opera: 'https://example.org/art.jpg' });
  assert.deepEqual(db.row()?.crops.tavola_santi, crop);
  assert.equal(db.row()?.crops.tavola_autore, undefined);
});

test('share-only publication preserves all original media, internal portrait metadata and crop JSON', async () => {
  const db = database();
  await db.save({ shareReveals: {}, shareStyles: { saint: { classic: true, material: false, defaultStyle: 'classic' } }, quotePortrait: {} });
  assert.deepEqual(db.row()?.overrides, original.overrides);
  for (const key of ['tavola_autore', 'autore_archivio', 'legacy_crop'] as const) assert.deepEqual(db.row()?.crops[key], original.crops[key]);
  assert.equal(db.row()?.crops.share_reveals, undefined);
  assert.equal(db.row()?.crops.quote_portrait, undefined);
});

test('omission preserves each section; explicit null and empty values clear only that section', async () => {
  for (const patch of [{ quotePortrait: null }, { shareReveals: {} }, { shareStyles: null }, { crops: {} }, { overrides: null }]) {
    const db = database();
    const saved = await db.save(patch);
    const expected = media.mergeEditorialMediaPatch(original, patch);
    assert.deepEqual(saved, expected);
    if (!('overrides' in patch)) assert.deepEqual(saved.overrides, original.overrides);
    if (!('crops' in patch)) assert.deepEqual(saved.crops.tavola_autore, crop);
  }
});

test('independent resets keep the opposite domain and do not mutate their input', async () => {
  const previous = structuredClone(original);
  const mediaReset = media.mergeEditorialMediaPatch(original, { overrides: {}, crops: {} });
  assert.deepEqual(mediaReset.overrides, {});
  assert.deepEqual(mediaReset.crops.share_reveals, reveals);
  assert.deepEqual(mediaReset.crops.quote_portrait, portrait);
  const sharesReset = media.mergeEditorialMediaPatch(original, { shareReveals: {}, shareStyles: {}, quotePortrait: {} });
  assert.deepEqual(sharesReset.overrides, original.overrides);
  assert.deepEqual(sharesReset.crops, { tavola_autore: crop, autore_archivio: original.crops.autore_archivio, legacy_crop: original.crops.legacy_crop });
  assert.deepEqual(original, previous);
});

test('simultaneous Media and Share writes re-read the winning version and preserve both updates', async () => {
  const db = database(structuredClone(original), { concurrent: true });
  await Promise.all([db.save({ overrides: { opera: 'https://example.org/new.jpg' }, crops: { tavola_santi: crop } }),
    db.save({ quotePortrait: { darkPreset: 'normal' } })]);
  assert.deepEqual(db.row()?.overrides, { opera: 'https://example.org/new.jpg' });
  assert.deepEqual(db.row()?.crops.tavola_santi, crop);
  assert.deepEqual(db.row()?.crops.quote_portrait, { darkPreset: 'normal' });
  assert.ok(db.reads() >= 3);
  assert.ok(db.writes.every(write => write.url.searchParams.has('updated_at')));
});

test('simultaneous first inserts resolve the unique-date conflict without overwriting either domain', async () => {
  const db = database(null, { concurrent: true });
  await Promise.all([db.save({ overrides: { opera: 'https://example.org/new.jpg' } }), db.save({ shareStyles: styles })]);
  assert.deepEqual(db.row()?.overrides, { opera: 'https://example.org/new.jpg' });
  assert.deepEqual(db.row()?.crops.share_styles, styles);
  assert.equal(db.writes.filter(write => write.method === 'POST').length, 2);
});

test('a persistent concurrent conflict fails safely and does not report a successful publication', async () => {
  const db = database(structuredClone(original), { conflict: true });
  await assert.rejects(db.save({ overrides: {} }), persistence.EditorialMediaConflict);
  assert.deepEqual(db.row(), original);
  assert.equal(db.reads(), 4);
});

test('nullable legacy versions and completely empty rows remain compatible', async () => {
  const db = database({ ...structuredClone(original), updated_at: null });
  await db.save({ overrides: {}, crops: {}, shareReveals: {}, shareStyles: {}, quotePortrait: {} });
  assert.equal(db.writes[0].url.searchParams.get('updated_at'), 'is.null');
  assert.deepEqual(db.row()?.overrides, {});
  assert.deepEqual(db.row()?.crops, { legacy_crop: original.crops.legacy_crop });
  const empty = database(null);
  await empty.save({ overrides: {}, crops: {} });
  assert.deepEqual(empty.row()?.crops, {});
  assert.ok(empty.row()?.updated_at);
});

const routeSource = readFileSync(new URL('../app/api/editorial-media/route.ts', import.meta.url), 'utf8');
const routeCode = ts.transpileModule(routeSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function route(db: ReturnType<typeof database>, authorized = true) {
  let preparations = 0;
  const exports: { POST?: (request: Request) => Promise<Response> } = {};
  runInNewContext(routeCode, { exports, Response, AbortSignal, console: { error() {} },
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'test-key' } },
    require: (name: string) => {
      if (name === 'next/server') return { NextResponse: { json: Response.json } };
      if (name === '@/lib/editorial-media') return media;
      if (name === '@/lib/editorial-media-persistence') return persistence;
      if (name === '@/lib/editor-auth') return { getEditorAuthorization: async () => authorized ? { ok: true } : { ok: false, status: 401, message: 'Denied' } };
      if (name === '@/lib/archive-portrait-server') return { prepareEditorialArchivePortrait: async (_date: string, _author: string, _db: unknown, pending: unknown) => { preparations++; return pending; } };
      if (name === '@supabase/supabase-js') return { createClient: () => createClient('https://example.supabase.co', 'test-key', { global: { fetch: db.fetch } }) };
      throw new Error(name);
    },
  });
  return { post: (payload: unknown) => exports.POST!(new Request('http://localhost/api/editorial-media', { method: 'POST', body: JSON.stringify(payload) })), preparations: () => preparations };
}

test('the actual API authorizes and validates before reading or writing any data', async () => {
  const db = database();
  assert.equal((await route(db, false).post({ data: date, overrides: {} })).status, 401);
  const handler = route(db);
  for (const value of [null, [], { data: '2026-02-30' }]) assert.equal((await handler.post(value)).status, 400);
  assert.equal(db.reads(), 0); assert.equal(db.writes.length, 0);
});

test('Share API avoids media preparation and returns the complete published document for the selected date', async () => {
  const db = database(), handler = route(db);
  const response = await handler.post({ data: date, quotePortrait: {} });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data, date);
  assert.deepEqual(body.overrides, media.sanitizeEditorialMediaOverrides(original.overrides));
  assert.deepEqual(body.crops, media.sanitizeEditorialMediaCrops(original.crops));
  assert.deepEqual(body.quotePortrait, {});
  assert.equal(handler.preparations(), 0);
});

test('Media API sanitizes supplied fields and shares remain untouched', async () => {
  const db = database(), handler = route(db);
  const response = await handler.post({ data: date, overrides: { opera: 'javascript:alert(1)' }, crops: { tavola_santi: { x: 999, y: -3, zoom: 50 } } });
  assert.equal(response.status, 200);
  assert.deepEqual(db.row()?.overrides, {});
  assert.deepEqual(db.row()?.crops.tavola_santi, { x: 100, y: 0, zoom: 3 });
  assert.deepEqual(db.row()?.crops.quote_portrait, portrait);
  assert.equal(handler.preparations(), 1);
});

test('API reports concurrency and database failures without changing the published document', async () => {
  const conflict = database(structuredClone(original), { conflict: true });
  assert.equal((await route(conflict).post({ data: date, quotePortrait: {} })).status, 409);
  assert.deepEqual(conflict.row(), original);
  const failed = database(structuredClone(original), { fail: true });
  assert.equal((await route(failed).post({ data: date, quotePortrait: {} })).status, 500);
  assert.deepEqual(failed.row(), original);
});
