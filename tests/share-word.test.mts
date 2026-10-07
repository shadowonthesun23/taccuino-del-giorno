import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Children, isValidElement, type CSSProperties, type ReactNode } from 'react';
import sharp from 'sharp';
import { WordShareDocument } from '../components/share/WordShareDocument.ts';
import type { DatiTaccuino } from '../lib/types.ts';
import { loadShareAssets } from '../lib/share/assets.server.ts';
import { prepareShareImages, shareImageFiles } from '../lib/share/browser.ts';
import { DEV_LONG_WORD, DEV_WORD } from '../lib/share/dev-word-fixture.ts';
import { getSharePreviewHref, getSharePreviewSelection } from '../lib/share/dev-preview.ts';
import { createHomeSharePayload, getHomeShareUrl, getShareFilename, getShareImageOptions, getShareText, getShareTitle } from '../lib/share/home.ts';
import { createPaperPixels } from '../lib/share/paper.server.ts';
import { getShareFrame } from '../lib/share/renderer.server.ts';
import { parseShareImageRequest, ShareRequestError } from '../lib/share/request.ts';
import { handleShareImageRequest, renderShareImageRequest } from '../lib/share/service.server.ts';
import { SHARE_FONTS, SHARE_PALETTES, SHARE_SPACE, SHARE_TYPE } from '../lib/share/tokens.ts';
import { ShareLayoutError, type WordShareLayout, type WordSharePayload } from '../lib/share/types.ts';
import { createWordSharePayload, getWordShareSections } from '../lib/share/word.ts';
import { paginateWordSections } from '../lib/share/word-pagination.ts';
import { layoutWordShare, renderWordShare } from '../lib/share/word-render.server.ts';

const options = { date: '2026-10-05', url: 'https://dayatlas.vercel.app/5-ottobre-2026/parola' };
const realDay = { parola_giorno: {
  parola: DEV_WORD.lemma, definizione: DEV_WORD.definition, etimologia: DEV_WORD.etymology!,
  esempio: DEV_WORD.example!, nota: 'Contesto interno da escludere.',
} };

function findBox(node: ReactNode, name: string): { style?: CSSProperties; children?: ReactNode } | undefined {
  if (!isValidElement<{ style?: CSSProperties; children?: ReactNode; 'data-share-box'?: string }>(node)) return;
  if (node.props['data-share-box'] === name) return node.props;
  for (const child of Children.toArray(node.props.children)) {
    const found = findBox(child, name);
    if (found) return found;
  }
}

function reconstruct(layout: WordShareLayout, section: 'definition' | 'etymology' | 'example') {
  return layout.pages.flatMap(page => page.blocks.filter(block => block.section === section).map(block => block.raw)).join('');
}

const renderCache = new Map<string, ReturnType<typeof renderWordShare>>();
function render(payload: WordSharePayload, format: 'post' | 'story', theme: 'light' | 'dark') {
  const key = JSON.stringify({ payload, format, theme });
  let result = renderCache.get(key);
  if (!result) { result = renderWordShare(payload, { format, theme }); renderCache.set(key, result); }
  return result;
}

test('Word payload preserves complete saved fields, excludes notes, and omits only genuinely absent optional data', () => {
  const payload = createWordSharePayload(realDay, options);
  assert.deepEqual(payload, DEV_WORD);
  assert.equal('nota' in payload || 'note' in payload, false);
  const definition = '  Primo paragrafo.\r\n\r\nSecondo paragrafo.\n';
  const empty = createWordSharePayload({ parola_giorno: { ...realDay.parola_giorno, definizione: definition, etimologia: '', esempio: 'null' } }, options);
  assert.equal(empty.definition, definition);
  assert.equal('etymology' in empty || 'example' in empty, false);
  const absent = createWordSharePayload({ parola_giorno: { ...realDay.parola_giorno, etimologia: null, esempio: undefined } } as unknown as typeof realDay, options);
  assert.equal('etymology' in absent || 'example' in absent, false);
  assert.equal(createWordSharePayload(realDay, { ...options, seal: 'editorial' }).seal, 'editorial');
});

