import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { createHomeSharePayload, getShareImageOptions } from '../lib/share/home.ts';
import { createPoemSharePayload } from '../lib/share/poem.ts';
import { getAvailableShareCardStyles, getDefaultShareCardStyle } from '../lib/share/card-style.ts';
import { parseShareImageRequest } from '../lib/share/request.ts';
import { normalizeShareReveal, SHARE_TEAR_VARIANTS } from '../lib/share/reveal.ts';
import { coverShareArtwork, shareArtworkCover, shareArtworkWindowCover } from '../lib/share/artwork.server.ts';
import { paperTearBoundary, paperTearLipBoundary } from '../lib/share/paper-reveal.server.ts';
import { classicPaperOpacity } from '../lib/share/paper-classic.server.ts';
import { getPoemArtworkVeil } from '../lib/share/poem-reveal.server.ts';
import { layoutPoemShare, renderPoemShare } from '../lib/share/render.server.ts';
import { renderShareImageRequest } from '../lib/share/service.server.ts';
import { paintSaintArtwork } from '../lib/share/saint-image.server.ts';
import { paintClassicSaintArtwork } from '../lib/share/saint-classic.server.ts';
import type { DatiTaccuino, ReadingMedia } from '../lib/types.ts';
import type { PoemShareLayout, PoemSharePayload } from '../lib/share/types.ts';
import { PoemShareDocument } from '../components/share/PoemShareDocument.ts';
import { SHARE_TYPE } from '../lib/share/tokens.ts';

const bytes = await sharp({ create: { width: 60, height: 90, channels: 3, background: '#68533e' } }).png().toBuffer();
const media: ReadingMedia = { imageUrl: `data:image/png;base64,${bytes.toString('base64')}`,
  sourceUrl: 'https://commons.wikimedia.org/wiki/File:Portrait.jpg', title: 'Ritratto', author: 'Fotografo',
  license: 'CC BY-SA 3.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/', source: 'wikimedia' };
const crop = { x: 42, y: 18, zoom: 1.2 };
const day = { poesia: { autore: 'Giacomo Leopardi', fonte: 'Notte', testo: 'La luna resta\nsopra la collina.', nota: '' } };
const reveal = normalizeShareReveal({ mode: 'manual', variant: 'vertical-full', imageOffsetX: 14, imageOffsetY: -6, imageScale: 1.15 });
const date = '2026-10-07';
const base = createPoemSharePayload(day, { date, title: day.poesia.fonte, includeNote: false });
const photo = createPoemSharePayload(day, { date, title: day.poesia.fonte, poemMedia: { artwork: media, crop } });
const material = { ...photo, shareReveal: reveal };

test('Poem availability/defaults and Home→Share carry the existing reading media, saved base crop and independent reveal', () => {
  for (const [payload, available, initial] of [
    [base, ['base'], 'base'], [photo, ['base', 'classic'], 'classic'], [material, ['base', 'classic', 'material'], 'classic'],
  ] as const) {
    assert.deepEqual(getAvailableShareCardStyles(payload), available);
    assert.equal(getDefaultShareCardStyle(payload), initial);
    for (const cardStyle of available) {
      const preferences = { format: 'post', theme: 'light', composition: 'editorial' } as const;
      const request = parseShareImageRequest({ payload, options: getShareImageOptions('poem', preferences, cardStyle) });
      assert.equal(request.options.cardStyle, cardStyle);
      assert.deepEqual(request.payload, JSON.parse(JSON.stringify(payload)));
    }
  }
  const home = createHomeSharePayload('poem', { ...day, editorial_share_reveals: { poem: reveal } } as DatiTaccuino,
    { date, poemMedia: { artwork: media, crop } }) as PoemSharePayload;
  assert.equal(home.artwork?.imageUrl, media.imageUrl);
  assert.equal(home.artwork?.credit, 'Fotografo · Wikimedia Commons · CC BY-SA 3.0');
  assert.deepEqual(home.artwork?.crop, crop);
  assert.deepEqual(home.shareReveal, reveal);
  assert.notDeepEqual(shareArtworkCover(60, 90, 1080, 1350, crop, reveal), shareArtworkCover(60, 90, 1080, 1350, crop));
  assert.deepEqual(crop, { x: 42, y: 18, zoom: 1.2 });
  assert.deepEqual(createPoemSharePayload(day, { date, poemMedia: { artwork: media } }).artwork?.crop, { x: 50, y: 50, zoom: 1 });
  assert.throws(() => parseShareImageRequest({ payload: photo, options: { format: 'post', theme: 'light', cardStyle: 'material' } }));
});

