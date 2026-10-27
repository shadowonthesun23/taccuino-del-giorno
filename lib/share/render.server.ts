import {
  PoemShareDocument, PoemShareFooter, PoemShareHeader, PoemShareLine,
} from '../../components/share/PoemShareDocument.ts';
import { loadShareAssets, type ShareAssets } from './assets.server.ts';
import { paginateShareUnits } from './pagination.ts';
import { getShareTextUnits } from './poem.ts';
import { getShareFrame, getShareSeal, measureShareDocument, renderSharePages } from './renderer.server.ts';
import { SHARE_TYPE } from './tokens.ts';
import { ShareLayoutError, type PoemShareLayout, type PoemSharePage, type PoemSharePayload, type PoemShareRenderOptions } from './types.ts';
import { prepareShareArtwork } from './artwork.server.ts';
import { getDefaultShareCardStyle, resolveShareCardStyle } from './card-style.ts';
import { layoutPoemReveal } from './poem-reveal.server.ts';

function splitPersonalTextUnits(units: ReturnType<typeof getShareTextUnits>, width: number, fontSize: number) {
  const maxCharacters = Math.max(14, Math.floor(width / (fontSize * 0.52)));
  return units.flatMap(unit => {
    if (!unit.text.trim()) return [unit];
    const lines: string[] = [];
    let line = '';
    for (const word of unit.text.trim().split(/\s+/u)) {
      const pieces = word.length > maxCharacters
        ? Array.from({ length: Math.ceil(word.length / maxCharacters) }, (_, index) => word.slice(index * maxCharacters, (index + 1) * maxCharacters))
        : [word];
      for (const piece of pieces) {
        if (line && line.length + piece.length + 1 > maxCharacters) {
          lines.push(line);
          line = piece;
        } else line = line ? `${line} ${piece}` : piece;
      }
    }
    if (line) lines.push(line);
    return lines.map((text, index) => ({ ...unit, id: `${unit.id}-part-${index + 1}`, text, raw: text }));
  });
}

export { assertSharePageBounds } from './renderer.server.ts';

export async function layoutPoemShare(
  payload: PoemSharePayload, options: PoemShareRenderOptions, providedAssets?: ShareAssets,
): Promise<PoemShareLayout> {
  const assets = providedAssets ?? await loadShareAssets();
  if (payload.type !== 'poem') throw new ShareLayoutError('Questo renderer richiede una poesia.');
  if (!payload.body.trim()) throw new ShareLayoutError('Il testo editoriale della poesia è vuoto.');
  const canvas = getShareFrame({ format: options.format, theme: options.theme,
    ...(options.imageFormat ? { imageFormat: options.imageFormat } : {}) });
  const sourceUnits = getShareTextUnits(payload.body, 'verse');
  const personalTypography = options.bodyFontSize ? { bodySize: options.bodyFontSize } : undefined;
  const bodyUnits = payload.personal && options.bodyFontSize
    ? splitPersonalTextUnits(sourceUnits, canvas.contentWidth, options.bodyFontSize)
    : sourceUnits;
  const units = payload.personalSignature ? [...bodyUnits, {
    id: 'personal-signature', kind: 'signature' as const,
    stanza: (bodyUnits.at(-1)?.stanza ?? 0) + 1,
    text: payload.personalSignature.type === 'text' ? payload.personalSignature.text : '',
    raw: '',
    ...(payload.personalSignature.type === 'image' ? { imageDataUrl: payload.personalSignature.imageDataUrl } : {}),
  }] : bodyUnits;
  const measured = await measureShareDocument(canvas, assets, [
    PoemShareHeader(payload, canvas.contentWidth, options.theme, options.format, 1, 2),
    PoemShareFooter(payload, canvas.contentWidth, options.theme, getShareSeal(assets, options), options.format),
    ...units.map(unit => PoemShareLine(unit, canvas.contentWidth, options.theme, personalTypography)),
  ], SHARE_TYPE.body * SHARE_TYPE.bodyLineHeight);
  const { heights } = measured;
  let frame = measured.frame;
  const measuredUnits = units.map(unit => {
    const height = heights.get(unit.id);
    if (height === undefined) throw new ShareLayoutError(`Misura mancante: ${unit.id}.`);
    return { ...unit, height };
  });
  let pages = paginateShareUnits(measuredUnits, frame.bodyCapacity, 0);
  if (pages.length === 1) {
    // Preserve the approved multipage split. A single page is remeasured with
    // the full heading width, so no counter space remains in its final layout.
    ({ frame } = await measureShareDocument(canvas, assets, [
      PoemShareHeader(payload, canvas.contentWidth, options.theme, options.format),
      PoemShareFooter(payload, canvas.contentWidth, options.theme, getShareSeal(assets, options), options.format),
    ], SHARE_TYPE.body * SHARE_TYPE.bodyLineHeight));
    pages = paginateShareUnits(measuredUnits, frame.bodyCapacity, 0);
  }
  const base: PoemShareLayout = {
    ...frame, noteHeadingHeight: 0,
    pages,
    ...(options.bodyFontSize ? { bodyFontSize: options.bodyFontSize } : {}),
  };
  const style = options.cardStyle === undefined
    ? payload.shareStyles ? getDefaultShareCardStyle(payload) : payload.shareReveal ? 'material' : 'base'
    : resolveShareCardStyle(payload, options.cardStyle);
  if (style === 'base') return layoutPoemContinuation(payload, base, assets);
  const prepared = await prepareShareArtwork(payload.artwork, 'Share Poesia');
  return prepared ? layoutPoemReveal(payload, base, assets, prepared.bytes, style) : layoutPoemContinuation(payload, base, assets);
}

