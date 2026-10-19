import {
  QuoteShareCredits, QuoteShareDocument, QuoteShareEmptyHeader, QuoteShareFooter, QuoteShareParagraph,
} from '../../components/share/QuoteShareDocument.ts';
import { loadShareAssets, type ShareAssets } from './assets.server.ts';
import { getQuoteParagraphs, getQuoteShareTypography, getQuoteShareFallbackTypography, quoteBlockGap, QUOTE_COMPOSITIONS } from './quote.ts';
import { getShareFrame, getShareSeal, measureShareDocument, measureShareNodes, renderSharePages } from './renderer.server.ts';
import { ShareLayoutError, type QuoteShareLayout, type QuoteSharePayload, type QuoteShareRenderOptions, type QuoteShareTypography } from './types.ts';
import { renderQuotePortrait } from './quote-portrait-render.server.ts';

/** Keep enlarged credits first; only then approach legacy sizes and legacy quote fitting. */
function* quoteTypographyCandidates(ideal: QuoteShareTypography, fallback: QuoteShareTypography): Generator<QuoteShareTypography> {
  for (let quoteFontSize = ideal.quoteFontSize; quoteFontSize >= fallback.quoteFontSize; quoteFontSize -= 1) {
    yield { ...ideal, quoteFontSize };
  }
  const creditSteps = Math.max(ideal.sourceFontSize - fallback.sourceFontSize, ideal.bioFontSize - fallback.bioFontSize);
  for (let step = 1; step <= creditSteps; step += 1) {
    yield { ...fallback,
      sourceFontSize: Math.max(fallback.sourceFontSize, ideal.sourceFontSize - step),
      bioFontSize: Math.max(fallback.bioFontSize, ideal.bioFontSize - step) };
  }
  const minimumFontSize = fallback.quoteFontSize - 10;
  for (let quoteFontSize = fallback.quoteFontSize - 1; quoteFontSize >= minimumFontSize; quoteFontSize -= 1) {
    yield { ...fallback, quoteFontSize };
  }
  for (const quoteLineHeight of [1.40, 1.38, 1.36, 1.34]) {
    yield { ...fallback, quoteFontSize: minimumFontSize, quoteLineHeight };
  }
  for (const quoteLetterSpacing of [-0.005, -0.01, -0.015]) {
    yield { ...fallback, quoteFontSize: minimumFontSize, quoteLineHeight: 1.34, quoteLetterSpacing };
  }
}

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
  const ideal = getQuoteShareTypography(options);
  const { frame } = await measureShareDocument(canvas, assets, [
    QuoteShareEmptyHeader(canvas.contentWidth),
    QuoteShareFooter(payload, canvas.contentWidth, options, getShareSeal(assets, options)),
  ], 0);
  const creditMeasurements = new Map<string, number>();

  for (const resolved of quoteTypographyCandidates(ideal, getQuoteShareFallbackTypography(options))) {
    const creditsKey = `${resolved.sourceFontSize}:${resolved.bioFontSize}`;
    let creditsHeight = creditMeasurements.get(creditsKey);
    if (creditsHeight === undefined) {
      const heights = await measureShareNodes([QuoteShareCredits(payload, canvas.contentWidth, { ...options, ...resolved })], canvas.contentWidth, assets);
      creditsHeight = heights.get('quote-credits');
      if (creditsHeight === undefined) throw new ShareLayoutError('Misura mancante dell’attribuzione della citazione.');
      creditMeasurements.set(creditsKey, creditsHeight);
    }
    const quoteCapacity = frame.bodyCapacity - typography.creditsGap - creditsHeight;
    if (quoteCapacity < resolved.quoteFontSize * resolved.quoteLineHeight) continue;
    const measured = await measureShareNodes(paragraphs.map(paragraph =>
      QuoteShareParagraph(paragraph, quoteWidth, { ...options, ...resolved })), canvas.contentWidth, assets);
    const blocks = paragraphs.map(paragraph => {
      const height = measured.get(paragraph.id);
      if (height === undefined) throw new ShareLayoutError('Misura mancante del testo della citazione.');
      return { id: paragraph.id, paragraph: paragraph.paragraph, text: paragraph.text, raw: paragraph.raw, height };
    });
    const quoteHeight = blocks.reduce((height, block, index) =>
      height + quoteBlockGap(blocks[index - 1], block) + block.height, 0);
    if (quoteHeight <= quoteCapacity) {
      return {
        ...frame, ...resolved, composition: options.composition, quoteWidth,
        pages: [{
          blocks, index: 1, total: 1, quoteHeight, quoteCapacity, creditsHeight,
          contentHeight: quoteHeight + typography.creditsGap + creditsHeight,
        }],
      };
    }
  }
  throw new ShareLayoutError('La citazione integrale e i suoi crediti non entrano in una singola immagine entro i limiti tipografici leggibili. Nessun contenuto è stato troncato.');
}

export async function renderQuoteShare(payload: QuoteSharePayload, options: QuoteShareRenderOptions, providedAssets?: ShareAssets) {
  const assets = providedAssets ?? await loadShareAssets();
  const layout = await layoutQuoteShare(payload, options, assets);
  // Render the approved main slide before changing sequence metadata: its pixels stay identical.
  const rendered = await renderSharePages(layout, (page, seal) => QuoteShareDocument(payload, layout, page, seal), assets);
  if (options.quoteVariant !== 'portrait') return { layout, ...rendered };
  const portrait = await renderQuotePortrait(payload, options, assets);
  if (!portrait) return { layout, ...rendered, warning: 'quote-portrait-unavailable' as const };
  const main = { ...layout.pages[0], total: 2 };
  const second = { ...main, kind: 'portrait' as const, index: 2, blocks: [],
    quoteHeight: 0, quoteCapacity: 0, creditsHeight: portrait.signatureHeight, contentHeight: portrait.signatureHeight };
  return { layout: { ...layout, pages: [main, second] }, monoDescription: rendered.monoDescription,
    pages: [{ ...rendered.pages[0], page: main }, { page: second, image: portrait.image, boxes: portrait.boxes }] };
}
