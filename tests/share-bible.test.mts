import assert from 'node:assert/strict';
import test from 'node:test';
import { Children, isValidElement, type CSSProperties, type ReactNode } from 'react';
import sharp from 'sharp';
import { BibleShareDocument, BibleShareHeader, BibleShareParagraph } from '../components/share/BibleShareDocument.ts';
import { BIBLE_TYPE, BIBLE_SPACE, bibleBlockGap, createBibleSharePayload, getBibleParagraphs, getBibleShareReference } from '../lib/share/bible.ts';
import { loadShareAssets } from '../lib/share/assets.server.ts';
import { measureShareNodes } from '../lib/share/renderer.server.ts';
import { layoutBibleShare, renderBibleShare } from '../lib/share/bible-render.server.ts';
import { DEV_BIBLE } from '../lib/share/dev-bible-fixture.ts';
import { SHARE_FONTS, SHARE_FORMATS, SHARE_PALETTES, SHARE_SPACE } from '../lib/share/tokens.ts';
import { ShareLayoutError, type BibleShareLayout, type BibleSharePayload, type ShareFormat, type ShareLayoutBox, type ShareTheme } from '../lib/share/types.ts';

const formats: ShareFormat[] = ['post', 'story'];
const themes: ShareTheme[] = ['light', 'dark'];

test('Bible soft breaks share normal line-height; only blank lines add paragraph gap, with original CRLF intact', async () => {
  const assets = await loadShareAssets();
  for (const body of ['Riga uno\nRiga due', 'Riga uno\r\nRiga due']) {
    const paragraphs = getBibleParagraphs(body);
    assert.equal(paragraphs.length, 1);
    assert.equal(paragraphs.map(p => p.raw).join(''), body);
    const node = BibleShareParagraph(paragraphs[0], 800, 'light');
    assert.equal((node.props as { children?: ReactNode }).children, 'Riga uno\nRiga due');
    const heights = await measureShareNodes([node], 800, assets);
    assert.equal(heights.get(paragraphs[0].id), BIBLE_TYPE.body * BIBLE_TYPE.bodyLineHeight * 2);
    assert.equal(bibleBlockGap(paragraphs[0], paragraphs[0]), 0);
    for (const format of formats) for (const theme of themes) {
      const payload = { ...DEV_BIBLE, body };
      const layout = await layoutBibleShare(payload, { format, theme });
      assert.equal(layout.pages[0].contentHeight, 138);
      assertIntact(layout, payload);
    }
  }
  for (const body of ['Riga uno\n\nRiga due', 'Riga uno\r\n\r\nRiga due', 'Riga uno\n \nRiga due']) {
    const paragraphs = getBibleParagraphs(body);
    assert.equal(paragraphs.length, 2);
    assert.equal(paragraphs.map(p => p.raw).join(''), body);
    assert.equal(bibleBlockGap(paragraphs[0], paragraphs[1]), BIBLE_SPACE.paragraphGap);
    const layout = await layoutBibleShare({ ...DEV_BIBLE, body }, { format: 'story', theme: 'light' });
    assert.equal(layout.pages[0].contentHeight, 138 + BIBLE_SPACE.paragraphGap);
  }
});
const shortPassage: BibleSharePayload = {
  ...DEV_BIBLE, body: 'La parola è custodita per intero. Ogni frase mantiene il suo respiro.',
};
// Synthetic prose tests page capacity; it is deliberately not invented Scripture.
const longPassage: BibleSharePayload = {
  ...shortPassage,
  body: Array.from({ length: 6 }, (_, index) => [
    `Paragrafo ${index + 1}: questo testo di prova conserva ogni parola e verifica un ritmo continuo, con una spaziatura leggibile.`,
    'La seconda frase appartiene ancora al medesimo paragrafo e deve poter proseguire senza trasformarsi in una serie di versi.',
    'La frase conclusiva completa il pensiero prima del paragrafo successivo, mantenendo accenti, apostrofi e punteggiatura.',
  ].join(' ')).join('\n\n'),
};

