import { createElement as h, type CSSProperties } from 'react';
import { formatSharePage } from '../../lib/share/metadata.ts';
import { SAINT_SPACE, SAINT_TYPE } from '../../lib/share/saint.ts';
import { SHARE_FONTS, SHARE_PALETTES, SHARE_TYPE } from '../../lib/share/tokens.ts';
import type { SaintShareBlock, SaintShareLayout, SaintSharePage, SaintSharePayload, ShareRenderOptions } from '../../lib/share/types.ts';
import { ShareDocumentBase } from './ShareDocumentBase.ts';
import { ShareDocumentFooter } from './SharePrimitives.ts';

const column: CSSProperties = { display: 'flex', flexDirection: 'column', flexShrink: 0 };

export function SaintShareHeader(payload: SaintSharePayload, width: number, options: ShareRenderOptions, index = 1, total = 1) {
  const palette = SHARE_PALETTES[options.theme], saint = payload.saints[0];
  const counter = formatSharePage(index, total);
  return h('div', { 'data-share-box': 'header', style: { ...column, width, gap: 16 } },
    h('div', { style: { display: 'flex', width, justifyContent: 'space-between', gap: 24 } },
      h('div', { style: { display: 'flex', flex: 1, fontFamily: SHARE_FONTS.mono, fontSize: SHARE_TYPE.eyebrow,
        lineHeight: 1.4, letterSpacing: 1.4, color: palette.accent } }, payload.saints.length > 1 ? 'SANTI DEL GIORNO' : 'SANTO DEL GIORNO'),
      counter ? h('div', { 'data-share-box': 'saint-page-number', style: { display: 'flex', flexShrink: 0,
        fontFamily: SHARE_FONTS.mono, fontSize: SHARE_TYPE.metadata, lineHeight: 1.4, color: palette.muted } }, counter) : null),
    h('div', { 'data-share-box': 'saint-name', style: { ...column, width, fontFamily: SHARE_FONTS.display,
      fontSize: SAINT_TYPE.name[options.format], lineHeight: 1.4, color: palette.ink,
      whiteSpace: 'pre-wrap', wordBreak: 'break-word', paddingTop: 8, paddingBottom: 4 } }, saint.name),
    [saint.role, saint.years].some(Boolean) ? h('div', { 'data-share-box': 'saint-role', style: { ...column, width,
      fontFamily: SHARE_FONTS.editorial, fontSize: SAINT_TYPE.role, fontStyle: 'italic', lineHeight: 1.4,
      whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: palette.muted } }, [saint.role, saint.years].filter(Boolean).join(' · ')) : null,
    h('div', { style: { width: 48, height: 2, backgroundColor: palette.accent } }),
  );
}

export function SaintShareFragment(payload: SaintSharePayload, block: Pick<SaintShareBlock, 'id' | 'saint' | 'text' | 'showHeading'>, width: number, options: ShareRenderOptions) {
  const saint = payload.saints[block.saint], palette = SHARE_PALETTES[options.theme];
  return h('div', { 'data-share-box': block.id, style: { ...column, width, gap: 12 } },
    block.showHeading ? h('div', { style: { ...column, width, gap: 8 } },
      h('div', { style: { ...column, width, fontFamily: SHARE_FONTS.display, fontSize: SAINT_TYPE.secondaryName,
        lineHeight: 1.4, color: palette.ink, whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, saint.name),
      [saint.role, saint.years].some(Boolean) ? h('div', { style: { ...column, width, fontFamily: SHARE_FONTS.editorial,
        fontSize: SAINT_TYPE.role, fontStyle: 'italic', lineHeight: 1.4, color: palette.muted,
        whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, [saint.role, saint.years].filter(Boolean).join(' · ')) : null,
    ) : null,
    block.text ? h('div', { style: { ...column, width, fontFamily: SHARE_FONTS.editorial, fontSize: SAINT_TYPE.biography,
      lineHeight: SAINT_TYPE.lineHeight, color: palette.ink, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
      ...(!block.text.trim() ? { height: SAINT_TYPE.biography * SAINT_TYPE.lineHeight } : {}) } }, block.text) : null,
  );
}

export function SaintShareCredit(credit: string, width: number, options: ShareRenderOptions) {
  return h('div', { 'data-share-box': 'saint-artwork-credit', style: { ...column, width,
    fontFamily: SHARE_FONTS.editorial, fontSize: SAINT_TYPE.credit, fontStyle: 'italic', lineHeight: 1.4,
    color: SHARE_PALETTES[options.theme].muted, whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, credit);
}

export function SaintShareFooter(payload: SaintSharePayload, width: number, options: ShareRenderOptions, seal: string) {
  return ShareDocumentFooter({ source: '', date: payload.date, url: payload.url }, width, options.theme, seal, options.format);
}

export function SaintShareDocument(payload: SaintSharePayload, layout: SaintShareLayout, page: SaintSharePage, seal: string) {
  const text = h('div', { style: { ...column, width: page.textWidth } }, ...page.blocks.map((block, index) => h('div', {
    key: block.id, style: { ...column, marginTop: index ? (page.blocks[index - 1].saint === block.saint ? SAINT_SPACE.paragraph : SAINT_SPACE.section) : 0 },
  }, SaintShareFragment(payload, block, page.textWidth, layout))));
  const art = layout.artwork;
  const painting = page.showArtwork && art ? h('div', { 'data-share-box': 'saint-iconography', style: {
    ...column, width: art.width, gap: 12,
    // No frame, radius or shadow: the alpha field dissolves into full-bleed paper.
  } }, h('img', { src: art.dataUrl, width: art.width, height: art.height,
    style: { width: art.width, height: art.height } }),
  payload.artwork?.credit ? SaintShareCredit(payload.artwork.credit, art.width, layout) : null) : null;
  const content = painting && art?.portrait
    ? h('div', { style: { display: 'flex', width: layout.contentWidth, gap: SAINT_SPACE.columnGap, alignItems: 'flex-start' } }, text, painting)
    : h('div', { style: { ...column, width: layout.contentWidth, gap: SAINT_SPACE.imageGap } }, text, painting);
  return ShareDocumentBase(layout, SaintShareHeader(payload, layout.contentWidth, layout, page.index, page.total),
    [content], SaintShareFooter(payload, layout.contentWidth, layout, seal));
}
