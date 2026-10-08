import { createElement as h } from 'react';
import satori from 'satori';
import { PoemShareHeader, PoemShareLine, PoemIllustratedFooter } from '../../components/share/PoemShareDocument.ts';
import type { ShareAssets } from './assets.server.ts';
import { paintShareArtwork } from './artwork.server.ts';
import { paperTearBoundary, type PaperRevealVeil } from './paper-reveal.server.ts';
import { getShareFrame, getShareSeal, measureShareDocument } from './renderer.server.ts';
import { paginateShareUnits } from './pagination.ts';
import { resolveShareReveal, type ShareTearVariant } from './reveal.ts';
import { SHARE_FONTS, SHARE_SPACE, SHARE_TYPE } from './tokens.ts';
import { ShareLayoutError, type PoemShareLayout, type PoemSharePayload, type ShareMeasuredUnit } from './types.ts';

const POEM_READING_RATIOS: Record<ShareTearVariant, number> = {
  'soft-curve': 0.63, 'deep-curve': 0.60, 'narrow-reveal': 0.68, 'wide-reveal': 0.56, 'vertical-full': 0.60,
};

/** Leave real space for the portrait. Whole words, rather than whole verses,
 * set the minimum width; every original verse remains an indivisible pagination unit. */
async function poemReadingGeometry(payload: PoemSharePayload, base: PoemShareLayout, assets: ShareAssets, style: 'classic' | 'material', variant: ShareTearVariant) {
  const longest = { body: 0, title: 0, author: 0 };
  const words = [...new Set(base.pages.flatMap(page => page.units).flatMap(unit => unit.text.split(/\s+/u)).filter(Boolean))];
  const groups = [
    { kind: 'body', words, font: SHARE_FONTS.editorial, size: SHARE_TYPE.body },
    { kind: 'title', words: (payload.title || payload.label).split(/\s+/u), font: SHARE_FONTS.display, size: SHARE_TYPE.title },
    { kind: 'author', words: payload.author.split(/\s+/u), font: SHARE_FONTS.editorial, size: SHARE_TYPE.author[base.format] },
  ] as const;
  await satori(h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', width: 32000 } },
    ...groups.flatMap(group => group.words.map(word => h('div', {
      'data-poem-word-width': group.kind, style: { display: 'flex', flexShrink: 0, whiteSpace: 'pre',
        fontFamily: group.font, fontSize: group.size },
    }, word)))), { width: 32000, fonts: assets.fonts, embedFont: false,
    onNodeDetected: node => {
      const kind = node.props['data-poem-word-width'] as keyof typeof longest | undefined;
      if (kind) longest[kind] = Math.max(longest[kind], node.width);
    },
  });
  const textWidth = Math.min(Math.round(base.contentWidth * 0.78), Math.max(
    Math.round(base.contentWidth * (style === 'classic' ? 0.66 : POEM_READING_RATIOS[variant])), Math.ceil(longest.body + 12)));
  const fitWord = (size: number, wordWidth: number) => Math.max(1, Math.min(size, Math.floor(size * (textWidth - 12) / Math.max(1, wordWidth))));
  return { textWidth, typography: {
    titleSize: fitWord(SHARE_TYPE.title, longest.title), authorSize: fitWord(SHARE_TYPE.author[base.format], longest.author),
    bodySize: fitWord(SHARE_TYPE.body, longest.body),
  } };
}

/** Same stanza preference as Base, stopping after the complete opening page.
 * No verse is split between pages. */
function firstPageUnits(units: ShareMeasuredUnit[], capacity: number) {
  const groups: ShareMeasuredUnit[][] = [];
  for (const unit of units) {
    const last = groups.at(-1);
    if (last?.at(-1)?.stanza === unit.stanza) last.push(unit); else groups.push([unit]);
  }
  const selected: ShareMeasuredUnit[] = [];
  let height = 0;
  for (const group of groups) {
    const groupHeight = group.reduce((sum, unit) => sum + unit.height, 0);
    if (selected.length && height + groupHeight > capacity && groupHeight <= capacity) break;
    for (const unit of group) {
      if (height + unit.height > capacity) {
        if (!selected.length) throw new ShareLayoutError('Il primo verso supera lo spazio disponibile. Nessun testo è stato troncato.');
        return selected;
      }
      selected.push(unit); height += unit.height;
    }
  }
  return selected;
}