test('Word text is exactly the complete requested composition, with optional fields omitted and no editorial additions', () => {
  assert.equal(getShareText(DEV_WORD),
    `PAROLA DEL GIORNO\n\nSodalità\n\n${DEV_WORD.definition}\n\nEtimologia: ${DEV_WORD.etymology}\n\n${DEV_WORD.example}\n\n#dayatlas #ilgiornodacustodire\n\n${DEV_WORD.url}`);
  const simple = createWordSharePayload({ parola_giorno: { ...realDay.parola_giorno, etimologia: '', esempio: '' } }, options);
  assert.equal(getShareText(simple), `PAROLA DEL GIORNO\n\nSodalità\n\n${DEV_WORD.definition}\n\n#dayatlas #ilgiornodacustodire\n\n${DEV_WORD.url}`);
  assert.equal(getShareText(DEV_LONG_WORD).includes(DEV_LONG_WORD.definition), true);
  assert.equal(getShareText(DEV_LONG_WORD).includes(DEV_LONG_WORD.etymology), true);
  assert.equal(getShareText(DEV_LONG_WORD).includes(DEV_LONG_WORD.example), true);
  assert.doesNotMatch(getShareText(DEV_WORD), /Contesto interno|…|\.\.\./u);
});

test('Word request accepts day/editorial seals, strips notes, preserves original text, and rejects quote-only composition', () => {
  for (const seal of ['day', 'editorial'] as const) {
    const parsed = parseShareImageRequest({ payload: { ...DEV_WORD, seal, note: 'Excluded', extra: true }, options: { format: 'story', theme: 'dark' } });
    assert.deepEqual(parsed.payload, { ...DEV_WORD, seal });
    assert.deepEqual(parsed.options, { format: 'story', theme: 'dark' });
  }
  for (const input of [
    { payload: DEV_WORD, options: { format: 'post', theme: 'light', composition: 'editorial' } },
    { payload: { ...DEV_WORD, seal: 'archive-cream' }, options: { format: 'post', theme: 'light' } },
    { payload: { ...DEV_WORD, lemma: '' }, options: { format: 'post', theme: 'light' } },
    { payload: { ...DEV_WORD, definition: '' }, options: { format: 'post', theme: 'light' } },
  ]) assert.throws(() => parseShareImageRequest(input), ShareRequestError);
});

