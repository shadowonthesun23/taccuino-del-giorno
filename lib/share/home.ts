import type { DatiTaccuino } from '../types.ts';
import { getPublicShareUrl } from '../public-urls.ts';
import { createBibleSharePayload } from './bible.ts';
import { formatShareDate } from './metadata.ts';
import { createPoemSharePayload, type PoemShareMedia } from './poem.ts';
import { createQuoteSharePayload } from './quote.ts';
import { createWordSharePayload } from './word.ts';
import { createSaintSharePayload, type SaintShareMedia } from './saint.ts';
import type { QuoteShareComposition, ShareCardStyle, ShareFormat, ShareImageFormat, SharePayload, ShareRenderOptions, ShareTheme } from './types.ts';
import { sanitizeEditorialShareReveals } from './reveal.ts';
import { sanitizeEditorialShareStyles } from './card-style.ts';
import type { QuotePortraitPosition, QuoteShareVariant } from './quote-portrait.ts';

export type HomeShareType = SharePayload['type'];
export type ShareMode = 'image' | 'text' | 'link';
export interface SharePreferences extends ShareRenderOptions { imageFormat?: ShareImageFormat; composition: QuoteShareComposition }
export interface ShareImageOptions extends ShareRenderOptions {
  composition?: QuoteShareComposition;
  cardStyle?: ShareCardStyle;
  quoteVariant?: QuoteShareVariant;
  portraitPosition?: QuotePortraitPosition;
}
export interface ShareImageRequest { payload: SharePayload; options: ShareImageOptions }
export interface ShareImageManifest {
  palette?: ShareRenderOptions['palette'];
  texture?: ShareRenderOptions['texture'];
  bodyFontSize?: ShareRenderOptions['bodyFontSize'];
  type: HomeShareType;
  format: ShareFormat;
  theme: ShareTheme;
  composition?: QuoteShareComposition;
  imageFormat: ShareImageFormat;
  quoteVariant?: QuoteShareVariant;
  warning?: 'quote-portrait-unavailable';
  width: number;
  height: number;
  text: string;
  url: string;
  pages: { index: number; field: string; filename: string }[];
}

// Browser-session memory only. First opening inherits Home; subsequent openings retain the export choice.
let sessionPreferences: SharePreferences | undefined;
export function getSharePreferences(homeTheme: ShareTheme): SharePreferences {
  return { ...(sessionPreferences ?? { format: 'post', theme: homeTheme, composition: 'editorial', imageFormat: 'jpeg' }) };
}
export function rememberSharePreferences(preferences: SharePreferences): void {
  sessionPreferences = { ...preferences, imageFormat: preferences.imageFormat ?? 'jpeg' };
}
export function getShareImageOptions(type: HomeShareType, preferences: SharePreferences, cardStyle?: ShareCardStyle): ShareImageOptions {
  return {
    format: preferences.format, theme: preferences.theme, imageFormat: preferences.imageFormat ?? 'jpeg',
    ...(preferences.palette ? { palette: preferences.palette } : {}),
    ...(preferences.texture ? { texture: preferences.texture } : {}),
    ...(type === 'quote' ? { composition: preferences.composition } : {}),
    ...((type === 'saint' || type === 'poem') && cardStyle ? { cardStyle } : {}),
  };
}

/** Sharing uses the public origin, independently of the local navigation URL. */
export function getHomeShareUrl(date: string, type: HomeShareType): string {
  return getPublicShareUrl(type, date);
}

export function withCanonicalShareUrl<T extends SharePayload>(payload: T): T {
  return { ...payload, url: getPublicShareUrl(payload.type, payload.date) };
}

