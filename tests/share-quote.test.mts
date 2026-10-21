import assert from 'node:assert/strict';
import test from 'node:test';
import { Children, isValidElement, type CSSProperties, type ReactNode } from 'react';
import sharp from 'sharp';
import satori from 'satori';
import { QuoteShareCredits, QuoteShareDocument, QuoteShareParagraph } from '../components/share/QuoteShareDocument.ts';
import { loadShareAssets } from '../lib/share/assets.server.ts';
import { DEV_LONG_QUOTE, DEV_QUOTE } from '../lib/share/dev-quote-fixture.ts';
import { createQuoteSharePayload, getQuoteParagraphs, getQuoteShareTypography, getQuoteShareFallbackTypography, getShortQuoteBio, QUOTE_COMPOSITIONS } from '../lib/share/quote.ts';
import { layoutQuoteShare, renderQuoteShare } from '../lib/share/quote-render.server.ts';
import { measureShareNodes } from '../lib/share/renderer.server.ts';
import { SHARE_FONTS, SHARE_FORMATS, SHARE_PALETTES, SHARE_SPACE } from '../lib/share/tokens.ts';
import {
  ShareLayoutError, type QuoteShareLayout, type QuoteSharePayload, type QuoteShareComposition,
  type ShareFormat, type ShareLayoutBox, type ShareTheme,
} from '../lib/share/types.ts';

const compositions: QuoteShareComposition[] = ['editorial', 'signature'];
const formats: ShareFormat[] = ['post', 'story'];
const themes: ShareTheme[] = ['light', 'dark'];

test('Quote readability sizes are explicit in both formats and preserve the author signature', () => {
  assert.deepEqual(QUOTE_COMPOSITIONS.editorial.quote, { post: 62, story: 64 });
  assert.deepEqual(QUOTE_COMPOSITIONS.signature.quote, { post: 64, story: 68 });
  assert.deepEqual(QUOTE_COMPOSITIONS.editorial.author, { post: 80, story: 84 });
  assert.deepEqual(QUOTE_COMPOSITIONS.signature.author, { post: 102, story: 108 });
  for (const composition of compositions) {
    assert.deepEqual(QUOTE_COMPOSITIONS[composition].source, { post: 36, story: 38 });
    assert.deepEqual(QUOTE_COMPOSITIONS[composition].bio, { post: 40, story: 42 });
  }
});

test('Satori centers actual signature text lines, including short and multi-paragraph quotes, in Post and Story', async () => {
  const assets = await loadShareAssets();
  for (const format of formats) for (const composition of compositions) {
    for (const text of ['Una riga', 'Una riga\nUna seconda riga', 'Una riga\n\nUna seconda riga', 'Una citazione conserva tutte le parole e va a capo naturalmente. '.repeat(3).trimEnd()]) {
      for (const paragraph of [...getQuoteParagraphs(text), { id: 'whole-text', text }]) {
        if (!paragraph.text.trim()) continue;
        const options = { format, composition, theme: 'light' as const };
        const svg = await satori(QuoteShareParagraph(paragraph, 800, { ...options, ...getQuoteShareTypography(options) }),
          { width: 800, fonts: assets.fonts, embedFont: false });
        const lines = new Map<string, { left: number; right: number }>();
        for (const match of svg.matchAll(/<text x="([^"]+)" y="([^"]+)" width="([^"]+)"[^>]*>([\s\S]*?)<\/text>/gu)) {
          if (!match[4].trim()) continue;
          const left = Number(match[1]), right = left + Number(match[3]);
          const line = lines.get(match[2]);
          lines.set(match[2], { left: Math.min(line?.left ?? left, left), right: Math.max(line?.right ?? right, right) });
        }
        assert.ok(lines.size > 0);
        for (const line of lines.values()) {
          if (composition === 'signature') assert.ok(Math.abs((line.left + line.right) / 2 - 400) < 2, JSON.stringify({ format, text: paragraph.text, line }));
          else assert.ok(Math.abs(line.left) < 2);
        }
      }
    }
  }
});
// Mechanical repetition of a saved quotation tests capacity; this is never a preview fixture or an attributed new quote.
const stressQuote: QuoteSharePayload = { ...DEV_LONG_QUOTE, quoteText: Array(3).fill(DEV_LONG_QUOTE.quoteText).join('\n\n') };