test('Poem explicit editorial permissions, default and Base remain independent from a saved photo/reveal', async () => {
  for (const classic of [false, true]) for (const enabled of [false, true]) {
    const shareStyles = { classic, material: enabled, defaultStyle: enabled ? 'material' as const : classic ? 'classic' as const : 'base' as const };
    const payload = { ...material, shareStyles };
    assert.deepEqual(getAvailableShareCardStyles(payload), ['base', ...(classic ? ['classic'] : []), ...(enabled ? ['material'] : [])]);
    assert.equal(getDefaultShareCardStyle(payload), shareStyles.defaultStyle);
    const home = createHomeSharePayload('poem', { ...day, editorial_share_styles: { poem: shareStyles } } as DatiTaccuino,
      { date, poemMedia: { artwork: media } });
    assert.deepEqual(home.type === 'poem' && home.shareStyles, shareStyles);
    for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) {
      const options = { format, theme };
      const layout = await layoutPoemShare(payload, options);
      assert.equal(!!layout.firstPage, shareStyles.defaultStyle !== 'base');
      const withoutPhoto = await layoutPoemShare({ ...payload, artwork: undefined }, options);
      assert.equal(withoutPhoto.firstPage, undefined);
      const typographic = await layoutPoemShare(payload, { ...options, cardStyle: 'base' });
      assert.equal(typographic.firstPage, undefined);
      assert.equal(typographic.contentWidth, withoutPhoto.contentWidth);
      assert.deepEqual(typographic.pages, withoutPhoto.pages);
    }
  }
});

async function historicalModule<T>(path: string): Promise<T> {
  const ts = createRequire(import.meta.url)('typescript') as typeof import('typescript');
  const file = new URL(`../${path}`, import.meta.url);
  const revealSource = execFileSync('git', ['show', 'cf84460:lib/share/reveal.ts'], { encoding: 'utf8' });
  const historicalReveal = `data:text/javascript,${encodeURIComponent(ts.transpileModule(revealSource,
    { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext } }).outputText).replace(/'/gu, '%27')}`;
  const source = execFileSync('git', ['show', `cf84460:${path}`], { encoding: 'utf8' })
    .replace(/from '([^']+)'/gu, (_match, specifier: string) => `from '${specifier === './reveal.ts' ? historicalReveal : specifier.startsWith('.')
      ? new URL(specifier, file).href : import.meta.resolve(specifier)}'`);
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext } }).outputText;
  return import(`data:text/javascript,${encodeURIComponent(js)}`) as Promise<T>;
}

test('Poem Base preserves the approved typography/layout/PNG and ignores an unavailable photo', async () => {
  const approved = await historicalModule<{ renderPoemShare: typeof renderPoemShare }>('lib/share/render.server.ts');
  const options = { format: 'story', theme: 'dark' } as const;
  const expected = await approved.renderPoemShare(base, options);
  const result = await renderPoemShare({ ...material, artwork: { ...material.artwork!, imageUrl: 'https://invalid.example/never-fetch' } },
    { ...options, cardStyle: 'base' });
  assert.deepEqual(result.layout, expected.layout);
  assert.deepEqual(result.pages.map(page => page.image), expected.pages.map(page => page.image));
});

