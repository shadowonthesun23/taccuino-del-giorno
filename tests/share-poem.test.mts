import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Children, isValidElement, type CSSProperties, type ReactNode } from 'react';
import sharp from 'sharp';
import { PoemShareHeader, PoemShareLine } from '../components/share/PoemShareDocument.ts';
import { loadShareAssets } from '../lib/share/assets.server.ts';
import { DEV_POEM } from '../lib/share/dev-fixture.ts';
import { createPoemSharePayload, formatSharePage, getShareTextUnits } from '../lib/share/poem.ts';
import { assertSharePageBounds, layoutPoemShare, renderPoemShare } from '../lib/share/render.server.ts';
import { SHARE_FONTS, SHARE_FORMATS, SHARE_PALETTES, SHARE_SPACE, SHARE_TYPE } from '../lib/share/tokens.ts';
import { ShareLayoutError, type PoemShareLayout, type PoemSharePayload, type ShareFormat, type ShareLayoutBox, type ShareTheme } from '../lib/share/types.ts';

const shortPoem: PoemSharePayload = { ...DEV_POEM, body: 'Un verso quieto.\nUn altro verso intero.\n', note: undefined };
const longPoem: PoemSharePayload = {
  ...shortPoem,
  body: Array.from({ length: 32 }, (_, index) => `Verso ${index + 1}: custodire tutte le parole, senza perderne nessuna.`).join('\n'),
};

function originalContent(layout: PoemShareLayout, kind: 'verse' | 'note') {
  return layout.pages.flatMap((page) => page.units).filter((unit) => unit.kind === kind).map((unit) => unit.raw).join('');
}

function assertIntact(layout: PoemShareLayout, payload: PoemSharePayload) {
  assert.equal(originalContent(layout, 'verse'), payload.body);
  assert.equal(originalContent(layout, 'note'), '');
  const verses = getShareTextUnits(payload.body, 'verse');
  const actualVerses = layout.pages.flatMap((page) => page.units).filter((unit) => unit.kind === 'verse');
  assert.deepEqual(actualVerses.map((unit) => ({ id: unit.id, text: unit.text })), verses.map((unit) => ({ id: unit.id, text: unit.text })));
  assert.equal(new Set(actualVerses.map((unit) => unit.id)).size, verses.length);
  assert.doesNotMatch(actualVerses.map((unit) => unit.text).join('\n'), /…|\.{3}/u);
  for (const page of layout.pages) {
    assert.ok(page.contentHeight <= layout.bodyCapacity);
    assert.equal(page.total, layout.pages.length);
  }
}

function assertStorySafeArea(layout: PoemShareLayout, boxes: ShareLayoutBox[]) {
  assert.equal(boxes.some(box => box.name === 'page-number'), layout.pages.length > 1);
  if (layout.pages.length === 1) assert.equal(boxes.find(box => box.name === 'eyebrow')?.width, layout.contentWidth);
  if (layout.format !== 'story') return;
  assert.deepEqual(layout.safeArea, { top: 250, bottom: 250, left: 72, right: 72 });
  const page = boxes.find(box => box.name === 'page')!;
  assert.deepEqual([page.left, page.top, page.width, page.height], [0, 0, 1080, 1920]);
  for (const box of boxes.filter(box => box.name !== 'page')) {
    assert.ok(box.top >= 250, `${box.name} is above the safe area`);
    assert.ok(box.top + box.height <= 1670, `${box.name} is below the safe area`);
    assert.ok(box.left >= 72 && box.left + box.width <= 1008, `${box.name} exceeds the lateral margins`);
  }
  for (const name of ['eyebrow', 'title', 'author', 'author-rule', 'content', 'source', 'footer', 'date', 'url', 'seal']) {
    assert.ok(boxes.some(box => box.name === name), `Missing important block: ${name}`);
  }
}

function findBoxStyle(node: ReactNode, name: string): CSSProperties | undefined {
  if (!isValidElement<{ style?: CSSProperties; children?: ReactNode; 'data-share-box'?: string }>(node)) return;
  if (node.props['data-share-box'] === name) return node.props.style;
  for (const child of Children.toArray(node.props.children)) {
    const style = findBoxStyle(child, name);
    if (style) return style;
  }
}