test('Satori centers actual signature author, source and multiline bio text in both formats', async () => {
  const assets = await loadShareAssets();
  for (const format of formats) {
    const layout = await layoutQuoteShare(DEV_LONG_QUOTE, { composition: 'signature', format, theme: 'light' }, assets);
    const svg = await satori(QuoteShareCredits(DEV_LONG_QUOTE, layout.contentWidth, layout), {
      width: layout.contentWidth, fonts: assets.fonts, embedFont: false,
    });
    const lines = new Map<string, { left: number; right: number }>();
    for (const match of svg.matchAll(/<text x="([^"]+)" y="([^"]+)" width="([^"]+)"[^>]*>([\s\S]*?)<\/text>/gu)) {
      if (!match[4].trim()) continue;
      const left = Number(match[1]), right = left + Number(match[3]);
      const previous = lines.get(match[2]);
      lines.set(match[2], { left: Math.min(previous?.left ?? left, left), right: Math.max(previous?.right ?? right, right) });
    }
    assert.ok(lines.size >= 4, 'Author, source and multiple biography lines are measured.');
    for (const line of lines.values()) {
      assert.ok(Math.abs((line.left + line.right) / 2 - layout.contentWidth / 2) < 2,
        JSON.stringify({ format, line }));
    }
  }
});

type NodeProps = { style?: CSSProperties; children?: ReactNode; 'data-share-box'?: string };
function findBox(node: ReactNode, name: string): NodeProps | undefined {
  if (!isValidElement<NodeProps>(node)) return;
  if (node.props['data-share-box'] === name) return node.props;
  for (const child of Children.toArray(node.props.children)) {
    const found = findBox(child, name);
    if (found) return found;
  }
}
function visibleText(node: ReactNode): string[] {
  if (typeof node === 'string') return [node];
  return isValidElement<NodeProps>(node) ? Children.toArray(node.props.children).flatMap(visibleText) : [];
}

function assertIntact(layout: QuoteShareLayout, payload: QuoteSharePayload) {
  const blocks = layout.pages.flatMap(page => page.blocks);
  assert.equal(blocks.map(block => block.raw).join(''), payload.quoteText);
  for (const paragraph of getQuoteParagraphs(payload.quoteText)) {
    assert.equal(blocks.filter(block => block.paragraph === paragraph.paragraph).map(block => block.raw).join(''), paragraph.raw);
  }
  assert.equal(new Set(blocks.map(block => block.id)).size, blocks.length);
  assert.doesNotMatch(blocks.map(block => block.text).join(''), /…|\.{3}/u);
  assert.equal(layout.pages.length, 1);
  for (const page of layout.pages) {
    assert.equal(page.index, 1);
    assert.equal(page.total, 1);
    assert.ok(page.quoteHeight <= page.quoteCapacity);
    assert.ok(page.contentHeight <= layout.bodyCapacity);
    const document = QuoteShareDocument(payload, layout, page, 'unused-in-structural-check');
    assert.equal(findBox(document, 'quote-author')?.children, payload.quoteAuthor);
    assert.equal(findBox(document, 'quote-source')?.children, payload.quoteSource);
    assert.equal(findBox(document, 'quote-bio')?.children, payload.shortBio);
    assert.equal(findBox(document, 'quote-page-number'), undefined);
    assert.ok(!visibleText(document).some(text => /^\d{2} \/ \d{2}$/u.test(text)));
    assert.equal(findBox(document, 'eyebrow'), undefined);
    assert.equal(findBox(document, 'note'), undefined);
    assert.equal(visibleText(document)[0], page.blocks[0].text || '\u00A0');
  }
}

