import {
  PoemShareDocument, PoemShareFooter, PoemShareHeader, PoemShareLine,
} from '../../components/share/PoemShareDocument.ts';
import { loadShareAssets, type ShareAssets } from './assets.server.ts';
import { paginateShareUnits } from './pagination.ts';
import { getShareTextUnits } from './poem.ts';
import { getShareFrame, getShareSeal, measureShareDocument, renderSharePages } from './renderer.server.ts';
import { SHARE_TYPE } from './tokens.ts';
import { ShareLayoutError, type PoemShareLayout, type PoemSharePayload, type ShareRenderOptions } from './types.ts';

export { assertSharePageBounds } from './renderer.server.ts';

export async function layoutPoemShare(
  payload: PoemSharePayload, options: ShareRenderOptions, providedAssets?: ShareAssets,
): Promise<PoemShareLayout> {
  const assets = providedAssets ?? await loadShareAssets();
  if (payload.type !== 'poem') throw new ShareLayoutError('Questo renderer richiede una poesia.');
  if (!payload.body.trim()) throw new ShareLayoutError('Il testo editoriale della poesia è vuoto.');
  const canvas = getShareFrame(options);
  const units = getShareTextUnits(payload.body, 'verse');
  const measured = await measureShareDocument(canvas, assets, [
    PoemShareHeader(payload, canvas.contentWidth, options.theme, options.format, 1, 2),
    PoemShareFooter(payload, canvas.contentWidth, options.theme, getShareSeal(assets, options), options.format),
    ...units.map(unit => PoemShareLine(unit, canvas.contentWidth, options.theme)),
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
  return {
    ...frame, noteHeadingHeight: 0,
    pages,
  };
}

export async function renderPoemShare(payload: PoemSharePayload, options: ShareRenderOptions) {
  const assets = await loadShareAssets();
  const layout = await layoutPoemShare(payload, options, assets);
  const rendered = await renderSharePages(layout, (page, seal) => PoemShareDocument(payload, layout, page, seal), assets);
  return { layout, ...rendered };
}
