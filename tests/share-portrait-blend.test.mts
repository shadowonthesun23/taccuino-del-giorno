import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { blendQuotePortraitPixels } from '../lib/share/quote-portrait-render.server.ts';
import { normalizeQuotePortraitBlendMode, QUOTE_PORTRAIT_BLEND_MODES, sanitizeQuotePortraitConfig } from '../lib/share/quote-portrait.ts';
import { createPaperPixels } from '../lib/share/paper.server.ts';
import { renderShareImageRequest } from '../lib/share/service.server.ts';
import { DEV_QUOTE } from '../lib/share/dev-quote-fixture.ts';
import type { ShareLayoutBox } from '../lib/share/types.ts';

const uri = (bytes: Buffer, type = 'png') => `data:image/${type};base64,${bytes.toString('base64')}`;
const region = (box: ShareLayoutBox) => ({ left: Math.floor(box.left), top: Math.floor(box.top), width: Math.floor(box.width), height: Math.floor(box.height) });

test('Portrait presets implement multiply, source-over and darken, preserve alpha/paper and soften only dark portrait multiply', () => {
  const source = Buffer.from([255, 255, 255, 255, 64, 128, 250, 255, 0, 0, 0, 0]);
  for (const theme of ['light', 'dark'] as const) {
    const paper = Buffer.from(theme === 'light' ? [244, 240, 230] : [38, 34, 30]);
    const base = Buffer.concat([paper, paper, paper]);
    const results = QUOTE_PORTRAIT_BLEND_MODES.map(mode => blendQuotePortraitPixels(base, source, 3, 3, 1, 0, 0, theme, mode));
    for (const result of results) {
      assert.deepEqual(result.subarray(0, 3), paper); assert.deepEqual(result.subarray(6), paper);
    }
    assert.notDeepEqual(results[0], results[1]); assert.notDeepEqual(results[1], results[2]);
    assert.deepEqual(results[1].subarray(3, 6), Buffer.from([64, 128, 250]));
    assert.deepEqual(results[2].subarray(3, 6), theme === 'light' ? Buffer.from([64, 128, 230]) : paper);
    if (theme === 'light') assert.deepEqual(results[0], blendQuotePortraitPixels(base, source, 3, 3, 1, 0, 0, theme));
    assert.deepEqual(base, Buffer.concat([paper, paper, paper]), 'Compositing cannot mutate the paper texture.');
  }
  const paper = Buffer.from([38, 34, 30]), black = Buffer.from([0, 0, 0, 255]), grey = Buffer.from([128, 128, 128, 255]);
  const soft = blendQuotePortraitPixels(paper, black, 1, 1, 1, 0, 0, 'dark', 'multiply');
  const half = blendQuotePortraitPixels(paper, grey, 1, 1, 1, 0, 0, 'dark', 'multiply');
  const legacy = blendQuotePortraitPixels(paper, black, 1, 1, 1, 0, 0, 'dark');
  for (let channel = 0; channel < 3; channel++) {
    assert.ok(soft[channel] - paper[channel] < (legacy[channel] - paper[channel]) * 0.5, 'Portraits cannot become full-bright ivory plates.');
    assert.ok(half[channel] > paper[channel] && half[channel] < soft[channel], 'Midtones retain their ordering.');
  }
  assert.equal(normalizeQuotePortraitBlendMode(undefined), 'multiply');
  assert.equal(normalizeQuotePortraitBlendMode('screen'), 'multiply');
  assert.deepEqual(sanitizeQuotePortraitConfig({ blendMode: 'screen' }), {});
  for (const mode of QUOTE_PORTRAIT_BLEND_MODES) assert.deepEqual(sanitizeQuotePortraitConfig({ blendMode: mode }), { blendMode: mode });
});

async function portrait() {
  const ink = await sharp({ create: { width: 80, height: 140, channels: 4, background: '#bb60fc' } }).png().toBuffer();
  const dark = await sharp({ create: { width: 30, height: 50, channels: 4, background: '#201810' } }).png().toBuffer();
  return uri(await sharp({ create: { width: 200, height: 280, channels: 4, background: '#f1eee8' } })
    .composite([{ input: ink, left: 60, top: 60 }, { input: dark, left: 90, top: 85 }]).png().toBuffer());
}