function assertBounds(layout: QuoteShareLayout, boxes: ShareLayoutBox[], showBio: boolean) {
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
  const author = boxes.find(box => box.name === 'quote-author')!;
  const source = boxes.find(box => box.name === 'quote-source')!;
  const footer = boxes.find(box => box.name === 'footer')!;
  const quoteEnd = Math.max(...boxes.filter(box => /^quote-\d/u.test(box.name)).map(box => box.top + box.height));
  assert.ok(author.top >= quoteEnd);
  assert.ok(source.top >= author.top + author.height);
  assert.equal(boxes.some(box => box.name === 'quote-bio'), showBio);
  if (showBio) assert.ok(boxes.find(box => box.name === 'quote-bio')!.top >= source.top + source.height);
  if (layout.composition === 'signature') {
    const credits = boxes.find(box => box.name === 'quote-credits')!;
    for (const name of ['quote-author', 'quote-source', 'quote-bio']) {
      const element = boxes.find(box => box.name === name);
      if (element) assert.ok(Math.abs(element.left + element.width / 2 - credits.left - credits.width / 2) <= 1,
        `${name}: centered attribution container`);
    }
  }
  assert.equal(boxes.some(box => box.name === 'quote-page-number'), false);
  if (layout.pages.length === 1) {
    const credits = boxes.find(box => box.name === 'quote-credits')!;
    const bio = boxes.find(box => box.name === 'quote-bio')!;
    assert.ok(Math.abs(credits.top + credits.height - bio.top - bio.height) <= 1,
      'Single-page credits end at the biography, without a counter row or trailing gap.');
  }
  for (const name of ['quote-author', 'quote-source', 'footer', 'date', 'url', 'seal']) {
    assert.ok(boxes.some(box => box.name === name), `Missing element: ${name}`);
  }
  assert.ok(content.top + content.height <= footer.top - SHARE_SPACE.footerGap + 1);
  assert.equal(footer.top + footer.height, layout.height - layout.safeArea.bottom);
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
  assert.ok(painted > 100, 'Red Light signature / ivory Dark signature.');
  const paper = Buffer.from(SHARE_PALETTES[theme].paper.replace('#', ''), 'hex');
  for (const position of [0, SHARE_SPACE.sealSize - 1, SHARE_SPACE.sealSize * (SHARE_SPACE.sealSize - 1)]) {
    for (let channel = 0; channel < 3; channel += 1) {
      assert.ok(Math.abs(pixels[position * 3 + channel] - paper[channel]) <= 5, 'No white signature tile.');
    }
  }
}

test('Quote payload keeps independent author identities, full stored text, source and real bio, without editorial notes', () => {
  const day = {
    autore_giorno: DEV_QUOTE.dayAuthor, breve_descrizione: DEV_QUOTE.shortBio,
    citazione: { testo: `  ${DEV_QUOTE.quoteText}\r\n`, autore: DEV_QUOTE.quoteAuthor, fonte: DEV_QUOTE.quoteSource, nota: 'Internal note' },
  };
  const options = { date: DEV_QUOTE.date, url: DEV_QUOTE.url };
  const payload = createQuoteSharePayload(day, options);
  assert.equal(payload.type, 'quote');
  assert.equal(payload.quoteText, day.citazione.testo);
  assert.equal(payload.quoteSource, day.citazione.fonte);
  assert.equal(payload.dayAuthor, day.autore_giorno);
  assert.equal(payload.quoteAuthor, day.citazione.autore);
  assert.equal(payload.shortBio, day.breve_descrizione);
  assert.equal(payload.seal, 'editorial');
  assert.equal(payload.date, options.date);
  assert.equal(payload.url, options.url);
  assert.equal(Object.hasOwn(payload, 'note'), false);
  const different = { ...day, autore_giorno: DEV_LONG_QUOTE.dayAuthor };
  assert.throws(() => createQuoteSharePayload(different, options), ShareLayoutError);
  const explicit = createQuoteSharePayload(different, { ...options, shortBio: DEV_QUOTE.shortBio });
  assert.equal(explicit.dayAuthor, DEV_LONG_QUOTE.dayAuthor);
  assert.equal(explicit.quoteAuthor, DEV_QUOTE.quoteAuthor);
  assert.equal(explicit.shortBio, DEV_QUOTE.shortBio);
});

