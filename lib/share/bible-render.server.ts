import { BibleShareDocument, BibleShareHeader, BibleShareParagraph } from '../../components/share/BibleShareDocument.ts';
import { ShareDocumentFooter } from '../../components/share/SharePrimitives.ts';
import { loadShareAssets, type ShareAssets } from './assets.server.ts';
import { BIBLE_TYPE, getBibleParagraphs } from './bible.ts';
import { paginateBibleParagraphs } from './bible-pagination.ts';
import { getShareFrame, getShareSeal, measureShareDocument, measureShareNodes, renderSharePages } from './renderer.server.ts';
import { ShareLayoutError, type BibleShareLayout, type BibleSharePayload, type ShareRenderOptions } from './types.ts';

export async function layoutBibleShare(
  payload: BibleSharePayload, options: ShareRenderOptions, providedAssets?: ShareAssets,
): Promise<BibleShareLayout> {
  const assets = providedAssets ?? await loadShareAssets();
  if (payload.type !== 'bible') throw new ShareLayoutError('Questo renderer richiede un passo biblico.');
  if (!payload.body.trim()) throw new ShareLayoutError('Il testo editoriale del passo biblico è vuoto.');
  const canvas = getShareFrame(options);
  const paragraphs = getBibleParagraphs(payload.body);
  const measured = await measureShareDocument(canvas, assets, [
    BibleShareHeader(payload, canvas.contentWidth, options.theme, options.format, 1, 2),
    ShareDocumentFooter(payload, canvas.contentWidth, options.theme, getShareSeal(assets, options), options.format),
    ...paragraphs.map(paragraph => BibleShareParagraph(paragraph, canvas.contentWidth, options.theme)),
  ], BIBLE_TYPE.body * BIBLE_TYPE.bodyLineHeight);
  const { heights } = measured;
  let frame = measured.frame;
  const cache = new Map<string, number>();
  for (const paragraph of paragraphs) {
    const height = heights.get(paragraph.id);
    if (height === undefined) throw new ShareLayoutError(`Misura mancante: ${paragraph.id}.`);
    cache.set(paragraph.text, height);
  }
  const measure = async (text: string) => {
    const existing = cache.get(text);
    if (existing !== undefined) return existing;
    const measured = await measureShareNodes([
      BibleShareParagraph({ id: 'bible-measure', text }, canvas.contentWidth, options.theme),
    ], canvas.contentWidth, assets);
    const height = measured.get('bible-measure');
    if (height === undefined) throw new ShareLayoutError('Misura mancante del paragrafo biblico.');
    cache.set(text, height);
    return height;
  };
  let pages = await paginateBibleParagraphs(paragraphs, frame.bodyCapacity, measure);
  if (pages.length === 1) {
    ({ frame } = await measureShareDocument(canvas, assets, [
      BibleShareHeader(payload, canvas.contentWidth, options.theme, options.format),
      ShareDocumentFooter(payload, canvas.contentWidth, options.theme, getShareSeal(assets, options), options.format),
    ], BIBLE_TYPE.body * BIBLE_TYPE.bodyLineHeight));
    pages = await paginateBibleParagraphs(paragraphs, frame.bodyCapacity, measure);
  }
  return { ...frame, pages };
}

export async function renderBibleShare(payload: BibleSharePayload, options: ShareRenderOptions) {
  const assets = await loadShareAssets();
  const layout = await layoutBibleShare(payload, options, assets);
  const rendered = await renderSharePages(layout, (page, seal) => BibleShareDocument(payload, layout, page, seal), assets);
  return { layout, ...rendered };
}