for (const cardStyle of ['classic', 'material'] as const) test(`Multipage ${cardStyle}${cardStyle === 'material' ? ' vertical-full' : ''}: coherent continuation header, column and footer`, async () => {
  const body = Array.from({ length: 5 }, (_, stanza) => Array.from({ length: 5 }, (_, line) =>
    line % 2 ? `Luce quieta ${stanza + 1}, verso ${line + 1}.`
      : `Luce quieta ${stanza + 1}, verso ${line + 1}, oltre la collina si distende la sera.`).join('\r\n')).join('\r\n\r\n') + '\r\n';
  for (const format of ['post', 'story'] as const) {
    const payload = { ...material, title: 'Notte sul colle', body };
    const request = parseShareImageRequest({ payload, options: { format, theme: format === 'post' ? 'light' : 'dark', imageFormat: 'png', cardStyle } });
    const result = await renderShareImageRequest(request);
    const layout = result.layout as PoemShareLayout;
    assert.ok(layout.pages.length >= 3);
    assert.equal(layout.pages.flatMap(page => page.units).map(unit => unit.raw).join(''), body);
    assert.ok(layout.firstPage?.artwork);
    assert.equal(layout.firstPage!.verticalFull, cardStyle === 'material');
    assert.ok(layout.firstPage!.textWidth >= layout.contentWidth * 0.55);
    assert.ok(layout.firstPage!.textWidth < layout.contentWidth * 0.70);
    assert.ok(result.pages[0].boxes.some(box => box.name === 'poem-artwork-credit'));
    assert.ok(layout.continuationFrame);
    assert.equal(layout.continuationFrame.footerTop, layout.firstPage!.frame.footerTop);
    const firstBoxes = result.pages[0].boxes;
    const footerNames = ['footer', 'poem-brand-footer', 'source', 'date', 'url', 'seal',
      'poem-artwork-credit', 'reveal-footer-lockup', 'reveal-footer-brand'];
    const firstFooter = firstBoxes.filter(box => footerNames.includes(box.name));
    const header = firstBoxes.find(box => box.name === 'header')!;
    const title = firstBoxes.find(box => box.name === 'title')!;
    const paperRight = layout.inset + layout.firstPage!.textWidth;
    // Compare the open photo side across final rasters, after all image compositing.
    const region = { left: 1010, top: Math.floor(layout.height / 2), width: 50, height: 160 };
    const referenceRegion = await sharp(result.pages[0].image).extract(region).removeAlpha().raw().toBuffer();
    for (const [index, page] of result.pages.entries()) {
      assert.equal(page.page.index, index + 1);
      assert.equal(page.page.total, layout.pages.length);
      const info = await sharp(page.image).metadata();
      assert.equal(info.format, 'png');
      assert.equal(info.width, 1080);
      assert.equal(info.height, format === 'post' ? 1350 : 1920);
      if (index > 0) {
        const pageRegion = await sharp(page.image).extract(region).removeAlpha().raw().toBuffer();
        assert.deepEqual(pageRegion, referenceRegion);
      }
      assert.deepEqual(page.boxes.filter(box => footerNames.includes(box.name)), firstFooter);
      assert.equal(page.boxes.some(box => box.name === 'reveal-footer-lockup'), cardStyle === 'material');
      for (const box of page.boxes.filter(box => ['header', 'title', 'author', 'content'].includes(box.name)
        || layout.pages[index].units.some(unit => unit.id === box.name))) {
        assert.ok(box.left + box.width <= paperRight + 1, `${box.name} must remain in the paper column`);
      }
      if (index > 0) {
        assert.ok(page.boxes.find(box => box.name === 'header')!.height < header.height);
        assert.ok(page.boxes.find(box => box.name === 'title')!.height < title.height);
        assert.equal(page.boxes.find(box => box.name === 'content')!.top, layout.continuationFrame.bodyTop);
        if (cardStyle === 'material') {
          const seal = page.boxes.find(box => box.name === 'seal')!;
          const brand = page.boxes.find(box => box.name === 'reveal-footer-brand')!;
          assert.ok(seal.left + seal.width < brand.left);
        }
      }
    }
    assert.deepEqual(payload.artwork, material.artwork);
    assert.deepEqual(payload.shareReveal, reveal);
  }
});

test('Every saved poem silhouette and the unsaved Editor preview use the same dated material selection', async () => {
  for (const variant of SHARE_TEAR_VARIANTS) {
    const payload = { ...material, shareReveal: { ...reveal, variant } };
    const options = { format: 'post', theme: 'light' } as const;
    const selected = await layoutPoemShare(payload, { ...options, cardStyle: 'material' });
    const preview = await layoutPoemShare(payload, options);
    assert.deepEqual(preview, selected);
    assert.equal(selected.firstPage?.verticalFull, variant === 'vertical-full');
  }
  const editor = readFileSync(new URL('../app/editor/page.tsx', import.meta.url), 'utf8');
  const shareEditor = readFileSync(new URL('../app/editor/components/EditorSharePanel.tsx', import.meta.url), 'utf8');
  assert.match(shareEditor, /ShareRevealEditor title="Condividi · Poesia" contentType="poem"/u);
  assert.match(editor, /crop: mediaCrops\.tavola_poesia/u);
  assert.match(shareEditor, /poem: shareReveal/u);
});

