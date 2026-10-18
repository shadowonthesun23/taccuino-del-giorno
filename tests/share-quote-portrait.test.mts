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
import { MAX_SHARE_REQUEST_BYTES, parseShareImageRequest, readShareImageRequest, ShareRequestError } from '../lib/share/request.ts';
import { createShareImageResponse, renderShareImageRequest } from '../lib/share/service.server.ts';
import { blendQuotePortraitPixels, getQuotePortraitPlacement, QuotePortraitSignature } from '../lib/share/quote-portrait-render.server.ts';
import { getQuotePortraitPosition, getQuoteSignaturePosition, normalizeQuotePortraitPosition, QUOTE_SIGNATURE_MAX_DATA_URL_LENGTH, sanitizeQuotePortraitConfig } from '../lib/share/quote-portrait.ts';
import { preparePortraitInk } from '../lib/share/portrait-ink.server.ts';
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

async function signatureImage() {
  const stroke = await sharp({ create: { width: 220, height: 24, channels: 4, background: '#201810' } }).png().toBuffer();
  const downstroke = await sharp({ create: { width: 24, height: 60, channels: 4, background: '#201810' } }).png().toBuffer();
  const bytes = await sharp({ create: { width: 400, height: 160, channels: 4, background: '#ffffff00' } })
    .composite([{ input: stroke, left: 80, top: 55 }, { input: downstroke, left: 80, top: 55 }]).png().toBuffer();
  return `data:image/png;base64,${bytes.toString('base64')}`;
}

test('Post and Story signatures follow actual drawing bounds, including wide scans with large white margins', async () => {
  for (const format of ['post', 'story'] as const) {
    const bytes = await sharp({ create: { width: 700, height: 400, channels: 4, background: '#f2efe8' } })
      .composite([{ input: await sharp({ create: { width: 140, height: 120, channels: 4, background: '#302920' } }).png().toBuffer(), left: 280, top: 110 }]).png().toBuffer();
    const result = await renderShareImageRequest({ payload: { ...DEV_QUOTE, portraitImageUrl: `data:image/png;base64,${bytes.toString('base64')}` },
      options: { format, theme: 'light', imageFormat: 'png', composition: 'editorial', quoteVariant: 'portrait' } });
    assert.equal(result.pages.length, 2);
    const boxes = result.pages[1].boxes, ink = (boxes.find(box => box.name === 'portrait-anchor') ?? boxes.find(box => box.name === 'portrait-ink'))!;
    const signature = boxes.find(box => box.name === 'portrait-signature')!, footer = boxes.find(box => box.name === 'footer')!;
    assert.equal(signature.top - ink.top - ink.height, 24);
    assert.ok(footer.top - signature.top - signature.height > 150, 'A small drawing cannot leave its signature anchored to the footer.');
  }
});

for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) {
  test(`Uploaded signature ${format}/${theme} replaces Jane Austen, respects alpha, moves on both axes/scales, and preserves slide 1/footer`, async () => {
    const payload = { ...DEV_QUOTE, portraitImageUrl: await drawing() };
    const options = { format, theme, imageFormat: 'png' as const, composition: 'editorial' as const, quoteVariant: 'portrait' as const };
    const typed = await renderShareImageRequest({ payload, options });
    const imageUrl = await signatureImage();
    const render = (settings = position) => renderShareImageRequest({ payload: { ...payload,
      portraitConfig: { signature: { mode: 'uploaded', imageUrl, positions: { [format]: settings } } } }, options });
    const uploaded = await render();
    assert.equal(uploaded.pages.length, 2);
    assert.deepEqual(uploaded.pages[0].image, typed.pages[0].image);
    assert.notDeepEqual(uploaded.pages[1].image, typed.pages[1].image);
    const boxes = uploaded.pages[1].boxes, sig = boxes.find(box => box.name === 'uploaded-signature')!;
    const ink = (boxes.find(box => box.name === 'portrait-anchor') ?? boxes.find(box => box.name === 'portrait-ink'))!, footer = boxes.find(box => box.name === 'footer')!;
    assert.ok(sig.top - ink.top - ink.height >= 23 && sig.top - ink.top - ink.height <= 25);
    const pixels = await sharp(uploaded.pages[1].image).removeAlpha().raw().toBuffer();
    const paper = createPaperPixels(uploaded.layout.width, uploaded.layout.height, theme);
    const stroke = (Math.round(sig.top + sig.height * 0.15) * uploaded.layout.width + Math.round(sig.left + sig.width / 2)) * 3;
    assert.ok(theme === 'light' ? pixels[stroke] < paper[stroke] - 100 : pixels[stroke] > paper[stroke] + 100);
    const transparent = (Math.round(sig.top + sig.height * 0.8) * uploaded.layout.width + Math.round(sig.left + sig.width * 0.8)) * 3;
    assert.deepEqual(pixels.subarray(transparent, transparent + 3), paper.subarray(transparent, transparent + 3), 'Transparent spaces inside the signature expose the original paper.');
    const region = { left: Math.floor(footer.left), top: Math.floor(footer.top), width: Math.floor(footer.width), height: Math.floor(footer.height) };
    assert.deepEqual(await sharp(uploaded.pages[1].image).extract(region).raw().toBuffer(), await sharp(typed.pages[1].image).extract(region).raw().toBuffer());
    for (const next of [{ ...position, imageOffsetX: 18 }, { ...position, imageOffsetY: 15 }, { ...position, imageScale: 1.4 },
      { imageOffsetX: 50, imageOffsetY: 50, imageScale: 2 }]) {
      const result = await render(next), signature = result.pages[1].boxes.find(box => box.name === 'uploaded-signature')!;
      assert.notDeepEqual(result.pages[1].image, uploaded.pages[1].image);
      assert.deepEqual(result.pages[0].image, uploaded.pages[0].image);
      assert.ok(signature.left >= result.layout.safeArea.left);
      assert.ok(signature.left + signature.width <= result.layout.width - result.layout.safeArea.right + 1);
      assert.ok(signature.top + signature.height + 63 <= footer.top);
      assert.deepEqual(await sharp(result.pages[1].image).extract(region).raw().toBuffer(), await sharp(typed.pages[1].image).extract(region).raw().toBuffer());
    }
  });
}

