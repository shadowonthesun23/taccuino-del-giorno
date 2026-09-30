import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  buildNasaApodRequestUrl,
  getApodOriginalResolutionUrl,
  mapNasaApodPayload,
  NASA_APOD_ENDPOINT,
  normalizeNasaApodPayload,
} from '../lib/apod.ts';

const validApod = (overrides: Record<string, unknown> = {}) => ({
  date: '2026-09-30',
  media_type: 'image',
  title: 'The Complete Sharpless Catalog: 313 Nebulae',
  explanation: 'A complete and useful explanation.',
  url: 'https://science.nasa.gov/apod/260930/',
  permalink: 'https://science.nasa.gov/apod/260930/',
  hdurl: 'https://assets.science.nasa.gov/apod/sharpless.jpg',
  ...overrides,
});

test('APOD requests use the date-specific path and retain a query-form fallback', () => {
  const requestUrl = new URL(buildNasaApodRequestUrl('2026-09-30', 'existing-key'));
  assert.equal(requestUrl.origin + requestUrl.pathname, `${NASA_APOD_ENDPOINT}/260930`);
  assert.equal(requestUrl.searchParams.has('date'), false);
  assert.equal(requestUrl.searchParams.get('api_key'), 'existing-key');
  assert.equal(requestUrl.searchParams.has('thumbs'), false);
  assert.equal(new URL(buildNasaApodRequestUrl('2026-09-28')).searchParams.has('api_key'), false);
  const queryFallback = new URL(buildNasaApodRequestUrl('2026-09-30', undefined, 'query'));
  assert.equal(queryFallback.origin + queryFallback.pathname, NASA_APOD_ENDPOINT);
  assert.equal(queryFallback.searchParams.get('date'), '2026-09-30');
});

test('the APOD route uses the endpoint builder for both requested dates and the existing yesterday fallback', async () => {
  const route = await readFile(new URL('../app/api/apod/route.ts', import.meta.url), 'utf8');
  assert.match(route, /fetchValidatedApod\(dataIso, apiKey\)/u);
  assert.match(route, /fetchValidatedApod\(yesterdayIso, apiKey\)/u);
  assert.doesNotMatch(route, /api\.nasa\.gov\/planetary\/apod/u);
});

test('APOD image mapping uses hdurl and never treats url or permalink as an image', () => {
  const mapped = mapNasaApodPayload({
    date: '2026-09-28',
    media_type: 'image',
    title: 'Cosmic Latte',
    explanation: 'Description',
    url: 'https://science.nasa.gov/image-article/apod-example/',
    permalink: 'https://science.nasa.gov/image-article/apod-example/',
    hdurl: 'https://assets.science.nasa.gov/apod/full.jpg',
    credit: 'NASA credit',
    copyright: 'Other credit',
    alt: 'A galaxy image',
  });

  assert.equal(mapped.url, 'https://assets.science.nasa.gov/apod/full.jpg');
  assert.equal(mapped.permalink, 'https://science.nasa.gov/image-article/apod-example/');
  assert.equal(mapped.copyright, 'NASA credit');
  assert.equal(mapped.alt, 'A galaxy image');
  assert.equal(getApodOriginalResolutionUrl(mapped), 'https://assets.science.nasa.gov/apod/full.jpg');
});

test('a valid single object is accepted and an array selects only the exact requested date', () => {
  const single = normalizeNasaApodPayload(validApod(), '2026-09-30');
  assert.equal(single?.title, 'The Complete Sharpless Catalog: 313 Nebulae');
  assert.equal(single?.date, '2026-09-30');

  const selected = normalizeNasaApodPayload([
    validApod({ date: '2026-09-29', title: 'Sh2-188: The Shrimp Nebula' }),
    validApod(),
    validApod({ date: '2026-10-01', title: 'Another APOD' }),
  ], '2026-09-30');
  assert.equal(selected?.date, '2026-09-30');
  assert.equal(selected?.title, 'The Complete Sharpless Catalog: 313 Nebulae');
});

test('an array without the requested date is invalid', () => {
  assert.equal(normalizeNasaApodPayload([
    validApod({ date: '2026-09-29' }),
  ], '2026-09-30'), null);
});

