import { getRenderPalette } from '../../lib/share/background.server.ts';
import { createElement as h, type CSSProperties } from 'react';
import { bibleBlockGap, BIBLE_SPACE, BIBLE_TYPE, getBibleShareReference } from '../../lib/share/bible.ts';
import { formatSharePage } from '../../lib/share/metadata.ts';
import { SHARE_FONTS, SHARE_TYPE } from '../../lib/share/tokens.ts';
import type { BibleShareBlock, BibleShareLayout, BibleSharePage, BibleSharePayload, ShareFormat, ShareTheme } from '../../lib/share/types.ts';
import { ShareDocumentBase } from './ShareDocumentBase.ts';
import { ShareDocumentFooter } from './SharePrimitives.ts';

const column: CSSProperties = { display: 'flex', flexDirection: 'column', flexShrink: 0 };

/** Book and passage form one editorial reference; the edition belongs to the footer. */
export function BibleShareHeader(payload: BibleSharePayload, width: number, theme: ShareTheme, format: ShareFormat, index = 1, total = 1) {
  const palette = getRenderPalette(theme);
  const reference = getBibleShareReference(payload.source);
  const pageNumber = formatSharePage(index, total);
  return h('div', { 'data-share-box': 'header', style: { ...column, width, gap: 24, color: palette.ink } },
    h('div', { style: { display: 'flex', width, justifyContent: 'space-between', gap: 24 } },
      h('div', { 'data-share-box': 'eyebrow', style: {
        display: 'flex', flex: 1, fontFamily: SHARE_FONTS.mono, fontSize: SHARE_TYPE.eyebrow,
        lineHeight: 1.4, letterSpacing: 1.4, textTransform: 'uppercase', color: palette.accent, wordBreak: 'break-word',
      } }, payload.label),
      pageNumber ? h('div', { 'data-share-box': 'page-number', style: {
        display: 'flex', flexShrink: 0, fontFamily: SHARE_FONTS.mono, fontSize: SHARE_TYPE.metadata,
        lineHeight: 1.4, color: palette.muted,
      } }, pageNumber) : null,
    ),
    payload.title ? h('div', { 'data-share-box': 'title', style: {
      ...column, width, fontFamily: SHARE_FONTS.editorial, fontSize: BIBLE_TYPE.title,
      fontWeight: 400, lineHeight: 1.3, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
    } }, payload.title) : null,
    h('div', { 'data-share-box': 'reference', style: {
      ...column, width, gap: BIBLE_SPACE.referenceGap, paddingTop: 4, paddingBottom: 4, color: palette.ink,
    } },
    h('div', { 'data-share-box': 'reference-book', style: {
      ...column, width, fontFamily: SHARE_FONTS.display, fontSize: BIBLE_TYPE.reference.book[format],
      fontWeight: 400, fontStyle: 'normal', lineHeight: 1.3, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
    } }, reference.book),
    reference.passage ? h('div', { 'data-share-box': 'reference-passage', style: {
      ...column, width, fontFamily: SHARE_FONTS.editorial, fontSize: BIBLE_TYPE.reference.passage[format],
      fontWeight: 400, fontStyle: 'normal', lineHeight: 1.25, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
    } }, reference.passage) : null,
    ),
    h('div', { 'data-share-box': 'reference-rule', style: { width: 40, height: 1, backgroundColor: palette.accent, marginTop: 4 } }),
  );
}

export function BibleShareParagraph(block: Pick<BibleShareBlock, 'id' | 'text'>, width: number, theme: ShareTheme) {
  return h('div', { key: block.id, 'data-share-box': block.id, style: {
    ...column, width, fontFamily: SHARE_FONTS.editorial, fontWeight: 400,
    fontStyle: 'normal', fontSize: BIBLE_TYPE.body, lineHeight: BIBLE_TYPE.bodyLineHeight,
    color: getRenderPalette(theme).ink, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
    ...(!block.text.trim() ? { height: BIBLE_TYPE.body * BIBLE_TYPE.bodyLineHeight } : {}),
  } }, block.text.replace(/\r\n|\r/gu, '\n') || '\u00A0');
}

export function BibleShareDocument(payload: BibleSharePayload, layout: BibleShareLayout, page: BibleSharePage, sealDataUrl: string) {
  const content = page.blocks.map((block, index) => h('div', { key: block.id, style: {
    ...column, marginTop: bibleBlockGap(page.blocks[index - 1], block),
  } }, BibleShareParagraph(block, layout.contentWidth, layout.theme)));
  return ShareDocumentBase(layout,
    BibleShareHeader(payload, layout.contentWidth, layout.theme, layout.format, page.index, page.total),
    content,
    ShareDocumentFooter(payload, layout.contentWidth, layout.theme, sealDataUrl, layout.format),
  );
}
