/** Shared, serializable reveal settings. Only Saint currently renders them. */
export const SHARE_TEAR_VARIANTS = ['soft-curve', 'deep-curve', 'narrow-reveal', 'wide-reveal', 'vertical-full'] as const;
export type ShareTearVariant = typeof SHARE_TEAR_VARIANTS[number];

export interface ShareRevealConfig {
  mode: 'auto' | 'manual';
  variant: ShareTearVariant | null;
  /** Signed focal offsets, relative to the existing crop. Positive moves the image right/down. */
  imageOffsetX: number;
  imageOffsetY: number;
  /** Multiplier of the existing crop's zoom; the source always covers the canvas. */
  imageScale: number;
}

export interface ShareRevealSelection { variant: ShareTearVariant; seed: number }
export type EditorialShareReveals = Partial<Record<'saint' | 'poem', ShareRevealConfig>>;

export const DEFAULT_SHARE_REVEAL: Readonly<ShareRevealConfig> = {
  mode: 'auto', variant: null, imageOffsetX: 0, imageOffsetY: 0, imageScale: 1,
};
export const SHARE_REVEAL_IMAGE_LIMITS = {
  offset: { min: -50, max: 50, step: 1 }, scale: { min: 0.75, max: 2, step: 0.05 },
} as const;

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function clamp(value: number, min: number, max: number) { return Math.max(min, Math.min(max, value)); }
function finite(value: unknown, fallback: number, min: number, max: number) {
  return typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback;
}
export function isShareTearVariant(value: unknown): value is ShareTearVariant {
  return typeof value === 'string' && SHARE_TEAR_VARIANTS.some(variant => variant === value);
}

/** Incomplete manual settings fall back to auto; malformed image values use neutral defaults. */
export function normalizeShareReveal(value: unknown): ShareRevealConfig {
  const settings = record(value) ? value : {};
  const manual = settings.mode === 'manual' && isShareTearVariant(settings.variant);
  return {
    mode: manual ? 'manual' : 'auto', variant: manual ? settings.variant as ShareTearVariant : null,
    imageOffsetX: finite(settings.imageOffsetX, 0, -50, 50),
    imageOffsetY: finite(settings.imageOffsetY, 0, -50, 50),
    imageScale: finite(settings.imageScale, 1, 0.75, 2),
  };
}

export function sanitizeEditorialShareReveals(value: unknown): EditorialShareReveals {
  if (!record(value)) return {};
  return Object.fromEntries((['saint', 'poem'] as const)
    .filter(type => record(value[type])).map(type => [type, normalizeShareReveal(value[type])]));
}

/** FNV-1a over canonical YYYY-MM-DD: independent of time, timezone, format and theme.
 * Keep this order and the renderer's salts stable to preserve historical results. */
export function resolveShareReveal(date?: string, settings?: unknown): ShareRevealSelection {
  let seed = 0;
  if (date) {
    seed = 0x811c9dc5;
    for (let index = 0; index < date.length; index++) seed = Math.imul(seed ^ date.charCodeAt(index), 0x01000193);
    seed >>>= 0;
  }
  const config = normalizeShareReveal(settings);
  return { variant: config.variant ?? SHARE_TEAR_VARIANTS[seed % SHARE_TEAR_VARIANTS.length], seed };
}

/** Extend the existing focal crop without changing the saved source or its original settings. */
export function getShareRevealImageCrop(crop: { x: number; y: number; zoom: number }, settings?: unknown) {
  const config = normalizeShareReveal(settings);
  return { x: clamp(crop.x - config.imageOffsetX, 0, 100), y: clamp(crop.y - config.imageOffsetY, 0, 100),
    zoom: clamp(crop.zoom * config.imageScale, 1, 3) };
}
