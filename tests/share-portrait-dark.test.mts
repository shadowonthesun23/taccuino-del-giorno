import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { blendDarkPortraitPixels, getDarkPortraitBounds } from '../lib/share/portrait-dark.server.ts';
import { normalizeQuotePortraitDarkPreset, QUOTE_PORTRAIT_DARK_PRESETS, sanitizeQuotePortraitConfig } from '../lib/share/quote-portrait.ts';
import { createPaperPixels } from '../lib/share/paper.server.ts';
import { renderShareImageRequest } from '../lib/share/service.server.ts';
import { DEV_QUOTE } from '../lib/share/dev-quote-fixture.ts';
import type { ShareLayoutBox } from '../lib/share/types.ts';

async function illustration() {
  return sharp(Buffer.from(`<svg width="240" height="300" xmlns="http://www.w3.org/2000/svg">
    <rect width="240" height="300" fill="#f1eee8"/>
    <path d="M55 85 C35 5 195 5 185 90 C155 55 78 58 55 85Z" fill="#201810"/>
    <g fill="none" stroke="#201810" stroke-width="3" stroke-linecap="round">
      <ellipse cx="120" cy="150" rx="65" ry="88"/>
      <path d="M80 114 Q95 109 107 116 M135 115 Q148 108 162 113 M120 125 L115 162 L126 164 M99 189 Q120 198 142 186"/>
    </g><ellipse cx="95" cy="126" rx="7" ry="4" fill="#201810"/>
    <ellipse cx="148" cy="126" rx="7" ry="4" fill="#201810"/>
  </svg>`)).png().toBuffer();
}
const crop = (box: ShareLayoutBox) => ({ left: Math.floor(box.left), top: Math.floor(box.top), width: Math.floor(box.width), height: Math.floor(box.height) });

test('Normal is exact original RGBA source-over, including dirty white stock, colour, black and partial alpha', () => {
  const paper = Buffer.from([36, 30, 23, 38, 32, 25, 34, 28, 21, 35, 29, 22, 37, 31, 24]);
  const original = Buffer.from([241, 238, 232, 255, 170, 80, 40, 255, 0, 0, 0, 255, 30, 70, 150, 128, 200, 200, 200, 0]);
  const before = Buffer.from(original), backing = Buffer.from(paper);
  const result = blendDarkPortraitPixels(paper, original, 5, 5, 1, 0, 0);
  assert.deepEqual(result.subarray(0, 9), Buffer.from([241, 238, 232, 170, 80, 40, 0, 0, 0]));
  assert.deepEqual(result.subarray(9, 12), Buffer.from([32, 50, 86]));
  assert.deepEqual(result.subarray(12), paper.subarray(12));
  assert.deepEqual(original, before); assert.deepEqual(paper, backing);
  assert.deepEqual(getDarkPortraitBounds(original, 5, 1), { left: 0, top: 0, width: 4, height: 1 });
});

test('All four original-photo variants preserve positive tonal order, opaque whites, original alpha and colour', () => {
  const original = Buffer.from([0, 0, 0, 255, 64, 64, 64, 255, 128, 128, 128, 255, 255, 255, 255, 255, 180, 60, 40, 255, 230, 230, 230, 0]);
  const paper = Buffer.alloc(18); for (let x = 0; x < 6; x++) paper.set([36, 30, 23], x * 3);
  const outputs = QUOTE_PORTRAIT_DARK_PRESETS.map(preset => blendDarkPortraitPixels(paper, original, 6, 6, 1, 0, 0, preset));
  for (const result of outputs) {
    assert.ok([3, 6, 9].every(offset => result[offset] > result[offset - 3]), 'No negative tonal order.');
    assert.ok(result[9] > 170, 'White source stock remains visibly part of the photo.');
    assert.ok(result[12] - result[13] > 70, 'Source colour remains present without monochrome conversion.');
    assert.deepEqual(result.subarray(15), paper.subarray(15), 'Transparent PNG pixels remain transparent.');
  }
  for (let first = 0; first < outputs.length; first++) for (let second = first + 1; second < outputs.length; second++) assert.notDeepEqual(outputs[first], outputs[second]);
  const ratios = (preset: 'soft' | 'paper' | 'deep', offset: number) => {
    const backdrop = Buffer.from(paper); backdrop.set([120, 70, 35], offset);
    const low = blendDarkPortraitPixels(paper, original, 6, 6, 1, 0, 0, preset);
    const high = blendDarkPortraitPixels(backdrop, original, 6, 6, 1, 0, 0, preset);
    return (high[offset] - low[offset]) / (backdrop[offset] - paper[offset]);
  };
  assert.ok(Math.abs(ratios('soft', 0) - ratios('soft', 9)) < 0.02, 'Soft fusion has constant opacity.');
  assert.ok(Math.abs(ratios('paper', 0) - ratios('paper', 9)) > 0.05, 'Paper fusion responds to source tones, not merely opacity.');
  assert.ok(Math.abs(ratios('deep', 0) - ratios('deep', 9)) > 0.2, 'Deep fusion has a different compositing response.');
});

