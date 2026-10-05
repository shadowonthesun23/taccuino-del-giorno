import { WordShareDocument, WordShareFooter, WordShareFragment, WordShareHeader } from '../../components/share/WordShareDocument.ts';
import { loadShareAssets, type ShareAssets } from './assets.server.ts';
import { getShareFrame, getShareSeal, measureShareDocument, measureShareNodes, renderSharePages } from './renderer.server.ts';
import { getWordShareSections, WORD_TYPE } from './word.ts';
import { paginateWordSections } from './word-pagination.ts';
import { ShareLayoutError, type ShareRenderOptions, type WordShareLayout, type WordSharePayload } from './types.ts';

export async function layoutWordShare(
  payload: WordSharePayload, options: ShareRenderOptions, providedAssets?: ShareAssets,
): Promise<WordShareLayout> {
  if (payload.type !== 'word' || !payload.lemma.trim() || !payload.definition.trim()) {
    throw new ShareLayoutError('Lemma e definizione reali sono necessari. Nessun contenuto è stato inventato.');
  }
  if (payload.seal !== 'day' && payload.seal !== 'editorial') throw new ShareLayoutError('Sigillo Parola non supportato.');
  const assets = providedAssets ?? await loadShareAssets(payload.seal);
  const canvas = getShareFrame(options);
  const measureFrame = async (total: number) => {
    const measured = await measureShareDocument(canvas, assets, [
      WordShareHeader(payload, canvas.contentWidth, options, 1, total),
      WordShareFooter(payload, canvas.contentWidth, options, getShareSeal(assets, options)),
    ], WORD_TYPE.definition[options.format] * WORD_TYPE.definitionLineHeight);
    // Yoga may round the footer's fractional rows up at their final absolute
    // origin. Reserve that pixel in this layout before calculating pagination.
    return { ...measured, frame: {
      ...measured.frame, footerHeight: measured.frame.footerHeight + 1,
      footerTop: measured.frame.footerTop - 1, bodyCapacity: measured.frame.bodyCapacity - 1,
    } };
  };
  // First measure the complete single-page layout without reserving counter space.
  let { frame } = await measureFrame(1);
  const cache = new Map<string, number>();
  const measure: Parameters<typeof paginateWordSections>[2] = async fragment => {
    const key = JSON.stringify(fragment);
    const existing = cache.get(key);
    if (existing !== undefined) return existing;
    const heights = await measureShareNodes([
      WordShareFragment({ ...fragment, id: 'word-measure' }, canvas.contentWidth, options),
    ], canvas.contentWidth, assets);
    const height = heights.get('word-measure');
    if (height === undefined) throw new ShareLayoutError('Misura mancante del testo della parola.');
    cache.set(key, height);
    return height;
  };
  const sections = getWordShareSections(payload);
  let pages = await paginateWordSections(sections, frame.bodyCapacity, measure);
  if (pages.length > 1) {
    ({ frame } = await measureFrame(2));
    pages = await paginateWordSections(sections, frame.bodyCapacity, measure);
  }
  return { ...frame, pages: pages.map((page, index) => ({ ...page, index: index + 1, total: pages.length })) };
}

export async function renderWordShare(payload: WordSharePayload, options: ShareRenderOptions) {
  const assets = await loadShareAssets(payload.seal);
  const layout = await layoutWordShare(payload, options, assets);
  return { layout, ...await renderSharePages(layout, (page, seal) => WordShareDocument(payload, layout, page, seal), assets) };
}
