import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { ARCHIVE_PORTRAIT_KEY, archivePortraitHash, createArchivePortraitVariant } from '../lib/archive-portrait-image.ts';
import { ensureArchivePortraitVariant, prepareEditorialArchivePortrait, scheduleArchivePortraitVariant } from '../lib/archive-portrait-server.ts';
import { sanitizeEditorialMediaOverrides } from '../lib/editorial-media.ts';

const date = '2026-10-03';
const author = 'Thomas Wolfe';
const source = `data:image/png;base64,${(await sharp({ create: { width: 24, height: 24, channels: 3, background: '#987654' } }).png().toBuffer()).toString('base64')}`;
const saved = { ...await createArchivePortraitVariant(source), authorHash: archivePortraitHash(author) };
const metadata = async () => ({ imageUrl: source, birthDate: null, deathDate: null, gender: 'unknown' as const });

function database(overrides?: Record<string, unknown>, settings: { failure?: string; conflict?: boolean; currentAuthor?: string } = {}) {
  const writes: { method: string; body: Record<string, unknown>; url: URL }[] = [];
  const row = overrides ? { overrides, updated_at: '2026-10-03T00:00:00.000Z', crops: { opera: { x: 12, y: 34, zoom: 1 } } } : null;
  const client = createClient('https://example.supabase.co', 'test-service-key', {
    auth: { persistSession: false },
    global: { fetch: async (input, init) => {
      const url = new URL(String(input));
      const method = init?.method ?? 'GET';
      if (settings.failure === method) return Response.json({ message: 'Test failure' }, { status: 400 });
      if (method !== 'GET') {
        writes.push({ method, body: JSON.parse(String(init?.body)), url });
        if (settings.conflict) return Response.json([]);
        return Response.json([{ data: date }]);
      }
      return Response.json(url.pathname.endsWith('/contenuti_giornalieri')
        ? [{ autore_giorno: settings.currentAuthor ?? author }] : row ? [row] : []);
    } },
  });
  return { client, row, writes };
}

test('same source and author reuse the variant without conversion or writes', async () => {
  const db = database({ [ARCHIVE_PORTRAIT_KEY]: saved });
  const result = await ensureArchivePortraitVariant(date, author, db.client, {
    metadata, createVariant: async () => { throw new Error('Must not convert'); },
  });
  assert.equal(result.status, 'ready');
  if (result.status === 'ready') assert.equal(result.reused, true);
  assert.equal(db.writes.length, 0);
});

test('automatic portrait is prepared and inserted before its first Archive read', async () => {
  const db = database();
  const result = await ensureArchivePortraitVariant(date, author, db.client, { metadata });
  assert.equal(result.status, 'ready');
  assert.equal(db.writes[0].method, 'POST');
  const overrides = db.writes[0].body.overrides as Record<string, unknown>;
  assert.deepEqual(overrides[ARCHIVE_PORTRAIT_KEY], saved);
});

test('thumbnail update preserves every existing override and leaves crops untouched', async () => {
  const original = { opera: 'https://example.com/art', musica: 'https://example.com/music', internal: { keep: true } };
  const db = database(original);
  assert.equal((await ensureArchivePortraitVariant(date, author, db.client, { metadata })).status, 'ready');
  const write = db.writes[0];
  assert.equal(write.method, 'PATCH');
  assert.equal(write.url.searchParams.get('updated_at'), `eq.${db.row?.updated_at}`);
  assert.deepEqual(write.body.overrides, { ...original, [ARCHIVE_PORTRAIT_KEY]: saved });
  assert.equal(write.body.crops, undefined);
});

test('manual image has priority and does not request automatic metadata', async () => {
  const db = database({ autore: source });
  const result = await ensureArchivePortraitVariant(date, author, db.client, {
    metadata: async () => { throw new Error('Must not fetch metadata'); },
  });
  assert.equal(result.status, 'ready');
  if (result.status === 'ready') assert.equal(result.variant.sourceHash, archivePortraitHash(source));
});

test('changing source regenerates, while changing author invalidates an old automatic binding', async () => {
  const changed = `data:image/png;base64,${(await sharp({ create: { width: 24, height: 24, channels: 3, background: '#123456' } }).png().toBuffer()).toString('base64')}`;
  const db = database({ [ARCHIVE_PORTRAIT_KEY]: saved });
  const result = await ensureArchivePortraitVariant(date, author, db.client, { metadata: async () => ({ ...await metadata(), imageUrl: changed }) });
  assert.equal(result.status, 'ready');
  if (result.status === 'ready') {
    assert.equal(result.reused, false);
    assert.equal(result.variant.sourceHash, archivePortraitHash(changed));
  }
  const oldAuthor = database({ [ARCHIVE_PORTRAIT_KEY]: saved });
  const missing = await ensureArchivePortraitVariant(date, 'Different author', oldAuthor.client, {
    persist: false, reuseAutomatic: true, metadata: async () => ({ ...await metadata(), imageUrl: null }),
  });
  assert.equal(missing.status, 'missing');
});

