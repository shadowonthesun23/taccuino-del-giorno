import { normalizeShareReveal, SHARE_REVEAL_IMAGE_LIMITS, type ShareRevealConfig } from './reveal.ts';
import type { ShareFormat } from './types.ts';
import { normalizeEditorialMediaValue } from '../editorial-media.ts';

export type QuoteShareVariant = 'standard' | 'portrait';
export type QuotePortraitPosition = Pick<ShareRevealConfig, 'imageOffsetX' | 'imageOffsetY' | 'imageScale'>;
export interface QuotePortraitConfig extends Partial<Record<ShareFormat, QuotePortraitPosition>> {
  signature?: {
    mode: 'typographic' | 'uploaded';
    imageUrl?: string;
    positions?: Partial<Record<ShareFormat, QuotePortraitPosition>>;
  };
}
export const QUOTE_PORTRAIT_LIMITS = SHARE_REVEAL_IMAGE_LIMITS;
export const QUOTE_SIGNATURE_MAX_DATA_URL_LENGTH = 200_000;

/** Same pan/scale controls as the existing illustrated exports; independent values. */
export function normalizeQuotePortraitPosition(value?: unknown): QuotePortraitPosition {
  const { imageOffsetX, imageOffsetY, imageScale } = normalizeShareReveal(value);
  return { imageOffsetX, imageOffsetY, imageScale };
}

/** Namespaced editorial values; legacy days use the centered default in either format. */
export function sanitizeQuotePortraitConfig(value: unknown): QuotePortraitConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const config = value as Record<string, unknown>;
  const positions = Object.fromEntries((['post', 'story'] as const).filter(format => {
    const position = config[format];
    return !!position && typeof position === 'object' && !Array.isArray(position);
  }).map(format => [format, normalizeQuotePortraitPosition(config[format])]));
  const signature = config.signature;
  if (!signature || typeof signature !== 'object' || Array.isArray(signature)) return positions;
  const data = signature as Record<string, unknown>;
  const imageUrl = normalizeEditorialMediaValue(data.imageUrl);
  const signaturePositions = data.positions && typeof data.positions === 'object' && !Array.isArray(data.positions)
    ? Object.fromEntries((['post', 'story'] as const).filter(format => {
      const position = (data.positions as Record<string, unknown>)[format];
      return !!position && typeof position === 'object' && !Array.isArray(position);
    }).map(format => [format, normalizeQuotePortraitPosition((data.positions as Record<string, unknown>)[format])])) : {};
  return { ...positions, signature: {
    mode: data.mode === 'uploaded' ? 'uploaded' : 'typographic',
    ...(imageUrl && imageUrl.length <= QUOTE_SIGNATURE_MAX_DATA_URL_LENGTH ? { imageUrl } : {}),
    ...(Object.keys(signaturePositions).length ? { positions: signaturePositions } : {}),
  } };
}
export function getQuotePortraitPosition(config: unknown, format: ShareFormat): QuotePortraitPosition {
  return normalizeQuotePortraitPosition(sanitizeQuotePortraitConfig(config)[format]);
}
export function getQuoteSignaturePosition(config: QuotePortraitConfig, format: ShareFormat): QuotePortraitPosition {
  return normalizeQuotePortraitPosition(config.signature?.positions?.[format]);
}
