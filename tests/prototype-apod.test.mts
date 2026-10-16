import assert from 'node:assert/strict';
import test from 'node:test';
import type { ApodData } from '../lib/types.ts';
import { getPrototypeApodContent, loadPrototypeApod } from '../app/prototipo-mobile/prototype-apod.ts';

const image: ApodData = { date: '2026-10-15', media_type: 'image', url: 'https://example.com/image.jpg',
  hdurl: 'https://example.com/large.jpg', thumbnail_url: 'https://example.com/small.jpg', copyright: 'Real credit',
  title_en: 'Original title', title_it: 'Titolo tradotto', explanation_en: 'Original explanation', explanation_it: 'Testo tradotto' };

test('APOD presentation keeps the original title, existing translation and lightweight preview', () => {
  assert.deepEqual(getPrototypeApodContent(image, 'IT'), { title: 'Original title', translatedTitle: 'Titolo tradotto',
    image: image.thumbnail_url, explanation: 'Testo tradotto' });
  assert.equal(getPrototypeApodContent(image, 'FR').explanation, 'Original explanation');
  assert.equal(getPrototypeApodContent(image, 'IT', '/real-editorial.jpg').image, '/real-editorial.jpg');
  assert.equal(getPrototypeApodContent({ ...image, thumbnail_url: undefined }, 'EN').image, image.url);
});

test('videos use only authentic thumbnails; unavailable media never produces an invented image', () => {
  const video = { ...image, media_type: 'video', url: 'https://example.com/video', thumbnail_url: undefined };
  assert.equal(getPrototypeApodContent(video, 'IT').image, '');
  assert.equal(getPrototypeApodContent({ ...video, thumbnail_url: image.thumbnail_url }, 'IT').image, image.thumbnail_url);
  assert.equal(getPrototypeApodContent(null, 'IT').image, '');
});

test('summary and reading share one validated request and cache per selected date', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async input => { calls++; assert.equal(input, '/api/apod?data=2026-10-15'); return Response.json(image); };
  try {
    const [summary, reader] = await Promise.all([loadPrototypeApod(image.date), loadPrototypeApod(image.date)]);
    assert.deepEqual(summary, image); assert.deepEqual(reader, image); assert.equal(calls, 1);
    await loadPrototypeApod(image.date); assert.equal(calls, 1);
  } finally { globalThis.fetch = originalFetch; }
});

test('wrong-date and invalid responses receive the Home retry and remain unavailable', async () => {
  const originalFetch = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = async input => { urls.push(String(input)); return Response.json(urls.length === 1 ? image : {}); };
  try {
    assert.equal(await loadPrototypeApod('2026-10-14'), null);
    assert.deepEqual(urls, ['/api/apod?data=2026-10-14', '/api/apod?data=2026-10-14&refresh=1']);
  } finally { globalThis.fetch = originalFetch; }
});
