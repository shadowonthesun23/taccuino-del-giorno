import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { SHARE_BACKGROUNDS, SHARE_TEXTURES, defaultSharePalette } from '../lib/share/background.ts';
import { getRenderPalette, withShareBackground } from '../lib/share/background.server.ts';
import { createPaperPixels } from '../lib/share/paper.server.ts';
import { parseShareImageRequest, MAX_SHARE_REQUEST_BYTES } from '../lib/share/request.ts';
import { renderShareImageRequest, createShareImageResponse } from '../lib/share/service.server.ts';
import { getShareImageOptions, rememberSharePreferences, getSharePreferences } from '../lib/share/home.ts';
import { prepareShareImages } from '../lib/share/browser.ts';
import { DEV_QUOTE } from '../lib/share/dev-quote-fixture.ts';
import { renderQuoteShare } from '../lib/share/quote-render.server.ts';
import { loadShareAssets } from '../lib/share/assets.server.ts';
import { SHARE_PALETTES } from '../lib/share/tokens.ts';
import type { SharePaletteId } from '../lib/share/background.ts';
import { paintPaperReveal } from '../lib/share/paper-reveal.server.ts';
import { paintClassicPaper, classicPaperOpacity } from '../lib/share/paper-classic.server.ts';

test('Closed catalog rejects arbitrary paths, missing textures and family mismatches without expanding request limits', () => {
  const options = { format: 'post', theme: 'light', composition: 'editorial' };
  for (const patch of [{ palette: '../foo' }, { texture: '/tmp/foo' }, { texture: 'cotton' }, { palette: 'oxblood' }]) {
    assert.throws(() => parseShareImageRequest({ payload: DEV_QUOTE, options: { ...options, ...patch } }));
  }
  for (const [palette, preset] of Object.entries(SHARE_BACKGROUNDS)) for (const texture of Object.keys(SHARE_TEXTURES)) {
    const result = parseShareImageRequest({ payload: DEV_QUOTE, options: { ...options, theme: preset.theme, palette, texture } });
    assert.equal(result.options.palette, palette);
    assert.equal(result.options.texture, texture);
  }
  assert.equal(MAX_SHARE_REQUEST_BYTES, 800_000);
});

test('Session independently retains colour and texture; defaults match Home family', () => {
  assert.equal(defaultSharePalette('light'), 'original-light');
  assert.equal(defaultSharePalette('dark'), 'original-dark');
  rememberSharePreferences({ format: 'story', theme: 'dark', composition: 'editorial', palette: 'oxblood', texture: 'texture-01' });
  const preferences = getSharePreferences('light');
  assert.equal(preferences.palette, 'oxblood');
  assert.equal(getShareImageOptions('poem', preferences).texture, 'texture-01');
});

test('Four stable numeric textures have distinct lightweight thumbnails and exact Post/Story assets', async () => {
  assert.deepEqual(Object.keys(SHARE_TEXTURES), ['none', 'texture-01', 'texture-02', 'texture-03', 'texture-04']);
  const hashes = new Set<string>();
  for (const [id, item] of Object.entries(SHARE_TEXTURES)) {
    if (!item.source) continue;
    assert.equal(id, item.source);
    const thumb = await readFile(`public${item.thumbnail}`);
    const info = await sharp(thumb).metadata();
    assert.deepEqual([info.width, info.height], [96, 96]);
    assert.ok(thumb.length < 10_000);
    hashes.add(createHash('sha256').update(thumb).digest('hex'));
    for (const [format, height] of [['post', 1350], ['story', 1920]] as const) {
      const image: Buffer = await readFile(`public/images/share-textures/${id}-${format}.webp`);
      const metadata: sharp.Metadata = await sharp(image).metadata();
      assert.deepEqual([metadata.width, metadata.height, metadata.format], [1080, height, 'webp']);
      assert.ok(image.length < 500_000);
    }
  }
  assert.equal(hashes.size, 4);
});

