import assert from 'node:assert/strict';
import test from 'node:test';
import type { ReactNode } from 'react';
import sharp from 'sharp';
import { getEditorialAuthorImage } from '../lib/editorial-media.ts';
import { createHomeSharePayload, type ShareImageRequest } from '../lib/share/home.ts';
import { DEV_QUOTE } from '../lib/share/dev-quote-fixture.ts';
import { DEV_BIBLE } from '../lib/share/dev-bible-fixture.ts';
import { DEV_POEM } from '../lib/share/dev-fixture.ts';
import { prepareShareImages } from '../lib/share/browser.ts';
import { parseShareImageRequest, ShareRequestError } from '../lib/share/request.ts';
import { createShareImageResponse, renderShareImageRequest } from '../lib/share/service.server.ts';
import { blendQuotePortraitPixels, getQuotePortraitPlacement, QuotePortraitSignature } from '../lib/share/quote-portrait-render.server.ts';
import { getQuotePortraitSettings, normalizeQuotePortraitPosition, rememberQuotePortraitSettings } from '../lib/share/quote-portrait.ts';
import { createPaperPixels } from '../lib/share/paper.server.ts';
import { SHARE_FONTS, SHARE_PALETTES } from '../lib/share/tokens.ts';
import type { DatiTaccuino } from '../lib/types.ts';

const position = normalizeQuotePortraitPosition();

async function drawing(colour = '#201810') {
  const image = await sharp({ create: { width: 200, height: 280, channels: 4, background: '#ffffff' } })
    .composite([{ input: await sharp({ create: { width: 60, height: 100, channels: 4, background: colour } }).png().toBuffer(), left: 70, top: 60 }])
    .png().toBuffer();
  return `data:image/png;base64,${image.toString('base64')}`;
}

test('Quote uses the already resolved editorial author image; a different quote identity never inherits it', async () => {
  const automatic = await drawing('#606060'), override = await drawing();
  const day = { autore_giorno: DEV_QUOTE.dayAuthor, breve_descrizione: DEV_QUOTE.shortBio,
    citazione: { autore: DEV_QUOTE.quoteAuthor, testo: DEV_QUOTE.quoteText, fonte: DEV_QUOTE.quoteSource },
    foto_autore_url: getEditorialAuthorImage({ autore: override, autore_source: automatic }, automatic) } as DatiTaccuino;
  const payload = createHomeSharePayload('quote', day, { date: DEV_QUOTE.date });
  assert.equal(payload.type, 'quote');
  if (payload.type !== 'quote') return;
  assert.equal(payload.portraitImageUrl, override);
  const parsed = parseShareImageRequest({ payload, options: { format: 'post', theme: 'light', composition: 'editorial', quoteVariant: 'portrait', portraitPosition: position } });
  assert.equal(parsed.payload.type === 'quote' && parsed.payload.portraitImageUrl, override);
  const standard = createHomeSharePayload('quote', { ...day, foto_autore_url: getEditorialAuthorImage({}, automatic) }, { date: DEV_QUOTE.date });
  assert.equal(standard.type === 'quote' && standard.portraitImageUrl, automatic);
  const mismatch = createHomeSharePayload('quote', { ...day, autore_giorno: 'Altro autore' }, { date: DEV_QUOTE.date });
  assert.equal(mismatch.type === 'quote' && mismatch.portraitImageUrl, undefined);
});

test('Raster multiply preserves white and transparent pixels exactly, and prints dark strokes into the paper', () => {
  const paper = Buffer.from([244, 240, 230, 241, 238, 228, 242, 239, 229]);
  const source = Buffer.from([255, 255, 255, 255, 64, 128, 192, 255, 0, 0, 0, 0]);
  const result = blendQuotePortraitPixels(paper, source, 3, 3, 1, 0, 0, 'light');
  assert.deepEqual(result.subarray(0, 3), paper.subarray(0, 3));
  assert.deepEqual(result.subarray(3, 6), Buffer.from([60, 119, 172]));
  assert.deepEqual(result.subarray(6), paper.subarray(6));
  assert.deepEqual(paper, Buffer.from([244, 240, 230, 241, 238, 228, 242, 239, 229]), 'Input texture is immutable.');
  const dark = blendQuotePortraitPixels(paper, source, 3, 3, 1, 0, 0, 'dark');
  assert.deepEqual(dark.subarray(0, 3), paper.subarray(0, 3));
  const black = blendQuotePortraitPixels(Buffer.from([38, 34, 30]), Buffer.from([0, 0, 0, 255]), 1, 1, 1, 0, 0, 'dark');
  assert.deepEqual(black, Buffer.from(SHARE_PALETTES.dark.ink.slice(1), 'hex'));
});