function assertIntact(layout: BibleShareLayout, payload: BibleSharePayload) {
  const blocks = layout.pages.flatMap(page => page.blocks);
  assert.equal(blocks.map(block => block.raw).join(''), payload.body);
  const originals = getBibleParagraphs(payload.body);
  for (const paragraph of originals) {
    assert.equal(blocks.filter(block => block.paragraph === paragraph.paragraph).map(block => block.raw).join(''), paragraph.raw);
  }
  assert.equal(new Set(blocks.map(block => block.id)).size, blocks.length);
  assert.doesNotMatch(blocks.map(block => block.text).join(''), /…|\.{3}/u);
  for (const [index, page] of layout.pages.entries()) {
    assert.ok(page.contentHeight <= layout.bodyCapacity);
    assert.equal(page.index, index + 1);
    assert.equal(page.total, layout.pages.length);
  }
}

function assertBounds(layout: BibleShareLayout, boxes: ShareLayoutBox[]) {
  assert.equal(boxes.some(box => box.name === 'page-number'), layout.pages.length > 1);
  if (layout.pages.length === 1) assert.equal(boxes.find(box => box.name === 'eyebrow')?.width, layout.contentWidth);
  for (const box of boxes) {
    assert.ok(box.left >= -1 && box.top >= -1, box.name);
    assert.ok(box.left + box.width <= layout.width + 1, box.name);
    assert.ok(box.top + box.height <= layout.height + 1, box.name);
    if (layout.format === 'story' && box.name !== 'page') {
      assert.ok(box.top >= 250 && box.top + box.height <= 1670, `${box.name}: vertical Story safety`);
      assert.ok(box.left >= 72 && box.left + box.width <= 1008, `${box.name}: lateral Story safety`);
    }
  }
  const content = boxes.find(box => box.name === 'content')!;
  const footer = boxes.find(box => box.name === 'footer')!;
  assert.ok(content.top + content.height <= footer.top - SHARE_SPACE.footerGap + 1);
  assert.equal(footer.top + footer.height, layout.height - layout.safeArea.bottom);
  for (const name of ['eyebrow', 'reference', 'reference-book', 'reference-passage', 'reference-rule', 'source', 'footer', 'date', 'url', 'seal']) {
    assert.ok(boxes.some(box => box.name === name), `Missing editorial element: ${name}`);
  }
  assert.ok(boxes.every(box => !box.name.startsWith('note')));
  if (layout.format === 'story') {
    assert.deepEqual(layout.safeArea, { top: 250, bottom: 250, left: 72, right: 72 });
    assert.equal(layout.bodyCapacity, 1420 - layout.headerHeight - layout.footerHeight - SHARE_SPACE.headerGap - SHARE_SPACE.footerGap);
  }
}

async function assertSeal(png: Buffer, boxes: ShareLayoutBox[], theme: ShareTheme) {
  const seal = boxes.find(box => box.name === 'seal')!;
  const pixels = await sharp(png).extract({
    left: Math.round(seal.left), top: Math.round(seal.top), width: SHARE_SPACE.sealSize, height: SHARE_SPACE.sealSize,
  }).removeAlpha().raw().toBuffer();
  const ink = Buffer.from(SHARE_PALETTES.dark.ink.replace('#', ''), 'hex');
  let painted = 0;
  for (let offset = 0; offset < pixels.length; offset += 3) {
    const red = pixels[offset] > 120 && pixels[offset + 1] < pixels[offset] * 0.7 && pixels[offset + 2] < pixels[offset] * 0.7;
    const ivory = ink.every((channel, index) => Math.abs(pixels[offset + index] - channel) <= 8);
    if (theme === 'light' ? red : ivory) painted += 1;
  }
  assert.ok(painted > 100, 'The signature must be red in Light and ivory in Dark.');
  const paper = Buffer.from(SHARE_PALETTES[theme].paper.replace('#', ''), 'hex');
  for (const position of [0, SHARE_SPACE.sealSize - 1, SHARE_SPACE.sealSize * (SHARE_SPACE.sealSize - 1)]) {
    for (let channel = 0; channel < 3; channel += 1) {
      assert.ok(Math.abs(pixels[position * 3 + channel] - paper[channel]) <= 5, 'Seal corners must show the paper without a tile.');
    }
  }
}

