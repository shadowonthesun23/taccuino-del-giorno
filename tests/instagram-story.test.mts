import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  createStoryPreparation, DEFAULT_STORY_FRAMING, dragStoryFraming, instagramStoryContent,
  instagramStoryFilename, instagramStoryIdentity, INSTAGRAM_STORY, normalizeStoryFraming, storyImageGeometry,
} from '../lib/social/instagram-story.ts';
import type { SeasonalArtwork } from '../lib/seasonal-artwork.ts';

const artwork = {
  id: 'saved-artwork', title: 'Quadro salvato', artist: 'Artista salvato', year: 'circa 1890',
  imageUrl: '/images/exact-painting.webp',
} as SeasonalArtwork;

test('Story uses the exact shared artwork and selected date without additional editorial content', () => {
  const content = instagramStoryContent({ date: '2026-09-30', seasonalArtwork: artwork })!;
  assert.strictEqual(content.artwork, artwork);
  assert.equal(content.date, '2026-09-30');
  assert.equal(content.dateLabel, '30 settembre 2026');
  assert.equal(content.seasonLabel, 'Autunno · 273/365');
  assert.equal(content.signature, 'Il giorno da custodire');
  assert.equal(content.website, 'dayatlas.vercel.app');
  assert.deepEqual(Object.keys(content).sort(), ['artwork', 'date', 'dateLabel', 'seasonLabel', 'signature', 'website']);
  const nextArtwork = { ...artwork, id: 'next-artwork' };
  const next = instagramStoryContent({ date: '2028-12-31', seasonalArtwork: nextArtwork })!;
  assert.strictEqual(next.artwork, nextArtwork);
  assert.equal(next.seasonLabel, 'Inverno · 366/366');
  assert.equal(instagramStoryContent({ date: '2026-09-30', seasonalArtwork: null }), null);
  assert.throws(() => instagramStoryContent({ date: '2026-02-30', seasonalArtwork: artwork }), /Data/);
});

test('one canonical 1080×1920 canvas and exact dated JPEG filename', () => {
  assert.deepEqual(INSTAGRAM_STORY, { width: 1080, height: 1920 });
  assert.equal(INSTAGRAM_STORY.width / INSTAGRAM_STORY.height, 9 / 16);
  assert.equal(instagramStoryFilename('2026-09-30'), 'instagram-story-2026-09-30.jpg');
  assert.throws(() => instagramStoryFilename('2026-02-30'), /Data/);
});

test('vertical cover geometry has no blank edges at extreme positions and zoom', () => {
  for (const [width, height] of [[2400, 1000], [800, 2400], [1000, 1000]]) {
    for (const x of [0, 50, 100]) for (const y of [0, 50, 100]) for (const zoom of [1, 2, 3]) {
      const rect = storyImageGeometry(width, height, { x, y, zoom });
      assert.ok(rect.x <= 0 && rect.y <= 0);
      assert.ok(rect.x + rect.width >= 1080 - 1e-9);
      assert.ok(rect.y + rect.height >= 1920 - 1e-9);
      assert.ok(Math.abs(rect.width / rect.height - width / height) < 1e-9);
    }
  }
  assert.deepEqual(normalizeStoryFraming({ x: NaN, y: Infinity, zoom: -2 }), { x: 50, y: 50, zoom: 1 });
  assert.deepEqual(normalizeStoryFraming({ x: -10, y: 120, zoom: 9 }), { x: 0, y: 100, zoom: 3 });
  assert.throws(() => storyImageGeometry(0, 900, DEFAULT_STORY_FRAMING), /Dimensioni/);
  assert.throws(() => storyImageGeometry(Infinity, 900, DEFAULT_STORY_FRAMING), /Dimensioni/);
});

test('drag follows the finger at desktop and mobile preview scales and preserves axes with no overflow', () => {
  const dimensions = { width: 2400, height: 1000 };
  const desktop = dragStoryFraming(dimensions, DEFAULT_STORY_FRAMING, { x: 100, y: 80 }, 1080);
  const mobile = dragStoryFraming(dimensions, DEFAULT_STORY_FRAMING, { x: 25, y: 20 }, 270);
  assert.deepEqual(desktop, mobile);
  assert.ok(desktop.x < 50);
  assert.equal(desktop.y, 50);
  const before = storyImageGeometry(2400, 1000, DEFAULT_STORY_FRAMING);
  const after = storyImageGeometry(2400, 1000, desktop);
  assert.ok(Math.abs(after.x - before.x - 100) < 1e-9);
});