for (const [key, etymology, example] of [
  ['definition', '', ''], ['etymology', DEV_WORD.etymology!, ''], ['complete', DEV_WORD.etymology!, DEV_WORD.example!],
] as const) for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) {
  test(`Word ${key} renders completely without a single-page counter: ${format} ${theme}`, async () => {
    const payload = createWordSharePayload({ parola_giorno: { ...realDay.parola_giorno, etimologia: etymology, esempio: example } }, options);
    const { layout, pages } = await render(payload, format, theme);
    assert.equal(pages.length, 1);
    const metadata = await sharp(pages[0].image).metadata();
    assert.equal(metadata.width, 1080);
    assert.equal(metadata.height, format === 'post' ? 1350 : 1920);
    const assets = await loadShareAssets('day');
    const tree = WordShareDocument(payload, layout, layout.pages[0], assets.sealDataUrl);
    assert.equal(findBox(tree, 'word-page-number'), undefined);
    assert.equal(findBox(tree, 'word-lemma')?.children, payload.lemma);
    assert.equal(findBox(tree, 'word-lemma')?.style?.fontFamily, SHARE_FONTS.display);
    assert.equal(findBox(tree, 'word-lemma')?.style?.fontSize, format === 'post' ? 90 : 96);
    assert.equal(findBox(tree, 'word-definition-0-text')?.style?.fontSize, format === 'post' ? 48 : 50);
    assert.equal(findBox(tree, 'word-definition-0-text')?.style?.fontStyle, 'normal');
    assert.equal(findBox(tree, 'word-definition-0-text')?.style?.color, SHARE_PALETTES[theme].ink);
    assert.equal(findBox(tree, 'word-etymology-0-text')?.style?.fontStyle, etymology ? 'normal' : undefined);
    assert.equal(findBox(tree, 'word-example-0-text')?.style?.fontStyle, example ? 'italic' : undefined);
    assert.equal(findBox(tree, 'word-eyebrow')?.style?.fontFamily, SHARE_FONTS.mono);
    assert.equal(findBox(tree, 'word-eyebrow')?.style?.color, SHARE_PALETTES[theme].accent);
    assert.equal(findBox(tree, 'date')?.style?.fontFamily, SHARE_FONTS.mono);
    assert.equal(findBox(tree, 'date')?.style?.fontSize, SHARE_TYPE.date[format]);
    assert.equal(findBox(tree, 'source'), undefined, 'No bibliography is invented for the daily word schema.');
    assert.equal(reconstruct(layout, 'definition'), payload.definition);
    assert.equal(reconstruct(layout, 'etymology'), etymology);
    assert.equal(reconstruct(layout, 'example'), example);
    assert.equal(layout.bodyCapacity, layout.footerTop - SHARE_SPACE.footerGap - layout.bodyTop);
    if (format === 'story') {
      assert.deepEqual(layout.safeArea, { top: 250, bottom: 250, left: 72, right: 72 });
      assert.equal(layout.bodyCapacity, 1420 - layout.headerHeight - layout.footerHeight - SHARE_SPACE.headerGap - SHARE_SPACE.footerGap);
      for (const box of pages[0].boxes.filter(box => box.name !== 'page')) {
        assert.ok(box.top >= 250 && box.top + box.height <= 1670, box.name);
        assert.ok(box.left >= 72 && box.left + box.width <= 1008, box.name);
      }
    }
  });
}

test('five requested long-word terms render complete in Post and Story without clipping', async () => {
  for (const lemma of ['Sodalità', 'Discernimento', 'Trasfigurazione', 'Incommensurabile', 'Immarcescibile']) {
    for (const format of ['post', 'story'] as const) {
      const payload = { ...DEV_WORD, lemma };
      const { layout, pages } = await render(payload, format, 'light');
      assert.equal(pages.length, 1, lemma);
      const box = pages[0].boxes.find(box => box.name === 'word-lemma')!;
      assert.ok(box.left >= layout.inset && box.left + box.width <= layout.width - layout.inset + 1, lemma);
      const tree = WordShareDocument(payload, layout, layout.pages[0], (await loadShareAssets('day')).sealDataUrl);
      const title = findBox(tree, 'word-lemma')!;
      assert.equal(title.children, lemma);
      assert.ok(box.height <= Number(title.style?.fontSize) * 3 + 13, `${lemma} uses at most two title lines`);
      assert.equal(reconstruct(layout, 'definition'), payload.definition);
    }
  }
});

test('Pagination moves an entire semantic section to the next page when it fits there, before splitting paragraphs', async () => {
  const sections = [
    { section: 'definition' as const, text: 'La definizione completa ha un suo spazio.' },
    { section: 'etymology' as const, text: 'Prima origine.\r\nSeconda origine.' },
  ];
  const pages = await paginateWordSections(sections, 90, async fragment => fragment.text.length + (fragment.showLabel ? 4 : 0));
  assert.equal(pages.length, 2);
  assert.deepEqual(pages[0].blocks.map(block => block.section), ['definition']);
  assert.deepEqual(pages[1].blocks.map(block => block.section), ['etymology', 'etymology']);
  assert.equal(pages[1].blocks.map(block => block.raw).join(''), sections[1].text);
  assert.deepEqual(pages[1].blocks.map(block => block.showLabel), [true, false]);
  assert.ok(pages.every(page => page.blocks.every(block => block.breakAfter === 'paragraph')));
});

