import { getRenderPalette } from '../../lib/share/background.server.ts';
import { cloneElement, createElement as h, type CSSProperties } from 'react';
import { formatSharePage } from '../../lib/share/metadata.ts';
import { ShareDocumentBase } from './ShareDocumentBase.ts';
import { ShareDocumentFooter as PoemShareFooter } from './SharePrimitives.ts';
import { ShareRevealFooter } from './ShareRevealFooter.ts';
import { SHARE_FONTS, SHARE_TYPE } from '../../lib/share/tokens.ts';
import type { PoemShareLayout, PoemSharePage, PoemSharePayload, PoemShareTypography, ShareFormat, ShareTextUnit, ShareTheme } from '../../lib/share/types.ts';

export { PoemShareFooter };

const column: CSSProperties = { display: 'flex', flexDirection: 'column', flexShrink: 0 };

export function PoemShareHeader(payload: PoemSharePayload, width: number, theme: ShareTheme, format: ShareFormat, index = 1, total = 1, continuation = false, typography?: PoemShareTypography) {
  const palette = getRenderPalette(theme);
  const pageNumber = formatSharePage(index, total);
  return h('div', { 'data-share-box': 'header', style: { ...column, width, gap: continuation ? 10 : 20, color: palette.ink } },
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
    h('div', { 'data-share-box': 'title', style: {
      ...column, width, paddingTop: continuation ? 0 : 8, paddingBottom: continuation ? 0 : 4,
      fontFamily: continuation ? SHARE_FONTS.editorial : SHARE_FONTS.display,
      fontSize: continuation ? Math.min(36, typography?.titleSize ?? 36) : typography?.titleSize ?? SHARE_TYPE.title,
      fontWeight: 400, lineHeight: continuation ? 1.3 : 1.5,
      whiteSpace: 'pre-wrap', wordBreak: typography ? 'normal' : 'break-word',
    } }, payload.title || payload.label),
    h('div', { 'data-share-box': 'author', style: {
      display: 'flex', width, fontFamily: SHARE_FONTS.editorial,
      fontSize: continuation ? Math.min(26, typography?.authorSize ?? 26) : typography?.authorSize ?? SHARE_TYPE.author[format],
      fontWeight: 400, fontStyle: 'normal', color: palette.ink,
      lineHeight: 1.25, paddingTop: continuation ? 0 : 6, paddingBottom: continuation ? 0 : 4,
      whiteSpace: 'pre-wrap', wordBreak: typography ? 'normal' : 'break-word',
    } }, payload.author),
    h('div', { 'data-share-box': 'author-rule', style: { width: 64, height: 3, backgroundColor: palette.accent, marginTop: 6 } }),
  );
}

export function PoemShareLine(unit: ShareTextUnit, width: number, theme: ShareTheme, typography?: PoemShareTypography) {
  if (unit.kind !== 'verse') return null;
  const fontSize = typography?.bodySize ?? SHARE_TYPE.body;
  const lineHeight = SHARE_TYPE.bodyLineHeight;
  return h('div', { key: unit.id, 'data-share-box': unit.id, style: {
    display: 'flex', width, flexShrink: 0, fontFamily: SHARE_FONTS.editorial, fontWeight: 400,
    fontStyle: 'normal', fontSize, lineHeight,
    color: getRenderPalette(theme).ink, whiteSpace: 'pre-wrap', wordBreak: typography ? 'normal' : 'break-word',
    ...(!unit.text.trim() ? { height: fontSize * lineHeight } : {}),
  } }, unit.text || '\u00A0');
}

/** Source and image attribution stay separate, with the approved paper-side lockup when needed. */
export function PoemIllustratedFooter(payload: PoemSharePayload, width: number, theme: ShareTheme, seal: string, format: ShareFormat, verticalFull: boolean) {
  const metadata: CSSProperties = { ...column, width, fontFamily: SHARE_FONTS.mono, fontSize: SHARE_TYPE.metadata,
    lineHeight: SHARE_TYPE.metadataLineHeight, color: getRenderPalette(theme).muted, whiteSpace: 'pre-wrap', wordBreak: 'break-word' };
  return h('div', { 'data-share-box': 'footer', style: { ...column, width, gap: 16 } },
    verticalFull && payload.source ? h('div', { 'data-share-box': 'source', style: metadata }, payload.source) : null,
    cloneElement(verticalFull ? ShareRevealFooter(payload, width, theme, seal, format) : PoemShareFooter(payload, width, theme, seal, format),
      { 'data-share-box': 'poem-brand-footer' }),
    payload.artwork?.credit ? h('div', { 'data-share-box': 'poem-artwork-credit', style: {
      ...metadata, fontFamily: SHARE_FONTS.editorial, fontStyle: 'italic',
    } }, payload.artwork.credit) : null);
}

/** Absolute positions are derived from measured layout, never from a live card. */
export function PoemShareDocument(payload: PoemSharePayload, layout: PoemShareLayout, page: PoemSharePage, sealDataUrl: string) {
  const illustrated = layout.firstPage;
  const continuation = page.index > 1;
  const frame = continuation ? layout.continuationFrame ?? layout : illustrated?.frame ?? layout;
  const textWidth = illustrated?.textWidth ?? layout.contentWidth;
  const content = page.units.filter((unit) => unit.kind === 'verse')
    .map((unit) => PoemShareLine(unit, textWidth, layout.theme, illustrated?.typography));
  return ShareDocumentBase({ ...frame, contentWidth: textWidth },
    PoemShareHeader(payload, textWidth, layout.theme, layout.format, page.index, page.total, continuation, illustrated?.typography),
    content,
    illustrated ? PoemIllustratedFooter(payload, illustrated.verticalFull ? textWidth : layout.contentWidth,
      layout.theme, sealDataUrl, layout.format, illustrated.verticalFull)
      : PoemShareFooter(payload, layout.contentWidth, layout.theme, sealDataUrl, layout.format),
  );
}
