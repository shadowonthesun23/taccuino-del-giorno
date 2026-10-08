import { normalizeShareReveal, SHARE_REVEAL_IMAGE_LIMITS, type ShareRevealConfig } from './reveal.ts';
import type { ShareFormat } from './types.ts';

export type QuoteShareVariant = 'standard' | 'portrait';
export type QuotePortraitPosition = Pick<ShareRevealConfig, 'imageOffsetX' | 'imageOffsetY' | 'imageScale'>;
export type QuotePortraitConfig = Partial<Record<ShareFormat, QuotePortraitPosition>>;
export const QUOTE_PORTRAIT_LIMITS = SHARE_REVEAL_IMAGE_LIMITS;

/** Same pan/scale controls as the existing illustrated exports; independent values. */
export function normalizeQuotePortraitPosition(value?: unknown): QuotePortraitPosition {
  const { imageOffsetX, imageOffsetY, imageScale } = normalizeShareReveal(value);
  return { imageOffsetX, imageOffsetY, imageScale };
}

/** Namespaced editorial values; legacy days use the centered default in either format. */
export function sanitizeQuotePortraitConfig(value: unknown): QuotePortraitConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const config = value as Record<string, unknown>;
  return Object.fromEntries((['post', 'story'] as const).filter(format => {
    const position = config[format];
    return !!position && typeof position === 'object' && !Array.isArray(position);
  }).map(format => [format, normalizeQuotePortraitPosition(config[format])]));
}
export function getQuotePortraitPosition(config: unknown, format: ShareFormat): QuotePortraitPosition {
  return normalizeQuotePortraitPosition(sanitizeQuotePortraitConfig(config)[format]);
}