test('opening /social has no Story rasterization; all sections share the same day and date-keyed lifetime', () => {
  const social = readFileSync(new URL('../app/social/SocialClient.tsx', import.meta.url), 'utf8');
  assert.match(social, /<div key=\{date\} id="opera-del-giorno"><InstagramCarousel day=\{day\} \/><InstagramCaption day=\{day\} \/><InstagramStory key=\{instagramStoryIdentity\(day\)\} day=\{day\} \/>/);
  const story = readFileSync(new URL('../app/social/InstagramStory.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(story, /SocialStories|social-preview|type="date"|loadInstagramDay|getSeasonalArtwork\(/);
  assert.equal((story.match(/renderInstagramStoryBlob\(source\)/gu) || []).length, 1);
  assert.match(story, /preparation\.prepare\(\(\) => renderInstagramStoryBlob\(source\), day\.date\)/);
  assert.match(story, /running\.current \|\| !dimensions/);
  assert.match(story, /<img key=\{retry\} className=\{styles\.painting\} src=\{source\}/);
  assert.match(story, /style=\{rect \? \{ left: rect\.x, top: rect\.y, width: rect\.width, height: rect\.height \}/);
});

test('artwork/date identity changes remount Story and discard its JPEG even on same-date updates', () => {
  const day = { date: '2026-09-30', seasonalArtwork: artwork };
  const identity = instagramStoryIdentity(day);
  assert.equal(instagramStoryIdentity({ ...day, seasonalArtwork: { ...artwork } }), identity);
  assert.notEqual(instagramStoryIdentity({ ...day, date: '2026-10-01' }), identity);
  for (const property of ['id', 'imageUrl', 'title', 'artist', 'year'] as const) {
    assert.notEqual(instagramStoryIdentity({ ...day, seasonalArtwork: { ...artwork, [property]: `${artwork[property]}-changed` } }), identity);
  }
  assert.notEqual(instagramStoryIdentity({ ...day, seasonalArtwork: null }), identity);
});

test('concurrent export requests and repeated Save/Share reuse one prepared file', async () => {
  const preparation = createStoryPreparation();
  let renders = 0;
  const render = async () => { renders++; return new Blob(['jpeg'], { type: 'image/jpeg' }); };
  const first = preparation.prepare(render, '2026-09-30');
  const second = preparation.prepare(render, '2026-09-30');
  assert.strictEqual(first, second);
  const [a, b] = await Promise.all([first, second]);
  assert.strictEqual(a, b);
  assert.equal(a.name, 'instagram-story-2026-09-30.jpg');
  assert.strictEqual(await preparation.prepare(render, '2026-09-30'), a);
  assert.equal(renders, 1);
  preparation.invalidate();
  assert.equal(preparation.current(), null);
  const next = await preparation.prepare(render, '2026-10-01');
  assert.equal(next.name, 'instagram-story-2026-10-01.jpg');
  assert.equal(renders, 2);
});

test('failed rendering is retryable; invalid blobs and stale composition cannot be delivered', async () => {
  const preparation = createStoryPreparation();
  await assert.rejects(preparation.prepare(async () => { throw new Error('Raster error'); }, '2026-09-30'), /Raster error/);
  assert.equal(preparation.current(), null);
  await assert.rejects(preparation.prepare(async () => new Blob(['png'], { type: 'image/png' }), '2026-09-30'), /non è valido/);
  let finish!: (blob: Blob) => void;
  const stale = preparation.prepare(() => new Promise(resolve => { finish = resolve; }), '2026-09-30');
  await Promise.resolve();
  preparation.invalidate();
  finish(new Blob(['jpeg'], { type: 'image/jpeg' }));
  await assert.rejects(stale, { name: 'AbortError' });
  assert.equal(preparation.current(), null);
  const valid = await preparation.prepare(async () => new Blob(['jpeg'], { type: 'image/jpeg' }), '2026-10-01');
  assert.equal(valid.name, 'instagram-story-2026-10-01.jpg');
});