test('Oversized sections keep whole paragraphs before sentences; an oversized sentence alone allows word splitting', async () => {
  const measure = async (fragment: { text: string }) => fragment.text.length;
  const paragraphs = Array(8).fill('Un paragrafo completo e breve.').join('\r\n\r\n');
  const paragraphPages = await paginateWordSections([{ section: 'definition', text: paragraphs }], 80, measure);
  assert.ok(paragraphPages.length > 1);
  assert.equal(paragraphPages.flatMap(page => page.blocks.map(block => block.raw)).join(''), paragraphs);
  assert.ok(paragraphPages.every(page => page.blocks.every(block => block.breakAfter === 'paragraph')));
  const sentences = Array(8).fill('Una frase intera resta leggibile. ').join('');
  const sentencePages = await paginateWordSections([{ section: 'definition', text: sentences }], 70, measure);
  assert.equal(sentencePages.flatMap(page => page.blocks.map(block => block.raw)).join(''), sentences);
  assert.ok(sentencePages.flatMap(page => page.blocks).every(block => block.breakAfter !== 'word'));
  const longSentence = `  ${Array(100).fill('parola').join(' ')}.\r\n`;
  const wordPages = await paginateWordSections([{ section: 'definition', text: longSentence }], 55, measure);
  assert.equal(wordPages.flatMap(page => page.blocks.map(block => block.raw)).join(''), longSentence);
  assert.ok(wordPages.flatMap(page => page.blocks).some(block => block.breakAfter === 'word'));
  assert.ok(wordPages.every(page => page.contentHeight <= 55));
});

for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) {
  test(`Stress Word is multipage, complete, safely measured and identified on every page: ${format} ${theme}`, async () => {
    const { layout, pages } = await render(DEV_LONG_WORD, format, theme);
    assert.equal(pages.length, format === 'post' ? 9 : 7);
    for (const section of getWordShareSections(DEV_LONG_WORD)) assert.equal(reconstruct(layout, section.section), section.text);
    const assets = await loadShareAssets('day');
    for (const { page, boxes } of pages) {
      const tree = WordShareDocument(DEV_LONG_WORD, layout, page, assets.sealDataUrl);
      assert.equal(findBox(tree, 'word-lemma')?.children, DEV_LONG_WORD.lemma);
      assert.ok(findBox(tree, 'footer') && findBox(tree, 'seal'));
      assert.equal(findBox(tree, 'word-page-number')?.children, `${String(page.index).padStart(2, '0')} / ${String(page.total).padStart(2, '0')}`);
      assert.ok(page.contentHeight <= layout.bodyCapacity);
      if (page.blocks[0].section !== 'definition') assert.equal(page.blocks[0].showLabel, true);
      if (format === 'story') for (const box of boxes.filter(box => box.name !== 'page')) {
        assert.ok(box.top >= 250 && box.top + box.height <= 1670, box.name);
        assert.ok(box.left >= 72 && box.left + box.width <= 1008, box.name);
      }
    }
    assert.doesNotMatch(pages.flatMap(({ page }) => page.blocks.map(block => block.text)).join(''), /…|\.\.\./u);
  });
}