test('Four persisted presets keep composition intact and safely map every previous editorial value', () => {
  assert.deepEqual(QUOTE_PORTRAIT_DARK_PRESETS, ['normal', 'soft', 'paper', 'deep']);
  assert.equal(normalizeQuotePortraitDarkPreset(undefined), 'normal');
  assert.equal(normalizeQuotePortraitDarkPreset('unknown'), 'normal');
  const composition = { post: { imageOffsetX: 5, imageOffsetY: -7, imageScale: 1.3 }, blendMode: 'normal', signature: { mode: 'typographic' } };
  const saved = sanitizeQuotePortraitConfig(composition);
  for (const darkPreset of QUOTE_PORTRAIT_DARK_PRESETS) assert.deepEqual(sanitizeQuotePortraitConfig({ ...saved, darkPreset }), { ...saved, darkPreset });
  for (const [legacy, expected] of [['contours', 'normal'], ['auto', 'normal'], ['chalk', 'soft'], ['engraving', 'paper']] as const) {
    assert.equal(normalizeQuotePortraitDarkPreset(legacy), expected);
    assert.deepEqual(sanitizeQuotePortraitConfig({ ...saved, darkPreset: legacy }), { ...saved, darkPreset: expected });
  }
});

test('Normal exports the original decoded JPEG colours in Post and Story without whitening the stock', async () => {
  const bytes = await sharp({ create: { width: 48, height: 64, channels: 3, background: '#e5dfd2' } })
    .composite([{ input: await sharp({ create: { width: 20, height: 30, channels: 3, background: '#804030' } }).png().toBuffer(), left: 14, top: 17 }]).jpeg({ quality: 95 }).toBuffer();
  const expected = (await sharp(bytes).toColourspace('srgb').removeAlpha().raw().toBuffer()).subarray(0, 3);
  for (const format of ['post', 'story'] as const) {
    const result = await renderShareImageRequest({ payload: { ...DEV_QUOTE, portraitImageUrl: `data:image/jpeg;base64,${bytes.toString('base64')}` },
      options: { format, theme: 'dark', imageFormat: 'png', composition: 'editorial', quoteVariant: 'portrait' } });
    const photo = result.pages[1].boxes.find(box => box.name === 'portrait-ink')!;
    const { data, info } = await sharp(result.pages[1].image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const corner = ((photo.top + 4) * info.width + photo.left + 4) * 3;
    assert.deepEqual(data.subarray(corner, corner + 3), expected);
  }
});

for (const format of ['post', 'story'] as const) {
  test(`Original-photo ${format} exports preserve dirty stock in Normal, four variants, layout, signature/footer, slide 1 and Light`, async () => {
    const portraitImageUrl = `data:image/png;base64,${(await illustration()).toString('base64')}`;
    const payload = { ...DEV_QUOTE, portraitImageUrl, portraitConfig: { [format]: { imageOffsetX: 6, imageOffsetY: -5, imageScale: 1.2 }, blendMode: 'normal' as const } };
    const options = { format, theme: 'dark' as const, imageFormat: 'png' as const, composition: 'editorial' as const, quoteVariant: 'portrait' as const };
    const base = await renderShareImageRequest({ payload, options });
    const light = await renderShareImageRequest({ payload, options: { ...options, theme: 'light' } });
    const photo = base.pages[1].boxes.find(box => box.name === 'portrait-ink')!;
    const signature = base.pages[1].boxes.find(box => box.name === 'portrait-signature')!;
    assert.ok(signature.top >= photo.top + photo.height + 23, 'Signature remains below the original opaque photo, including its stock.');
    const { data, info } = await sharp(base.pages[1].image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const corner = ((photo.top + 4) * info.width + photo.left + 4) * 3;
    assert.deepEqual(data.subarray(corner, corner + 3), Buffer.from([241, 238, 232]), 'Dark must use the original coloured stock, not the light-cleaned scan.');
    const images: Buffer[] = [];
    for (const darkPreset of QUOTE_PORTRAIT_DARK_PRESETS) {
      const configured = { ...payload, portraitConfig: { ...payload.portraitConfig, darkPreset } };
      const result = await renderShareImageRequest({ payload: configured, options });
      assert.equal(result.pages.length, 2); assert.deepEqual(result.pages[0].image, base.pages[0].image);
      assert.deepEqual(result.pages[1].boxes, base.pages[1].boxes);
      if (darkPreset === 'normal') assert.deepEqual(result.pages[1].image, base.pages[1].image);
      for (const name of ['portrait-signature', 'footer']) {
        const region = crop(base.pages[1].boxes.find(box => box.name === name)!);
        assert.deepEqual(await sharp(result.pages[1].image).extract(region).raw().toBuffer(), await sharp(base.pages[1].image).extract(region).raw().toBuffer());
      }
      assert.deepEqual((await renderShareImageRequest({ payload: configured, options: { ...options, theme: 'light' } })).pages[1].image, light.pages[1].image);
      images.push(result.pages[1].image);
    }
    for (let first = 0; first < images.length; first++) for (let second = first + 1; second < images.length; second++) assert.notDeepEqual(images[first], images[second]);
    const jpeg = await renderShareImageRequest({ payload, options: { ...options, imageFormat: 'jpeg' } });
    assert.equal((await sharp(jpeg.pages[1].image).metadata()).format, 'jpeg');
    assert.deepEqual(jpeg.pages[1].boxes, base.pages[1].boxes);
    const outside = createPaperPixels(info.width, info.height, 'dark');
    assert.deepEqual(data.subarray(0, 3), outside.subarray(0, 3));
  });
}