export function createHomeSharePayload(type: HomeShareType, day: DatiTaccuino, options: { date: string; url?: string; saintMedia?: SaintShareMedia; poemMedia?: PoemShareMedia }): SharePayload {
  if (type === 'poem') {
    // The daily schema has no separate poem title: its saved source is the only authentic heading available.
    return createPoemSharePayload(day, { ...options, title: day.poesia.fonte || undefined, includeNote: false,
      shareReveal: sanitizeEditorialShareReveals(day.editorial_share_reveals).poem,
      shareStyles: sanitizeEditorialShareStyles(day.editorial_share_styles).poem });
  }
  if (type === 'bible') return createBibleSharePayload(day, options);
  if (type === 'word') return createWordSharePayload(day, options);
  if (type === 'saint') return createSaintSharePayload(day, {
    ...options, shareReveal: sanitizeEditorialShareReveals(day.editorial_share_reveals).saint,
    shareStyles: sanitizeEditorialShareStyles(day.editorial_share_styles).saint,
  });
  const sameAuthor = day.autore_giorno.trim().toLocaleLowerCase('it') === day.citazione.autore.trim().toLocaleLowerCase('it');
  // Never attach the day author's bio to a different quote author. Text/link remain usable;
  // the approved image renderer explicitly reports missing authentic metadata instead of inventing it.
  return createQuoteSharePayload(day, { ...options, ...(!sameAuthor ? { shortBio: '' } : {}) });
}

export function getShareTitle(payload: SharePayload): string {
  if (payload.type === 'word') return payload.lemma;
  if (payload.type === 'saint') return payload.saints.map(saint => saint.name).join(' · ');
  return payload.type === 'quote' ? payload.quoteAuthor : payload.title || payload.source || payload.label;
}

const shareHashtags = '#dayatlas #ilgiornodacustodire';

/** Preserve the complete saved body, including verses, paragraph breaks and original punctuation. */
export function getShareText(payload: SharePayload): string {
  payload = withCanonicalShareUrl(payload);
  if (payload.type === 'saint') {
    return [
      ...payload.saints.map(saint => [saint.name, [saint.role, saint.years].filter(Boolean).join(' · '), saint.biography].filter(Boolean).join('\n')),
      payload.artwork?.credit, `Day Atlas · ${formatShareDate(payload.date)}`, shareHashtags, payload.url,
    ].filter((part): part is string => typeof part === 'string' && !!part.trim()).join('\n\n');
  }
  if (payload.type === 'word') {
    return [
      'PAROLA DEL GIORNO', payload.lemma, payload.definition,
      payload.etymology?.trim() ? `Etimologia: ${payload.etymology}` : '',
      payload.example, shareHashtags, payload.url,
    ].filter((part): part is string => typeof part === 'string' && !!part.trim()).join('\n\n');
  }
  if (payload.type === 'quote') {
    const attribution = [payload.quoteAuthor, payload.quoteSource].filter(part => part.trim()).join(' — ');
    return [`“${payload.quoteText}”\n${attribution}`, payload.shortBio, shareHashtags, payload.url]
      .filter(part => part.trim()).join('\n\n');
  }
  const content = payload.type === 'poem'
    ? [[payload.title || payload.label, payload.author].filter(part => part.trim()).join('\n'), payload.body, payload.source]
    : [payload.title || payload.source, payload.body, payload.source];
  return [...content, `Day Atlas · ${formatShareDate(payload.date)}`, shareHashtags, payload.url]
    .filter(part => part.trim()).join('\n\n');
}

export function getShareFilename(payload: SharePayload, options: ShareImageOptions, page?: number): string {
  const composition = payload.type === 'quote' ? `-${options.composition}` : '';
  const background = `${options.palette && !options.palette.startsWith('original-') ? `-${options.palette}` : ''}${options.texture && options.texture !== 'none' ? `-${options.texture}` : ''}`;
  const bodySize = options.bodyFontSize ? `-${options.bodyFontSize}px` : '';
  const extension = (options.imageFormat ?? 'jpeg') === 'jpeg' ? 'jpg' : 'png';
  return `day-atlas-${payload.type}-${payload.date}-${options.format}-${options.theme}${bodySize}${composition}${background}${page ? `-${String(page).padStart(2, '0')}.${extension}` : '.zip'}`;
}