function findBox(node: ReactNode, name: string): { style?: CSSProperties; children?: ReactNode } | undefined {
  if (!isValidElement<{ style?: CSSProperties; children?: ReactNode; 'data-share-box'?: string }>(node)) return;
  if (node.props['data-share-box'] === name) return node.props;
  for (const child of Children.toArray(node.props.children)) {
    const found = findBox(child, name);
    if (found) return found;
  }
}

test('Bible payload preserves the entire stored body and reference, excluding editorial notes and invented titles', () => {
  const body = '  Primo paragrafo.\r\n\r\nSecondo paragrafo.\n';
  const day = { bibbia: { testo: body, fonte: 'Libro 1,2–9 · edizione originale', nota: 'Contesto interno da non condividere.' } };
  const options = { date: '2026-10-04', url: 'https://example.test/?data=2026-10-04' };
  const payload = createBibleSharePayload(day, options);
  assert.equal(payload.body, body);
  assert.equal(payload.source, day.bibbia.fonte);
  assert.equal(payload.title, undefined);
  assert.equal(payload.type, 'bible');
  assert.equal(payload.label, 'Parola di Dio');
  assert.equal(payload.seal, 'editorial');
  assert.equal(payload.date, options.date);
  assert.equal(payload.url, 'https://dayatlas.vercel.app/4-ottobre-2026/bibbia');
  assert.equal(Object.hasOwn(payload, 'note'), false);
  assert.equal(createBibleSharePayload(day, { ...options, title: 'Titolo realmente disponibile' }).title, 'Titolo realmente disponibile');
});

for (const format of formats) for (const theme of themes) {
  test(`Bible ${format} ${theme}: brief passage, exact PNG dimensions, safe footer and transparent signature`, async () => {
    const { layout, pages } = await renderBibleShare(shortPassage, { format, theme });
    assert.equal(pages.length, 1);
    assertIntact(layout, shortPassage);
    assertBounds(layout, pages[0].boxes);
      const metadata = await sharp(pages[0].image).metadata();
    assert.equal(metadata.format, 'png');
    assert.equal(metadata.width, SHARE_FORMATS[format].width);
    assert.equal(metadata.height, SHARE_FORMATS[format].height);
      await assertSeal(pages[0].image, pages[0].boxes, theme);
  });

  test(`Bible ${format} ${theme}: long synthetic passage preserves paragraphs and every original character`, async () => {
    const { layout, pages } = await renderBibleShare(longPassage, { format, theme });
    assert.ok(pages.length > 1);
    assertIntact(layout, longPassage);
    const blocks = layout.pages.flatMap(page => page.blocks);
    for (const paragraph of getBibleParagraphs(longPassage.body).filter(paragraph => paragraph.text.trim())) {
      const parts = blocks.filter(block => block.paragraph === paragraph.paragraph);
      assert.equal(parts.length, 1, 'A paragraph which fits a whole page must move intact to the next page.');
      assert.equal(parts[0].breakAfter, 'paragraph');
    }
    for (const page of pages) assertBounds(layout, page.boxes);
  });

  test(`Bible ${format} ${theme}: the saved Luke passage has the expected pages and only complete-sentence divisions`, async () => {
    const { layout, pages } = await renderBibleShare(DEV_BIBLE, { format, theme });
    assert.equal(DEV_BIBLE.source, 'Luca 10,25-37 — CEI 2008');
    assert.equal(pages.length, format === 'post' ? 4 : 3);
    const document = BibleShareDocument(DEV_BIBLE, layout, layout.pages[0], 'unused-in-structural-check');
    assert.equal(findBox(document, 'reference-book')?.children, 'Luca');
    assert.equal(findBox(document, 'reference-passage')?.children, '10,25–37');
    assert.equal(findBox(document, 'source')?.children, DEV_BIBLE.source);
    const book = pages[0].boxes.find(box => box.name === 'reference-book')!;
    const passage = pages[0].boxes.find(box => box.name === 'reference-passage')!;
    assert.equal(passage.top - (book.top + book.height), 4);
    assertIntact(layout, DEV_BIBLE);
    const paragraphs = getBibleParagraphs(DEV_BIBLE.body);
    const blocks = layout.pages.flatMap(page => page.blocks);
    assert.equal(paragraphs.length, 1, 'The saved single newline is a soft break within one paragraph.');
    assert.ok(blocks.filter(block => block.paragraph === 0).length > 1);
    for (const paragraph of paragraphs) {
      const ends = new Set<number>();
      let sentenceEnd = 0;
      for (const { segment } of new Intl.Segmenter('it', { granularity: 'sentence' }).segment(paragraph.text)) {
        sentenceEnd += segment.length;
        ends.add(sentenceEnd);
      }
      let blockEnd = 0;
      for (const block of blocks.filter(block => block.paragraph === paragraph.paragraph)) {
        blockEnd += block.text.length;
        assert.ok(ends.has(blockEnd), 'Page transitions must fall between complete sentences.');
        assert.notEqual(block.breakAfter, 'word');
      }
    }
    for (const page of pages) assertBounds(layout, page.boxes);
  });
}