test('Story capacity actually uses 1420px, and the excluded UI bands contain full-bleed paper only', async () => {
  const { layout, pages } = await render(DEV_LONG_WORD, 'story', 'light');
  const generousCapacity = layout.bodyCapacity + 500;
  const assets = await loadShareAssets('day');
  const frame = getShareFrame({ format: 'story', theme: 'light' });
  const { WordShareFragment } = await import('../components/share/WordShareDocument.ts');
  const { measureShareNodes } = await import('../lib/share/renderer.server.ts');
  const generous = await paginateWordSections(getWordShareSections(DEV_LONG_WORD), generousCapacity, async fragment => {
    const measured = await measureShareNodes([WordShareFragment({ ...fragment, id: 'measure' }, frame.contentWidth, frame)], frame.contentWidth, assets);
    return measured.get('measure')!;
  });
  assert.ok(generous.length < pages.length, 'Using all 1920px would incorrectly reduce the page count.');
  for (const theme of ['light', 'dark'] as const) {
    const result = await render(DEV_WORD, 'story', theme);
    const paper = createPaperPixels(1080, 1920, theme);
    const pixels = await sharp(result.pages[0].image).removeAlpha().raw().toBuffer();
    assert.deepEqual(pixels.subarray(0, 1080 * 250 * 3), paper.subarray(0, 1080 * 250 * 3));
    assert.deepEqual(pixels.subarray(1080 * 1670 * 3), paper.subarray(1080 * 1670 * 3));
  }
});

test('Seal-day Light embeds the exact master; Dark preserves every alpha value and uses ivory without a tile', async () => {
  const master = readFileSync(new URL('../public/brand/day-atlas/seals/seal-day.png', import.meta.url));
  const editorial = await loadShareAssets(), day = await loadShareAssets('day');
  assert.notEqual(day.sealDataUrl, editorial.sealDataUrl);
  assert.equal(day.fonts, editorial.fonts, 'Both seal sets reuse the very same embedded fonts.');
  assert.deepEqual(Buffer.from(day.sealDataUrl.split(',')[1], 'base64'), master);
  const original = await sharp(master).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const dark = await sharp(Buffer.from(day.darkSealDataUrl.split(',')[1], 'base64')).raw().toBuffer({ resolveWithObject: true });
  assert.equal(dark.info.width, original.info.width);
  assert.equal(dark.info.height, original.info.height);
  const ivory = Buffer.from(SHARE_PALETTES.dark.ink.replace('#', ''), 'hex');
  let transparent = 0, painted = 0;
  for (let index = 0; index < original.data.length; index += 4) {
    assert.equal(dark.data[index + 3], original.data[index + 3]);
    if (!original.data[index + 3]) { transparent += 1; continue; }
    painted += 1;
    assert.deepEqual(dark.data.subarray(index, index + 3), ivory);
  }
  assert.ok(transparent > 0 && painted > 0);
  const fallback = await render({ ...DEV_WORD, seal: 'editorial' }, 'story', 'dark');
  assert.equal(fallback.pages.length, 1);
});

test('Word renders deterministically with explicit theme and never reads the Home theme or an operating-system font', async () => {
  const first = await render(DEV_WORD, 'story', 'dark');
  const second = await renderWordShare(DEV_WORD, { format: 'story', theme: 'dark' });
  assert.equal(createHash('sha256').update(first.pages[0].image).digest('hex'), createHash('sha256').update(second.pages[0].image).digest('hex'));
  assert.equal(first.monoDescription, 'Geist Mono Regular 400 (TTF locale)');
  const light = await render(DEV_WORD, 'story', 'light');
  assert.notDeepEqual(light.pages[0].image, first.pages[0].image);
  assert.deepEqual(light.layout, { ...first.layout, theme: 'light' });
  await assert.rejects(layoutWordShare({ ...DEV_WORD, definition: '' }, { format: 'post', theme: 'light' }), ShareLayoutError);
  await assert.rejects(layoutWordShare({ ...DEV_WORD, lemma: 'x'.repeat(500) }, { format: 'story', theme: 'light' }), ShareLayoutError);
});

