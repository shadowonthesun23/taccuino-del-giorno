import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { blendDarkPortraitPixels, getDarkPortraitBounds, getDarkPrintDimensions, prepareDarkPortraitPrint, prepareDarkPortraitMount, prepareDarkPortraitSlide, DARK_SLIDE_ROTATION } from '../lib/share/portrait-dark.server.ts';
import { normalizeQuotePortraitDarkPreset, QUOTE_PORTRAIT_DARK_PRESETS, sanitizeQuotePortraitConfig } from '../lib/share/quote-portrait.ts';
import { createPaperPixels } from '../lib/share/paper.server.ts';
import { renderShareImageRequest } from '../lib/share/service.server.ts';
import { DEV_QUOTE } from '../lib/share/dev-quote-fixture.ts';
import type { ShareLayoutBox } from '../lib/share/types.ts';
import { maskPortraitPaper } from '../lib/share/portrait-paper-mask.server.ts';
import { getStoredQuotePortraitConfig, mergeEditorialMediaPatch, serializeEditorialMediaCrops } from '../lib/editorial-media.ts';

test('Portrait type survives editorial save/read without changing unconfigured days or other media', () => {
  assert.deepEqual(sanitizeQuotePortraitConfig({}), {});
  assert.deepEqual(sanitizeQuotePortraitConfig({ portraitType: 'unknown' }), {});
  for (const portraitType of ['drawing', 'standard'] as const) {
    const config = { portraitType, post: { imageOffsetX: 7, imageOffsetY: -4, imageScale: 1.2 } };
    const crops = serializeEditorialMediaCrops({}, {}, {}, config);
    assert.deepEqual(getStoredQuotePortraitConfig(crops), config);
    const previous = { overrides: { autore: 'original' }, crops: { autore: { x: 20, y: 40, zoom: 1.4 }, internal: { keep: true } } };
    const saved = mergeEditorialMediaPatch(previous, { quotePortrait: config });
    assert.deepEqual(saved.overrides, previous.overrides);
    assert.deepEqual(saved.crops, { ...previous.crops, quote_portrait: config });
  }
});

test('Direct alpha uses the approved contour on all four sides regardless of original edge colour', async () => {
  const width = 400, height = 500;
  const pale = Buffer.alloc(width * height * 4, 255);
  const approved = await maskPortraitPaper(pale, width, height);
  for (const rgb of [[255, 255, 255], [0, 0, 0], [31, 47, 72], [186, 68, 23]]) {
    const original = Buffer.alloc(width * height * 4);
    for (let p = 0; p < width * height; p++) { original.set(rgb, p * 4); original[p * 4 + 3] = 255; }
    const before = Buffer.from(original);
    const masked = await maskPortraitPaper(original, width, height, 'image');
    assert.deepEqual(masked.alpha, approved.alpha, 'Geometry is independent of paper detection and pixel colour.');
    for (let p = 0; p < width * height; p++) assert.deepEqual(masked.pixels.subarray(p * 4, p * 4 + 3), original.subarray(p * 4, p * 4 + 3));
    assert.deepEqual(original, before);
    const boundaries = [new Set<number>(), new Set<number>(), new Set<number>(), new Set<number>()];
    for (let along = 20; along < 380; along++) for (let inward = 0; inward < 15; inward++) {
      for (const [edge, x, y] of [[0, inward, along], [1, width - 1 - inward, along], [2, along, inward], [3, along, height - 1 - inward]]) {
        if (masked.alpha[y * width + x] >= 128 && (inward === 0 || masked.alpha[(edge < 2 ? y : edge === 2 ? y - 1 : y + 1) * width + (edge >= 2 ? x : edge === 0 ? x - 1 : x + 1)] < 128)) boundaries[edge].add(inward);
      }
    }
    for (const boundary of boundaries) assert.ok(boundary.size >= 3, 'Each side has an organic, nonrectangular boundary.');
    assert.equal(masked.alpha[250 * width + 200], 255);
    assert.equal(masked.alpha[30 * width + 30], 255, 'No broad fade inside the image.');
  }
});