test('Poem openings differ across their actual height, with a generous wide photo, intact verses and the same material in both themes', async () => {
  const widths = new Set<number>();
  for (const format of ['post', 'story'] as const) {
    let narrow = 0, wide = 0;
    for (const variant of SHARE_TEAR_VARIANTS) {
      const payload = { ...material, shareReveal: { ...reveal, variant } };
      const layout = await layoutPoemShare(payload, { format, theme: 'light', cardStyle: 'material' });
      const first = layout.firstPage!;
      widths.add(first.textWidth);
      assert.equal(layout.pages.flatMap(page => page.units).map(unit => unit.raw).join(''), payload.body);
      const veil = getPoemArtworkVeil(payload, layout, first.textWidth, first.frame.footerTop, 'material');
      assert.ok(veil.imageArea!.left > layout.inset + first.textWidth + 24);
      assert.equal(veil.imageArea!.left + veil.imageArea!.width, layout.width);
      let exposed = 0, count = 0;
      for (let y = layout.safeArea.top; y < first.frame.footerTop - 36; y += 8) {
        exposed += Math.max(0, layout.width - paperTearLipBoundary(y, layout.width, layout.height, veil)); count++;
        assert.ok(paperTearBoundary(y, layout.width, layout.height, veil) >= layout.inset + first.textWidth + 24);
        assert.ok(paperTearBoundary(y, layout.width, layout.height, veil) >= veil.imageArea!.left, 'Every exposed pixel is inside the covered photo window.');
      }
      assert.equal(first.typography.bodySize, SHARE_TYPE.body, 'Illustration uses pagination, not compressed verses.');
      const dark = await layoutPoemShare(payload, { format, theme: 'dark', cardStyle: 'material' });
      assert.deepEqual(getPoemArtworkVeil(payload, dark, dark.firstPage!.textWidth, dark.firstPage!.frame.footerTop, 'material'), veil);
      if (variant === 'narrow-reveal') narrow = exposed / count;
      if (variant === 'wide-reveal') wide = exposed / count;
    }
    assert.ok(wide > 400, `Wide keeps over 400px of uncovered photo on average through the full reading height in ${format}, including lip/return.`);
    assert.ok(wide - narrow > 170, 'Wide and narrow differ by over 56 preview pixels on average, including the lower sweep.');
    assert.ok(wide / narrow > 1.7, 'Wide exposes substantially more real photo than narrow.');
  }
  assert.ok(widths.size >= 4);
});

test('Poem window pan/zoom covers square/vertical photos on both axes independently of the Tavola zoom', () => {
  for (const [sourceWidth, sourceHeight] of [[800, 820], [600, 900]]) for (const height of [1038, 1920]) {
    for (const focal of [0, 50, 100]) for (const imageScale of [0.75, 1, 2]) {
      const crop = { x: focal, y: focal, zoom: 1 };
      const cover = (patch: Record<string, number> = {}) => shareArtworkWindowCover(sourceWidth, sourceHeight, 400, height,
        crop, normalizeShareReveal({ imageScale, ...patch }));
      const neutral = cover();
      assert.ok(cover({ imageOffsetX: 20 }).left < neutral.left);
      assert.ok(cover({ imageOffsetX: -20 }).left > neutral.left);
      assert.equal(cover({ imageOffsetX: 20 }).top, neutral.top);
      assert.ok(cover({ imageOffsetY: 20 }).top < neutral.top);
      assert.ok(cover({ imageOffsetY: -20 }).top > neutral.top);
      assert.equal(cover({ imageOffsetY: 20 }).left, neutral.left);
      for (const imageOffsetX of [-50, 50]) for (const imageOffsetY of [-50, 50]) {
        const region = cover({ imageOffsetX, imageOffsetY });
        assert.ok(region.left >= 0 && region.top >= 0);
        assert.ok(region.left + region.width <= region.scaledWidth);
        assert.ok(region.top + region.height <= region.scaledHeight);
        assert.ok(Math.abs(region.scaledWidth / sourceWidth - region.scaledHeight / sourceHeight) <= 1 / Math.min(sourceWidth, sourceHeight));
      }
      assert.deepEqual(neutral, shareArtworkWindowCover(sourceWidth, sourceHeight, 400, height,
        { ...crop, zoom: 3 }, normalizeShareReveal({ imageScale })), 'Tavola zoom does not magnify the Share a second time.');
      assert.deepEqual(crop, { x: focal, y: focal, zoom: 1 });
    }
    const cover = (imageScale: number) => shareArtworkWindowCover(sourceWidth, sourceHeight, 400, height,
      { x: 50, y: 50, zoom: 1 }, normalizeShareReveal({ imageScale }));
    assert.ok(cover(0.75).scaledWidth < cover(1).scaledWidth && cover(1).scaledWidth < cover(2).scaledWidth);
  }
});