test('payload keeps the exact editorial body, source and complete note', () => {
  const body = '  Primo verso.\r\n\r\nSecondo verso.\n\n';
  const note = 'Una nota intera.\nUn secondo paragrafo.';
  const payload = createPoemSharePayload({ poesia: { testo: body, autore: 'Autore', fonte: 'Fonte completa', nota: note } }, {
    date: '2026-10-05', url: 'https://example.test/?data=2026-10-05',
  });
  assert.equal(payload.body, body);
  assert.equal(payload.note, note);
  assert.equal(payload.source, 'Fonte completa');
  assert.equal(payload.title, undefined);
  assert.equal(payload.seal, 'editorial');
});

for (const format of ['post', 'story'] as ShareFormat[]) {
  for (const theme of ['light', 'dark'] as ShareTheme[]) {
    test(`${format} ${theme}: a short poem is one complete PNG at the exact size`, async () => {
      const { layout, pages } = await renderPoemShare(shortPoem, { format, theme });
      assert.equal(pages.length, 1);
      assertIntact(layout, shortPoem);
      assertStorySafeArea(layout, pages[0].boxes);
      const metadata = await sharp(pages[0].image).metadata();
      assert.equal(metadata.format, 'png');
      assert.equal(metadata.width, SHARE_FORMATS[format].width);
      assert.equal(metadata.height, SHARE_FORMATS[format].height);
      const seal = pages[0].boxes.find((box) => box.name === 'seal');
      assert.equal(seal?.width, SHARE_SPACE.sealSize);
      assert.equal(seal?.height, SHARE_SPACE.sealSize);
      const sealPixels = await sharp(pages[0].image).extract({
        left: Math.round(seal!.left), top: Math.round(seal!.top),
        width: SHARE_SPACE.sealSize, height: SHARE_SPACE.sealSize,
      }).removeAlpha().raw().toBuffer();
      let signaturePixels = 0;
      const ivory = Buffer.from(SHARE_PALETTES.dark.ink.replace('#', ''), 'hex');
      for (let offset = 0; offset < sealPixels.length; offset += 3) {
        const red = sealPixels[offset] > 120 && sealPixels[offset + 1] < sealPixels[offset] * 0.7
          && sealPixels[offset + 2] < sealPixels[offset] * 0.7;
        // The master's distressed ink is mostly slightly translucent (alpha ~250).
        const lightInk = ivory.every((channel, index) => Math.abs(sealPixels[offset + index] - channel) <= 8);
        if (theme === 'light' ? red : lightInk) signaturePixels += 1;
      }
      assert.ok(signaturePixels > 100, 'The red/ivory signature must actually be painted in the PNG.');
      const paper = Buffer.from(SHARE_PALETTES[theme].paper.replace('#', ''), 'hex');
      for (const pixel of [0, SHARE_SPACE.sealSize - 1, (SHARE_SPACE.sealSize - 1) * SHARE_SPACE.sealSize]) {
        for (let channel = 0; channel < 3; channel += 1) {
          assert.ok(Math.abs(sealPixels[pixel * 3 + channel] - paper[channel]) <= 5,
            'Transparent seal corners must show the textured card, without a tile.');
        }
      }
      for (const box of pages[0].boxes) {
        assert.ok(box.left >= -1 && box.top >= -1, box.name);
        assert.ok(box.left + box.width <= layout.width + 1, box.name);
        assert.ok(box.top + box.height <= layout.height + 1, box.name);
      }
    });

    test(`${format} ${theme}: a long poem adds pages without dropping or dividing any verse`, async () => {
      const { layout, pages } = await renderPoemShare(longPoem, { format, theme });
      assert.ok(pages.length >= 2);
      assertIntact(layout, longPoem);
      for (const { boxes } of pages) {
        assertStorySafeArea(layout, boxes);
        const content = boxes.find((box) => box.name === 'content')!;
        const footer = boxes.find((box) => box.name === 'footer')!;
        assert.ok(content.top + content.height <= footer.top - SHARE_SPACE.footerGap + 1);
      }
    });
  }
}

