import { getRenderPalette } from '../../lib/share/background.server.ts';
import { cloneElement, createElement as h, type CSSProperties } from 'react';
import { formatSharePage } from '../../lib/share/metadata.ts';
import { SAINT_STANDARD_TYPOGRAPHY, SAINT_TYPE } from '../../lib/share/saint.ts';
import { SHARE_FONTS, SHARE_TYPE } from '../../lib/share/tokens.ts';
import type { SaintShareBlock, SaintShareLayout, SaintSharePage, SaintSharePayload, SaintShareTitle, SaintShareTypography, ShareRenderOptions } from '../../lib/share/types.ts';
import { ShareDocumentBase } from './ShareDocumentBase.ts';
import { ShareDocumentFooter } from './SharePrimitives.ts';
import { ShareRevealFooter } from './ShareRevealFooter.ts';

const column: CSSProperties = { display: 'flex', flexDirection: 'column', flexShrink: 0 };

export function SaintShareName(payload: SaintSharePayload, width: number, options: ShareRenderOptions, title?: Pick<SaintShareTitle, 'width' | 'size' | 'lineHeight' | 'letterSpacing' | 'overArtwork' | 'text'>) {
  const palette = getRenderPalette(options.theme);
  const lines = title?.text?.split('\n');
  return h('div', { 'data-share-box': 'saint-name', style: { ...column, width: title?.width ?? width,
    fontFamily: SHARE_FONTS.display,
    fontSize: title?.size ?? (payload.saints.length > 1 ? SAINT_TYPE.multipleName : SAINT_TYPE.name)[options.format],
    lineHeight: title?.lineHeight ?? 1.4, letterSpacing: title?.letterSpacing ?? 0, color: palette.ink,
    ...(title?.overArtwork ? { textShadow: `0 0 6px ${palette.paper}` } : {}),
    whiteSpace: 'pre-wrap', wordBreak: 'break-word', paddingTop: 8, paddingBottom: 4 } },
    lines && lines.length > 1 ? lines.map((line, index) => h('div', { key: index, style: {
      display: 'flex', flexShrink: 0, width: '100%', whiteSpace: 'nowrap', wordBreak: 'normal',
    } }, line)) : title?.text ?? payload.saints[0].name);
}

export function SaintShareHeader(payload: SaintSharePayload, width: number, options: ShareRenderOptions, index = 1, total = 1, typography: SaintShareTypography = SAINT_STANDARD_TYPOGRAPHY, title?: SaintShareTitle) {
  const palette = getRenderPalette(options.theme), saint = payload.saints[0];
  const counter = formatSharePage(index, total);
  return h('div', { 'data-share-box': 'header', style: { ...column, width, gap: typography.headerInnerGap } },
    h('div', { style: { display: 'flex', width, justifyContent: 'space-between', gap: 24 } },
      h('div', { 'data-share-box': 'saint-eyebrow', style: { display: 'flex', flex: 1, fontFamily: SHARE_FONTS.mono, fontSize: SHARE_TYPE.eyebrow,
        lineHeight: 1.4, letterSpacing: 1.4, color: palette.accent } }, payload.saints.length > 1 ? 'SANTI DEL GIORNO' : 'SANTO DEL GIORNO'),
      counter ? h('div', { 'data-share-box': 'saint-page-number', style: { display: 'flex', flexShrink: 0,
        fontFamily: SHARE_FONTS.mono, fontSize: SHARE_TYPE.metadata, lineHeight: 1.4, color: palette.muted } }, counter) : null),
    SaintShareName(payload, width, options, title),
    [saint.role, saint.years].some(Boolean) ? h('div', { 'data-share-box': 'saint-role', style: { ...column, width,
      fontFamily: SHARE_FONTS.editorial, fontSize: payload.saints.length > 1 ? typography.secondaryRoleSize : typography.roleSize, fontStyle: 'italic', lineHeight: 1.4,
      whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: palette.muted } }, [saint.role, saint.years].filter(Boolean).join(' · ')) : null,
    h('div', { style: { width: 48, height: 2, backgroundColor: palette.accent } }),
  );
}