test('Real poem photo windows respond to X and Y on the selected axis with no empty border at minimum scale', async () => {
  for (const [width, height] of [[80, 82], [60, 90]]) {
    const pixels = Buffer.alloc(width * height * 3);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const index = (y * width + x) * 3;
      pixels[index] = 30 + Math.round(x / width * 190);
      pixels[index + 1] = 30 + Math.round(y / height * 190); pixels[index + 2] = 140;
    }
    const source = await sharp(pixels, { raw: { width, height, channels: 3 } }).png().toBuffer();
    const artwork = { imageUrl: '', credit: '', crop: { x: 50, y: 50, zoom: 3 } };
    const area = { left: 224, top: 0, width: 136, height: 600 };
    const render = async (patch: Record<string, number> = {}) => sharp(await coverShareArtwork(source, artwork, 360, 640,
      { readingRight: 208, footerTop: 600, imageArea: area, reveal: normalizeShareReveal({ imageScale: 0.75, ...patch }) }))
      .extract(area).removeAlpha().raw().toBuffer();
    const neutral = await render(), x = await render({ imageOffsetX: 20 }), y = await render({ imageOffsetY: 20 });
    assert.notDeepEqual(x, neutral); assert.notDeepEqual(y, neutral);
    for (let pixel = 0; pixel < area.width * area.height; pixel++) {
      assert.equal(x[pixel * 3 + 1], neutral[pixel * 3 + 1], 'X keeps the vertical framing unchanged.');
      assert.equal(y[pixel * 3], neutral[pixel * 3], 'Y keeps the horizontal framing unchanged.');
    }
    for (const imageOffsetX of [-50, 50]) for (const imageOffsetY of [-50, 50]) {
      const photo = await render({ imageOffsetX, imageOffsetY });
      for (let pixel = 0; pixel < area.width * area.height; pixel++) assert.equal(photo[pixel * 3 + 2], 140, 'Even at the extremes the entire window contains source photo.');
    }
  }
});