test('Short bios preserve name initials and stop before the following sentence', () => {
  for (const name of ['Ursula K. Le Guin', 'J. R. R. Tolkien', 'C. S. Lewis', 'W. B. Yeats', 'J.R.R. Tolkien', 'Italo Calvino']) {
    const first = `Nata oggi nel 1929 a Berkeley, in California, ${name} ha lasciato opere memorabili.`;
    const description = `  ${first} Una seconda frase da escludere. Una terza frase.`;
    assert.equal(getShortQuoteBio(description), first);
    const payload = createQuoteSharePayload({ autore_giorno: name, breve_descrizione: description,
      citazione: { autore: name, testo: DEV_QUOTE.quoteText, fonte: DEV_QUOTE.quoteSource } }, { date: DEV_QUOTE.date });
    assert.equal(payload.shortBio, first);
    assert.equal(getShortQuoteBio(first.slice(0, -1)), first.slice(0, -1));
  }
  for (const ending of ['!', '?', '.']) {
    const first = `Italo Calvino scriveva${ending}`;
    assert.equal(getShortQuoteBio(`${first} Ursula K. Le Guin scriveva a sua volta.`), first);
  }
});

test('Short bios preserve the first complete saved sentence, including birth and death anniversaries', () => {
  for (const prefix of ['Nato in questo giorno nel 1809', 'Nata in questo giorno nel 1809', 'Scomparso in questa data nel 1849', 'Scomparsa in questa data nel 1849']) {
    const first = `${prefix}, Edgar Allan Poe fu poeta, narratore e critico statunitense.`;
    const description = `${first} Un’altra frase salvata.`;
    assert.equal(getShortQuoteBio(description), first);
    const payload = createQuoteSharePayload({ autore_giorno: 'Edgar Allan Poe', breve_descrizione: description,
      citazione: { autore: 'Edgar Allan Poe', testo: DEV_QUOTE.quoteText, fonte: DEV_QUOTE.quoteSource } }, { date: DEV_QUOTE.date });
    assert.equal(payload.shortBio, first);
  }
  assert.equal(getShortQuoteBio(`${DEV_QUOTE.shortBio} ${DEV_LONG_QUOTE.shortBio}`), DEV_QUOTE.shortBio);
  assert.equal(getShortQuoteBio(''), '');
  for (const payload of [DEV_QUOTE, DEV_LONG_QUOTE]) {
    assert.equal(Array.from(new Intl.Segmenter('it', { granularity: 'sentence' }).segment(payload.shortBio)).length, 1);
    assert.doesNotMatch(payload.shortBio, /…|\.{3}/u);
    assert.match(payload.shortBio, /\.$/u);
  }
  assert.match(DEV_LONG_QUOTE.shortBio, /^Nato in questo giorno nel 1921,/u);
});

