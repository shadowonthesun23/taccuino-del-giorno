import { SaintShareDocument, SaintShareFooter, SaintShareFragment, SaintShareHeader } from '../../components/share/SaintShareDocument.ts';
import { loadShareAssets, type ShareAssets } from './assets.server.ts';
import { getShareFrame, getShareSeal, measureShareDocument, measureShareNodes, renderSharePages } from './renderer.server.ts';
import { paintSaintArtwork, prepareSaintArtwork } from './saint-image.server.ts';
import { SAINT_SPACE, SAINT_TYPE } from './saint.ts';
import { ShareLayoutError, type SaintShareBlock, type SaintShareLayout, type SaintSharePayload, type ShareRenderOptions } from './types.ts';

/** One measured editorial page. The background consumes no text capacity. */
export async function layoutSaintShare(payload: SaintSharePayload, options: ShareRenderOptions, providedAssets?: ShareAssets): Promise<SaintShareLayout> {
  if (!payload.saints.length || payload.saints.some(saint => !saint.name.trim())) throw new ShareLayoutError('È necessario il nome reale del santo.');
  const assets = providedAssets ?? await loadShareAssets();
  const canvas = getShareFrame(options);
  const prepared = await prepareSaintArtwork(payload.artwork);
  const illustratedSingle = !!prepared && payload.saints.length === 1;
  const readingWidth = illustratedSingle ? Math.round(canvas.contentWidth * 0.6) : canvas.contentWidth;
  const { frame: measured } = await measureShareDocument(canvas, assets, [
    SaintShareHeader(payload, readingWidth, options),
    SaintShareFooter(payload, canvas.contentWidth, options, getShareSeal(assets, options), !!prepared),
  ], 32 * SAINT_TYPE.lineHeight);
  const frame = { ...measured, footerHeight: measured.footerHeight + 1,
    footerTop: measured.footerTop - 1, bodyCapacity: measured.bodyCapacity - 1 };

  let biographySize: number = SAINT_TYPE.biography;
  let textWidth = readingWidth;
  let blocks: SaintShareBlock[] = [], contentHeight = 0;
  // Keep the illustrated reading column controlled even when fitting a longer biography.
  const choices = [
    { size: SAINT_TYPE.biography, width: textWidth },
    { size: 34, width: textWidth },
    { size: 32, width: textWidth },
  ];
  for (const choice of choices) {
    biographySize = choice.size; textWidth = choice.width;
    const fragments = payload.saints.map((saint, index) => ({
      id: `saint-${index}`, saint: index, text: saint.biography, raw: saint.biography, showHeading: index > 0,
    }));
    const heights = await measureShareNodes(fragments.map(block =>
      SaintShareFragment(payload, block, textWidth, options, biographySize)), textWidth, assets);
    blocks = fragments.map(block => {
      const height = heights.get(block.id);
      if (height === undefined) throw new ShareLayoutError('Misura della biografia mancante.');
      return { ...block, height };
    });
    contentHeight = blocks.reduce((sum, block, index) => sum + block.height + (index ? SAINT_SPACE.section : 0), 0);
    if (contentHeight <= frame.bodyCapacity) break;
  }
  if (contentHeight > frame.bodyCapacity) {
    throw new ShareLayoutError('Il contenuto completo non entra in una sola card alla dimensione leggibile prevista. Testo e Link restano disponibili; nessun contenuto è stato troncato.');
  }

  let artwork: SaintShareLayout['artwork'];
  if (prepared) {
    const { width, height } = canvas;
    const dataUrl = await paintSaintArtwork(prepared.bytes, payload.artwork!, width, height, options.theme,
      { readingRight: canvas.inset + textWidth + 16, footerTop: frame.footerTop });
    artwork = { dataUrl, top: 0, width, height };
  }
  return { ...frame, biographySize, pages: [{ index: 1, total: 1, blocks, contentHeight,
    textWidth, textCapacity: frame.bodyCapacity, showArtwork: !!artwork }], ...(artwork ? { artwork } : {}) };
}

export async function renderSaintShare(payload: SaintSharePayload, options: ShareRenderOptions) {
  const assets = await loadShareAssets();
  const layout = await layoutSaintShare(payload, options, assets);
  return { layout, ...await renderSharePages(layout, (page, seal) => SaintShareDocument(payload, layout, page, seal), assets,
    layout.artwork ? Buffer.from(layout.artwork.dataUrl.split(',')[1], 'base64') : undefined) };
}