test('empty and incomplete 200 payloads are invalid and cannot be processed or cached', async () => {
  assert.equal(normalizeNasaApodPayload({}, '2026-09-30'), null);
  assert.equal(normalizeNasaApodPayload(validApod({ title: ' ' }), '2026-09-30'), null);
  assert.equal(normalizeNasaApodPayload(validApod({ explanation: '' }), '2026-09-30'), null);
  assert.equal(normalizeNasaApodPayload(validApod({ media_type: '' }), '2026-09-30'), null);
  assert.equal(normalizeNasaApodPayload(validApod({ hdurl: '', url: 'https://science.nasa.gov/apod/260930/' }), '2026-09-30'), null);

  const route = await readFile(new URL('../app/api/apod/route.ts', import.meta.url), 'utf8');
  assert.match(route, /const payload: unknown = await response\.json\(\)/u);
  assert.match(route, /const validPayload = normalizeNasaApodPayload\(payload, date\)/u);
  assert.match(route, /if \(!apodPayload\) \{/u);
  assert.ok(route.indexOf('if (!apodPayload) {') < route.indexOf('processApod(apodPayload)'));
  assert.doesNotMatch(route, /await nasaRes\.json\(\) as NasaApodPayload/u);
});

test('valid NASA fields map hdurl to the image and permalink or url to the APOD page', () => {
  const normalized = normalizeNasaApodPayload(validApod(), '2026-09-30');
  assert.ok(normalized);
  const mapped = mapNasaApodPayload(normalized);
  assert.equal(mapped.url, 'https://assets.science.nasa.gov/apod/sharpless.jpg');
  assert.equal(mapped.permalink, 'https://science.nasa.gov/apod/260930/');
});

test('an image thumbnail is a valid fallback when hdurl and a direct image url are unavailable', () => {
  const normalized = normalizeNasaApodPayload(validApod({
    hdurl: '',
    url: 'https://science.nasa.gov/apod/260930/',
    thumbnail_url: 'https://assets.science.nasa.gov/apod/thumbnail.jpg',
  }), '2026-09-30');
  assert.ok(normalized);
  assert.equal(mapNasaApodPayload(normalized).url, 'https://assets.science.nasa.gov/apod/thumbnail.jpg');
  assert.equal(mapNasaApodPayload(normalized).permalink, 'https://science.nasa.gov/apod/260930/');
});

test('an image without hdurl has no page URL in its image field and links to its permalink', () => {
  const mapped = mapNasaApodPayload({
    media_type: 'image',
    url: 'https://science.nasa.gov/image-article/apod-example/',
  });
  assert.equal(mapped.url, '');
  assert.equal(getApodOriginalResolutionUrl(mapped), 'https://science.nasa.gov/image-article/apod-example/');
});

test('video payloads retain their thumbnail and use the APOD page as the destination', () => {
  const mapped = mapNasaApodPayload({
    media_type: 'video',
    url: 'https://science.nasa.gov/image-article/apod-video/',
    thumbnail_url: 'https://assets.science.nasa.gov/apod/video-thumb.jpg',
  });
  assert.equal(mapped.media_type, 'video');
  assert.equal(mapped.url, '');
  assert.equal(mapped.thumbnail_url, 'https://assets.science.nasa.gov/apod/video-thumb.jpg');
  assert.equal(getApodOriginalResolutionUrl(mapped), 'https://science.nasa.gov/image-article/apod-video/');
});

test('the APOD card keeps its video and image fallbacks separate from page links', async () => {
  const component = await readFile(new URL('../app/components/NotebookHome.tsx', import.meta.url), 'utf8');
  assert.match(component, /apod\.media_type === 'video' \?[\s\S]*?apod\.thumbnail_url/u);
  assert.match(component, /editorialMedia\.apod \|\| apod\.url \?[\s\S]*?encodeURIComponent\(apod\.url\)/u);
  assert.match(component, /href=\{getApodOriginalResolutionUrl\(apod\)\}/u);
});

test('the trace title keeps its dedicated class without changing trace data', async () => {
  const component = await readFile(new URL('../app/components/DailyTraceCard.tsx', import.meta.url), 'utf8');
  assert.match(component, /<h3 className="daily-trace-title">\{trace\.title\}<\/h3>/u);
});