for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) {
  test(`Saved portrait blend modes ${format}/${theme} produce distinct pixels while preserving slide 1, all positions, signature and footer`, async () => {
    const payload = { ...DEV_QUOTE, portraitImageUrl: await portrait(),
      portraitConfig: { [format]: { imageOffsetX: 10, imageOffsetY: -6, imageScale: 1.2 } } };
    const options = { format, theme, imageFormat: 'png' as const, composition: 'editorial' as const, quoteVariant: 'portrait' as const };
    const base = await renderShareImageRequest({ payload, options });
    const images: Buffer[] = [];
    for (const mode of QUOTE_PORTRAIT_BLEND_MODES) {
      const result = await renderShareImageRequest({ payload: { ...payload, portraitConfig: { ...payload.portraitConfig, blendMode: mode } }, options });
      assert.equal(result.pages.length, 2); assert.deepEqual(result.pages[0].image, base.pages[0].image);
      assert.deepEqual(result.pages[1].boxes, base.pages[1].boxes);
      if (mode === 'multiply') assert.deepEqual(result.pages[1].image, base.pages[1].image, 'Unconfigured days retain Multiply as their default.');
      for (const name of ['portrait-signature', 'footer']) {
        const box = base.pages[1].boxes.find(box => box.name === name)!;
        assert.deepEqual(await sharp(result.pages[1].image).extract(region(box)).raw().toBuffer(), await sharp(base.pages[1].image).extract(region(box)).raw().toBuffer());
      }
      images.push(result.pages[1].image);
    }
    assert.notDeepEqual(images[0], images[1]); assert.notDeepEqual(images[1], images[2]); assert.notDeepEqual(images[0], images[2]);
  });
}

async function scannedSignature(type: 'png' | 'jpeg' | 'webp') {
  const horizontal = await sharp({ create: { width: 220, height: 24, channels: 4, background: '#201810' } }).png().toBuffer();
  const vertical = await sharp({ create: { width: 24, height: 60, channels: 4, background: '#201810' } }).png().toBuffer();
  return uri(await sharp({ create: { width: 400, height: 160, channels: 4, background: type === 'png' ? '#ffffff00' : '#efeae1' } })
    .composite([{ input: horizontal, left: 80, top: 55 }, { input: vertical, left: 80, top: 55 }]).toFormat(type).toBuffer(), type);
}

for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) {
  test(`PNG transparency and opaque JPEG/JPG/WebP signatures ${format}/${theme} expose exact paper between dark strokes`, async () => {
    const portraitImageUrl = await portrait();
    for (const type of ['png', 'jpeg', 'webp'] as const) {
      const result = await renderShareImageRequest({ payload: { ...DEV_QUOTE, portraitImageUrl,
        portraitConfig: { signature: { mode: 'uploaded', imageUrl: await scannedSignature(type) } } },
        options: { format, theme, imageFormat: 'png', composition: 'editorial', quoteVariant: 'portrait' } });
      assert.equal(result.pages.length, 2);
      const signature = result.pages[1].boxes.find(box => box.name === 'uploaded-signature')!;
      assert.ok(signature, `${type} must render the uploaded signature, not fall back.`);
      const pixels = await sharp(result.pages[1].image).removeAlpha().raw().toBuffer(), paper = createPaperPixels(result.layout.width, result.layout.height, theme);
      const offset = (x: number, y: number) => (Math.round(signature.top + signature.height * y) * result.layout.width + Math.round(signature.left + signature.width * x)) * 3;
      const blank = offset(0.8, 0.8), ink = offset(0.5, 0.15);
      assert.deepEqual(pixels.subarray(blank, blank + 3), paper.subarray(blank, blank + 3), `${type} stock cannot leave a photographic rectangle.`);
      assert.ok(theme === 'light' ? pixels[ink] < paper[ink] - 100 : pixels[ink] > paper[ink] + 100, `${type} dark strokes must survive.`);
    }
  });
}
