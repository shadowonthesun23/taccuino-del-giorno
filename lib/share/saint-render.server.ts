import { SaintShareDocument, SaintShareFooter, SaintShareFragment, SaintShareHeader } from '../../components/share/SaintShareDocument.ts';
import { loadShareAssets, type ShareAssets } from './assets.server.ts';
import { getShareFrame, getShareSeal, measureShareDocument, measureShareNodes, renderSharePages } from './renderer.server.ts';
import { paintSaintArtwork, prepareSaintArtwork, type SaintInkArea } from './saint-image.server.ts';
import { SAINT_SPACE, SAINT_TYPE } from './saint.ts';
import { ShareLayoutError, type SaintShareBlock, type SaintShareLayout, type SaintSharePayload, type ShareRenderOptions } from './types.ts';

/** One measured editorial page. The background consumes no text capacity. */
export async function layoutSaintShare(payload: SaintSharePayload, options: ShareRenderOptions, providedAssets?: ShareAssets): Promise<SaintShareLayout> {
  if (!payload.saints.length || payload.saints.some(saint => !saint.name.trim())) throw new ShareLayoutError('È necessario il nome reale del santo.');
  const assets = providedAssets ?? await loadShareAssets();
  const canvas = getShareFrame(options);
  const prepared = await prepareSaintArtwork(payload.artwork);
  const { frame: measured } = await measureShareDocument(canvas, assets, [
    SaintShareHeader(payload, canvas.contentWidth, options),
    SaintShareFooter(payload, canvas.contentWidth, options, getShareSeal(assets, options), !!prepared),
  ], 32 * SAINT_TYPE.lineHeight);
  const frame = { ...measured, footerHeight: measured.footerHeight + 1,
    footerTop: measured.footerTop - 1, bodyCapacity: measured.bodyCapacity - 1 };

  let biographySize: number = SAINT_TYPE.biography;
  let textWidth = prepared && payload.saints.length === 1 ? Math.round(canvas.contentWidth * 0.88) : canvas.contentWidth;
  let blocks: SaintShareBlock[] = [], contentHeight = 0;
  // Recover full reading width before a modest 36→32px adjustment.
  const choices = [
    { size: SAINT_TYPE.biography, width: textWidth },
    { size: SAINT_TYPE.biography, width: canvas.contentWidth },
    { size: 34, width: canvas.contentWidth },
    { size: 32, width: canvas.contentWidth },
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
    const top = canvas.safeArea.top + 32;
    const width = canvas.contentWidth;
    const height = canvas.height - canvas.safeArea.bottom - top - 1;
    const inkAreas: SaintInkArea[] = [
      { left: 0, top: canvas.safeArea.top - top - 10, width, height: frame.headerHeight + 20 },
      { left: 0, top: frame.footerTop - top - 10, width, height: frame.footerHeight + 20 },
    ];
    let blockTop = frame.bodyTop;
    for (const block of blocks) {
      inkAreas.push({ left: 0, top: blockTop - top - 8, width: textWidth, height: block.height + 16 });
      blockTop += block.height + SAINT_SPACE.section;
    }
    const dataUrl = await paintSaintArtwork(prepared.bytes, payload.artwork!, width, height, options.theme, inkAreas);
    artwork = { dataUrl, top, width, height };
  }
  return { ...frame, biographySize, pages: [{ index: 1, total: 1, blocks, contentHeight,
    textWidth, textCapacity: frame.bodyCapacity, showArtwork: !!artwork }], ...(artwork ? { artwork } : {}) };
}

export async function renderSaintShare(payload: SaintSharePayload, options: ShareRenderOptions) {
  const assets = await loadShareAssets();
  const layout = await layoutSaintShare(payload, options, assets);
  return { layout, ...await renderSharePages(layout, (page, seal) => SaintShareDocument(payload, layout, page, seal), assets) };
}
