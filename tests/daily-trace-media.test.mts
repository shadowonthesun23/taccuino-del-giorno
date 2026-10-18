import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import sharp from 'sharp';
import { validateDailyTraceUpload } from '../lib/daily-trace-upload.ts';
import { dailyTraceStoragePath, getDailyTraceStorageUrl, isDailyTraceStorageUrl } from '../lib/daily-trace-storage.ts';
import { getRenderableImageUrl } from '../lib/editorial-media.ts';
import { getRenderableDailyTrace, sanitizeDailyTrace } from '../lib/manual-day.ts';
import { getDailyTraceLayout, getDailyTraceMediaState } from '../app/components/daily-trace-media-state.ts';

test('trace layout uses natural proportions, with a stable near-square band and text-length choice', () => {
  assert.equal(getDailyTraceLayout(1600, 900, 'Breve'), 'stacked');
  assert.equal(getDailyTraceLayout(600, 514, 'Breve'), 'stacked'); // Venera 4
  assert.equal(getDailyTraceLayout(758, 883, 'Lungo '.repeat(100)), 'portrait'); // Wilde, 16 October
  assert.equal(getDailyTraceLayout(800, 1200, 'Lungo '.repeat(100)), 'portrait');
  for (const width of [950, 1000, 1050]) {
    assert.equal(getDailyTraceLayout(width, 1000, 'Breve'), 'portrait');
    assert.equal(getDailyTraceLayout(width, 1000, 'Lungo '.repeat(100)), 'stacked');
  }
  assert.equal(getDailyTraceLayout(0, 0, 'Breve'), 'stacked');
});

async function imageFile(format: 'jpeg' | 'png' | 'webp', type = `image/${format}`) {
  const buffer = await sharp({ create: { width: 120, height: 180, channels: 3, background: '#ede2cd' } })
    .toFormat(format)
    .toBuffer();
  return new File([Uint8Array.from(buffer)], `document.${format}`, { type });
}

test('JPEG, PNG and WebP uploads become decodable WebP without cropping', async () => {
  for (const format of ['jpeg', 'png', 'webp'] as const) {
    const result = await validateDailyTraceUpload(await imageFile(format));
    assert.equal(result.ok, true, format);
    if (!result.ok) continue;
    assert.deepEqual([result.asset.width, result.asset.height], [120, 180]);
    assert.equal((await sharp(result.asset.buffer).metadata()).format, 'webp');
  }
});

test('upload applies EXIF orientation and scales down without cropping', async () => {
  const buffer = await sharp({ create: { width: 3_000, height: 1_500, channels: 3, background: '#ede2cd' } })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
  const result = await validateDailyTraceUpload(new File([Uint8Array.from(buffer)], 'scan.jpg', { type: 'image/jpeg' }));
  assert.equal(result.ok, true);
  if (result.ok) assert.deepEqual([result.asset.width, result.asset.height], [1_200, 2_400]);
});

test('non-images, mismatched MIME, corrupt images and oversized uploads are rejected', async () => {
  assert.equal((await validateDailyTraceUpload(new File(['hello'], 'note.txt', { type: 'text/plain' }))).ok, false);
  assert.equal((await validateDailyTraceUpload(await imageFile('png', 'image/jpeg'))).ok, false);
  assert.equal((await validateDailyTraceUpload(new File(['broken'], 'broken.png', { type: 'image/png' }))).ok, false);
  assert.equal((await validateDailyTraceUpload(new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' }))).ok, false);
});

test('daily trace Storage paths and public URLs are date-scoped and directly renderable', () => {
  const previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://day-atlas.supabase.co';
  try {
    const path = dailyTraceStoragePath('2026-09-26', '123e4567-e89b-42d3-a456-426614174000');
    const url = getDailyTraceStorageUrl(path);
    assert.equal(path, 'daily-trace/2026-09-26/123e4567-e89b-42d3-a456-426614174000.webp');
    assert.equal(url, 'https://day-atlas.supabase.co/storage/v1/object/public/daily-trace-media/daily-trace/2026-09-26/123e4567-e89b-42d3-a456-426614174000.webp');
    assert.equal(isDailyTraceStorageUrl(url), true);
    assert.equal(getRenderableImageUrl(url), url);
    assert.equal(sanitizeDailyTrace({ enabled: true, title: 'Brevetto', imageUrl: url }).imageUrl, url);
    assert.equal(getRenderableDailyTrace({ enabled: true, title: 'Brevetto', imageUrl: url })?.title, 'Brevetto');
    assert.equal(getRenderableImageUrl('https://upload.wikimedia.org/example.jpg'), '/api/image-proxy?url=https%3A%2F%2Fupload.wikimedia.org%2Fexample.jpg');
    assert.equal(isDailyTraceStorageUrl('https://other.supabase.co/storage/v1/object/public/daily-trace-media/daily-trace/2026-09-26/123e4567-e89b-42d3-a456-426614174000.webp'), false);
  } finally {
    if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl;
  }
});

test('the Editor upload route keeps authorization, date validation and non-upsert storage', async () => {
  const route = await readFile(new URL('../app/api/editor/daily-trace-media/route.ts', import.meta.url), 'utf8');
  assert.match(route, /getEditorAuthorization\(request\)/u);
  assert.match(route, /isValidIsoDate\(dataIso\)/u);
  assert.match(route, /upsert: false/u);
  assert.match(route, /contentType: 'image\/webp'/u);
});

test('a runtime image failure keeps the valid card in placeholder state', async () => {
  const trace = { enabled: true, title: 'Brevetto', imageUrl: 'https://example.com/scan.jpg' };
  assert.equal(getDailyTraceMediaState(trace, trace.imageUrl, ''), 'image');
  assert.equal(getDailyTraceMediaState(trace, trace.imageUrl, trace.imageUrl), 'placeholder');
  assert.equal(getDailyTraceMediaState({ ...trace, imageUrl: '' }, '', ''), 'hidden');
  assert.equal(getDailyTraceMediaState({ ...trace, title: '' }, trace.imageUrl, trace.imageUrl), 'hidden');
  const card = await readFile(new URL('../app/components/DailyTraceCard.tsx', import.meta.url), 'utf8');
  assert.match(card, /onError=\{\(\) => setFailedImageUrl\(imageUrl\)\}/u);
  assert.match(card, /mediaState === 'hidden'/u);
  assert.match(card, /hasImage \? \([\s\S]*?daily-trace-missing/u);
});

test('the trace card keeps bookmarking and source links without enabling image export', async () => {
  const card = await readFile(new URL('../app/components/DailyTraceCard.tsx', import.meta.url), 'utf8');
  const sharedCardProps = card.slice(card.indexOf('<Card'), card.indexOf('>\n      <div className="daily-trace-layout"'));
  assert.doesNotMatch(sharedCardProps, /\b(?:filename|exportDate)\s*=/u);
  assert.match(sharedCardProps, /isSaved=\{isSaved\}/u);
  assert.match(sharedCardProps, /onToggleSaved=\{onToggleSaved\}/u);
  assert.match(card, /trace\.linkUrl\s*\?\s*\([\s\S]*?target="_blank"[\s\S]*?rel="noopener noreferrer"/u);
});
