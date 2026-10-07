import { createElement as h } from 'react';
import satori from 'satori';
import { PoemShareHeader, PoemShareLine, PoemIllustratedFooter } from '../../components/share/PoemShareDocument.ts';
import type { ShareAssets } from './assets.server.ts';
import { paintShareArtwork } from './artwork.server.ts';
import { getShareFrame, getShareSeal, measureShareDocument } from './renderer.server.ts';
import { paginateShareUnits } from './pagination.ts';
import { resolveShareReveal } from './reveal.ts';
import { SHARE_FONTS, SHARE_SPACE, SHARE_TYPE } from './tokens.ts';
import { ShareLayoutError, type PoemShareLayout, type PoemSharePayload, type ShareMeasuredUnit } from './types.ts';

/** Choose width from actual verses, never from the Saint's fixed reading column.
 * Keep 70–82% of the Base width with the same font; ordinary wrapping retains every original newline. */
async function poemReadingWidth(base: PoemShareLayout, assets: ShareAssets) {
  let longest = 0;
  await satori(h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', width: 32000 } },
    ...base.pages[0].units.filter(unit => unit.text.trim()).map(unit => h('div', {
      'data-poem-verse-width': unit.id, style: { display: 'flex', flexShrink: 0, whiteSpace: 'pre',
        fontFamily: SHARE_FONTS.editorial, fontSize: SHARE_TYPE.body },
    }, unit.text))), { width: 32000, fonts: assets.fonts, embedFont: false,
    onNodeDetected: node => { if (node.props['data-poem-verse-width']) longest = Math.max(longest, node.width); },
  });
  return Math.min(Math.round(base.contentWidth * 0.82), Math.max(Math.round(base.contentWidth * 0.70), Math.ceil(longest + 8)));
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

export async function layoutPoemReveal(payload: PoemSharePayload, base: PoemShareLayout, assets: ShareAssets,
  bytes: Buffer, style: 'classic' | 'material'): Promise<PoemShareLayout> {
  const canvas = getShareFrame({ format: base.format, theme: base.theme });
  const textWidth = await poemReadingWidth(base, assets);
  const verticalFull = style === 'material' && resolveShareReveal(payload.date, payload.shareReveal).variant === 'vertical-full';
  const baseUnits = base.pages.flatMap(page => page.units);
  const measure = (total: number) => measureShareDocument(canvas, assets, [
    PoemShareHeader(payload, textWidth, base.theme, base.format, 1, total),
    PoemIllustratedFooter(payload, verticalFull ? textWidth : base.contentWidth, base.theme, getShareSeal(assets, base), base.format, verticalFull),
    ...baseUnits.map(unit => PoemShareLine(unit, textWidth, base.theme)),
  ], SHARE_TYPE.body * SHARE_TYPE.bodyLineHeight);
  let { frame, heights } = await measure(2);
  const measured = () => baseUnits.map(unit => ({ ...unit, height: heights.get(unit.id)! }));
  let first = firstPageUnits(measured(), frame.bodyCapacity);
  if (first.length === baseUnits.length) {
    ({ frame, heights } = await measure(1));
    first = firstPageUnits(measured(), frame.bodyCapacity);
  }
  const continuationMeasurement = first.length < baseUnits.length
    ? (await measureShareDocument(canvas, assets, [
      PoemShareHeader(payload, textWidth, base.theme, base.format, 2, 2, true),
      PoemIllustratedFooter(payload, verticalFull ? textWidth : base.contentWidth, base.theme, getShareSeal(assets, base), base.format, verticalFull),
    ], SHARE_TYPE.body * SHARE_TYPE.bodyLineHeight)).frame : undefined;
  // Identical footer nodes can round differently in the measurement flow after
  // a shorter header. Anchor the template footer to the opening page exactly.
  const continuationFrame = continuationMeasurement ? { ...continuationMeasurement,
    footerTop: frame.footerTop, footerHeight: frame.footerHeight,
    bodyCapacity: frame.footerTop - SHARE_SPACE.footerGap - continuationMeasurement.bodyTop,
  } : undefined;
  const continuation = continuationFrame ? paginateShareUnits(measured().slice(first.length), continuationFrame.bodyCapacity, 0) : [];
  const pages = [{ index: 1, total: 0, units: first, contentHeight: first.reduce((sum, unit) => sum + unit.height, 0) }, ...continuation];
  pages.forEach((page, index) => { page.index = index + 1; page.total = pages.length; });
  const dataUrl = await paintShareArtwork(bytes, payload.artwork!, base.width, base.height, base.theme, {
    readingRight: base.inset + textWidth + 24, footerTop: frame.footerTop, top: base.safeArea.top,
    profileWidth: base.contentWidth * 0.6,
    date: payload.date, reveal: payload.shareReveal,
  }, style);
  return { ...base, pages, ...(continuationFrame ? { continuationFrame } : {}), firstPage: { frame, textWidth, verticalFull,
    artwork: { dataUrl, width: base.width, height: base.height } } };
}