for (const composition of compositions) for (const format of formats) for (const theme of themes) {
  test(`Quote ${composition} ${format} ${theme}: saved Diderot quote, complete hierarchy, PNG, safety and transparent seal`, async () => {
    const { layout, pages } = await renderQuoteShare(DEV_QUOTE, { composition, format, theme, imageFormat: 'png' });
    assert.equal(pages.length, 1);
    assertIntact(layout, DEV_QUOTE);
    assertBounds(layout, pages[0].boxes, true);
      const metadata = await sharp(pages[0].image).metadata();
    assert.equal(metadata.format, 'png');
    assert.equal(metadata.width, SHARE_FORMATS[format].width);
    assert.equal(metadata.height, SHARE_FORMATS[format].height);
      await assertSeal(pages[0].image, pages[0].boxes, theme);
  });

  test(`Quote ${composition} ${format} ${theme}: complete saved Lem quote fits one image with its anniversary bio`, async () => {
    const { layout, pages } = await renderQuoteShare(DEV_LONG_QUOTE, { composition, format, theme });
    assert.equal(pages.length, 1);
    assertIntact(layout, DEV_LONG_QUOTE);
    assert.equal(layout.pages[0].blocks.length, 1);
    for (const page of pages) assertBounds(layout, page.boxes, true);
  });

  test(`Quote ${composition} ${format} ${theme}: exceptional length raises an explicit error instead of paginating`, async () => {
    await assert.rejects(renderQuoteShare(stressQuote, { composition, format, theme }),
      (error: unknown) => error instanceof ShareLayoutError && /singola immagine.*limiti tipografici leggibili/u.test(error.message));
  });
}

test('A and B use Regular IM Fell quote, Jane Austen author, italic source and smaller bio in editorial order', () => {
  for (const composition of compositions) for (const format of formats) for (const theme of themes) {
    const options = { composition, format, theme };
    const typography = QUOTE_COMPOSITIONS[composition];
    const body = QuoteShareParagraph({ id: 'quote-0', text: DEV_QUOTE.quoteText }, 912, { ...options, ...getQuoteShareTypography(options) });
    assert.equal(body.props.style.fontFamily, SHARE_FONTS.editorial);
    assert.equal(body.props.style.fontWeight, 400);
    assert.equal(body.props.style.fontStyle, 'normal');
    assert.equal(body.props.style.fontSize, typography.quote[format]);
    assert.equal(body.props.style.color, SHARE_PALETTES[theme].ink);
    assert.equal(body.props.style.whiteSpace, 'pre-wrap');
    const credits = QuoteShareCredits(DEV_QUOTE, 912, options);
    assert.equal(findBox(credits, 'quote-page-number'), undefined);
    assert.deepEqual(visibleText(credits).slice(0, 3), [DEV_QUOTE.quoteAuthor, DEV_QUOTE.quoteSource, DEV_QUOTE.shortBio]);
    const author = findBox(credits, 'quote-author')!;
    const source = findBox(credits, 'quote-source')!;
    const bio = findBox(credits, 'quote-bio')!;
    assert.equal(author.style?.fontFamily, SHARE_FONTS.display);
    assert.equal(author.style?.fontWeight, 400);
    assert.equal(author.style?.fontSize, typography.author[format]);
    assert.equal(author.style?.color, SHARE_PALETTES[theme].ink);
    assert.equal(source.style?.fontFamily, SHARE_FONTS.editorial);
    assert.equal(source.style?.fontStyle, 'italic');
    assert.equal(source.style?.fontSize, typography.source[format]);
    assert.equal(bio.style?.fontSize, typography.bio[format]);
    assert.ok(typography.bio[format] < typography.quote[format]);
    assert.equal(bio.style?.width, typography.bioWidth);
    if (composition === 'signature') {
      for (const name of ['quote-author', 'quote-source', 'quote-bio']) {
        assert.equal(findBox(credits, name)?.style?.textAlign, 'center', `${name}: centered text`);
        assert.equal(findBox(credits, name)?.style?.alignItems, 'center', `${name}: centered intrinsic text leaf`);
      }
      assert.equal(bio.style?.width, source.style?.width);
      assert.equal(bio.style?.fontFamily, SHARE_FONTS.editorial);
      assert.equal(bio.style?.fontStyle, 'normal');
      assert.equal(bio.style?.color, SHARE_PALETTES[theme].muted);
    }
  }
  assert.ok(QUOTE_COMPOSITIONS.signature.author.story > QUOTE_COMPOSITIONS.editorial.author.story);
});