for (const format of ['post', 'story'] as const) {
  test(`Explicit portrait types ${format}: Light drawing stays identical; all other cases keep RGB with organic edges`, async () => {
    const bytes = await sharp({ create: { width: 240, height: 300, channels: 4, background: '#172534' } })
      .composite([{ input: await sharp({ create: { width: 120, height: 150, channels: 4, background: '#ffffff' } }).png().toBuffer(), left: 60, top: 70 }]).png().toBuffer();
    const portraitImageUrl = `data:image/png;base64,${bytes.toString('base64')}`;
    const options = { format, theme: 'light' as const, imageFormat: 'png' as const, composition: 'editorial' as const, quoteVariant: 'portrait' as const };
    const portraitConfig = { darkPreset: 'slide' as const, [format]: { imageOffsetX: 0, imageOffsetY: 0, imageScale: 1 } };
    const payload = { ...DEV_QUOTE, portraitImageUrl, portraitConfig };
    const legacy = await renderShareImageRequest({ payload, options });
    const drawing = await renderShareImageRequest({ payload: { ...payload, portraitConfig: { ...portraitConfig, portraitType: 'drawing' } }, options });
    assert.deepEqual(drawing.pages[1].image, legacy.pages[1].image, 'Drawing + Light is byte-for-byte unchanged.');
    assert.deepEqual(drawing.pages[1].boxes, legacy.pages[1].boxes);
    for (const [portraitType, theme] of [['drawing', 'dark'], ['standard', 'light'], ['standard', 'dark']] as const) {
      const result = await renderShareImageRequest({ payload: { ...payload, portraitConfig: { ...portraitConfig, portraitType } }, options: { ...options, theme } });
      assert.equal(result.pages.length, 2);
      assert.equal(result.pages[1].boxes.some(box => box.name === 'portrait-slide'), false, 'Explicit type has no ivory mount even with a saved slide preset.');
      const { data, info } = await sharp(result.pages[1].image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const box = result.pages[1].boxes.find(box => box.name === 'portrait-photo') ?? result.pages[1].boxes.find(box => box.name === 'portrait-ink');
      assert.ok(box);
      const at = (x: number, y: number) => data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3);
      assert.deepEqual(at(Math.round(box.left + box.width / 2), Math.round(box.top + box.height / 2)), Buffer.from([255, 255, 255]), 'Original interior white remains visible.');
      assert.deepEqual(at(Math.round(box.left + box.width * 0.1), Math.round(box.top + box.height * 0.1)), Buffer.from([23, 37, 52]), 'Dark photographic edges retain original RGB inside the narrow contour.');
      const signature = result.pages[1].boxes.find(box => box.name === 'portrait-signature')!;
      const footer = result.pages[1].boxes.find(box => box.name === 'footer')!;
      assert.ok(signature.top >= box.top + box.height);
      assert.ok(footer.top >= signature.top + signature.height + 63);
      const first = await renderShareImageRequest({ payload, options: { ...options, theme, quoteVariant: 'standard' } });
      assert.deepEqual(result.pages[0].image, first.pages[0].image, 'The first quote slide is unaffected.');
    }
  });
}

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

