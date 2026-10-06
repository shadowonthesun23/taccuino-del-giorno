import { Children, cloneElement, createElement as h, type CSSProperties, type ReactNode } from 'react';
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
      fontSize: (payload.saints.length > 1 ? SAINT_TYPE.multipleName : SAINT_TYPE.name)[options.format], lineHeight: 1.4, color: palette.ink,
      whiteSpace: 'pre-wrap', wordBreak: 'break-word', paddingTop: 8, paddingBottom: 4 } }, saint.name),
    [saint.role, saint.years].some(Boolean) ? h('div', { 'data-share-box': 'saint-role', style: { ...column, width,
      fontFamily: SHARE_FONTS.editorial, fontSize: payload.saints.length > 1 ? SAINT_TYPE.multipleRole : SAINT_TYPE.role, fontStyle: 'italic', lineHeight: 1.4,
      whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: palette.muted } }, [saint.role, saint.years].filter(Boolean).join(' · ')) : null,
    h('div', { style: { width: 48, height: 2, backgroundColor: palette.accent } }),
  );
}

export function SaintShareFragment(payload: SaintSharePayload, block: Pick<SaintShareBlock, 'id' | 'saint' | 'text' | 'showHeading'>, width: number, options: ShareRenderOptions, biographySize: number = SAINT_TYPE.biography) {
  const saint = payload.saints[block.saint], palette = SHARE_PALETTES[options.theme];
  return h('div', { 'data-share-box': block.id, style: { ...column, width, gap: 12 } },
    block.showHeading ? h('div', { style: { ...column, width, gap: 8 } },
      h('div', { style: { ...column, width, fontFamily: SHARE_FONTS.display, fontSize: SAINT_TYPE.secondaryName,
        lineHeight: 1.4, color: palette.ink, whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, saint.name),
      [saint.role, saint.years].some(Boolean) ? h('div', { style: { ...column, width, fontFamily: SHARE_FONTS.editorial,
        fontSize: SAINT_TYPE.multipleRole, fontStyle: 'italic', lineHeight: 1.4, color: palette.muted,
        whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, [saint.role, saint.years].filter(Boolean).join(' · ')) : null,
    ) : null,
    block.text ? h('div', { style: { ...column, width, fontFamily: SHARE_FONTS.editorial, fontSize: biographySize,
      lineHeight: SAINT_TYPE.lineHeight, color: palette.ink, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
      ...(!block.text.trim() ? { height: biographySize * SAINT_TYPE.lineHeight } : {}) } }, block.text) : null,
  );
}

export function SaintShareCredit(credit: string, width: number, options: ShareRenderOptions) {
  return h('div', { 'data-share-box': 'saint-artwork-credit', style: { ...column, width,
    fontFamily: SHARE_FONTS.editorial, fontSize: SAINT_TYPE.credit, fontStyle: 'italic', lineHeight: 1.4,
    color: SHARE_PALETTES[options.theme].muted, whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, credit);
}

export function SaintShareFooter(payload: SaintSharePayload, width: number, options: ShareRenderOptions, seal: string, showCredit = false) {
  const brand = ShareDocumentFooter({ source: '', date: payload.date, url: payload.url }, width, options.theme, seal, options.format);
  return h('div', { 'data-share-box': 'footer', style: { ...column, width, gap: 16 } },
    cloneElement(brand, { 'data-share-box': 'saint-brand-footer' }),
    showCredit && payload.artwork?.credit ? SaintShareCredit(payload.artwork.credit, width, options) : null);
}

export function SaintShareDocument(payload: SaintSharePayload, layout: SaintShareLayout, page: SaintSharePage, seal: string) {
  const text = h('div', { style: { ...column, width: page.textWidth } }, ...page.blocks.map((block, index) => h('div', {
    key: block.id, style: { ...column, marginTop: index ? SAINT_SPACE.section : 0 },
  }, SaintShareFragment(payload, block, page.textWidth, layout, layout.biographySize))));
  const art = layout.artwork;
  const painting = page.showArtwork && art ? h('div', { 'data-share-box': 'saint-iconography', style: {
    ...column, position: 'absolute', left: layout.inset, top: art.top, width: art.width, height: art.height,
    // The painting is the first layer of the page, independently of the text flow.
  } }, h('img', { src: art.dataUrl, width: art.width, height: art.height,
    style: { width: art.width, height: art.height } })) : null;
  const document = ShareDocumentBase(layout, SaintShareHeader(payload, layout.contentWidth, layout, page.index, page.total),
    [text], SaintShareFooter(payload, layout.contentWidth, layout, seal, !!art));
  const { children } = document.props as { children?: ReactNode };
  return cloneElement(document, {}, painting, ...Children.toArray(children));
}