test('Longer quotations trigger measured fitting, with identical typography in measurement and final rendering', async () => {
  const assets = await loadShareAssets();
  for (const composition of compositions) for (const format of formats) {
    const options = { composition, format, theme: 'light' as const };
    // Mechanical repetition stresses fitting without adding attributed prose.
    const payload = { ...DEV_QUOTE, quoteText: Array(3).fill(DEV_QUOTE.quoteText).join(' ') };
    const layout = await layoutQuoteShare(payload, options, assets);
    assertIntact(layout, payload);
    const ideal = getQuoteShareTypography(options);
    const idealHeights = await measureShareNodes(getQuoteParagraphs(payload.quoteText).map(paragraph =>
      QuoteShareParagraph(paragraph, layout.quoteWidth, { ...options, ...ideal })), layout.contentWidth, assets);
    assert.ok(idealHeights.get('quote-0')! > layout.pages[0].quoteCapacity, `${composition} ${format}: ideal text needs fitting`);
    assert.ok(layout.quoteFontSize < ideal.quoteFontSize);
    assert.ok(layout.quoteFontSize >= getQuoteShareFallbackTypography(options).quoteFontSize - 10);
    const credits = await measureShareNodes([QuoteShareCredits(payload, layout.contentWidth, layout)], layout.contentWidth, assets);
    assert.equal(credits.get('quote-credits'), layout.pages[0].creditsHeight);
    assert.ok(layout.quoteLineHeight >= 1.34);
    assert.ok(layout.quoteLetterSpacing >= -0.015);
    const resolvedHeights = await measureShareNodes(layout.pages[0].blocks.map(block =>
      QuoteShareParagraph(block, layout.quoteWidth, layout)), layout.contentWidth, assets);
    for (const block of layout.pages[0].blocks) {
      assert.equal(block.height, resolvedHeights.get(block.id));
      const paragraph = QuoteShareParagraph(block, layout.quoteWidth, layout);
      assert.equal(paragraph.props.style.fontSize, layout.quoteFontSize);
      assert.equal(paragraph.props.style.lineHeight, layout.quoteLineHeight);
      assert.equal(paragraph.props.style.letterSpacing, layout.quoteFontSize * layout.quoteLetterSpacing);
    }
    const boxes: ShareLayoutBox[] = [];
    await satori(QuoteShareDocument(payload, layout, layout.pages[0], assets.sealDataUrl), {
      width: layout.width, height: layout.height, fonts: assets.fonts,
      onNodeDetected: node => boxes.push({ name: String(node.props['data-share-box'] ?? node.type),
        left: node.left, top: node.top, width: node.width, height: node.height }),
    });
    assertBounds(layout, boxes, true);
    for (const block of layout.pages[0].blocks) {
      assert.ok(Math.abs(boxes.find(box => box.name === block.id)!.height - block.height) <= 1,
        'Resolved measurements match the final Satori document within pixel rounding.');
    }
  }
});

test('Measured fitting tightens leading before using only slight negative tracking', async () => {
  const payload = { ...DEV_QUOTE, quoteText: Array(4).fill(DEV_QUOTE.quoteText).join(' ') };
  const leading = await layoutQuoteShare(payload, { composition: 'editorial', format: 'post', theme: 'light' });
  assertIntact(leading, payload);
  assert.equal(leading.quoteFontSize, getQuoteShareFallbackTypography({ composition: 'editorial', format: 'post', theme: 'light' }).quoteFontSize - 10);
  assert.ok(leading.quoteLineHeight < QUOTE_COMPOSITIONS.editorial.lineHeight && leading.quoteLineHeight >= 1.34);
  assert.equal(leading.quoteLetterSpacing, 0);

  const signaturePayload = { ...DEV_QUOTE, quoteText: Array(3).fill(DEV_QUOTE.quoteText).join(' ') };
  const tracking = await layoutQuoteShare(signaturePayload, { composition: 'signature', format: 'post', theme: 'light' });
  assertIntact(tracking, signaturePayload);
  assert.equal(tracking.quoteFontSize, getQuoteShareFallbackTypography({ composition: 'signature', format: 'post', theme: 'light' }).quoteFontSize - 10);
  assert.equal(tracking.quoteLineHeight, 1.34);
  assert.ok(tracking.quoteLetterSpacing < 0 && tracking.quoteLetterSpacing >= -0.015);
});