test('Missing, removed, empty, corrupt and blocked uploaded signatures fall back to the exact Jane Austen second slide', async () => {
  const transparent = await sharp({ create: { width: 40, height: 20, channels: 4, background: '#ffffff00' } }).png().toBuffer();
  const white = await sharp({ create: { width: 40, height: 20, channels: 3, background: '#efeae1' } }).jpeg().toBuffer();
  const payload = { ...DEV_QUOTE, portraitImageUrl: await drawing() };
  for (const format of ['post', 'story'] as const) {
    const options = { format, theme: 'light' as const, imageFormat: 'png' as const, composition: 'editorial' as const, quoteVariant: 'portrait' as const };
    const typed = await renderShareImageRequest({ payload, options });
    for (const imageUrl of [undefined, '', 'data:image/png;base64,Y29ycnVwdA==', 'data:image/jpeg;base64,Y29ycnVwdA==',
      'https://127.0.0.1/private.png', `data:image/png;base64,${transparent.toString('base64')}`, `data:image/jpeg;base64,${white.toString('base64')}`]) {
      const result = await renderShareImageRequest({ payload: { ...payload, portraitConfig: { signature: { mode: 'uploaded', imageUrl } } }, options });
      assert.equal(result.pages.length, 2);
      assert.deepEqual(result.pages[1].image, typed.pages[1].image);
    }
    const retained = await renderShareImageRequest({ payload: { ...payload, portraitConfig: { signature: { mode: 'typographic', imageUrl: await signatureImage() } } }, options });
    assert.deepEqual(retained.pages[1].image, typed.pages[1].image);
  }
});

test('Signature sanitization bounds each format, drops unsafe/oversized files and retains legacy portrait configuration', () => {
  const config = sanitizeQuotePortraitConfig({ post: position, signature: { mode: 'uploaded', imageUrl: 'javascript:alert(1)',
    positions: { story: { imageOffsetX: 999, imageOffsetY: -999, imageScale: 99 }, square: position }, injected: true } });
  assert.deepEqual(config, { post: position, signature: { mode: 'uploaded', positions: { story: { imageOffsetX: 50, imageOffsetY: -50, imageScale: 2 } } } });
  assert.deepEqual(getQuoteSignaturePosition(config, 'post'), position);
  assert.equal(sanitizeQuotePortraitConfig({ signature: { mode: 'uploaded', imageUrl: 'data:image/png;base64,' + 'A'.repeat(QUOTE_SIGNATURE_MAX_DATA_URL_LENGTH) } }).signature?.imageUrl, undefined);
});