export function SaintShareFragment(payload: SaintSharePayload, block: Pick<SaintShareBlock, 'id' | 'saint' | 'text' | 'showHeading'>, width: number, options: ShareRenderOptions, biographySize: number = SAINT_TYPE.biography, typography: SaintShareTypography = SAINT_STANDARD_TYPOGRAPHY) {
  const saint = payload.saints[block.saint], palette = getRenderPalette(options.theme);
  return h('div', { 'data-share-box': block.id, style: { ...column, width, gap: typography.fragmentGap } },
    block.showHeading ? h('div', { style: { ...column, width, gap: 8 } },
      h('div', { style: { ...column, width, fontFamily: SHARE_FONTS.display, fontSize: SAINT_TYPE.secondaryName,
        lineHeight: 1.4, color: palette.ink, whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, saint.name),
      [saint.role, saint.years].some(Boolean) ? h('div', { style: { ...column, width, fontFamily: SHARE_FONTS.editorial,
        fontSize: typography.secondaryRoleSize, fontStyle: 'italic', lineHeight: 1.4, color: palette.muted,
        whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, [saint.role, saint.years].filter(Boolean).join(' · ')) : null,
    ) : null,
    block.text ? h('div', { 'data-share-box': `${block.id}-biography`, style: { ...column, width, fontFamily: SHARE_FONTS.editorial, fontSize: biographySize,
      lineHeight: typography.biographyLineHeight, color: palette.ink, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
      ...(!block.text.trim() ? { height: biographySize * typography.biographyLineHeight } : {}) } }, block.text) : null,
  );
}

export function SaintShareCredit(credit: string, width: number, options: ShareRenderOptions) {
  return h('div', { 'data-share-box': 'saint-artwork-credit', style: { ...column, width,
    fontFamily: SHARE_FONTS.editorial, fontSize: SAINT_TYPE.credit, fontStyle: 'italic', lineHeight: 1.4,
    color: getRenderPalette(options.theme).muted, whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, credit);
}

export function SaintShareFooter(payload: SaintSharePayload, width: number, options: ShareRenderOptions, seal: string, showCredit = false, typography: SaintShareTypography = SAINT_STANDARD_TYPOGRAPHY, verticalFull = false) {
  const brand = verticalFull ? ShareRevealFooter(payload, width, options.theme, seal, options.format)
    : ShareDocumentFooter({ source: '', date: payload.date, url: payload.url }, width, options.theme, seal, options.format);
  return h('div', { 'data-share-box': 'footer', style: { ...column, width, gap: typography.creditGap } },
    cloneElement(brand, { 'data-share-box': 'saint-brand-footer' }),
    showCredit && payload.artwork?.credit ? SaintShareCredit(payload.artwork.credit, width, options) : null);
}

export function SaintShareDocument(payload: SaintSharePayload, layout: SaintShareLayout, page: SaintSharePage, seal: string) {
  const text = h('div', { style: { ...column, width: page.textWidth } }, ...page.blocks.map((block, index) => h('div', {
    key: block.id, style: { ...column, marginTop: index ? layout.typography.sectionGap : 0 },
  }, SaintShareFragment(payload, block, page.textWidth, layout, layout.biographySize, layout.typography))));
  const art = layout.artwork;
  const verticalFull = !!art && layout.reveal?.variant === 'vertical-full';
  // Full-bleed painting + textured paper are composed by Sharp below this transparent document.
  return ShareDocumentBase(layout, SaintShareHeader(payload, page.textWidth, layout, page.index, page.total, layout.typography, layout.title),
    [text], SaintShareFooter(payload, verticalFull ? page.textWidth : layout.contentWidth, layout, seal, !!art, layout.typography, verticalFull));
}
