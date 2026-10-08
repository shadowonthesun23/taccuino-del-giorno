import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { prepareDarkPortraitInk, blendDarkPortraitInk, chooseAutomaticDarkPreset } from '../lib/share/portrait-dark.server.ts';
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

test('Natural colour, nonlinear chalk tones and spatial engraving are distinct transfers rather than brightness levels', async () => {
  const width = 180, height = 100;
  const pixels = await sharp(Buffer.from(`<svg width="180" height="100" xmlns="http://www.w3.org/2000/svg">
    <rect width="180" height="100" fill="#ffffff"/><rect x="10" y="10" width="160" height="80" fill="#202020"/>
    <rect x="15" y="15" width="30" height="70" fill="#404040"/>
    <rect x="45" y="15" width="30" height="70" fill="#808080"/>
    <rect x="75" y="15" width="30" height="70" fill="#c0c0c0"/>
    <rect x="105" y="15" width="30" height="70" fill="#ffffff"/>
    <rect x="140" y="15" width="25" height="70" fill="#b43c28"/>
  </svg>`)).ensureAlpha().raw().toBuffer();
  const outputs = await Promise.all(['normal', 'chalk', 'engraving'].map(preset => prepareDarkPortraitInk(pixels, width, height, preset as 'normal' | 'chalk' | 'engraving')));
  const at = (x: number, y = 50) => (y * width + x) * 4;
  for (const output of outputs) {
    const tones = [30, 60, 90, 120].map(x => output[at(x)]);
    assert.ok(tones.every((tone, index) => index === 0 || tone > tones[index - 1]), 'Original tonal order must survive every manual treatment.');
  }
  const normalizedMidtone = (output: Buffer) => (output[at(60)] - output[at(30)]) / (output[at(120)] - output[at(30)]);
  assert.ok(Math.abs(normalizedMidtone(outputs[0]) - normalizedMidtone(outputs[1])) > 0.07, 'Chalk must change the tonal curve, not merely brightness/contrast.');
  const chroma = (output: Buffer) => output[at(150)] - output[at(150) + 1];
  assert.ok(chroma(outputs[0]) > chroma(outputs[1]) + 20, 'Normal retains source colour; chalk uses a warm monochrome pigment.');
  assert.equal(outputs[0][at(45)], outputs[0][at(60)], 'Normal does not extract spatial detail.');
  assert.ok(outputs[2][at(45)] < outputs[2][at(60)], 'Engraving responds to the local transition of otherwise identical gray.');
  assert.ok(outputs[2][at(73)] < outputs[2][at(60)], 'Engraving softly deepens the darker side of a local ridge.');
});

test('Automatic chooses a genuinely different treatment for coloured/dense, faint and line-based sources', async () => {
  const width = 80, height = 80;
  for (const [colour, expected] of [['#804030', 'normal'], ['#c8c8c8', 'chalk'], ['#808080', 'engraving']] as const) {
    const pixels = Buffer.alloc(width * height * 4);
    const rgb = Buffer.from(colour.slice(1), 'hex'), light = Buffer.alloc(width * height);
    for (let pixel = 0; pixel < light.length; pixel++) {
      pixels.set(rgb, pixel * 4); pixels[pixel * 4 + 3] = 255;
      light[pixel] = Math.round(rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722);
    }
    assert.equal(chooseAutomaticDarkPreset(pixels, light, light), expected);
    assert.deepEqual(await prepareDarkPortraitInk(pixels, width, height, 'auto'), await prepareDarkPortraitInk(pixels, width, height, expected));
  }
});