test('Quote requests can carry the bounded saved signature in either variant; other shares keep their existing limit', async () => {
  const portraitImageUrl = 'data:image/png;base64,' + 'A'.repeat(650_000), imageUrl = 'data:image/png;base64,' + 'A'.repeat(170_000);
  const input = { payload: { ...DEV_QUOTE, portraitImageUrl, portraitConfig: { signature: { mode: 'uploaded', imageUrl } } },
    options: { format: 'story', theme: 'light', composition: 'editorial', quoteVariant: 'portrait' } };
  const request = (value: unknown) => new Request('http://localhost/api/share', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
  assert.ok(Buffer.byteLength(JSON.stringify(input)) > MAX_SHARE_REQUEST_BYTES);
  assert.equal((await readShareImageRequest(request(input))).payload.type, 'quote');
  assert.equal((await readShareImageRequest(request({ ...input, options: { ...input.options, quoteVariant: 'standard' } }))).payload.type, 'quote');
  for (const value of [{ ...input, payload: { ...input.payload, portraitConfig: { signature: { mode: 'uploaded', imageUrl: undefined } }, extra: 'A'.repeat(160_000) } },
    { payload: { ...DEV_POEM, extra: 'A'.repeat(810_000) }, options: { format: 'post', theme: 'light' } }]) {
    await assert.rejects(readShareImageRequest(request(value)), (error: unknown) => error instanceof ShareRequestError && error.status === 413);
  }
});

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
  test(`Two-slide ${format}/${theme}: first slide is byte-identical, source stock follows the theme and composition stays in safe areas`, async () => {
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
    const footer = second.boxes.find(box => box.name === 'footer')!;
    const inkBounds = (second.boxes.find(box => box.name === 'portrait-anchor') ?? second.boxes.find(box => box.name === 'portrait-ink'))!;
    assert.equal(signature.top - inkBounds.top - inkBounds.height, 24);
    assert.ok(signature.top + signature.height + 63 <= footer.top);
    assert.ok(second.boxes.some(box => box.name === 'compact-brand-row'));
    assert.ok(second.boxes.some(box => box.name === 'compact-metadata-row'));
    assert.ok(second.boxes.some(box => box.name === 'url'));
    assert.ok(second.boxes.some(box => box.name === 'seal'));
    for (const box of second.boxes.filter(box => box.name !== 'page')) {
      assert.ok(box.left >= result.layout.safeArea.left && box.left + box.width <= result.layout.width - result.layout.safeArea.right + 1);
      assert.ok(box.top >= result.layout.safeArea.top && box.top + box.height <= result.layout.height - result.layout.safeArea.bottom + 1);
    }
    const { data: pixels, info } = await sharp(second.image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const paper = createPaperPixels(info.width, info.height, theme);
    const placement = theme === 'dark' ? second.boxes.find(box => box.name === 'portrait-photo')! : getQuotePortraitPlacement(200, 280, area, position);
    const sample = (x: number, y: number) => (Math.round(y) * info.width + Math.round(x)) * 3;
    const white = sample(placement.left + placement.width * 0.15, placement.top + placement.height * 0.15);
    assert.deepEqual(pixels.subarray(white, white + 3), theme === 'light' ? paper.subarray(white, white + 3) : Buffer.from([255, 255, 255]));
    const ink = sample(placement.left + placement.width / 2, placement.top + placement.height * 0.4);
    assert.ok(theme === 'light' ? pixels[ink] < paper[ink] - 100 : pixels[ink] === 32,
      'Dark Normal keeps original pixels while Light integrates the drawing in paper.');
  });
}

test('Every portrait control changes exported pixels; signature follows visible ink and extreme pan/scale preserves the footer', async () => {
  const payload = { ...DEV_QUOTE, portraitImageUrl: await drawing() };
  const options = { format: 'story' as const, theme: 'light' as const, imageFormat: 'png' as const, composition: 'editorial' as const, quoteVariant: 'portrait' as const };
  const base = await renderShareImageRequest({ payload, options: { ...options, portraitPosition: position } });
  for (const next of [{ ...position, imageOffsetX: 20 }, { ...position, imageOffsetY: 20 }, { ...position, imageScale: 1.5 },
    { imageOffsetX: 50, imageOffsetY: 50, imageScale: 2 }]) {
    const result = await renderShareImageRequest({ payload, options: { ...options, portraitPosition: next } });
    assert.equal(result.pages.length, 2);
    assert.notDeepEqual(result.pages[1].image, base.pages[1].image);
    assert.deepEqual(result.pages[0].image, base.pages[0].image);
    const ink = (result.pages[1].boxes.find(box => box.name === 'portrait-anchor') ?? result.pages[1].boxes.find(box => box.name === 'portrait-ink'))!;
    const signature = result.pages[1].boxes.find(box => box.name === 'portrait-signature')!;
    assert.equal(signature.top - ink.top - ink.height, 24);
    const footer = base.pages[1].boxes.find(box => box.name === 'footer')!;
    const region = { left: Math.floor(footer.left), top: Math.floor(footer.top), width: Math.floor(footer.width), height: Math.floor(footer.height) };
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
    const input: ShareImageRequest = { payload: { ...DEV_QUOTE, portraitImageUrl: await drawing(),
      portraitConfig: { signature: { mode: 'uploaded', imageUrl: await signatureImage() } } },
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

test('Each format automatically uses its saved editorial position; preview overrides render identical pixels', async () => {
  const config = { post: { ...position, imageOffsetX: 12, imageScale: 1.2 }, story: { ...position, imageOffsetY: -18, imageScale: 1.35 } };
  const payload = { ...DEV_QUOTE, portraitImageUrl: await drawing(), portraitConfig: config };
  for (const format of ['post', 'story'] as const) {
    const options = { format, theme: 'light' as const, composition: 'editorial' as const, quoteVariant: 'portrait' as const, imageFormat: 'png' as const };
    const saved = await renderShareImageRequest(parseShareImageRequest({ payload, options }));
    const explicit = await renderShareImageRequest({ payload, options: { ...options, portraitPosition: config[format] } });
    assert.equal(saved.pages.length, 2);
    assert.deepEqual(saved.pages[1].image, explicit.pages[1].image);
    assert.deepEqual(getQuotePortraitPosition(config, format), config[format]);
  }
  assert.deepEqual(getQuotePortraitPosition(undefined, 'story'), position);
  assert.deepEqual(sanitizeQuotePortraitConfig({ post: { imageOffsetX: 100, imageOffsetY: -100, imageScale: 9 }, square: position }),
    { post: { imageOffsetX: 50, imageOffsetY: -50, imageScale: 2 } });
});

test('Pale grey and tinted scan stock disappears while dark features, chromatic ink and alpha survive', () => {
  for (const stock of [[241, 241, 241], [245, 239, 228], [229, 232, 235]]) {
    const pixels = Buffer.alloc(40 * 50 * 4);
    for (let offset = 0; offset < pixels.length; offset += 4) pixels.set([...stock, 255], offset);
    const eye = (20 * 40 + 20) * 4, hair = (22 * 40 + 21) * 4, colour = (25 * 40 + 20) * 4;
    pixels.set([24, 22, 20, 255], eye); pixels.set([65, 64, 62, 120], hair); pixels.set([140, 40, 28, 255], colour);
    // Slight stock texture connected to the outer edge should dissolve, without a geometric fade.
    pixels.set(stock.map(channel => channel - 3).concat(255), (10 * 40) * 4);
    const cleaned = preparePortraitInk(pixels, 40, 50);
    assert.deepEqual(cleaned.subarray(0, 4), Buffer.from([255, 255, 255, 255]));
    assert.ok(cleaned[(10 * 40) * 4] >= 254);
    assert.ok(cleaned[eye] <= 30 && cleaned[hair] <= 75);
    assert.ok(cleaned[colour] > cleaned[colour + 1] + 80, 'Coloured marks are not converted to a cartoon or grayscale.');
    assert.equal(cleaned[hair + 3], 120);
    assert.deepEqual(pixels.subarray(0, 3), Buffer.from(stock));
  }
});

test('Light removes scan stock while Dark Normal preserves its original colour inside the organic contour', async () => {
  const bytes = await sharp({ create: { width: 80, height: 100, channels: 4, background: '#efeae1' } })
    .composite([{ input: await sharp({ create: { width: 20, height: 30, channels: 4, background: '#28241e' } }).png().toBuffer(), left: 30, top: 35 }]).png().toBuffer();
  const payload = { ...DEV_QUOTE, portraitImageUrl: `data:image/png;base64,${bytes.toString('base64')}` };
  for (const theme of ['light', 'dark'] as const) {
    const result = await renderShareImageRequest({ payload, options: { format: 'post', theme, imageFormat: 'png', composition: 'editorial', quoteVariant: 'portrait' } });
    const second = result.pages[1], area = second.boxes.find(box => box.name === 'portrait-area')!;
    const placement = theme === 'dark' ? second.boxes.find(box => box.name === 'portrait-photo')! : getQuotePortraitPlacement(80, 100, area);
    const pixels = await sharp(second.image).removeAlpha().raw().toBuffer(), paper = createPaperPixels(result.layout.width, result.layout.height, theme);
    const inset = Math.round(Math.min(placement.width, placement.height) * 0.08);
    for (const [x, y] of [[placement.left + inset, placement.top + inset], [placement.left + placement.width / 2, placement.top + inset]]) {
      const offset = (Math.round(y) * result.layout.width + Math.round(x)) * 3;
      assert.deepEqual(pixels.subarray(offset, offset + 3), theme === 'light' ? paper.subarray(offset, offset + 3) : Buffer.from([239, 234, 225]));
    }
  }
});
