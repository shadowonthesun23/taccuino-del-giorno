import { normalizeShareReveal, SHARE_REVEAL_IMAGE_LIMITS, type ShareRevealConfig } from './reveal.ts';

export type QuoteShareVariant = 'standard' | 'portrait';
export type QuotePortraitPosition = Pick<ShareRevealConfig, 'imageOffsetX' | 'imageOffsetY' | 'imageScale'>;
export interface QuotePortraitSettings { variant: QuoteShareVariant; position: QuotePortraitPosition }
export const QUOTE_PORTRAIT_LIMITS = SHARE_REVEAL_IMAGE_LIMITS;

/** Same pan/scale controls as the existing illustrated exports; independent values. */
export function normalizeQuotePortraitPosition(value?: unknown): QuotePortraitPosition {
  const { imageOffsetX, imageOffsetY, imageScale } = normalizeShareReveal(value);
  return { imageOffsetX, imageOffsetY, imageScale };
}

const storageKey = (date: string, author: string) => `day-atlas-quote-portrait-v1:${date}:${encodeURIComponent(author)}`;

/** Session memory belongs to this day/identity, never to the shared author crop. */
export function getQuotePortraitSettings(date: string, author: string): QuotePortraitSettings {
  try {
    const raw = typeof window !== 'undefined' ? window.sessionStorage.getItem(storageKey(date, author)) : null;
    const saved = raw ? JSON.parse(raw) : undefined;
    return { variant: saved?.variant === 'portrait' ? 'portrait' : 'standard', position: normalizeQuotePortraitPosition(saved?.position) };
  } catch { return { variant: 'standard', position: normalizeQuotePortraitPosition() }; }
}

export function rememberQuotePortraitSettings(date: string, author: string, settings: QuotePortraitSettings): void {
  try {
    window.sessionStorage.setItem(storageKey(date, author), JSON.stringify({
      variant: settings.variant, position: normalizeQuotePortraitPosition(settings.position),
    }));
  } catch { /* Sharing still works when session storage is unavailable. */ }
}
