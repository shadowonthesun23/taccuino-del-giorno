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
import { shareArtworkCover } from '../lib/share/artwork.server.ts';
import { paperTearBoundary } from '../lib/share/paper-reveal.server.ts';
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
  assert.match(editor, /ShareRevealEditor title="Condividi · Poesia" contentType="poem"/u);
  assert.match(editor, /crop: mediaCrops\.tavola_poesia/u);
  assert.match(editor, /poem: shareReveal/u);
});

test('Poem openings are distinct and wide reveals a generous portrait while preserving every original verse', async () => {
  const widths = new Set<number>();
  for (const format of ['post', 'story'] as const) {
    let narrow = 0, wide = 0;
    for (const variant of SHARE_TEAR_VARIANTS) {
      const payload = { ...material, shareReveal: { ...reveal, variant } };
      const layout = await layoutPoemShare(payload, { format, theme: 'light', cardStyle: 'material' });
      const first = layout.firstPage!;
      widths.add(first.textWidth);
      assert.equal(layout.pages.flatMap(page => page.units).map(unit => unit.raw).join(''), payload.body);
      const veil = { readingRight: layout.inset + first.textWidth + 24, profileWidth: layout.contentWidth * 0.6,
        footerTop: first.frame.footerTop, top: layout.safeArea.top, date, reveal: payload.shareReveal };
      let exposed = 0, count = 0;
      for (let y = layout.safeArea.top; y < first.frame.footerTop - 400; y += 8) {
        exposed += layout.width - paperTearBoundary(y, layout.width, layout.height, veil); count++;
        assert.ok(paperTearBoundary(y, layout.width, layout.height, veil) >= layout.inset + first.textWidth + 24);
      }
      if (variant === 'narrow-reveal') narrow = exposed / count;
      if (variant === 'wide-reveal') wide = exposed / count;
    }
    assert.ok(wide > 400, `Wide opens over 400px of portrait in ${format}, before its footer return.`);
    assert.ok(wide - narrow > 170, 'Wide and narrow visibly differ in the large composition.');
  }
  assert.ok(widths.size >= 4);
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