test('Near-square portrait focal detail stays in the real wide opening; Classic is progressive and all verse text stays on opaque paper', async () => {
  const sourceWidth = 80, sourceHeight = 82;
  const pixels = Buffer.alloc(sourceWidth * sourceHeight * 3);
  for (let y = 0; y < sourceHeight; y++) for (let x = 0; x < sourceWidth; x++) {
    const marker = x >= 28 && x < 52 && y >= 20 && y < 44;
    const colour = marker ? [200, 70, 50] : [40, 110, 150];
    pixels.set(colour, (y * sourceWidth + x) * 3);
  }
  const source = await sharp(pixels, { raw: { width: sourceWidth, height: sourceHeight, channels: 3 } }).png().toBuffer();
  const payload = { ...material, artwork: { ...material.artwork!, imageUrl: `data:image/png;base64,${source.toString('base64')}`,
    crop: { x: 50, y: 50, zoom: 3 } }, shareReveal: normalizeShareReveal({ mode: 'manual', variant: 'wide-reveal' }) };
  for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) {
    for (const cardStyle of ['classic', 'material'] as const) {
      const layout = await layoutPoemShare(payload, { format, theme, cardStyle, imageFormat: 'png' });
      const first = layout.firstPage!, veil = getPoemArtworkVeil(payload, layout, first.textWidth, first.frame.footerTop, cardStyle);
      const area = veil.imageArea!;
      const region = shareArtworkWindowCover(sourceWidth, sourceHeight, area.width, area.height, payload.artwork.crop, payload.shareReveal);
      const markerX = area.left + Math.round(40 / sourceWidth * region.scaledWidth - region.left);
      const markerY = Math.round(32 / sourceHeight * region.scaledHeight - region.top);
      assert.ok(markerX >= area.left && markerX < layout.width && markerY > layout.safeArea.top && markerY < first.frame.footerTop);
      if (cardStyle === 'material') {
        assert.ok(markerX - paperTearLipBoundary(markerY, layout.width, layout.height, veil) > 100,
          'The central portrait detail is well beyond the lip/shadow, not concealed under the sheet.');
        const painted = await sharp(Buffer.from(first.artwork.dataUrl.split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
        const index = (markerY * layout.width + markerX) * 3;
        assert.deepEqual([...painted.subarray(index, index + 3)], [200, 70, 50], 'The focal photo detail remains unfiltered and fully exposed in either theme.');
      } else {
        assert.equal(classicPaperOpacity(veil.readingRight, markerY, layout.width, theme, veil), 1);
        assert.ok(classicPaperOpacity(markerX, markerY, layout.width, theme, veil) < 0.4, 'Most of the focal portrait is visible, also in dark.');
        const samples = Array.from({ length: 20 }, (_, index) => classicPaperOpacity(veil.readingRight + area.width * index / 20,
          markerY, layout.width, theme, veil));
        const peak = samples.indexOf(Math.min(...samples));
        assert.ok(peak > 0 && peak < samples.length - 1);
        assert.ok(samples.slice(0, peak + 1).every((opacity, index) => !index || opacity <= samples[index - 1]));
        assert.ok(samples.slice(peak).every((opacity, index) => !index || opacity >= samples[peak + index - 1]));
        assert.ok(new Set(samples).size > 10, 'The Classic transition remains gradual, not a geometric cut.');
      }
      assert.equal(first.typography.bodySize, SHARE_TYPE.body);
      assert.equal(layout.pages.flatMap(page => page.units).map(unit => unit.raw).join(''), payload.body);
    }
  }
});

test('Illustrated poem fits whole title/author words and keeps original verses and line breaks inside paper', async () => {
  const payload = { ...material, title: 'L’incommensurabilità della notte', author: 'Konstantinos Papadopoulos',
    body: 'Nell’incomprensibilmente\nrisuona la voce della sera.\n\nUn nuovo verso ritorna.\n',
    shareReveal: { ...reveal, variant: 'wide-reveal' as const } };
  const result = await renderPoemShare(payload, { format: 'post', theme: 'light', cardStyle: 'material', imageFormat: 'png' });
  const typography = result.layout.firstPage!.typography;
  assert.ok(typography.titleSize < SHARE_TYPE.title);
  assert.equal(typography.bodySize, SHARE_TYPE.body);
  assert.equal(result.layout.pages.flatMap(page => page.units).map(unit => unit.raw).join(''), payload.body);
  const paperRight = result.layout.inset + result.layout.firstPage!.textWidth;
  for (const page of result.pages) for (const box of page.boxes.filter(box => ['header', 'title', 'author', 'content'].includes(box.name))) {
    assert.ok(box.left + box.width <= paperRight + 1);
  }
  type Node = { props?: { children?: unknown; style?: { wordBreak?: string }; 'data-share-box'?: string } };
  const nodes = (tree: unknown): Node[] => Array.isArray(tree) ? tree.flatMap(nodes)
    : tree && typeof tree === 'object' && 'props' in tree ? [tree as Node, ...nodes((tree as Node).props?.children)] : [];
  const document = PoemShareDocument(payload, result.layout, result.layout.pages[0], '');
  for (const node of nodes(document).filter(node => ['title', 'author'].includes(node.props?.['data-share-box'] ?? '')
    || node.props?.['data-share-box']?.startsWith('verse-'))) assert.equal(node.props?.style?.wordBreak, 'normal');
});

test('Shared image/soft-paper extraction leaves both approved Saint painters byte-identical', async () => {
  const previousMaterial = await historicalModule<{ paintSaintArtwork: typeof paintSaintArtwork }>('lib/share/saint-image.server.ts');
  const previousClassic = await historicalModule<{ paintClassicSaintArtwork: typeof paintClassicSaintArtwork }>('lib/share/saint-classic.server.ts');
  const veil = { readingRight: 210, footerTop: 530, top: 32, date, reveal };
  for (const theme of ['light', 'dark'] as const) {
    assert.equal(await paintSaintArtwork(bytes, material.artwork!, 360, 640, theme, veil),
      await previousMaterial.paintSaintArtwork(bytes, material.artwork!, 360, 640, theme, veil));
    assert.equal(await paintClassicSaintArtwork(bytes, material.artwork!, 360, 640, theme, veil),
      await previousClassic.paintClassicSaintArtwork(bytes, material.artwork!, 360, 640, theme, veil));
  }
});