test('Bible groups a Jane Austen book and subordinate Regular IM Fell passage, keeping the body unchanged', () => {
  for (const format of formats) for (const theme of themes) {
    const header = BibleShareHeader(shortPassage, 912, theme, format);
    const reference = findBox(header, 'reference')!;
    const book = findBox(header, 'reference-book')!;
    const passage = findBox(header, 'reference-passage')!;
    assert.equal(book.children, 'Luca');
    assert.equal(book.style?.fontFamily, SHARE_FONTS.display);
    assert.equal(book.style?.fontWeight, 400);
    assert.equal(book.style?.fontSize, format === 'story' ? 80 : 76);
    assert.equal(passage.children, '10,25–37');
    assert.equal(passage.style?.fontFamily, SHARE_FONTS.editorial);
    assert.equal(passage.style?.fontWeight, 400);
    assert.equal(passage.style?.fontStyle, 'normal');
    assert.equal(passage.style?.fontSize, format === 'story' ? 44 : 42);
    assert.equal(reference.style?.color, SHARE_PALETTES[theme].ink);
    assert.equal(reference.style?.gap, 4);
    assert.equal(findBox(header, 'reference-rule')?.style?.backgroundColor, SHARE_PALETTES[theme].accent);
    assert.equal(findBox(header, 'title'), undefined);
    const body = BibleShareParagraph({ id: 'paragraph', text: shortPassage.body }, 912, theme);
    assert.equal(findBox(body, 'paragraph')?.children, shortPassage.body);
    assert.equal(body.props.style.fontFamily, SHARE_FONTS.editorial);
    assert.equal(body.props.style.fontSize, 46);
    assert.equal(body.props.style.lineHeight, 1.5);
    assert.equal(body.props.style.color, SHARE_PALETTES[theme].ink);
    assert.equal(body.props.style.whiteSpace, 'pre-wrap');
  }
});

test('Bible reference presentation separates numbered books and verse ranges without rewriting the source', () => {
  for (const [source, expected] of [
    ['Luca 10,25-37 — CEI 2008', { book: 'Luca', passage: '10,25–37' }],
    ['Luca 10,25–37 · CEI 2008', { book: 'Luca', passage: '10,25–37' }],
    ['Luca 10,25 - 37 — CEI 2008', { book: 'Luca', passage: '10,25–37' }],
    ['1 Corinzi 13,1–8 — CEI 2008', { book: '1 Corinzi', passage: '13,1–8' }],
    ['Salmo 90 — CEI 2008', { book: 'Salmo', passage: '90' }],
    ['Luca 10,25–37 CEI 2008', { book: 'Luca', passage: '10,25–37' }],
    ['Riferimento completo · CEI 2008', { book: 'Riferimento completo' }],
  ] as const) assert.deepEqual(getBibleShareReference(source), expected);
});

test('Bible preserves leading and trailing blank lines, indentation, accents and mixed paragraph separators', async () => {
  const payload = { ...shortPassage, body: '\r\n  «È una parola intera».\r\n\r\n\r\nL’altro paragrafo resta qui.\rUltimo paragrafo.\n\n' };
  for (const format of formats) {
    const { layout, pages } = await renderBibleShare(payload, { format, theme: 'light' });
    assertIntact(layout, payload);
    for (const page of pages) assertBounds(layout, page.boxes);
  }
});