test('Dark compositing is exact RGBA source-over, including dirty white stock, colour, black and partial alpha', () => {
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

test('Normal adds no ivory border and leaves coloured photographs without recognisable paper intact', async () => {
  for (const [width, height] of [[320, 420], [720, 540]]) {
    const original = await sharp({ create: { width, height, channels: 4, background: '#804030' } }).png().toBuffer();
    const print = await prepareDarkPortraitPrint(original, width, height);
    assert.deepEqual({ width: print.width, height: print.height }, getDarkPrintDimensions(width, height));
    const source = await sharp(original).raw().toBuffer();
    const photo = await sharp(print.pixels, { raw: { width: print.width, height: print.height, channels: 4 } })
      .extract(print.photo).raw().toBuffer();
    assert.ok(photo.equals(source), 'Every opaque source pixel remains unchanged, including the perimeter.');
    const at = (x: number, y: number) => (y * print.width + x) * 4;
    const left = at(print.padding + 1, print.photo.top + height / 2);
    assert.equal(print.pixels[left + 3], 0, 'The former ivory border is transparent.');
    assert.equal(print.pixels[3], 0, 'No opaque canvas around the complete print.');
    let shadows = 0;
    for (let pixel = 0; pixel < print.width * print.height; pixel++) {
      const index = pixel * 4;
      if (print.pixels[index] === 0 && print.pixels[index + 3] > 0 && print.pixels[index + 3] <= 23) shadows++;
    }
    assert.ok(shadows > 100, 'Low opacity shadow adds separation outside the paper support.');
  }
});

test('Dark print separates bottom drawing strokes from its deckled paper edge without moving layout', async () => {
  const width = 400, height = 500;
  const source = await sharp(Buffer.from(`<svg width="400" height="500" xmlns="http://www.w3.org/2000/svg"><rect width="400" height="500" fill="#f4f1e8"/><path d="M180 400 L180 500" stroke="#302820" stroke-width="6"/></svg>`)).png().toBuffer();
  const print = await prepareDarkPortraitPrint(source, width, height);
  assert.deepEqual({ width: print.width, height: print.height }, getDarkPrintDimensions(width, height));
  const at = (x: number, y: number) => ((print.photo.top + y) * print.width + print.photo.left + x) * 4;
  const drawing = at(180, height - 1);
  assert.deepEqual([...print.pixels.subarray(drawing, drawing + 4)], [48, 40, 32, 255]);
  for (const x of [80, 180, 300]) {
    const paper = at(x, height + 7);
    assert.deepEqual([...print.pixels.subarray(paper, paper + 4)], [244, 241, 232, 255]);
  }
  const edge = at(180, height + 18);
  assert.ok(print.pixels[edge + 3] < 255, 'The new lower paper boundary remains organic.');
});

test('Paper alpha has irregular edges on four sides without a lower fade, lost strokes or RGB changes', async () => {
  const width = 400, height = 500;
  const source = await sharp(Buffer.from(`<svg width="400" height="500" xmlns="http://www.w3.org/2000/svg">
    <rect width="400" height="500" fill="#f4f1e8"/>
    <ellipse cx="200" cy="160" rx="80" ry="110" fill="#b38c6a"/>
    <rect x="140" y="360" width="120" height="140" fill="#302923"/>
    <path d="M65 480 L125 455 M280 490 L335 475" stroke="#66615a" stroke-width="1"/>
  </svg>`)).ensureAlpha().raw().toBuffer();
  const original = Buffer.from(source);
  const masked = await maskPortraitPaper(source, width, height);
  assert.equal(masked.paperDetected, true);
  let protectedCount = 0;
  for (let p = 0; p < width * height; p++) {
    const i = p * 4;
    assert.equal(masked.pixels[i], source[i]); assert.equal(masked.pixels[i + 1], source[i + 1]); assert.equal(masked.pixels[i + 2], source[i + 2]);
    if (Math.min(source[i], source[i + 1], source[i + 2]) < 180) {
      assert.equal(masked.alpha[p], 255, 'Face, hand/coat and fine strokes stay fully opaque, including at the lower source edge.'); protectedCount++;
    }
  }
  assert.ok(protectedCount > 10_000);
  assert.ok(source.equals(original));
  const edgePositions = new Set<number>();
  for (let y = 30; y < height - 60; y++) {
    for (let x = 0; x < 20; x++) if (masked.alpha[y * width + x] >= 128) { edgePositions.add(x); break; }
  }
  assert.ok(edgePositions.size >= 4, 'Contour cannot be a straight rectangular edge.');
  assert.equal(masked.alpha[(height - 15) * width + 40], 255, 'Lower paper stays opaque right up to its narrow natural edge.');
  assert.equal(masked.alpha[250 * width + 40], 255, 'Interior stock is untouched.');
});

test('Diapositiva keeps original colours in an ivory mount with real tilt and restrained external shadow', async () => {
  const original = await sharp({ create: { width: 320, height: 420, channels: 4, background: '#b43c28' } }).png().toBuffer();
  const slide = await prepareDarkPortraitSlide(original, 320, 420);
  assert.equal(slide.rotation, DARK_SLIDE_ROTATION); assert.equal(slide.rotation, -2);
  assert.ok(slide.width > 320 && slide.height > 420);
  const center = (Math.floor(slide.height / 2) * slide.width + Math.floor(slide.width / 2)) * 4;
  assert.deepEqual(slide.pixels.subarray(center, center + 4), Buffer.from([180, 60, 40, 255]), 'Source colours survive without artistic processing.');
  let ivory = 0, shadow = 0;
  for (let pixel = 0; pixel < slide.width * slide.height; pixel++) {
    const offset = pixel * 4, alpha = slide.pixels[offset + 3];
    if (alpha === 255 && slide.pixels[offset] > 210 && slide.pixels[offset + 1] > 200) ivory++;
    if (alpha > 0 && alpha <= 61 && slide.pixels[offset] === 0) shadow++;
  }
  assert.ok(ivory > 5000, 'The physical border must be clearly present.');
  assert.ok(shadow > 100, 'A soft separate shadow sits outside the mount.');
  assert.equal(slide.pixels[3], 0, 'No opaque rectangular backing outside the rotated object.');
  const leftAt = (y: number) => {
    for (let x = 0; x < slide.width; x++) if (slide.pixels[(y * slide.width + x) * 4 + 3] >= 250) return x;
    return -1;
  };
  assert.ok(Math.abs(leftAt(Math.floor(slide.height * 0.25)) - leftAt(Math.floor(slide.height * 0.75))) > 4, 'The mount itself, not just metadata, is rotated.');
  const clear = await sharp({ create: { width: 320, height: 420, channels: 4, background: '#00000000' } }).png().toBuffer();
  const transparent = await prepareDarkPortraitSlide(clear, 320, 420);
  assert.ok(transparent.pixels[center] > 210 && transparent.pixels[center + 3] === 255, 'Transparent photo pixels reveal the ivory mount.');
});

test('Diapositiva has a subtle inset, gently eased physical corners and an elegant deeper lower border', async () => {
  for (const [width, height] of [[320, 420], [720, 540]]) {
    const original = await sharp({ create: { width, height, channels: 4, background: '#f0eee8' } }).png().toBuffer();
    const mount = await prepareDarkPortraitMount(original, width, height);
    const at = (x: number, y: number) => (y * mount.width + x) * 4;
    const centerX = mount.border + Math.floor(width / 2), centerY = mount.border + Math.floor(height / 2);
    const center = at(centerX, centerY);
    assert.deepEqual(mount.pixels.subarray(center, center + 4), Buffer.from([240, 238, 232, 255]), 'Photo interior stays original.');
    const top = mount.pixels[at(centerX, mount.border)];
    assert.ok(top < 237 && top >= 228, 'Inset should darken the opening by only a few values.');
    assert.equal(mount.pixels[at(centerX, mount.border + 20)], 240, 'Inset fades near the edge rather than washing the photo.');
    assert.ok(mount.pixels[at(centerX, mount.border + height - 1)] > top, 'Delicate directional depth, stronger along the upper edge.');
    assert.ok(mount.bottom > mount.border * 1.7 && mount.bottom < mount.border * 2, 'Lower border is visibly higher without an exaggerated Polaroid band.');
    assert.equal(mount.width - width, mount.border * 2);
    assert.equal(mount.height - height, mount.border + mount.bottom);
    assert.ok(mount.radius <= mount.border * 0.25 && mount.radius < Math.min(width, height) * 0.012);
    for (const [x, y, inwardX, inwardY] of [[0, 0, mount.radius, mount.radius],
      [mount.width - 1, 0, mount.width - 1 - mount.radius, mount.radius],
      [0, mount.height - 1, mount.radius, mount.height - 1 - mount.radius],
      [mount.width - 1, mount.height - 1, mount.width - 1 - mount.radius, mount.height - 1 - mount.radius]]) {
      assert.equal(mount.pixels[at(x, y) + 3], 0, 'Physical corner is eased.');
      assert.equal(mount.pixels[at(inwardX, inwardY) + 3], 255, 'Rounding remains confined to the corner.');
    }
    assert.equal(mount.pixels[at(0, centerY) + 3], 255, 'Straight edges stay opaque.');
  }
});

test('Only Normal and Diapositiva persist and all previous editorial values map safely to Normal', () => {
  assert.deepEqual(QUOTE_PORTRAIT_DARK_PRESETS, ['normal', 'slide']);
  assert.equal(normalizeQuotePortraitDarkPreset(undefined), 'normal');
  assert.equal(normalizeQuotePortraitDarkPreset('unknown'), 'normal');
  const composition = { post: { imageOffsetX: 5, imageOffsetY: -7, imageScale: 1.3 }, blendMode: 'normal', signature: { mode: 'typographic' } };
  const saved = sanitizeQuotePortraitConfig(composition);
  for (const darkPreset of QUOTE_PORTRAIT_DARK_PRESETS) assert.deepEqual(sanitizeQuotePortraitConfig({ ...saved, darkPreset }), { ...saved, darkPreset });
  for (const legacy of ['contours', 'auto', 'chalk', 'engraving', 'soft', 'paper', 'deep']) {
    assert.equal(normalizeQuotePortraitDarkPreset(legacy), 'normal');
    assert.deepEqual(sanitizeQuotePortraitConfig({ ...saved, darkPreset: legacy }), { ...saved, darkPreset: 'normal' });
  }
});

test('Normal preserves the original decoded JPEG colours inside the mounted print in Post and Story', async () => {
  const bytes = await sharp({ create: { width: 48, height: 64, channels: 3, background: '#e5dfd2' } })
    .composite([{ input: await sharp({ create: { width: 20, height: 30, channels: 3, background: '#804030' } }).png().toBuffer(), left: 14, top: 17 }]).jpeg({ quality: 95 }).toBuffer();
  const expected = (await sharp(bytes).toColourspace('srgb').removeAlpha().raw().toBuffer()).subarray(0, 3);
  for (const format of ['post', 'story'] as const) {
    const result = await renderShareImageRequest({ payload: { ...DEV_QUOTE, portraitImageUrl: `data:image/jpeg;base64,${bytes.toString('base64')}` },
      options: { format, theme: 'dark', imageFormat: 'png', composition: 'editorial', quoteVariant: 'portrait' } });
    const photo = result.pages[1].boxes.find(box => box.name === 'portrait-photo')!;
    const { data, info } = await sharp(result.pages[1].image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const inset = Math.round(Math.min(photo.width, photo.height) * 0.08);
    const corner = ((photo.top + inset) * info.width + photo.left + inset) * 3;
    assert.deepEqual(data.subarray(corner, corner + 3), expected);
  }
});

for (const format of ['post', 'story'] as const) {
  test(`Dark ${format}: Normal and Diapositiva use the original photo, preserve slide 1/footer and cannot affect Light`, async () => {
    const portraitImageUrl = `data:image/png;base64,${(await illustration()).toString('base64')}`;
    const payload = { ...DEV_QUOTE, portraitImageUrl, portraitConfig: { [format]: { imageOffsetX: 6, imageOffsetY: -5, imageScale: 1.2 }, blendMode: 'normal' as const } };
    const options = { format, theme: 'dark' as const, imageFormat: 'png' as const, composition: 'editorial' as const, quoteVariant: 'portrait' as const };
    const base = await renderShareImageRequest({ payload, options });
    const light = await renderShareImageRequest({ payload, options: { ...options, theme: 'light' } });
    const photo = base.pages[1].boxes.find(box => box.name === 'portrait-anchor')!;
    const signature = base.pages[1].boxes.find(box => box.name === 'portrait-signature')!;
    assert.ok(signature.top >= photo.top + photo.height + 23, 'Signature remains below the original opaque photo, including its stock.');
    const { data, info } = await sharp(base.pages[1].image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const sourcePhoto = base.pages[1].boxes.find(box => box.name === 'portrait-photo')!;
    const inset = Math.round(Math.min(sourcePhoto.width, sourcePhoto.height) * 0.08);
    const corner = ((sourcePhoto.top + inset) * info.width + sourcePhoto.left + inset) * 3;
    assert.deepEqual(data.subarray(corner, corner + 3), Buffer.from([241, 238, 232]), 'Dark must use the original coloured stock, not the light-cleaned scan.');
    const images: Buffer[] = [];
    let slideBoxes: ShareLayoutBox[] = [];
    for (const darkPreset of QUOTE_PORTRAIT_DARK_PRESETS) {
      const configured = { ...payload, portraitConfig: { ...payload.portraitConfig, darkPreset } };
      const result = await renderShareImageRequest({ payload: configured, options });
      assert.equal(result.pages.length, 2); assert.deepEqual(result.pages[0].image, base.pages[0].image);
      assert.deepEqual(result.pages[1].boxes.find(box => box.name === 'portrait-area'), base.pages[1].boxes.find(box => box.name === 'portrait-area'));
      if (darkPreset === 'normal') assert.deepEqual(result.pages[1].image, base.pages[1].image);
      const mounted = result.pages[1].boxes.find(box => box.name === 'portrait-slide');
      assert.equal(!!mounted, darkPreset === 'slide');
      if (mounted) slideBoxes = result.pages[1].boxes;
      const ink = (result.pages[1].boxes.find(box => box.name === 'portrait-anchor') ?? result.pages[1].boxes.find(box => box.name === 'portrait-ink'))!;
      const sign = result.pages[1].boxes.find(box => box.name === 'portrait-signature')!;
      assert.ok(sign.top >= ink.top + ink.height + 23);
      const visiblePaper = result.pages[1].boxes.find(box => box.name === 'portrait-ink')!;
      assert.ok(sign.top > visiblePaper.top + visiblePaper.height, 'Extended paper remains separate from the unchanged signature.');
      assert.equal(sign.height, signature.height); assert.equal(sign.width, signature.width);
      for (const name of ['footer']) {
        const region = crop(base.pages[1].boxes.find(box => box.name === name)!);
        assert.deepEqual(await sharp(result.pages[1].image).extract(region).raw().toBuffer(), await sharp(base.pages[1].image).extract(region).raw().toBuffer());
      }
      assert.deepEqual((await renderShareImageRequest({ payload: configured, options: { ...options, theme: 'light' } })).pages[1].image, light.pages[1].image);
      images.push(result.pages[1].image);
    }
    for (let first = 0; first < images.length; first++) for (let second = first + 1; second < images.length; second++) assert.notDeepEqual(images[first], images[second]);
    const jpeg = await renderShareImageRequest({ payload: { ...payload, portraitConfig: { ...payload.portraitConfig, darkPreset: 'slide' } },
      options: { ...options, imageFormat: 'jpeg' } });
    assert.equal((await sharp(jpeg.pages[1].image).metadata()).format, 'jpeg');
    assert.deepEqual(jpeg.pages[1].boxes, slideBoxes);
    const outside = createPaperPixels(info.width, info.height, 'dark');
    assert.deepEqual(data.subarray(0, 3), outside.subarray(0, 3));
  });

  test(`Diapositiva ${format}: saved X/Y/Scale move the full mounted object and extremes preserve signature/footer`, async () => {
    const portraitImageUrl = `data:image/png;base64,${(await illustration()).toString('base64')}`;
    const position = { imageOffsetX: 0, imageOffsetY: 0, imageScale: 1 };
    const options = { format, theme: 'dark' as const, imageFormat: 'png' as const, composition: 'editorial' as const, quoteVariant: 'portrait' as const };
    const render = (next: typeof position) => renderShareImageRequest({ payload: { ...DEV_QUOTE, portraitImageUrl,
      portraitConfig: { darkPreset: 'slide', [format]: next } }, options });
    const base = await render(position), photo = base.pages[1].boxes.find(box => box.name === 'portrait-slide')!;
    const area = base.pages[1].boxes.find(box => box.name === 'portrait-area')!;
    assert.ok(photo.left > area.left && photo.top > area.top && photo.left + photo.width < area.left + area.width
      && photo.top + photo.height < area.top + area.height, 'Default contains the full mounted object.');
    for (const next of [{ ...position, imageOffsetX: 8 }, { ...position, imageOffsetY: 8 }, { ...position, imageScale: 1.15 },
      { imageOffsetX: -50, imageOffsetY: -50, imageScale: 0.75 }, { imageOffsetX: 50, imageOffsetY: 50, imageScale: 2 }]) {
      const result = await render(next);
      assert.equal(result.pages.length, 2); assert.deepEqual(result.pages[0].image, base.pages[0].image);
      assert.notDeepEqual(result.pages[1].image, base.pages[1].image);
      const moved = result.pages[1].boxes.find(box => box.name === 'portrait-slide')!;
      if (next.imageOffsetX === 8) assert.ok(moved.left > photo.left);
      if (next.imageOffsetY === 8) assert.ok(moved.top > photo.top);
      if (next.imageScale === 1.15) assert.ok(moved.width > photo.width && moved.height > photo.height);
      const signature = result.pages[1].boxes.find(box => box.name === 'portrait-signature')!;
      const footer = result.pages[1].boxes.find(box => box.name === 'footer')!;
      assert.ok(signature.top >= moved.top + moved.height + 23);
      assert.ok(footer.top >= signature.top + signature.height + 63);
      const region = crop(footer);
      assert.deepEqual(await sharp(result.pages[1].image).extract(region).raw().toBuffer(), await sharp(base.pages[1].image).extract(region).raw().toBuffer());
    }
    const signatureImage = await sharp({ create: { width: 160, height: 50, channels: 4, background: '#ffffff00' } })
      .composite([{ input: await sharp({ create: { width: 100, height: 10, channels: 4, background: '#201810' } }).png().toBuffer(), left: 30, top: 20 }]).png().toBuffer();
    const configured = { ...DEV_QUOTE, portraitImageUrl, portraitConfig: { darkPreset: 'slide' as const, [format]: position,
      signature: { mode: 'uploaded' as const, imageUrl: `data:image/png;base64,${signatureImage.toString('base64')}`,
        positions: { [format]: { imageOffsetX: 10, imageOffsetY: 6, imageScale: 1.2 } } } } };
    const uploaded = await renderShareImageRequest({ payload: configured, options });
    assert.ok(uploaded.pages[1].boxes.some(box => box.name === 'uploaded-signature'));
    const mounted = uploaded.pages[1].boxes.find(box => box.name === 'portrait-slide')!;
    const sign = uploaded.pages[1].boxes.find(box => box.name === 'portrait-signature')!;
    const footer = uploaded.pages[1].boxes.find(box => box.name === 'footer')!;
    assert.ok(sign.top >= mounted.top + mounted.height + 23);
    assert.ok(footer.top >= sign.top + sign.height + 63);
    const invalid = await renderShareImageRequest({ payload: { ...configured, portraitConfig: { ...configured.portraitConfig,
      signature: { mode: 'uploaded', imageUrl: 'data:image/png;base64,Y29ycnVwdA==' } } }, options });
    assert.deepEqual(invalid.pages[1].image, base.pages[1].image, 'Invalid signature preserves the mounted photo with the approved Jane Austen fallback.');
  });
}