test('X and Y translate independently at default scale; scale changes the contained source without using a Home crop', () => {
  const area = { left: 84, top: 100, width: 912, height: 950 };
  const base = getQuotePortraitPlacement(200, 280, area, position);
  assert.ok(Math.abs(base.left + base.width / 2 - 540) <= 1);
  assert.ok(Math.abs(base.top + base.height / 2 - 575) <= 1);
  const x = getQuotePortraitPlacement(200, 280, area, { ...position, imageOffsetX: 20 });
  const y = getQuotePortraitPlacement(200, 280, area, { ...position, imageOffsetY: -20 });
  const scaled = getQuotePortraitPlacement(200, 280, area, { ...position, imageScale: 1.5 });
  assert.ok(x.left > base.left); assert.equal(x.top, base.top);
  assert.ok(y.top < base.top); assert.equal(y.left, base.left);
  assert.ok(scaled.width > base.width && scaled.height > base.height);
});

test('Portrait signature contains only the exact author in local Jane Austen, centered', () => {
  const signature = QuotePortraitSignature('Stanisław Lem', 912, 72, 'light');
  assert.equal((signature.props as { children?: ReactNode }).children, 'Stanisław Lem');
  assert.equal(signature.props.style.fontFamily, SHARE_FONTS.display);
  assert.equal(signature.props.style.textAlign, 'center');
  assert.equal(signature.props.style.alignItems, 'center');
});