test('Quote preserves accents, apostrophes, indentation, blank lines and mixed original line endings', async () => {
  const payload = { ...DEV_QUOTE, quoteText: `\r\n  ${DEV_QUOTE.quoteText}\r\n\r${DEV_QUOTE.quoteText}\n` };
  for (const composition of compositions) {
    const { layout, pages } = await renderQuoteShare(payload, { composition, format: 'story', theme: 'light' });
    assertIntact(layout, payload);
    for (const page of pages) assertBounds(layout, page.boxes, true);
  }
});

test('Oversized sentences are rejected explicitly without whole-word cuts or a second image', async () => {
  // Mechanical repetition without interior punctuation creates one oversized sentence for this test alone.
  const payload = { ...DEV_QUOTE, quoteText: Array(9).fill(DEV_QUOTE.quoteText.replace(/\.$/u, '')).join(' ') + '.' };
  for (const composition of compositions) {
    await assert.rejects(renderQuoteShare(payload, { composition, format: 'post', theme: 'dark' }),
      (error: unknown) => error instanceof ShareLayoutError && error.message.includes('singola immagine'));
  }
});

test('Quote rejects missing real metadata, an empty quote and an impossible single word instead of clipping or inventing data', async () => {
  const options = { composition: 'editorial' as const, format: 'post' as const, theme: 'light' as const };
  for (const field of ['quoteAuthor', 'quoteSource', 'shortBio'] as const) {
    await assert.rejects(layoutQuoteShare({ ...DEV_QUOTE, [field]: '' }, options), ShareLayoutError);
  }
  await assert.rejects(layoutQuoteShare({ ...DEV_QUOTE, quoteText: '\n \n' }, options), ShareLayoutError);
  await assert.rejects(layoutQuoteShare({ ...DEV_QUOTE, quoteText: 'x'.repeat(1200) }, options),
    (error: unknown) => error instanceof ShareLayoutError && error.message.includes('singola immagine'));
});

test('Quote renderer accepts only the explicit editorial/signature composition API', async () => {
  const invalid = { format: 'post' as const, theme: 'light' as const, composition: 'classic' as QuoteShareComposition };
  await assert.rejects(layoutQuoteShare(DEV_QUOTE, invalid),
    (error: unknown) => error instanceof ShareLayoutError && error.message.includes('Composizione'));
});

test('Story single-image capacity reserves the complete bio, credits and footer inside its safe area', async () => {
  for (const composition of compositions) {
    const layout = await layoutQuoteShare(DEV_LONG_QUOTE, { composition, format: 'story', theme: 'light' });
    assertIntact(layout, DEV_LONG_QUOTE);
    assert.equal(layout.bodyCapacity, 1420 - layout.footerHeight - SHARE_SPACE.headerGap - SHARE_SPACE.footerGap);
    assert.equal(layout.pages[0].quoteCapacity, layout.bodyCapacity - QUOTE_COMPOSITIONS[composition].creditsGap - layout.pages[0].creditsHeight);
  }
});