test('pagination prefers intact stanzas whenever a stanza fits on a page', async () => {
  const body = Array.from({ length: 4 }, (_, stanza) => Array.from({ length: 4 }, (_, verse) => `Strofa ${stanza + 1}, verso ${verse + 1}.`).join('\n')).join('\n\n');
  const payload = { ...shortPoem, body };
  const layout = await layoutPoemShare(payload, { format: 'post', theme: 'light' });
  assert.ok(layout.pages.length >= 2);
  assertIntact(layout, payload);
  const stanzaPages = new Map<number, Set<number>>();
  for (const page of layout.pages) for (const unit of page.units) {
    const indexes = stanzaPages.get(unit.stanza) ?? new Set<number>();
    indexes.add(page.index);
    stanzaPages.set(unit.stanza, indexes);
  }
  for (const indexes of stanzaPages.values()) assert.equal(indexes.size, 1);
});

test('leading, repeated and trailing blank lines and mixed newline sequences are preserved', async () => {
  const payload = { ...shortPoem, body: '\r\n  Primo verso.\r\n\r\n\r\nSecondo verso.\rTerzo verso.\n\n' };
  for (const format of ['post', 'story'] as ShareFormat[]) {
    const layout = await layoutPoemShare(payload, { format, theme: 'light' });
    assertIntact(layout, payload);
  }
});

test('editorial notes never affect the image, geometry or page count in any format or theme', async () => {
  const note = Array.from({ length: 20 }, (_, index) => `Nota ${index + 1}: la lettura conserva il suo significato e tutte le parole editoriali.`).join('\n\n');
  const payload = { ...shortPoem, note };
  for (const format of ['post', 'story'] as ShareFormat[]) for (const theme of ['light', 'dark'] as ShareTheme[]) {
    const withNote = await renderPoemShare(payload, { format, theme });
    const withoutNote = await renderPoemShare(shortPoem, { format, theme });
    assert.equal(withNote.pages.length, 1);
    assertIntact(withNote.layout, payload);
    assert.deepEqual(withNote.layout, withoutNote.layout);
    assert.deepEqual(withNote.pages[0].image, withoutNote.pages[0].image);
    assert.ok(withNote.pages[0].boxes.every(box => !box.name.startsWith('note')));
  }
  assert.equal(payload.note, note, 'The stored payload is left intact.');
});

test('a verse may wrap within an image but is never continued on another image', async () => {
  const body = 'Un unico verso dal respiro lungo, che conserva ogni parola e può andare a capo visivamente nella stessa pagina, senza essere diviso tra due immagini.';
  const layout = await layoutPoemShare({ ...shortPoem, body }, { format: 'post', theme: 'light' });
  assert.equal(layout.pages.length, 1);
  assert.equal(layout.pages[0].units.length, 1);
  assert.ok(layout.pages[0].units[0].height > SHARE_TYPE.body * SHARE_TYPE.bodyLineHeight);
  assert.equal(originalContent(layout, 'verse'), body);
});

test('an impossible single verse is reported instead of clipped or shrunk', async () => {
  await assert.rejects(
    renderPoemShare({ ...shortPoem, body: 'Una parola intera '.repeat(500) }, { format: 'post', theme: 'light' }),
    (error: unknown) => error instanceof ShareLayoutError && error.message.includes('non è stato tagliato'),
  );
});