test('Bible divides an oversized sentence only at whole words, without shrinking or losing text', async () => {
  const payload = { ...shortPassage, body: 'Questo periodo di prova conserva ogni parola senza abbreviazioni '.repeat(55) + 'fino alla fine.' };
  for (const format of formats) {
    const { layout, pages } = await renderBibleShare(payload, { format, theme: 'dark' });
    assert.ok(pages.length > 1);
    assertIntact(layout, payload);
    const blocks = layout.pages.flatMap(page => page.blocks);
    assert.ok(blocks.some(block => block.breakAfter === 'word'));
    for (const block of blocks.filter(block => block.breakAfter === 'word')) assert.match(block.text, /\s$/u);
    for (const page of pages) assertBounds(layout, page.boxes);
    const style = BibleShareParagraph(blocks[0], layout.contentWidth, layout.theme).props.style;
    assert.equal(style.fontSize, BIBLE_TYPE.body);
  }
});

test('Bible reports an impossible single word and an empty body instead of silently clipping', async () => {
  await assert.rejects(layoutBibleShare({ ...shortPassage, body: 'x'.repeat(1200) }, { format: 'post', theme: 'light' }),
    (error: unknown) => error instanceof ShareLayoutError && error.message.includes('singola parola'));
  await assert.rejects(layoutBibleShare({ ...shortPassage, body: '\n \n' }, { format: 'story', theme: 'dark' }),
    (error: unknown) => error instanceof ShareLayoutError && error.message.includes('vuoto'));
});

test('Bible Story pagination uses the safe editorial height rather than the physical image height', async () => {
  const payload = { ...shortPassage, body: 'Un paragrafo conserva la propria forma.\n'.repeat(16) };
  const layout = await layoutBibleShare(payload, { format: 'story', theme: 'light' });
  assertIntact(layout, payload);
  assert.ok(layout.pages.length > 1);
  const firstPage = layout.pages[0];
  const previousPhysicalCapacity = layout.bodyCapacity + (250 - 76) + (250 - 64);
  const allMeasuredHeight = layout.pages.reduce((sum, page) => sum + page.contentHeight, 0);
  assert.ok(allMeasuredHeight > layout.bodyCapacity);
  assert.ok(allMeasuredHeight <= previousPhysicalCapacity, 'This fixture would fit with the old physical margins.');
  assert.ok(firstPage.contentHeight <= layout.bodyCapacity);
});

test('Bible Story reserved bands contain full-bleed paper alone, without development guides', async () => {
  for (const theme of themes) {
    const { pages } = await renderBibleShare(shortPassage, { format: 'story', theme });
    const paper = Buffer.from(SHARE_PALETTES[theme].paper.replace('#', ''), 'hex');
    for (const band of [
      { left: 0, top: 0, width: 1080, height: 250 },
      { left: 0, top: 1670, width: 1080, height: 250 },
      { left: 0, top: 250, width: 72, height: 1420 },
      { left: 1008, top: 250, width: 72, height: 1420 },
    ]) {
      const pixels = await sharp(pages[0].image).extract(band).removeAlpha().raw().toBuffer();
      for (let offset = 0; offset < pixels.length; offset += 3) for (let channel = 0; channel < 3; channel += 1) {
        assert.ok(Math.abs(pixels[offset + channel] - paper[channel]) <= 5);
      }
    }
  }
});

test('Bible themes are explicit, independent of the browser DOM, and rendering is deterministic', async () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'document');
  try {
    Object.defineProperty(globalThis, 'document', { configurable: true, get: () => { throw new Error('No browser theme is available.'); } });
    for (const theme of themes) {
      const first = await renderBibleShare(shortPassage, { format: 'post', theme });
      const second = await renderBibleShare(shortPassage, { format: 'post', theme });
      assert.deepEqual(first.pages[0].image, second.pages[0].image);
      const pixel = await sharp(first.pages[0].image).extract({ left: 0, top: 0, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
      const paper = Buffer.from(SHARE_PALETTES[theme].paper.replace('#', ''), 'hex');
      for (let channel = 0; channel < 3; channel += 1) assert.ok(Math.abs(pixel[channel] - paper[channel]) <= 5);
    }
  } finally {
    if (saved) Object.defineProperty(globalThis, 'document', saved);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});
