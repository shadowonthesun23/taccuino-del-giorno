import {
  QuoteShareCredits, QuoteShareDocument, QuoteShareEmptyHeader, QuoteShareFooter, QuoteShareParagraph,
} from '../../components/share/QuoteShareDocument.ts';
import { loadShareAssets, type ShareAssets } from './assets.server.ts';
import { getQuoteParagraphs, QUOTE_COMPOSITIONS } from './quote.ts';
import { paginateQuoteParagraphs } from './quote-pagination.ts';
import { getShareFrame, getShareSeal, measureShareDocument, measureShareNodes, renderSharePages } from './renderer.server.ts';
import { ShareLayoutError, type QuoteShareLayout, type QuoteSharePayload, type QuoteShareRenderOptions } from './types.ts';

export async function layoutQuoteShare(
  payload: QuoteSharePayload, options: QuoteShareRenderOptions, providedAssets?: ShareAssets,
): Promise<QuoteShareLayout> {
  if (!Object.hasOwn(QUOTE_COMPOSITIONS, options.composition)) throw new ShareLayoutError('Composizione Citazione non supportata.');
  if (payload.type !== 'quote' || !payload.quoteText.trim()) throw new ShareLayoutError('Il testo della citazione è vuoto.');
  if (!payload.quoteAuthor.trim() || !payload.quoteSource.trim() || !payload.shortBio.trim()) {
    throw new ShareLayoutError('Autore, fonte e biografia reale sono necessari per questa anteprima Citazione.');
  }
  const assets = providedAssets ?? await loadShareAssets();
  const canvas = getShareFrame(options);
  const typography = QUOTE_COMPOSITIONS[options.composition];
  const quoteWidth = canvas.contentWidth - typography.quoteInset * 2;
  const paragraphs = getQuoteParagraphs(payload.quoteText);
  const minimum = typography.quote[options.format] * typography.lineHeight;
  const { frame, heights } = await measureShareDocument(canvas, assets, [
    QuoteShareEmptyHeader(canvas.contentWidth),
    QuoteShareFooter(payload, canvas.contentWidth, options, getShareSeal(assets, options)),
    ...paragraphs.map(paragraph => QuoteShareParagraph(paragraph, quoteWidth, options)),
  ], minimum);
  const creditsHeight = async (showBio: boolean, total: number) => {
    const measured = await measureShareNodes([QuoteShareCredits(payload, canvas.contentWidth, options, showBio, 1, total)], canvas.contentWidth, assets);
    const height = measured.get('quote-credits');
    if (height === undefined) throw new ShareLayoutError('Misura mancante dell’attribuzione della citazione.');
    return height;
  };
  const measureCapacities = async (total: number) => {
    const firstCredits = await creditsHeight(true, total), continuationCredits = await creditsHeight(false, total);
    const firstPageCapacity = frame.bodyCapacity - typography.creditsGap - firstCredits;
    const continuationCapacity = frame.bodyCapacity - typography.creditsGap - continuationCredits;
    if (firstPageCapacity < minimum || continuationCapacity < minimum) {
      throw new ShareLayoutError('Attribuzione o biografia occupano lo spazio della citazione. Nessun contenuto è stato troncato.');
    }
    return { firstCredits, continuationCredits, firstPageCapacity, continuationCapacity };
  };
  const cache = new Map(paragraphs.map(paragraph => [paragraph.text, heights.get(paragraph.id)!]));
  const measure = async (text: string) => {
    const cached = cache.get(text);
    if (cached !== undefined) return cached;
    const measured = await measureShareNodes([QuoteShareParagraph({ id: 'quote-measure', text }, quoteWidth, options)], canvas.contentWidth, assets);
    const height = measured.get('quote-measure');
    if (height === undefined) throw new ShareLayoutError('Misura mancante del testo della citazione.');
    cache.set(text, height);
    return height;
  };
  // Preserve the approved multipage split. When the complete quote fits one
  // image, refund the counter and its gap in the final measured layout.
  let capacities = await measureCapacities(2);
  const paginate = () => paginateQuoteParagraphs(paragraphs,
    index => index === 1 ? capacities.firstPageCapacity : capacities.continuationCapacity, measure);
  let textPages = await paginate();
  if (textPages.length === 1) {
    capacities = await measureCapacities(1);
    textPages = await paginate();
  }
  const { firstCredits, continuationCredits, firstPageCapacity, continuationCapacity } = capacities;
  return {
    ...frame, composition: options.composition, quoteWidth, firstPageCapacity, continuationCapacity,
    pages: textPages.map((page, index) => ({
      ...page, index: index + 1, total: textPages.length, showBio: index === 0,
      creditsHeight: index === 0 ? firstCredits : continuationCredits,
      contentHeight: page.quoteHeight + typography.creditsGap + (index === 0 ? firstCredits : continuationCredits),
    })),
  };
}

export async function renderQuoteShare(payload: QuoteSharePayload, options: QuoteShareRenderOptions) {
  const assets = await loadShareAssets();
  const layout = await layoutQuoteShare(payload, options, assets);
  return { layout, ...await renderSharePages(layout, (page, seal) => QuoteShareDocument(payload, layout, page, seal), assets) };
}