for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) {
  test(`Two-slide ${format}/${theme}: first slide is byte-identical, white disappears, signature and portrait stay in safe areas`, async () => {
    const portraitImageUrl = await drawing();
    const options = { format, theme, imageFormat: 'png' as const, composition: 'signature' as const };
    const payload = { ...DEV_QUOTE, portraitImageUrl };
    const standard = await renderShareImageRequest({ payload, options });
    assert.equal(standard.pages.length, 1);
    const result = await renderShareImageRequest({ payload, options: { ...options, quoteVariant: 'portrait', portraitPosition: position } });
    assert.equal(result.pages.length, 2);
    assert.equal(result.layout.pages.length, 2);
    assert.deepEqual(result.pages[0].image, standard.pages[0].image);
    assert.deepEqual(result.pages.map(value => value.page.index), [1, 2]);
    assert.ok(result.pages.every(value => value.page.total === 2));
    const second = result.pages[1];
    const area = second.boxes.find(box => box.name === 'portrait-area')!;
    const signature = second.boxes.find(box => box.name === 'portrait-signature')!;
    assert.ok(area.top + area.height + 35 <= signature.top);
    for (const box of second.boxes.filter(box => box.name !== 'page')) {
      assert.ok(box.left >= result.layout.safeArea.left && box.left + box.width <= result.layout.width - result.layout.safeArea.right + 1);
      assert.ok(box.top >= result.layout.safeArea.top && box.top + box.height <= result.layout.height - result.layout.safeArea.bottom + 1);
    }
    const { data: pixels, info } = await sharp(second.image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const paper = createPaperPixels(info.width, info.height, theme);
    const placement = getQuotePortraitPlacement(200, 280, area, position);
    const sample = (x: number, y: number) => (Math.round(y) * info.width + Math.round(x)) * 3;
    const white = sample(placement.left + placement.width * 0.15, placement.top + placement.height * 0.15);
    assert.deepEqual(pixels.subarray(white, white + 3), paper.subarray(white, white + 3));
    const ink = sample(placement.left + placement.width / 2, placement.top + placement.height * 0.4);
    assert.ok(theme === 'light' ? pixels[ink] < paper[ink] - 100 : pixels[ink] > paper[ink] + 100);
  });
}

test('Every position control changes final exported pixels; extreme pan/scale keeps the signature intact', async () => {
  const payload = { ...DEV_QUOTE, portraitImageUrl: await drawing() };
  const options = { format: 'story' as const, theme: 'light' as const, imageFormat: 'png' as const, composition: 'editorial' as const, quoteVariant: 'portrait' as const };
  const base = await renderShareImageRequest({ payload, options: { ...options, portraitPosition: position } });
  for (const next of [{ ...position, imageOffsetX: 20 }, { ...position, imageOffsetY: 20 }, { ...position, imageScale: 1.5 },
    { imageOffsetX: 50, imageOffsetY: 50, imageScale: 2 }]) {
    const result = await renderShareImageRequest({ payload, options: { ...options, portraitPosition: next } });
    assert.equal(result.pages.length, 2);
    assert.notDeepEqual(result.pages[1].image, base.pages[1].image);
    assert.deepEqual(result.pages[0].image, base.pages[0].image);
    const signature = base.pages[1].boxes.find(box => box.name === 'portrait-signature')!;
    const region = { left: Math.floor(signature.left), top: Math.floor(signature.top), width: Math.floor(signature.width), height: Math.floor(signature.height) };
    assert.deepEqual(await sharp(result.pages[1].image).extract(region).raw().toBuffer(), await sharp(base.pages[1].image).extract(region).raw().toBuffer());
  }
});

test('Missing, corrupt, blocked and failed images fall back to the exact standard quote and notify the UI', async () => {
  const options = { format: 'post' as const, theme: 'light' as const, composition: 'editorial' as const, imageFormat: 'png' as const };
  const standard = await renderShareImageRequest({ payload: DEV_QUOTE, options });
  const fetchBefore = globalThis.fetch;
  globalThis.fetch = async () => new Response('Unavailable', { status: 404 });
  try {
    for (const portraitImageUrl of [undefined, 'data:image/png;base64,Y29ycnVwdA==', 'https://127.0.0.1/private.png', 'https://upload.wikimedia.org/wikipedia/commons/a/a0/missing.png']) {
      const input: ShareImageRequest = { payload: { ...DEV_QUOTE, portraitImageUrl }, options: { ...options, quoteVariant: 'portrait' } };
      const prepared = await prepareShareImages(await createShareImageResponse(input), input);
      try {
        assert.equal(prepared.pages.length, 1);
        assert.equal(prepared.manifest.warning, 'quote-portrait-unavailable');
        assert.equal(prepared.download.type, 'image/png');
        assert.deepEqual(Buffer.from(await prepared.files[0].arrayBuffer()), standard.pages[0].image);
      } finally { prepared.dispose(); }
    }
  } finally { globalThis.fetch = fetchBefore; }
});

for (const imageFormat of ['jpeg', 'png'] as const) {
  test(`Multipart ${imageFormat} roundtrip prepares both slides for native share and a ZIP download`, async () => {
    const input: ShareImageRequest = { payload: { ...DEV_QUOTE, portraitImageUrl: await drawing() },
      options: { format: 'post', theme: 'light', imageFormat, composition: 'editorial', quoteVariant: 'portrait', portraitPosition: position } };
    const prepared = await prepareShareImages(await createShareImageResponse(parseShareImageRequest(input)), input);
    try {
      assert.equal(prepared.files.length, 2);
      assert.equal(prepared.download.type, 'application/zip');
      assert.deepEqual(prepared.manifest.pages.map(page => page.index), [1, 2]);
      assert.equal(prepared.manifest.warning, undefined);
      for (const file of prepared.files) {
        assert.equal(file.type, imageFormat === 'png' ? 'image/png' : 'image/jpeg');
        const info = await sharp(Buffer.from(await file.arrayBuffer())).metadata();
        assert.equal(info.format, imageFormat); assert.equal(info.width, 1080); assert.equal(info.height, 1350);
      }
    } finally { prepared.dispose(); }
  });
}

test('Request validation isolates portrait options to quotes and clamps finite controls', () => {
  const options = { format: 'post', theme: 'light', composition: 'editorial', quoteVariant: 'portrait', portraitPosition: position };
  for (const payload of [DEV_POEM, DEV_BIBLE]) {
    assert.throws(() => parseShareImageRequest({ payload, options: { ...options, composition: undefined } }), ShareRequestError);
  }
  for (const portraitPosition of [null, { ...position, imageScale: '1' }, { ...position, imageOffsetX: NaN }]) {
    assert.throws(() => parseShareImageRequest({ payload: DEV_QUOTE, options: { ...options, portraitPosition } }), ShareRequestError);
  }
  const parsed = parseShareImageRequest({ payload: DEV_QUOTE, options: { ...options, portraitPosition: { imageOffsetX: -100, imageOffsetY: 200, imageScale: 9 } } });
  assert.deepEqual(parsed.options.portraitPosition, { imageOffsetX: -50, imageOffsetY: 50, imageScale: 2 });
});

test('Session settings survive reopening only for the same date and author, without changing editorial media', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const entries = new Map<string, string>();
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { sessionStorage: {
    getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, value: string) => entries.set(key, value),
  } } });
  try {
    assert.deepEqual(getQuotePortraitSettings(DEV_QUOTE.date, DEV_QUOTE.quoteAuthor), { variant: 'standard', position });
    const saved = { variant: 'portrait' as const, position: { imageOffsetX: 12, imageOffsetY: -8, imageScale: 1.3 } };
    rememberQuotePortraitSettings(DEV_QUOTE.date, DEV_QUOTE.quoteAuthor, saved);
    assert.deepEqual(getQuotePortraitSettings(DEV_QUOTE.date, DEV_QUOTE.quoteAuthor), saved);
    assert.equal(getQuotePortraitSettings('2026-10-06', DEV_QUOTE.quoteAuthor).variant, 'standard');
    assert.equal(getQuotePortraitSettings(DEV_QUOTE.date, 'Altro autore').variant, 'standard');
    assert.ok([...entries.keys()].every(key => key.startsWith('day-atlas-quote-portrait-v1:')));
    for (const key of entries.keys()) entries.set(key, '{invalid');
    assert.equal(getQuotePortraitSettings(DEV_QUOTE.date, DEV_QUOTE.quoteAuthor).variant, 'standard');
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'window', descriptor);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