/** Keep the complete opening page; measure subsequent Base pages with a compact heading. */
async function layoutPoemContinuation(payload: PoemSharePayload, base: PoemShareLayout, assets: ShareAssets): Promise<PoemShareLayout> {
  if (base.pages.length < 2) return base;
  const { frame: continuationFrame } = await measureShareDocument(getShareFrame(base), assets, [
    PoemShareHeader(payload, base.contentWidth, base.theme, base.format, 2, 2, true),
    PoemShareFooter(payload, base.contentWidth, base.theme, getShareSeal(assets, base), base.format),
  ], SHARE_TYPE.body * SHARE_TYPE.bodyLineHeight);
  const pages = [base.pages[0], ...paginateShareUnits(base.pages.slice(1).flatMap(page => page.units), continuationFrame.bodyCapacity, 0)];
  pages.forEach((page, index) => { page.index = index + 1; page.total = pages.length; });
  return { ...base, pages, continuationFrame };
}

/** Reuse one selected background across the carousel, preserving each page's measured typography. */
export async function renderPoemPages(payload: PoemSharePayload, layout: PoemShareLayout, assets: ShareAssets) {
  const pages: Awaited<ReturnType<typeof renderSharePages<PoemSharePage>>>['pages'] = [];
  const background = layout.firstPage ? Buffer.from(layout.firstPage.artwork.dataUrl.split(',')[1], 'base64') : undefined;
  for (const page of layout.pages) {
    const frame = page.index === 1 ? layout.firstPage?.frame : layout.continuationFrame;
    const pageLayout = { ...layout, ...(frame ?? {}), pages: [page] };
    const rendered = await renderSharePages(pageLayout, (current, seal) => PoemShareDocument(payload, pageLayout, current, seal), assets,
      background);
    pages.push(...rendered.pages);
  }
  return { pages, monoDescription: assets.monoDescription };
}

export async function renderPoemShare(payload: PoemSharePayload, options: PoemShareRenderOptions) {
  const assets = await loadShareAssets();
  const layout = await layoutPoemShare(payload, options, assets);
  const rendered = await renderPoemPages(payload, layout, assets);
  return { layout, ...rendered };
}