test('null and empty portrait return missing without writes or conversion', async () => {
  for (const imageUrl of [null, '']) {
    const db = database();
    const result = await ensureArchivePortraitVariant(date, author, db.client, {
      metadata: async () => ({ ...await metadata(), imageUrl }),
    });
    assert.equal(result.status, 'missing');
    assert.equal(db.writes.length, 0);
  }
});

test('invalid, unreachable and failed database operations remain best effort', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const invalid = await ensureArchivePortraitVariant(date, author, database().client, {
    metadata: async () => ({ ...await metadata(), imageUrl: 'not-an-image' }),
  });
  assert.equal(invalid.status, 'missing');
  const unreachable = await ensureArchivePortraitVariant(date, author, database().client, {
    metadata, createVariant: async () => { throw new Error('Download unavailable'); },
  });
  assert.equal(unreachable.status, 'failed');
  for (const failure of ['GET', 'POST', 'PATCH']) {
    const db = database(failure === 'PATCH' ? { musica: 'saved' } : undefined, { failure });
    assert.equal((await ensureArchivePortraitVariant(date, author, db.client, { metadata })).status, 'failed');
  }
  assert.equal(warn.mock.callCount(), 4);
});

test('concurrent editorial update and changed day author prevent overwriting', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const conflict = database({ opera: 'saved' }, { conflict: true });
  assert.equal((await ensureArchivePortraitVariant(date, author, conflict.client, { metadata })).status, 'failed');
  assert.ok(conflict.writes[0].url.searchParams.has('updated_at'));
  const changedDay = database({}, { currentAuthor: 'Different author' });
  assert.equal((await ensureArchivePortraitVariant(date, author, changedDay.client, { metadata })).status, 'failed');
  assert.equal(changedDay.writes.length, 0);
});

test('other media and crop-only saves preserve the internal automatic portrait', async () => {
  const db = database();
  for (const publicOverrides of [
    {
      opera: 'https://example.com/art',
      musica: 'https://example.com/music',
      apod: 'https://example.com/space',
      santi_artwork_author: 'Raffaello Sanzio',
      santi_artwork_title: 'Trasfigurazione',
      santi_artwork_source: 'Pinacoteca Vaticana',
    },
    {},
  ]) {
    const pending = await prepareEditorialArchivePortrait(date, author, db.client, publicOverrides, { [ARCHIVE_PORTRAIT_KEY]: saved });
    assert.deepEqual(pending, { ...publicOverrides, [ARCHIVE_PORTRAIT_KEY]: saved });
    assert.deepEqual(sanitizeEditorialMediaOverrides(pending), publicOverrides);
  }
  assert.equal(db.writes.length, 0);
});

test('editorial manual change replaces thumbnail and same manual source reuses it', async () => {
  const oldSource = `data:image/png;base64,${(await sharp({ create: { width: 24, height: 24, channels: 3, background: '#abcdef' } }).png().toBuffer()).toString('base64')}`;
  const oldVariant = { ...await createArchivePortraitVariant(oldSource), authorHash: archivePortraitHash(author) };
  const previous = { autore: oldSource, [ARCHIVE_PORTRAIT_KEY]: oldVariant };
  const db = database();
  const pending = await prepareEditorialArchivePortrait(date, author, db.client, { autore: source }, previous);
  assert.deepEqual(pending[ARCHIVE_PORTRAIT_KEY], saved);
  assert.notDeepEqual(pending[ARCHIVE_PORTRAIT_KEY], oldVariant);
  const unchanged = await prepareEditorialArchivePortrait(date, author, db.client, { autore: source, opera: 'art' }, { autore: source, [ARCHIVE_PORTRAIT_KEY]: saved });
  assert.deepEqual(unchanged[ARCHIVE_PORTRAIT_KEY], saved);
});

test('removing manual portrait cannot accidentally keep its thumbnail as automatic', async () => {
  const db = database();
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 404 });
  try {
    const pending = await prepareEditorialArchivePortrait(date, author, db.client, {}, { autore: source, [ARCHIVE_PORTRAIT_KEY]: saved });
    assert.deepEqual(pending, {});
  } finally { globalThis.fetch = oldFetch; }
});

test('scheduled thumbnail failure or scheduling failure never throws into day publication', async (t) => {
  t.mock.method(console, 'warn', () => {});
  let task: (() => Promise<void>) | undefined;
  const db = database(undefined, { failure: 'GET' });
  scheduleArchivePortraitVariant(date, author, db.client, (callback) => { task = callback; });
  assert.equal(db.writes.length, 0);
  assert.ok(task);
  await assert.doesNotReject(task());
  assert.doesNotThrow(() => scheduleArchivePortraitVariant(date, author, db.client, () => { throw new Error('after unavailable'); }));
  const route = readFileSync(new URL('../app/api/generate/route.ts', import.meta.url), 'utf8');
  assert.ok(route.indexOf('scheduleArchivePortraitVariant(dataIso') > route.indexOf('if (error) {\n      console.error("Errore Supabase durante upsert:"'));
  assert.match(route, /scheduleArchivePortraitVariant\(dataIso, getGeneratedAuthor\(\{ autore_giorno: finalizedData.autore_giorno \}\), supabase, after\)/);
});
