import { createElement as h, type CSSProperties } from 'react';
import { formatSharePage } from '../../lib/share/metadata.ts';
import { quoteBlockGap, QUOTE_SPACE, QUOTE_COMPOSITIONS } from '../../lib/share/quote.ts';
import { SHARE_FONTS, SHARE_PALETTES, SHARE_TYPE } from '../../lib/share/tokens.ts';
import type { QuoteShareBlock, QuoteShareLayout, QuoteSharePage, QuoteSharePayload, QuoteShareRenderOptions } from '../../lib/share/types.ts';
import { ShareDocumentBase } from './ShareDocumentBase.ts';
import { ShareDocumentFooter } from './SharePrimitives.ts';

const column: CSSProperties = { display: 'flex', flexDirection: 'column', flexShrink: 0 };

// No label or heading precedes the actual quotation.
export function QuoteShareEmptyHeader(width: number) {
  return h('div', { 'data-share-box': 'header', style: { ...column, width, height: 0 } });
}

export function QuoteShareParagraph(block: Pick<QuoteShareBlock, 'id' | 'text'>, width: number, options: QuoteShareRenderOptions) {
  const typography = QUOTE_COMPOSITIONS[options.composition];
  const fontSize = typography.quote[options.format];
  return h('div', { key: block.id, 'data-share-box': block.id, style: {
    // Satori's text leaf has intrinsic width: center it as well as its individual lines.
    ...column, alignItems: typography.quoteAlignment === 'center' ? 'center' : 'stretch',
    width, fontFamily: SHARE_FONTS.editorial, fontSize, fontWeight: 400, fontStyle: 'normal',
    lineHeight: typography.lineHeight, color: SHARE_PALETTES[options.theme].ink,
    textAlign: typography.quoteAlignment, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
    ...(!block.text.trim() ? { height: fontSize * typography.lineHeight } : {}),
  } }, block.text || '\u00A0');
}

export function QuoteShareCredits(
  payload: QuoteSharePayload, width: number, options: QuoteShareRenderOptions, showBio: boolean, index = 1, total = 1,
) {
  const typography = QUOTE_COMPOSITIONS[options.composition];
  const palette = SHARE_PALETTES[options.theme];
  const signatureComposition = options.composition === 'signature';
  const pageNumber = formatSharePage(index, total);
  const text: CSSProperties = {
    ...column,
    alignItems: signatureComposition ? 'center' : 'stretch',
    width,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    textAlign: signatureComposition ? 'center' : typography.alignment,
  };
  return h('div', { 'data-share-box': 'quote-credits', style: {
    ...column, width, gap: signatureComposition ? 10 : QUOTE_SPACE.creditsInnerGap,
    alignItems: signatureComposition ? 'center' : 'flex-start',
  } },
  h('div', { 'data-share-box': 'quote-author', style: {
    ...text, fontFamily: SHARE_FONTS.display, fontSize: typography.author[options.format],
    fontWeight: 400, fontStyle: 'normal', lineHeight: 1.3, paddingTop: 8, paddingBottom: 4, color: palette.ink,
    paddingRight: signatureComposition ? 0 : typography.authorPaddingRight,
  } }, payload.quoteAuthor),
  h('div', { 'data-share-box': 'quote-source', style: {
    ...text, fontFamily: SHARE_FONTS.editorial,
    fontSize: typography.source[options.format] + (signatureComposition ? 3 : 0),
    fontWeight: 400, fontStyle: 'italic', lineHeight: 1.35, color: palette.muted,
  } }, payload.quoteSource),
  showBio ? h('div', { 'data-share-box': 'quote-bio', style: {
    ...text, width: Math.min(width, typography.bioWidth), fontFamily: SHARE_FONTS.editorial,
    marginTop: signatureComposition ? typography.source[options.format] * 1.35 : 0,
    fontSize: typography.bio[options.format], fontWeight: 400, fontStyle: 'normal', lineHeight: 1.45, color: palette.muted,
  } }, payload.shortBio) : null,
  pageNumber ? h('div', { 'data-share-box': 'quote-page-number', style: {
    ...text, alignItems: 'flex-start', alignSelf: 'stretch', textAlign: 'left', fontFamily: SHARE_FONTS.mono, fontSize: SHARE_TYPE.metadata,
    lineHeight: 1.4, color: palette.muted,
  } }, pageNumber) : null,
  );
}

export function QuoteShareFooter(payload: QuoteSharePayload, width: number, options: QuoteShareRenderOptions, sealDataUrl: string) {
  // The italic quote source belongs after the signature, not in the technical footer.
  return ShareDocumentFooter({ source: '', date: payload.date, url: payload.url }, width, options.theme, sealDataUrl, options.format);
}

export function QuoteShareDocument(payload: QuoteSharePayload, layout: QuoteShareLayout, page: QuoteSharePage, sealDataUrl: string) {
  const inset = QUOTE_COMPOSITIONS[layout.composition].quoteInset;
  const quote = page.blocks.map((block, index) => h('div', { key: block.id, style: {
    ...column, marginLeft: inset, marginTop: quoteBlockGap(page.blocks[index - 1], block),
  } }, QuoteShareParagraph(block, layout.quoteWidth, layout)));
  const credits = h('div', { style: { ...column, marginTop: QUOTE_COMPOSITIONS[layout.composition].creditsGap } },
    QuoteShareCredits(payload, layout.contentWidth, layout, page.showBio, page.index, page.total));
  return ShareDocumentBase(layout, QuoteShareEmptyHeader(layout.contentWidth), [...quote, credits],
    QuoteShareFooter(payload, layout.contentWidth, layout, sealDataUrl));
}