test('Dedicated dark presets default safely and persist alongside the existing composition without copying positions', () => {
  assert.equal(normalizeQuotePortraitDarkPreset(undefined), 'normal');
  assert.equal(normalizeQuotePortraitDarkPreset('negative'), 'normal');
  assert.equal(normalizeQuotePortraitDarkPreset('contours'), 'normal');
  assert.ok(!QUOTE_PORTRAIT_DARK_PRESETS.includes('contours' as never));
  const config = { post: { imageOffsetX: 5, imageOffsetY: -7, imageScale: 1.3 }, blendMode: 'normal',
    signature: { mode: 'typographic' }, darkPreset: 'negative', extra: true };
  const saved = sanitizeQuotePortraitConfig(config);
  assert.equal(saved.darkPreset, undefined); assert.equal(saved.blendMode, 'normal'); assert.deepEqual(saved.post, config.post);
  assert.deepEqual(sanitizeQuotePortraitConfig({ ...saved, darkPreset: 'contours' }), { ...saved, darkPreset: 'normal' });
  for (const darkPreset of QUOTE_PORTRAIT_DARK_PRESETS) {
    assert.deepEqual(sanitizeQuotePortraitConfig({ ...saved, darkPreset }), { ...saved, darkPreset });
  }
});

test('Dark transfers preserve positive facial tones, enclosed highlights, transparent stock and warm bounded pigment', async () => {
  for (const colour of ['#201810', '#c8c8c8']) {
    const { data, info } = await sharp(await illustration(colour)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const cleaned = preparePortraitInk(data, info.width, info.height), original = Buffer.from(cleaned);
    const paper = createPaperPixels(info.width, info.height, 'dark');
    for (const preset of QUOTE_PORTRAIT_DARK_PRESETS) {
      const marks = await prepareDarkPortraitInk(cleaned, info.width, info.height, preset);
      const result = blendDarkPortraitInk(paper, marks, info.width, info.width, info.height, 0, 0);
      const pixel = (x: number, y: number) => (y * info.width + x) * 3;
      for (const [x, y] of [[4, 4], [220, 290]]) {
        const offset = pixel(x, y);
        assert.deepEqual(result.subarray(offset, offset + 3), paper.subarray(offset, offset + 3), `${preset}: outer scan stock must remain original paper.`);
      }
      let peak = 0;
      for (let offset = 0; offset < result.length; offset++) {
        assert.ok(result[offset] >= paper[offset], `${preset}: original black must never cut dark holes into the face.`);
        peak = Math.max(peak, result[offset] - paper[offset]);
      }
      assert.ok(peak > 40, `${preset}/${colour}: genuine pencil strokes cannot disappear.`);
      assert.ok(peak < 170, `${preset}: marks cannot become full-white radiographic plates.`);
      if (colour === '#201810') {
        const hair = pixel(120, 45), eye = pixel(95, 126), face = pixel(120, 104);
        assert.ok(result[hair] - paper[hair] < 80, `${preset}: dense hair stays restrained.`);
        assert.ok(result[face] > result[eye] + 35, `${preset}: dark pupils cannot become ghost-white negative eyes.`);
        assert.ok(result[face] > result[hair] + 35, `${preset}: the face must retain positive source tonal order.`);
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
      if (darkPreset === 'normal') assert.deepEqual(result.pages[1].image, base.pages[1].image);
      for (const name of ['portrait-signature', 'footer']) {
        const region = crop(base.pages[1].boxes.find(box => box.name === name)!);
        assert.deepEqual(await sharp(result.pages[1].image).extract(region).raw().toBuffer(), await sharp(base.pages[1].image).extract(region).raw().toBuffer());
      }
      assert.deepEqual((await renderShareImageRequest({ payload: configured, options: { ...options, theme: 'light' } })).pages[1].image, light.pages[1].image);
      if (darkPreset !== 'auto') images.push(result.pages[1].image);
    }
    for (let first = 0; first < images.length; first++) for (let second = first + 1; second < images.length; second++) assert.notDeepEqual(images[first], images[second]);
    const legacy = await renderShareImageRequest({ payload: { ...payload, portraitConfig: { ...payload.portraitConfig, darkPreset: 'contours' as never } }, options });
    assert.deepEqual(legacy.pages[1].image, base.pages[1].image);
    const jpeg = await renderShareImageRequest({ payload, options: { ...options, imageFormat: 'jpeg' } });
    assert.equal((await sharp(jpeg.pages[1].image).metadata()).format, 'jpeg');
    assert.deepEqual(jpeg.pages[1].boxes, base.pages[1].boxes);
  });
}
