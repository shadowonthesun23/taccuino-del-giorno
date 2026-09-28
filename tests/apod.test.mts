import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  buildNasaApodRequestUrl,
  getApodOriginalResolutionUrl,
  mapNasaApodPayload,
  NASA_APOD_ENDPOINT,
} from '../lib/apod.ts';

test('APOD requests use the new NASA endpoint and preserve the requested date and configured key', () => {
  const requestUrl = new URL(buildNasaApodRequestUrl('2026-09-28', 'existing-key'));
  assert.equal(requestUrl.origin + requestUrl.pathname, NASA_APOD_ENDPOINT);
  assert.equal(requestUrl.searchParams.get('date'), '2026-09-28');
  assert.equal(requestUrl.searchParams.get('api_key'), 'existing-key');
  assert.equal(requestUrl.searchParams.has('thumbs'), false);
  assert.equal(new URL(buildNasaApodRequestUrl('2026-09-28')).searchParams.has('api_key'), false);
});

test('the APOD route uses the endpoint builder for both requested dates and the existing yesterday fallback', async () => {
  const route = await readFile(new URL('../app/api/apod/route.ts', import.meta.url), 'utf8');
  assert.match(route, /buildNasaApodRequestUrl\(dataIso, apiKey\)/u);
  assert.match(route, /buildNasaApodRequestUrl\(yesterdayIso, apiKey\)/u);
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

test('the trace title reuses the editorial card title class without changing trace data', async () => {
  const component = await readFile(new URL('../app/components/DailyTraceCard.tsx', import.meta.url), 'utf8');
  assert.match(component, /<h3 className="card-primary-title font-bold">\{trace\.title\}<\/h3>/u);
});