test('explicit Light/Dark pixels ignore the opposite global browser theme', async () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'document');
  try {
    for (const theme of ['light', 'dark'] as ShareTheme[]) {
      Object.defineProperty(globalThis, 'document', {
        configurable: true,
        get: () => { throw new Error(`The page is ${theme === 'light' ? 'dark' : 'light'}; renderer must not read its DOM.`); },
      });
      const { pages } = await renderPoemShare(shortPoem, { format: 'post', theme });
      const pixel = await sharp(pages[0].image).extract({ left: 0, top: 0, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
      const paper = Buffer.from(SHARE_PALETTES[theme].paper.replace('#', ''), 'hex');
      for (let channel = 0; channel < 3; channel += 1) assert.ok(Math.abs(pixel[channel] - paper[channel]) <= 5);
    }
  } finally {
    if (saved) Object.defineProperty(globalThis, 'document', saved);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});

test('the real 5 October snapshot preserves all six editorial verses and omits its note', async () => {
  assert.equal(getShareTextUnits(DEV_POEM.body, 'verse').length, 6);
  for (const format of ['post', 'story'] as ShareFormat[]) for (const theme of ['light', 'dark'] as ShareTheme[]) {
    const { layout, pages } = await renderPoemShare(DEV_POEM, { format, theme });
    // Structural checkpoint of the approved template, using the bundled fonts.
    assert.deepEqual({
      width: layout.width, height: layout.height, safeArea: layout.safeArea,
      inset: layout.inset, contentWidth: layout.contentWidth,
      headerHeight: layout.headerHeight, bodyTop: layout.bodyTop,
      verseGroups: layout.pages.map(page => page.units.map(unit => unit.id)),
    }, format === 'post' ? {
      width: 1080, height: 1350, safeArea: { top: 76, bottom: 64, left: 84, right: 84 },
      inset: 84, contentWidth: 912, headerHeight: 315, bodyTop: 425,
      verseGroups: [['verse-0', 'verse-1', 'verse-2', 'verse-3'], ['verse-4', 'verse-5']],
    } : {
      width: 1080, height: 1920, safeArea: { top: 250, bottom: 250, left: 72, right: 72 },
      inset: 84, contentWidth: 912, headerHeight: 317, bodyTop: 601,
      verseGroups: [['verse-0', 'verse-1', 'verse-2', 'verse-3', 'verse-4', 'verse-5']],
    });
    assert.equal(pages.length, format === 'post' ? 2 : 1);
    assert.equal(layout.theme, theme);
    assertIntact(layout, DEV_POEM);
    for (const page of pages) assertStorySafeArea(layout, page.boxes);
  }
});

test('author hierarchy uses real Regular 400 at 56/58px between the title and unchanged poem body', () => {
  for (const format of ['post', 'story'] as ShareFormat[]) for (const theme of ['light', 'dark'] as ShareTheme[]) {
    const header = PoemShareHeader(shortPoem, 936, theme, format);
    const author = findBoxStyle(header, 'author')!;
    const title = findBoxStyle(header, 'title')!;
    const rule = findBoxStyle(header, 'author-rule')!;
    const verse = getShareTextUnits(shortPoem.body, 'verse')[0];
    const body = findBoxStyle(PoemShareLine(verse, 936, theme), verse.id)!;
    assert.equal(author.fontSize, format === 'post' ? 56 : 58);
    assert.equal(author.fontFamily, SHARE_FONTS.editorial);
    assert.equal(author.fontWeight, 400);
    assert.equal(author.fontStyle, 'normal');
    assert.equal(author.color, SHARE_PALETTES[theme].ink);
    assert.equal(author.textShadow, undefined);
    assert.ok(Number(title.fontSize) > Number(author.fontSize) && Number(author.fontSize) > Number(body.fontSize));
    assert.equal(body.fontSize, 46);
    assert.ok(Number(author.paddingTop) > 2 && Number(author.paddingBottom) > 0);
    assert.equal(rule.backgroundColor, SHARE_PALETTES[theme].accent);
  }
});

test('Story paginates using 1420 editorial pixels; Post keeps its own margins', async () => {
  const payload = { ...shortPoem, body: Array.from({ length: 14 }, (_, index) => `Verso ${index + 1} intero.`).join('\n') };
  for (const theme of ['light', 'dark'] as ShareTheme[]) {
    const { layout, pages } = await renderPoemShare(payload, { format: 'story', theme });
    const usefulHeight = layout.height - layout.safeArea.top - layout.safeArea.bottom;
    assert.equal(usefulHeight, 1420);
    assert.equal(layout.bodyCapacity, usefulHeight - layout.headerHeight - layout.footerHeight - SHARE_SPACE.headerGap - SHARE_SPACE.footerGap);
    const allVerseHeight = layout.pages.reduce((sum, page) => sum + page.contentHeight, 0);
    const previousPhysicalCapacity = 1920 - 76 - 64 - layout.headerHeight - layout.footerHeight - SHARE_SPACE.headerGap - SHARE_SPACE.footerGap;
    assert.ok(allVerseHeight <= previousPhysicalCapacity, 'This content would fit with the old physical-image margins.');
    assert.ok(allVerseHeight > layout.bodyCapacity, 'It must now paginate inside the safe area.');
    assert.equal(pages.length, 2);
    assertIntact(layout, payload);
    for (const page of pages) assertStorySafeArea(layout, page.boxes);
  }
  const post = await layoutPoemShare(payload, { format: 'post', theme: 'light' });
  assert.deepEqual(post.safeArea, { top: 76, bottom: 64, left: 84, right: 84 });
  assert.equal(post.width, 1080);
  assert.equal(post.height, 1350);
});

test('the export guard rejects important Story blocks outside any safe-area edge', async () => {
  const { layout, pages } = await renderPoemShare(longPoem, { format: 'story', theme: 'dark' });
  for (const [name, patch] of [
    ['eyebrow', { top: 249 }],
    ['seal', { top: 1670 - SHARE_SPACE.sealSize + 1 }],
    ['page-number', { left: 71 }],
    ['url', { left: 1008 }],
  ] as [string, Partial<ShareLayoutBox>][]) {
    const boxes = pages[0].boxes.map(box => box.name === name ? { ...box, ...patch } : box);
    assert.throws(() => assertSharePageBounds(layout, boxes), (error: unknown) => error instanceof ShareLayoutError);
  }
});

test('Story PNGs keep only full-bleed paper in the reserved bands, without preview guides', async () => {
  for (const theme of ['light', 'dark'] as ShareTheme[]) {
    const { pages } = await renderPoemShare(DEV_POEM, { format: 'story', theme });
    const paper = Buffer.from(SHARE_PALETTES[theme].paper.replace('#', ''), 'hex');
    for (const page of pages) for (const band of [
      { left: 0, top: 0, width: 1080, height: 250 },
      { left: 0, top: 1670, width: 1080, height: 250 },
      { left: 0, top: 250, width: 72, height: 1420 },
      { left: 1008, top: 250, width: 72, height: 1420 },
    ]) {
      const pixels = await sharp(page.image).extract(band).removeAlpha().raw().toBuffer();
      for (let offset = 0; offset < pixels.length; offset += 3) for (let channel = 0; channel < 3; channel += 1) {
        assert.ok(Math.abs(pixels[offset + channel] - paper[channel]) <= 5, 'Only the subtle paper may occupy a reserved band.');
      }
    }
  }
});

test('font bytes are existing Jane Austen/IM Fell and bundled Geist Mono; only true 400 weights are loaded', async () => {
  const assets = await loadShareAssets();
  assert.deepEqual(assets.fonts.map((font) => [font.name, font.weight, font.style]), [
    [SHARE_FONTS.display, 400, 'normal'], [SHARE_FONTS.editorial, 400, 'normal'],
    [SHARE_FONTS.editorial, 400, 'italic'], [SHARE_FONTS.mono, 400, 'normal'],
  ]);
  const paths = ['public/fonts/JaneAust.ttf', 'public/fonts/IMFellDoublePica-Regular.ttf', 'public/fonts/IMFellDoublePica-Italic.ttf', 'public/fonts/GeistMono-Regular.ttf'];
  for (const [index, path] of paths.entries()) {
    assert.deepEqual(assets.fonts[index].data, await readFile(path));
  }
  const monoData = assets.fonts[3].data;
  const mono = Buffer.isBuffer(monoData) ? monoData : Buffer.from(monoData);
  let fixedPitch = false;
  for (let table = 0; table < mono.readUInt16BE(4); table += 1) {
    const entry = 12 + table * 16;
    if (mono.toString('ascii', entry, entry + 4) === 'post') {
      fixedPitch = mono.readUInt32BE(mono.readUInt32BE(entry + 8) + 12) !== 0;
    }
  }
  assert.ok(fixedPitch, 'The bundled Geist face must be an actual monospace font.');
  assert.equal(createHash('sha256').update(mono).digest('hex'), '5a0de4b3d54ab272f76a1d8c84b7fb24c67bbec6591d5300e61c7bc10094b6c8');
  assert.equal(assets.monoDescription, 'Geist Mono Regular 400 (TTF locale)');
});

test('the master seal is embedded unchanged and all four approved masters retain their hashes', async () => {
  const expected = {
    'seal-editorial.png': '6bf09c54537bd28d9cfe27c5935ff1bd812ffdd7d0044714c640f12cf485214f',
    'seal-day.png': '9af8bb161e1b5f72d9294f55a5e201e224cfb218a8746e49b9355edb8404bd2c',
    'seal-archive-cream.png': 'c0d7bce777ada783c812228104d5f5370396a0e6183e3697c44dc693ccb5e8d9',
    'seal-archive-knockout.png': '72a95956631585e8071c6c61f328bef5e718fc7afe7d24c91b1f3d679a00b27e',
  };
  for (const [name, hash] of Object.entries(expected)) {
    assert.equal(createHash('sha256').update(await readFile(`public/brand/day-atlas/seals/${name}`)).digest('hex'), hash);
  }
  assert.equal((await loadShareAssets()).sealDataUrl, `data:image/png;base64,${(await readFile('public/brand/day-atlas/seals/seal-editorial.png')).toString('base64')}`);
});

test('the in-memory dark seal uses ivory ink with the exact master silhouette and alpha', async () => {
  const assets = await loadShareAssets();
  const original = await sharp(Buffer.from(assets.sealDataUrl.split(',')[1], 'base64')).ensureAlpha()
    .raw().toBuffer({ resolveWithObject: true });
  const dark = await sharp(Buffer.from(assets.darkSealDataUrl.split(',')[1], 'base64')).ensureAlpha()
    .raw().toBuffer({ resolveWithObject: true });
  assert.equal(dark.info.width, original.info.width);
  assert.equal(dark.info.height, original.info.height);
  const ivory = Buffer.from(SHARE_PALETTES.dark.ink.replace('#', ''), 'hex');
  for (let offset = 0; offset < original.data.length; offset += 4) {
    assert.equal(dark.data[offset + 3], original.data[offset + 3]);
    if (original.data[offset + 3] > 0) {
      for (let channel = 0; channel < 3; channel += 1) assert.equal(dark.data[offset + channel], ivory[channel]);
    }
  }
});

test('both paper themes have restrained grain beneath unchanged ink in Post and Story', async () => {
  for (const format of ['post', 'story'] as ShareFormat[]) for (const theme of ['light', 'dark'] as ShareTheme[]) {
    const { pages } = await renderPoemShare(shortPoem, { format, theme });
    const paper = Buffer.from(SHARE_PALETTES[theme].paper.replace('#', ''), 'hex');
    const background = await sharp(pages[0].image).extract({ left: 0, top: 0, width: 64, height: 64 })
      .removeAlpha().raw().toBuffer();
    const shades = new Set<number>();
    for (let offset = 0; offset < background.length; offset += 3) {
      shades.add(background[offset]);
      for (let channel = 0; channel < 3; channel += 1) assert.ok(Math.abs(background[offset + channel] - paper[channel]) <= 5);
    }
    assert.ok(shades.size >= 4, 'Paper must have actual tonal variation, not a uniform fill.');
    const verse = pages[0].boxes.find(box => box.name === 'verse-0')!;
    const versePixels = await sharp(pages[0].image).extract({
      left: Math.ceil(verse.left), top: Math.ceil(verse.top),
      width: Math.floor(verse.width), height: Math.floor(verse.height),
    }).removeAlpha().raw().toBuffer();
    const ink = Buffer.from(SHARE_PALETTES[theme].ink.replace('#', ''), 'hex');
    let intactInkPixels = 0;
    for (let offset = 0; offset < versePixels.length; offset += 3) {
      if (ink.every((channel, index) => versePixels[offset + index] === channel)) intactInkPixels += 1;
    }
    assert.ok(intactInkPixels > 100, 'The texture must not be applied over or wash out the type.');
  }
});

test('the same input renders deterministically; counters omit a single page and never abbreviate multipage totals', async () => {
  const first = await renderPoemShare(shortPoem, { format: 'post', theme: 'light' });
  const second = await renderPoemShare(shortPoem, { format: 'post', theme: 'light' });
  assert.deepEqual(first.pages[0].image, second.pages[0].image);
  assert.equal(formatSharePage(1, 1), '');
  assert.equal(formatSharePage(1, 3), '01 / 03');
  assert.equal(formatSharePage(100, 120), '100 / 120');
});
