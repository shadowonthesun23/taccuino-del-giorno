import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { prepareDarkPortraitInk, blendDarkPortraitInk } from '../lib/share/portrait-dark.server.ts';
import { preparePortraitInk } from '../lib/share/portrait-ink.server.ts';
import { normalizeQuotePortraitDarkPreset, QUOTE_PORTRAIT_DARK_PRESETS, sanitizeQuotePortraitConfig } from '../lib/share/quote-portrait.ts';
import { createPaperPixels } from '../lib/share/paper.server.ts';
import { renderShareImageRequest } from '../lib/share/service.server.ts';
import { DEV_QUOTE } from '../lib/share/dev-quote-fixture.ts';
import type { ShareLayoutBox } from '../lib/share/types.ts';

async function illustration(colour = '#201810', stock = '#f1eee8') {
  // Deterministic illustrated face: dense hair, small eyes, thin nose/mouth and
  // pencil hatching. Structural tests, not a replacement for aesthetic review.
  return sharp(Buffer.from(`<svg width="240" height="300" xmlns="http://www.w3.org/2000/svg">
    <rect width="240" height="300" fill="${stock}"/>
    <path d="M55 85 C35 5 195 5 185 90 C155 55 78 58 55 85Z" fill="${colour}"/>
    <g fill="none" stroke="${colour}" stroke-width="3" stroke-linecap="round">
      <ellipse cx="120" cy="150" rx="65" ry="88"/>
      <path d="M80 114 Q95 109 107 116 M135 115 Q148 108 162 113 M120 125 L115 162 L126 164 M99 189 Q120 198 142 186 M82 225 L70 259 M155 224 L171 259"/>
      <path d="M70 160 L85 169 M70 167 L84 176 M155 163 L170 155 M157 169 L170 163"/>
    </g><ellipse cx="95" cy="126" rx="7" ry="4" fill="${colour}"/>
    <ellipse cx="148" cy="126" rx="7" ry="4" fill="${colour}"/>
  </svg>`)).png().toBuffer();
}
const crop = (box: ShareLayoutBox) => ({ left: Math.floor(box.left), top: Math.floor(box.top), width: Math.floor(box.width), height: Math.floor(box.height) });

test('Dedicated dark presets default safely and persist alongside the existing composition without copying positions', () => {
  assert.equal(normalizeQuotePortraitDarkPreset(undefined), 'auto');
  assert.equal(normalizeQuotePortraitDarkPreset('negative'), 'auto');
  const config = { post: { imageOffsetX: 5, imageOffsetY: -7, imageScale: 1.3 }, blendMode: 'normal',
    signature: { mode: 'typographic' }, darkPreset: 'negative', extra: true };
  const saved = sanitizeQuotePortraitConfig(config);
  assert.equal(saved.darkPreset, undefined); assert.equal(saved.blendMode, 'normal'); assert.deepEqual(saved.post, config.post);
  for (const darkPreset of QUOTE_PORTRAIT_DARK_PRESETS) {
    assert.deepEqual(sanitizeQuotePortraitConfig({ ...saved, darkPreset }), { ...saved, darkPreset });
  }
});

test('Local dark drawing treatment keeps black fills restrained, narrow strokes legible, alpha/stock clear and all marks lighter than the paper', async () => {
  for (const colour of ['#201810', '#c8c8c8']) {
    const { data, info } = await sharp(await illustration(colour)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const cleaned = preparePortraitInk(data, info.width, info.height), original = Buffer.from(cleaned);
    const paper = createPaperPixels(info.width, info.height, 'dark');
    for (const preset of QUOTE_PORTRAIT_DARK_PRESETS) {
      const marks = await prepareDarkPortraitInk(cleaned, info.width, info.height, preset);
      const result = blendDarkPortraitInk(paper, marks, info.width, info.width, info.height, 0, 0);
      const pixel = (x: number, y: number) => (y * info.width + x) * 3;
      for (const [x, y] of [[4, 4], [120, 104], [220, 290]]) {
        const offset = pixel(x, y);
        assert.deepEqual(result.subarray(offset, offset + 3), paper.subarray(offset, offset + 3), `${preset}: scan stock/empty face must remain original paper.`);
      }
      let peak = 0;
      for (let offset = 0; offset < result.length; offset++) {
        assert.ok(result[offset] >= paper[offset], `${preset}: original black must never cut dark holes into the face.`);
        peak = Math.max(peak, result[offset] - paper[offset]);
      }
      assert.ok(peak > 40, `${preset}/${colour}: genuine pencil strokes cannot disappear.`);
      assert.ok(peak < 170, `${preset}: marks cannot become full-white radiographic plates.`);
      if (colour === '#201810') {
        const hair = pixel(120, 45), eye = pixel(95, 126);
        assert.ok(result[hair] - paper[hair] < 25, `${preset}: a broad black hair region cannot become a glowing filled shape.`);
        assert.ok(result[eye] > result[hair] + 25, `${preset}: small original features must carry more detail than uniform fills.`);
      }
      assert.deepEqual(cleaned, original, 'Dark treatment cannot mutate the common cleaned scan used for Light and composition.');
    }
  }
  const transparent = Buffer.from([0, 0, 0, 0, 255, 255, 255, 255]);
  const marks = await prepareDarkPortraitInk(transparent, 2, 1);
  assert.equal(marks[3], 0); assert.equal(marks[7], 0);
});

for (const format of ['post', 'story'] as const) {
  test(`Illustrated ${format} exports use independent dark presets, preserve geometry/slide 1/signature/footer and never affect Light`, async () => {
    const portraitImageUrl = `data:image/png;base64,${(await illustration()).toString('base64')}`;
    const payload = { ...DEV_QUOTE, portraitImageUrl, portraitConfig: { [format]: { imageOffsetX: 6, imageOffsetY: -5, imageScale: 1.2 }, blendMode: 'normal' as const } };
    const options = { format, theme: 'dark' as const, imageFormat: 'png' as const, composition: 'editorial' as const, quoteVariant: 'portrait' as const };
    const base = await renderShareImageRequest({ payload, options });
    const light = await renderShareImageRequest({ payload, options: { ...options, theme: 'light' } });
    const images: Buffer[] = [];
    for (const darkPreset of QUOTE_PORTRAIT_DARK_PRESETS) {
      const configured = { ...payload, portraitConfig: { ...payload.portraitConfig, darkPreset } };
      const result = await renderShareImageRequest({ payload: configured, options });
      assert.equal(result.pages.length, 2); assert.deepEqual(result.pages[0].image, base.pages[0].image);
      assert.deepEqual(result.pages[1].boxes, base.pages[1].boxes);
      if (darkPreset === 'auto') assert.deepEqual(result.pages[1].image, base.pages[1].image);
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
  });
}