test('Short quotations keep ideal typography and credits never contain a page-counter row', async () => {
  const assets = await loadShareAssets();
  for (const composition of compositions) for (const format of formats) {
    const options = { composition, format, theme: 'light' as const };
    const layout = await layoutQuoteShare(DEV_QUOTE, options, assets);
    const measured = await measureShareNodes([
      QuoteShareCredits(DEV_QUOTE, layout.contentWidth, options),
    ], layout.contentWidth, assets);
    assert.equal(layout.pages.length, 1);
    assert.equal(measured.get('quote-credits'), layout.pages[0].creditsHeight);
    const ideal = getQuoteShareTypography(options);
    assert.equal(layout.quoteFontSize, ideal.quoteFontSize);
    assert.equal(layout.quoteLineHeight, ideal.quoteLineHeight);
    assert.equal(layout.quoteLetterSpacing, 0);
    assert.equal(layout.sourceFontSize, ideal.sourceFontSize);
    assert.equal(layout.bioFontSize, ideal.bioFontSize);
    assert.equal(layout.pages[0].quoteCapacity,
      layout.bodyCapacity - QUOTE_COMPOSITIONS[composition].creditsGap - layout.pages[0].creditsHeight);
  }
});

test('Measured medium quotes preserve enlarged Story credits and adapt Post independently', async () => {
  const payload = { ...DEV_QUOTE, quoteText: Array(2).fill(DEV_QUOTE.quoteText).join(' ') };
  for (const composition of compositions) {
    const post = await layoutQuoteShare(payload, { composition, format: 'post', theme: 'light' });
    const story = await layoutQuoteShare(payload, { composition, format: 'story', theme: 'light' });
    assertIntact(post, payload);
    assertIntact(story, payload);
    assert.equal(story.sourceFontSize, QUOTE_COMPOSITIONS[composition].source.story);
    assert.equal(story.bioFontSize, QUOTE_COMPOSITIONS[composition].bio.story);
    assert.ok(story.quoteFontSize > post.quoteFontSize);
    for (const layout of [post, story]) {
      const credits = QuoteShareCredits(payload, layout.contentWidth, layout);
      assert.equal(findBox(credits, 'quote-author')?.style?.fontSize, QUOTE_COMPOSITIONS[composition].author[layout.format]);
      assert.equal(findBox(credits, 'quote-source')?.style?.fontSize, layout.sourceFontSize);
      assert.equal(findBox(credits, 'quote-source')?.style?.fontStyle, 'italic');
      assert.equal(findBox(credits, 'quote-bio')?.style?.fontSize, layout.bioFontSize);
      assert.equal(findBox(credits, 'quote-bio')?.style?.lineHeight, 1.45);
    }
  }
});

test('A/B Story reserved bands contain full-bleed paper only, without content or development guides', async () => {
  for (const composition of compositions) for (const theme of themes) {
    const { pages } = await renderQuoteShare(DEV_LONG_QUOTE, { composition, format: 'story', theme, imageFormat: 'png' });
    const paper = Buffer.from(SHARE_PALETTES[theme].paper.replace('#', ''), 'hex');
    for (const page of pages) for (const band of [
      { left: 0, top: 0, width: 1080, height: 250 },
      { left: 0, top: 1670, width: 1080, height: 250 },
      { left: 0, top: 250, width: 72, height: 1420 },
      { left: 1008, top: 250, width: 72, height: 1420 },
    ]) {
      const pixels = await sharp(page.image).extract(band).removeAlpha().raw().toBuffer();
      for (let offset = 0; offset < pixels.length; offset += 3) for (let channel = 0; channel < 3; channel += 1) {
        assert.ok(Math.abs(pixels[offset + channel] - paper[channel]) <= 5, `${composition} ${theme}: safe band must contain paper alone`);
      }
    }
  }
});

test('Both Quote compositions render deterministically with explicit Light/Dark, without reading the website DOM theme', async () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'document');
  try {
    Object.defineProperty(globalThis, 'document', { configurable: true, get: () => { throw new Error('No website theme is available.'); } });
    for (const composition of compositions) for (const theme of themes) {
      const options = { composition, format: 'post' as const, theme };
      const first = await renderQuoteShare(DEV_QUOTE, options);
      const second = await renderQuoteShare(DEV_QUOTE, options);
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
