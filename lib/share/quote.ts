import type { DatiTaccuino } from '../types.ts';
import { getPublicShareUrl } from '../public-urls.ts';
import { normalizeEditorialMediaValue } from '../editorial-media.ts';
import { sanitizeQuotePortraitConfig } from './quote-portrait.ts';
import { ShareLayoutError, type QuoteParagraph, type QuoteShareBlock, type QuoteShareComposition, type QuoteSharePayload, type QuoteShareRenderOptions, type QuoteShareTypography } from './types.ts';

export const DEFAULT_QUOTE_COMPOSITION: QuoteShareComposition = 'editorial';

export const QUOTE_COMPOSITIONS = {
  editorial: {
    label: 'Editoriale', quote: { post: 62, story: 64 }, lineHeight: 1.42,
    author: { post: 80, story: 84 }, source: { post: 36, story: 38 }, bio: { post: 40, story: 42 },
    quoteInset: 0, bioWidth: 850, alignment: 'left', quoteAlignment: 'left', authorPaddingRight: 0, creditsGap: 36,
  },
  signature: {
    label: 'Firma', quote: { post: 64, story: 68 }, lineHeight: 1.42,
    author: { post: 102, story: 108 }, source: { post: 36, story: 38 }, bio: { post: 40, story: 42 },
    quoteInset: 36, bioWidth: 912, alignment: 'left', quoteAlignment: 'center', authorPaddingRight: 16, creditsGap: 40,
  },
} as const;
export const QUOTE_SPACE = { paragraphGap: 26, creditsInnerGap: 16 } as const;

export function getQuoteShareFallbackTypography(options: QuoteShareRenderOptions): QuoteShareTypography {
  return {
    quoteFontSize: options.composition === 'editorial'
      ? (options.format === 'post' ? 52 : 54) : (options.format === 'post' ? 54 : 56),
    sourceFontSize: options.format === 'post' ? 28 : 30,
    bioFontSize: options.format === 'post' ? 30 : 32,
    quoteLineHeight: QUOTE_COMPOSITIONS[options.composition].lineHeight, quoteLetterSpacing: 0,
  };
}

/** Select one complete saved sentence; quote text itself is never shortened. */
export function getShortQuoteBio(description: string): string {
  // Hide name-initial periods only while finding boundaries. Equal-length
  // replacements keep Segmenter's offsets valid for the untouched saved text.
  const boundaries = description.replace(/(?<!\p{L})(\p{Lu})\.(?=\s*\p{Lu})/gu, '$1_');
  const first = new Intl.Segmenter('it', { granularity: 'sentence' }).segment(boundaries)[Symbol.iterator]().next().value;
  const sentence = first ? description.slice(0, first.segment.length).trim() : '';
  return sentence;
}

export function getQuoteShareTypography(options: QuoteShareRenderOptions): QuoteShareTypography {
  const composition = QUOTE_COMPOSITIONS[options.composition];
  return { quoteFontSize: composition.quote[options.format], sourceFontSize: composition.source[options.format],
    bioFontSize: composition.bio[options.format], quoteLineHeight: composition.lineHeight, quoteLetterSpacing: 0 };
}

export function createQuoteSharePayload(
  day: Pick<DatiTaccuino, 'autore_giorno' | 'breve_descrizione' | 'citazione'> & Pick<Partial<DatiTaccuino>, 'foto_autore_url' | 'editorial_quote_portrait'>,
  options: { date: string; url?: string; shortBio?: string },
): QuoteSharePayload {
  const sameAuthor = day.autore_giorno.trim().toLocaleLowerCase('it') === day.citazione.autore.trim().toLocaleLowerCase('it');
  if (!sameAuthor && options.shortBio === undefined) {
    throw new ShareLayoutError('Figura del giorno e autore della citazione sono diversi: serve una biografia reale dell’autore della citazione.');
  }
  const portraitImageUrl = sameAuthor ? normalizeEditorialMediaValue(day.foto_autore_url) : '';
  const portraitConfig = sanitizeQuotePortraitConfig(day.editorial_quote_portrait);
  return {
    type: 'quote', dayAuthor: day.autore_giorno, quoteAuthor: day.citazione.autore,
    quoteText: day.citazione.testo, quoteSource: day.citazione.fonte,
    shortBio: options.shortBio ?? getShortQuoteBio(day.breve_descrizione),
    date: options.date, url: getPublicShareUrl('quote', options.date), seal: 'editorial',
    ...(portraitImageUrl ? { portraitImageUrl } : {}),
    ...(Object.keys(portraitConfig).length ? { portraitConfig } : {}),
  };
}

export function getQuoteParagraphs(text: string): QuoteParagraph[] {
  return Array.from(text.matchAll(/([^\r\n]*)(\r\n|\n|\r|$)/gu))
    .filter(match => match[0]).map((match, paragraph) => ({
      id: `quote-${paragraph}`, paragraph, text: match[1], ending: match[2], raw: match[0],
    }));
}

export function quoteBlockGap(previous: Pick<QuoteShareBlock, 'text'> | undefined, next: Pick<QuoteShareBlock, 'text'>): number {
  return previous?.text.trim() && next.text.trim() ? QUOTE_SPACE.paragraphGap : 0;
}
