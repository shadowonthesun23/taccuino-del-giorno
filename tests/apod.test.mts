import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { stripHtmlToPlainText } from '../lib/server/apod-text.ts';
import {
  buildNasaApodRequestUrl,
  getApodOriginalResolutionUrl,
  isValidApodData,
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

test('NASA markup becomes plain text while preserving anchor labels and emphasis content', () => {
  assert.equal(stripHtmlToPlainText('<a href="https://example.org">Robert Eder</a>'), 'Robert Eder');
  assert.equal(stripHtmlToPlainText('<strong>Explanation:</strong> <a href="https://example.org">A galaxy</a>'), 'Explanation: A galaxy');
  assert.equal(stripHtmlToPlainText('A clean explanation.'), 'A clean explanation.');
  assert.equal(stripHtmlToPlainText('<p>Stars &amp; galaxies</p><p>Light&nbsp; &mdash; &#232;</p>'), 'Stars & galaxies Light — è');
  assert.equal(stripHtmlToPlainText('&lt;a href=&quot;https://example.org&quot;&gt;Credit&lt;/a&gt;'), 'Credit');
});

test('APOD text is cleaned before translation and translated fields are cleaned before returning', async () => {
  const route = await readFile(new URL('../app/api/apod/route.ts', import.meta.url), 'utf8');
  const processing = route.slice(route.indexOf('async function processApod'), route.indexOf('const memoryCache'));
  assert.ok(processing.indexOf('stripHtmlToPlainText(apodJson.explanation)') < processing.indexOf('await translateWithGemini'));
  assert.match(processing, /copyright: stripHtmlToPlainText\(apodJson\.copyright\)/u);
  assert.match(processing, /title_it: stripHtmlToPlainText\(title_it\)/u);
  assert.match(processing, /explanation_it: stripHtmlToPlainText\(explanation_it\)/u);
});

const validClientApod = (overrides: Record<string, unknown> = {}) => ({
  date: '2026-09-30',
  media_type: 'image',
  url: 'https://assets.science.nasa.gov/apod/sharpless.jpg',
  title_en: 'The Complete Sharpless Catalog: 313 Nebulae',
  explanation_en: 'A complete and useful explanation.',
  title_it: 'Il catalogo Sharpless completo: 313 nebulose',
  explanation_it: 'Una descrizione completa e utile.',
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

test('client APOD validation accepts complete data without altering it', () => {
  const payload = validClientApod();
  const before = structuredClone(payload);
  assert.equal(isValidApodData(payload), true);
  assert.deepEqual(payload, before);
});

test('client APOD validation rejects empty payloads and images without an image URL', () => {
  assert.equal(isValidApodData({ date: '', url: '', title_en: '', explanation_en: '' }), false);
  assert.equal(isValidApodData(validClientApod({ date: '2026-02-30' })), false);
  assert.equal(isValidApodData(validClientApod({ url: '' })), false);
  assert.equal(isValidApodData(validClientApod({ media_type: '' })), false);
  assert.equal(isValidApodData(validClientApod({ title_en: '', title_it: '' })), false);
  assert.equal(isValidApodData(validClientApod({ explanation_en: '', explanation_it: '' })), false);
});

test('client video data needs a usable thumbnail or page URL', () => {
  assert.equal(isValidApodData(validClientApod({
    media_type: 'video', url: '', thumbnail_url: '', permalink: 'https://science.nasa.gov/apod/video/',
  })), true);
  assert.equal(isValidApodData(validClientApod({
    media_type: 'video', url: '', thumbnail_url: '', permalink: '',
  })), false);
});

test('the APOD card keeps its video and image fallbacks separate from page links', async () => {
  const component = await readFile(new URL('../app/components/NotebookHome.tsx', import.meta.url), 'utf8');
  assert.match(component, /apod\.media_type === 'video' \?[\s\S]*?apod\.thumbnail_url/u);
  assert.match(component, /editorialMedia\.apod \|\| apod\.url \?[\s\S]*?encodeURIComponent\(apod\.url\)/u);
  assert.match(component, /href=\{getApodOriginalResolutionUrl\(apod\)\}/u);
});

test('the APOD client bypasses browser cache, validates JSON, and makes one cache-busting retry', async () => {
  const component = await readFile(new URL('../app/components/NotebookHome.tsx', import.meta.url), 'utf8');
  const start = component.indexOf('// Caricamento asincrono in background dell\'APOD');
  const end = component.indexOf('rememberVisitedDate(dataIso ?? oggi)', start);
  const loader = component.slice(start, end);
  assert.match(loader, /fetch\(url, \{ cache: 'no-store' \}\)/u);
  assert.match(loader, /isValidApodData\(payload\) \? payload : null/u);
  assert.match(loader, /retryUrl\.searchParams\.set\('refresh', '1'\)/u);
  assert.match(loader, /setApod\(validApod\)/u);
  assert.doesNotMatch(loader, /setApod\(apodData\)|setApod\(payload\)/u);
  assert.equal((loader.match(/fetchValidApod\(retryUrl\.toString\(\)\)/gu) ?? []).length, 1);
});

test('the trace title keeps its dedicated class without changing trace data', async () => {
  const component = await readFile(new URL('../app/components/DailyTraceCard.tsx', import.meta.url), 'utf8');
  assert.match(component, /<h3 className="daily-trace-title">\{trace\.title\}<\/h3>/u);
});
