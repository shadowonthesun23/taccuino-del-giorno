import { createElement as h, type CSSProperties } from 'react';
import { formatShareDate, formatSharePage } from '../../lib/share/poem.ts';
import { SHARE_FONTS, SHARE_PALETTES, SHARE_SPACE, SHARE_TYPE } from '../../lib/share/tokens.ts';
import type { PoemShareLayout, PoemSharePage, PoemSharePayload, ShareFormat, ShareTextUnit, ShareTheme } from '../../lib/share/types.ts';

const column: CSSProperties = { display: 'flex', flexDirection: 'column', flexShrink: 0 };

export function PoemShareHeader(payload: PoemSharePayload, width: number, theme: ShareTheme, format: ShareFormat, index = 1, total = 1) {
  const palette = SHARE_PALETTES[theme];
  return h('div', { 'data-share-box': 'header', style: { ...column, width, gap: 20, color: palette.ink } },
    h('div', { style: { display: 'flex', width, justifyContent: 'space-between', gap: 24 } },
      h('div', { 'data-share-box': 'eyebrow', style: {
        display: 'flex', flex: 1, fontFamily: SHARE_FONTS.mono, fontSize: SHARE_TYPE.eyebrow,
        lineHeight: 1.4, letterSpacing: 1.4, textTransform: 'uppercase', color: palette.accent, wordBreak: 'break-word',
      } }, payload.label),
      h('div', { 'data-share-box': 'page-number', style: {
        display: 'flex', flexShrink: 0, fontFamily: SHARE_FONTS.mono, fontSize: SHARE_TYPE.metadata,
        lineHeight: 1.4, color: palette.muted,
      } }, formatSharePage(index, total)),
    ),
    h('div', { 'data-share-box': 'title', style: {
      ...column, width, paddingTop: 8, paddingBottom: 4, fontFamily: SHARE_FONTS.display,
      fontSize: SHARE_TYPE.title, fontWeight: 400, lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
    } }, payload.title || payload.label),
    h('div', { 'data-share-box': 'author', style: {
      display: 'flex', width, fontFamily: SHARE_FONTS.editorial, fontSize: SHARE_TYPE.author[format],
      fontWeight: 400, fontStyle: 'normal', color: palette.ink,
      lineHeight: 1.25, paddingTop: 6, paddingBottom: 4, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
    } }, payload.author),
    h('div', { 'data-share-box': 'author-rule', style: { width: 64, height: 3, backgroundColor: palette.accent, marginTop: 6 } }),
  );
}

export function PoemShareFooter(payload: PoemSharePayload, width: number, theme: ShareTheme, sealDataUrl: string) {
  const palette = SHARE_PALETTES[theme];
  const metadata: CSSProperties = {
    display: 'flex', fontFamily: SHARE_FONTS.mono, fontSize: SHARE_TYPE.metadata,
    lineHeight: SHARE_TYPE.metadataLineHeight, color: palette.muted, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
  };
  const leftWidth = width - SHARE_SPACE.sealSize - 32;
  return h('div', { 'data-share-box': 'footer', style: { ...column, width, gap: 22 } },
    payload.source ? h('div', { 'data-share-box': 'source', style: { ...metadata, width } }, payload.source) : null,
    h('div', { style: { width, height: 1, backgroundColor: palette.rule } }),
    h('div', { style: { display: 'flex', width, gap: 32, alignItems: 'flex-end' } },
      h('div', { style: { ...column, width: leftWidth, gap: 10 } },
        h('div', { style: {
          display: 'flex', fontFamily: SHARE_FONTS.editorial, fontSize: 35, lineHeight: 1.1,
          letterSpacing: 3, color: palette.ink,
        } }, 'DAY ATLAS'),
        h('div', { style: {
          display: 'flex', fontFamily: SHARE_FONTS.editorial, fontSize: 27,
          fontStyle: 'italic', lineHeight: 1.3, color: palette.ink,
        } }, 'Il giorno da custodire'),
        h('div', { 'data-share-box': 'date', style: { ...metadata, width: leftWidth, marginTop: 8 } }, formatShareDate(payload.date)),
        h('div', { 'data-share-box': 'url', style: { ...metadata, width: leftWidth } }, payload.url),
      ),
      h('div', { 'data-share-box': 'seal', style: {
        display: 'flex', width: SHARE_SPACE.sealSize, height: SHARE_SPACE.sealSize, flexShrink: 0,
      } }, h('img', {
        src: sealDataUrl, width: SHARE_SPACE.sealSize, height: SHARE_SPACE.sealSize,
        style: { width: SHARE_SPACE.sealSize, height: SHARE_SPACE.sealSize },
      })),
    ),
  );
}

export function PoemShareLine(unit: ShareTextUnit, width: number, theme: ShareTheme) {
  if (unit.kind !== 'verse') return null;
  const fontSize = SHARE_TYPE.body;
  const lineHeight = SHARE_TYPE.bodyLineHeight;
  return h('div', { key: unit.id, 'data-share-box': unit.id, style: {
    display: 'flex', width, flexShrink: 0, fontFamily: SHARE_FONTS.editorial, fontWeight: 400,
    fontStyle: 'normal', fontSize, lineHeight,
    color: SHARE_PALETTES[theme].ink, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
    ...(!unit.text.trim() ? { height: fontSize * lineHeight } : {}),
  } }, unit.text || '\u00A0');
}

/** Absolute positions are derived from measured layout, never from a live card. */
export function PoemShareDocument(payload: PoemSharePayload, layout: PoemShareLayout, page: PoemSharePage, sealDataUrl: string) {
  const content = page.units.filter((unit) => unit.kind === 'verse')
    .map((unit) => PoemShareLine(unit, layout.contentWidth, layout.theme));
  return h('div', { 'data-share-box': 'page', style: {
    display: 'flex', position: 'relative', width: layout.width, height: layout.height,
    // The paper texture is composed below this transparent document by Sharp.
    color: SHARE_PALETTES[layout.theme].ink,
    fontFamily: SHARE_FONTS.editorial, fontWeight: 400,
  } },
  h('div', { style: { ...column, position: 'absolute', left: layout.inset, top: layout.safeArea.top } },
    PoemShareHeader(payload, layout.contentWidth, layout.theme, layout.format, page.index, page.total)),
  h('div', { 'data-share-box': 'content', style: {
    ...column, position: 'absolute', left: layout.inset, top: layout.bodyTop, width: layout.contentWidth,
  } }, ...content),
  h('div', { style: { ...column, position: 'absolute', left: layout.inset, top: layout.footerTop } },
    PoemShareFooter(payload, layout.contentWidth, layout.theme, sealDataUrl)),
  );
}