test('Home Word uses its real record, canonical public URL and common modal options without exposing Quote composition', () => {
  const day = realDay as DatiTaccuino;
  assert.deepEqual(createHomeSharePayload('word', day, options), DEV_WORD);
  assert.equal(getShareTitle(DEV_WORD), 'Sodalità');
  assert.equal(getHomeShareUrl('2026-10-05', 'word'), 'https://dayatlas.vercel.app/5-ottobre-2026/parola');
  assert.deepEqual(getShareImageOptions('word', { format: 'story', theme: 'light', composition: 'signature' }), { format: 'story', theme: 'light' });
  assert.equal(getShareFilename(DEV_WORD, { format: 'post', theme: 'dark' }, 1), 'day-atlas-word-2026-10-05-post-dark-01.jpg');
  const home = readFileSync(new URL('../app/components/NotebookHome.tsx', import.meta.url), 'utf8');
  assert.match(home, /id="parola"[\s\S]*?shareAction=\{<ShareButton type="word" data=\{data\} date=\{dataExLibris\} isDark=\{isDark\} lingua=\{lingua\} \/>\}/u);
  const card = readFileSync(new URL('../app/components/Card.tsx', import.meta.url), 'utf8');
  assert.match(card, /\{shareAction \?\? \(hasExport &&/u, 'New Share replaces the word legacy export control through the existing Card slot.');
  const modal = readFileSync(new URL('../components/share/ShareDialog.tsx', import.meta.url), 'utf8');
  assert.match(modal, /payload.type === 'quote' && <div/u);
  assert.match(modal, /document && document.pages.length > 1 &&/u);
});

test('Word dev navigation exposes real/stress fixtures, all format/theme combinations and existing Story guides', () => {
  for (const fixture of ['sodalita', 'word-stress'] as const) for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) {
    const selection = getSharePreviewSelection({ content: 'word', fixture, format, theme });
    assert.equal(selection.fixture, fixture);
    assert.equal(selection.content, 'word');
    const href = getSharePreviewHref(selection, {});
    assert.deepEqual(getSharePreviewSelection(Object.fromEntries(new URL(href, 'https://example.test').searchParams)), selection);
  }
  assert.equal(getSharePreviewSelection({ content: 'word' }).fixture, 'sodalita');
  const page = readFileSync(new URL('../app/dev/share/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /renderWordShare\(word.payload, options\)/u);
  assert.match(page, /SharePreviewPages layout=\{layout\} pages=\{pages\}/u);
  assert.match(page, /guide escluse dai PNG/u);
});

test('Word endpoint roundtrip provides all native-share PNG files or one all-page ZIP, plus complete Text and Link', async () => {
  const input = { payload: DEV_LONG_WORD, options: { format: 'post', theme: 'dark' } } as const;
  const request = new Request('http://localhost:3000/api/share', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
  });
  const response = await handleShareImageRequest(request);
  assert.equal(response.status, 200);
  const prepared = await prepareShareImages(response, input);
  try {
    assert.equal(prepared.files.length, 9);
    assert.equal(prepared.manifest.type, 'word');
    assert.equal(prepared.manifest.composition, undefined);
    assert.equal(prepared.manifest.text, getShareText(DEV_LONG_WORD));
    assert.equal(prepared.manifest.url, DEV_LONG_WORD.url);
    assert.equal(prepared.download.type, 'application/zip');
    assert.ok(prepared.files.every(file => file.type === 'image/png'));
    const expected = await render(DEV_LONG_WORD, 'post', 'dark');
    assert.deepEqual(await Promise.all(prepared.files.map(async file => createHash('sha256').update(new Uint8Array(await file.arrayBuffer())).digest('hex'))), expected.pages.map(page => createHash('sha256').update(page.image).digest('hex')));
    let offered: ShareData | undefined;
    assert.equal(await shareImageFiles({ canShare: data => data?.files === prepared.files, share: async data => { offered = data; } }, prepared.files, () => assert.fail('No fallback when native sharing is supported.')), 'shared');
    assert.deepEqual(offered, { files: prepared.files });
    let saved = false;
    assert.equal(await shareImageFiles({ canShare: () => false }, prepared.files, () => { saved = true; }), 'saved');
    assert.ok(saved);
  } finally { prepared.dispose(); }
  const single = await renderShareImageRequest({ payload: DEV_WORD, options: { format: 'story', theme: 'light' } });
  assert.equal(single.pages.length, 1);
});