/** Frame the portrait in the actual opening, with the same window on every page. */
export function getPoemArtworkVeil(payload: PoemSharePayload, layout: PoemShareLayout, textWidth: number,
  footerTop: number, style: 'classic' | 'material'): PaperRevealVeil {
  const veil: PaperRevealVeil = {
    readingRight: layout.inset + textWidth + 24, footerTop, top: layout.safeArea.top,
    profileWidth: layout.contentWidth * 0.6, date: payload.date, reveal: payload.shareReveal,
  };
  // The lower sweep closes near the footer; the canvas width would close it
  // halfway down the page and mask much of a square portrait.
  veil.returnWidth = layout.width - veil.readingRight;
  const verticalFull = style === 'material' && resolveShareReveal(payload.date, payload.shareReveal).variant === 'vertical-full';
  const photoHeight = verticalFull ? layout.height : Math.ceil(footerTop);
  let photoLeft = veil.readingRight;
  if (style === 'material') {
    photoLeft = layout.width;
    for (let y = 0; y < photoHeight; y++) photoLeft = Math.min(photoLeft, paperTearBoundary(y + 0.5, layout.width, layout.height, veil));
  }
  const left = Math.floor(photoLeft);
  veil.imageArea = { left, top: 0, width: layout.width - left, height: photoHeight };
  return veil;
}

export async function layoutPoemReveal(payload: PoemSharePayload, base: PoemShareLayout, assets: ShareAssets,
  bytes: Buffer, style: 'classic' | 'material'): Promise<PoemShareLayout> {
  const canvas = getShareFrame({ format: base.format, theme: base.theme,
    ...(base.imageFormat ? { imageFormat: base.imageFormat } : {}) });
  const variant = resolveShareReveal(payload.date, payload.shareReveal).variant;
  const { textWidth, typography } = await poemReadingGeometry(payload, base, assets, style, variant);
  const verticalFull = style === 'material' && variant === 'vertical-full';
  const baseUnits = base.pages.flatMap(page => page.units);
  const measure = (total: number) => measureShareDocument(canvas, assets, [
    PoemShareHeader(payload, textWidth, base.theme, base.format, 1, total, false, typography),
    PoemIllustratedFooter(payload, verticalFull ? textWidth : base.contentWidth, base.theme, getShareSeal(assets, base), base.format, verticalFull),
    ...baseUnits.map(unit => PoemShareLine(unit, textWidth, base.theme, typography)),
  ], typography.bodySize * SHARE_TYPE.bodyLineHeight);
  let { frame, heights } = await measure(2);
  const measured = () => baseUnits.map(unit => ({ ...unit, height: heights.get(unit.id)! }));
  let first = firstPageUnits(measured(), frame.bodyCapacity);
  if (first.length === baseUnits.length) {
    ({ frame, heights } = await measure(1));
    first = firstPageUnits(measured(), frame.bodyCapacity);
  }
  const continuationMeasurement = first.length < baseUnits.length
    ? (await measureShareDocument(canvas, assets, [
      PoemShareHeader(payload, textWidth, base.theme, base.format, 2, 2, true, typography),
      PoemIllustratedFooter(payload, verticalFull ? textWidth : base.contentWidth, base.theme, getShareSeal(assets, base), base.format, verticalFull),
    ], typography.bodySize * SHARE_TYPE.bodyLineHeight)).frame : undefined;
  // Identical footer nodes can round differently in the measurement flow after
  // a shorter header. Anchor the template footer to the opening page exactly.
  const continuationFrame = continuationMeasurement ? { ...continuationMeasurement,
    footerTop: frame.footerTop, footerHeight: frame.footerHeight,
    bodyCapacity: frame.footerTop - SHARE_SPACE.footerGap - continuationMeasurement.bodyTop,
  } : undefined;
  const continuation = continuationFrame ? paginateShareUnits(measured().slice(first.length), continuationFrame.bodyCapacity, 0) : [];
  const pages = [{ index: 1, total: 0, units: first, contentHeight: first.reduce((sum, unit) => sum + unit.height, 0) }, ...continuation];
  pages.forEach((page, index) => { page.index = index + 1; page.total = pages.length; });
  const veil = getPoemArtworkVeil(payload, base, textWidth, frame.footerTop, style);
  const dataUrl = await paintShareArtwork(bytes, payload.artwork!, base.width, base.height, base.theme, veil, style);
  return { ...base, pages, ...(continuationFrame ? { continuationFrame } : {}), firstPage: { frame, textWidth, typography, verticalFull,
    artwork: { dataUrl, width: base.width, height: base.height } } };
}
