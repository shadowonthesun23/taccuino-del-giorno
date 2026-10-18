import { getRenderPalette } from '../../lib/share/background.server.ts';
import { createElement as h, type CSSProperties } from 'react';
import { formatSharePage } from '../../lib/share/metadata.ts';
import { SHARE_FONTS, SHARE_TYPE } from '../../lib/share/tokens.ts';
import { wordBlockGap, WORD_LABELS, WORD_SPACE, WORD_TYPE } from '../../lib/share/word.ts';
import { getShareWordTitleStyle } from '../../lib/word-title.ts';
import type { ShareRenderOptions, WordShareBlock, WordShareLayout, WordSharePage, WordSharePayload } from '../../lib/share/types.ts';
import { ShareDocumentBase } from './ShareDocumentBase.ts';
import { ShareDocumentFooter } from './SharePrimitives.ts';

const column: CSSProperties = { display: 'flex', flexDirection: 'column', flexShrink: 0 };

export function WordShareHeader(payload: WordSharePayload, width: number, options: ShareRenderOptions, index = 1, total = 1) {
  const palette = getRenderPalette(options.theme);
  const pageNumber = formatSharePage(index, total);
  return h('div', { 'data-share-box': 'header', style: { ...column, width, gap: 18 } },
    h('div', { style: { display: 'flex', width, gap: 24, justifyContent: 'space-between' } },
      h('div', { 'data-share-box': 'word-eyebrow', style: {
        display: 'flex', flex: 1, fontFamily: SHARE_FONTS.mono, fontSize: SHARE_TYPE.eyebrow,
        lineHeight: 1.4, letterSpacing: 1.4, color: palette.accent,
      } }, 'PAROLA DEL GIORNO'),
      pageNumber ? h('div', { 'data-share-box': 'word-page-number', style: {
        display: 'flex', flexShrink: 0, fontFamily: SHARE_FONTS.mono, fontSize: SHARE_TYPE.metadata,
        lineHeight: 1.4, color: palette.muted,
      } }, pageNumber) : null,
    ),
    h('div', { 'data-share-box': 'word-lemma', style: {
      ...column, width, fontFamily: SHARE_FONTS.display, ...getShareWordTitleStyle(payload.lemma, width, WORD_TYPE.lemma[options.format]),
      fontWeight: 400, lineHeight: 1.5, color: palette.ink, paddingTop: 8, paddingBottom: 4,
      whiteSpace: 'pre-wrap', wordBreak: 'break-word',
    } }, payload.lemma),
    h('div', { 'data-share-box': 'word-rule', style: { width: 64, height: 3, backgroundColor: palette.accent } }),
  );
}

/** The exact same section fragment is used for measurement and the final document. */
export function WordShareFragment(block: Pick<WordShareBlock, 'id' | 'section' | 'text' | 'showLabel'>, width: number, options: ShareRenderOptions) {
  const palette = getRenderPalette(options.theme);
  const definition = block.section === 'definition';
  const fontSize = (definition ? WORD_TYPE.definition : WORD_TYPE.secondary)[options.format];
  const lineHeight = definition ? WORD_TYPE.definitionLineHeight : WORD_TYPE.secondaryLineHeight;
  return h('div', { 'data-share-box': block.id, style: { ...column, width, gap: WORD_SPACE.labelGap } },
    block.showLabel && !definition ? h('div', { 'data-share-box': `${block.id}-label`, style: {
      display: 'flex', width, fontFamily: SHARE_FONTS.mono, fontSize: WORD_TYPE.label[options.format],
      lineHeight: 1.4, letterSpacing: 1.4, color: palette.accent,
    } }, WORD_LABELS[block.section as keyof typeof WORD_LABELS]) : null,
    h('div', { 'data-share-box': `${block.id}-text`, style: {
      ...column, width, fontFamily: SHARE_FONTS.editorial, fontSize, fontWeight: 400,
      fontStyle: block.section === 'example' ? 'italic' : 'normal', lineHeight,
      color: definition ? palette.ink : palette.muted,
      whiteSpace: 'pre-wrap', wordBreak: 'break-word',
      ...(!block.text.trim() ? { height: fontSize * lineHeight } : {}),
    } }, block.text || '\u00A0'),
  );
}

export function WordShareFooter(payload: WordSharePayload, width: number, options: ShareRenderOptions, sealDataUrl: string) {
  // The daily word schema has no source: do not invent one for the shared footer.
  return ShareDocumentFooter({ source: '', date: payload.date, url: payload.url }, width, options.theme, sealDataUrl, options.format);
}

export function WordShareDocument(payload: WordSharePayload, layout: WordShareLayout, page: WordSharePage, sealDataUrl: string) {
  const blocks = page.blocks.map((block, index) => h('div', { key: block.id, style: {
    ...column, marginTop: wordBlockGap(page.blocks[index - 1], block),
  } }, WordShareFragment(block, layout.contentWidth, layout)));
  return ShareDocumentBase(layout,
    WordShareHeader(payload, layout.contentWidth, layout, page.index, page.total), blocks,
    WordShareFooter(payload, layout.contentWidth, layout, sealDataUrl),
  );
}