function luminance(hex: string) {
  const channels = Buffer.from(hex.slice(1), 'hex');
  const linear = Array.from(channels, value => { const c = value / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}
test('New palette body, metadata and accents exceed WCAG AA normal-text contrast', () => {
  for (const [id, palette] of Object.entries(SHARE_BACKGROUNDS)) {
    if (id.startsWith('original-')) continue;
    for (const colour of [palette.ink, palette.muted, palette.accent]) {
      const values = [luminance(colour), luminance(palette.paper)].sort((a,b) => a-b);
      assert.ok((values[1] + 0.05) / (values[0] + 0.05) >= 4.5, `${id}: ${colour}`);
    }
  }
});

test('Parallel exports isolate palettes, selected textures preserve average colour and dark richness', async () => {
  await Promise.all((Object.keys(SHARE_BACKGROUNDS) as SharePaletteId[]).map(async palette => {
    const preset = SHARE_BACKGROUNDS[palette];
    for (const texture of ['none', 'texture-01', 'texture-02', 'texture-03', 'texture-04'] as const) await withShareBackground({ format: 'post', theme: preset.theme, palette, texture }, async () => {
      await new Promise(resolve => setTimeout(resolve, 2));
      assert.equal(getRenderPalette(preset.theme).paper, preset.paper);
      const paper = createPaperPixels(1080, 1350, preset.theme);
      const stats = await sharp(paper, { raw: { width: 1080, height: 1350, channels: 3 } }).stats();
      const base = Buffer.from(preset.paper.slice(1), 'hex');
      stats.channels.forEach((channel, index) => assert.ok(Math.abs(channel.mean - base[index]) < 1.2, `${palette}/${texture} mean channel ${index}`));
      if (texture !== 'none') assert.ok(Math.max(...stats.channels.map(channel => channel.stdev)) > (preset.theme === 'dark' ? 0.8 : 1.5));
    });
  }));
  assert.deepEqual(getRenderPalette('light'), SHARE_PALETTES.light);
});

for (const theme of ['light', 'dark'] as const) test(`Default ${theme} export is byte-identical to original renderer`, async () => {
  const options = { format: 'post' as const, theme, imageFormat: 'png' as const, composition: 'editorial' as const };
  const legacy = await renderQuoteShare(DEV_QUOTE, options, await loadShareAssets());
  const current = await renderShareImageRequest({ payload: DEV_QUOTE, options: { ...options, palette: defaultSharePalette(theme), texture: 'none' } });
  assert.deepEqual(current.pages[0].image, legacy.pages[0].image);
});

test('Server preview, downloaded files and manifest carry the same selected background without recompression', async () => {
  for (const format of ['post', 'story'] as const) for (const imageFormat of ['jpeg', 'png'] as const) {
    const request = { payload: DEV_QUOTE, options: { format, theme: 'dark' as const, composition: 'editorial' as const, palette: 'dark-teal' as const, texture: 'texture-02' as const, imageFormat } };
    const rendered = await renderShareImageRequest(request);
    const prepared = await prepareShareImages(await createShareImageResponse(request), request);
    try {
      assert.deepEqual(Buffer.from(await prepared.files[0].arrayBuffer()), rendered.pages[0].image);
      assert.equal(prepared.manifest.palette, 'dark-teal');
      assert.equal(prepared.manifest.texture, 'texture-02');
      const metadata = await sharp(rendered.pages[0].image).metadata();
      assert.equal(metadata.width, 1080);
      assert.equal(metadata.height, format === 'post' ? 1350 : 1920);
      assert.equal(metadata.format, imageFormat);
    } finally { prepared.dispose(); }
  }
});

test('Photographic pixels and classic/material mask coefficients remain unchanged', async () => {
  const width = 1080, height = 1350;
  const photo = await sharp({ create: { width, height, channels: 3, background: '#598467' } }).png().toBuffer();
  const veil = { readingRight: 540, footerTop: 1200 };
  for (const paint of [paintPaperReveal, paintClassicPaper]) {
    const original = await paint(photo, width, height, 'dark', veil);
    const changed = await withShareBackground({ theme: 'dark', format: 'post', palette: 'oxblood', texture: 'texture-02' }, () => paint(photo, width, height, 'dark', veil));
    const point = { left: 1050, top: 300, width: 1, height: 1 };
    const oldPixel = await sharp(original).extract(point).raw().toBuffer();
    const newPixel = await sharp(changed).extract(point).raw().toBuffer();
    if (paint === paintPaperReveal) assert.ok(oldPixel.equals(newPixel), 'Fully exposed photograph must be identical.');
    else {
      const oldPaper = createPaperPixels(width, height, 'dark');
      const newPaper = await withShareBackground({ theme: 'dark', format: 'post', palette: 'oxblood', texture: 'texture-02' }, async () => createPaperPixels(width, height, 'dark'));
      const alpha = Math.round(255 * classicPaperOpacity(1050, 300, width, 'dark', veil)) / 255;
      for (let c = 0; c < 3; c++) assert.ok(Math.abs((newPixel[c] - oldPixel[c]) - (newPaper[(300 * width + 1050) * 3 + c] - oldPaper[(300 * width + 1050) * 3 + c]) * alpha) <= 2, 'Only existing paper opacity may affect the composite.');
    }
  }
});
