import { isDailyTraceStorageUrl } from './daily-trace-storage.ts';
import { sanitizeArchivePortraitPosition, type ArchivePortraitPosition } from './archive-portrait-position.ts';
import { sanitizeEditorialShareReveals, type EditorialShareReveals } from './share/reveal.ts';
import { sanitizeEditorialShareStyles, type EditorialShareStyles } from './share/card-style.ts';
import { sanitizeQuotePortraitConfig, type QuotePortraitConfig } from './share/quote-portrait.ts';
import type { ReadingMedia } from './types.ts';

export const EDITORIAL_MEDIA_STORAGE_KEY = 'taccuino-editorial-media-v1';

export const EDITORIAL_MEDIA_SECTION_IDS = [
  'autore',
  'autore_source',
  'santi',
  'poesia',
  'opera',
  'musica',
  'apod',
] as const;

export type EditorialMediaSectionId = typeof EDITORIAL_MEDIA_SECTION_IDS[number];
export const EDITORIAL_MEDIA_ATTRIBUTION_IDS = [
  'santi_artwork_author',
  'santi_artwork_title',
  'santi_artwork_source',
  'poesia_artwork_author',
  'poesia_artwork_title',
  'poesia_artwork_source',
] as const;

export type EditorialMediaAttributionId = typeof EDITORIAL_MEDIA_ATTRIBUTION_IDS[number];
export type EditorialMediaOverrides = Partial<Record<EditorialMediaSectionId, string>>
  & Partial<Record<EditorialMediaAttributionId, string>>;
export type EditorialMediaFieldId = Exclude<EditorialMediaSectionId, 'autore_source'>;
export interface EditorialMediaCrop {
  x: number;
  y: number;
  zoom: number;
}

export const EDITORIAL_MEDIA_CROP_IDS = [
  'autore',
  'autore_archivio',
  'tavola_autore',
  'tavola_santi',
  'tavola_poesia',
] as const;

export type EditorialMediaCropId = typeof EDITORIAL_MEDIA_CROP_IDS[number];
export type EditorialMediaCrops = Partial<Record<Exclude<EditorialMediaCropId, 'autore_archivio'>, EditorialMediaCrop>>
  & { autore_archivio?: ArchivePortraitPosition };
export interface EditorialMediaDocument {
  overrides: EditorialMediaOverrides;
  crops: EditorialMediaCrops;
  shareReveals?: EditorialShareReveals;
  shareStyles?: EditorialShareStyles;
  quotePortrait?: QuotePortraitConfig;
}

type EditorialMediaStore = Record<string, EditorialMediaDocument>;

const MAX_EDITORIAL_DATA_URL_LENGTH = 700_000;
const MAX_EDITORIAL_ATTRIBUTION_LENGTH = 500;
export const DEFAULT_EDITORIAL_MEDIA_CROP: EditorialMediaCrop = { x: 50, y: 50, zoom: 1 };

export function getRenderableImageUrl(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return '';
  if (
    trimmed.startsWith('/')
    || trimmed.startsWith('data:image/')
    || trimmed.startsWith('blob:')
    || trimmed.includes('/api/image-proxy?')
    || isDailyTraceStorageUrl(trimmed)
  ) return trimmed;
  return `/api/image-proxy?url=${encodeURIComponent(trimmed)}`;
}

function cropAxisPosition(offset: number) {
  if (offset === 0) return '50%';
  return `calc(50% ${offset > 0 ? '+' : '-'} ${Math.abs(offset).toFixed(3)}%)`;
}

/**
 * Shared rendering for editorial media crops.
 *
 * object-position alone cannot move an image whose source already has the
 * same aspect ratio as its frame. The explicit left/top offsets preserve the
 * editor's focal point even in that case, while object-position still handles
 * the intrinsic cover crop for wider or taller source images.
 */
export function getEditorialMediaCropImageStyle(crop: EditorialMediaCrop) {
  const normalizedCrop = sanitizeEditorialMediaCrop(crop) ?? DEFAULT_EDITORIAL_MEDIA_CROP;
  const offsetX = (50 - normalizedCrop.x) * (normalizedCrop.zoom - 1);
  const offsetY = (50 - normalizedCrop.y) * (normalizedCrop.zoom - 1);

  return {
    display: 'block' as const,
    height: '100%',
    left: cropAxisPosition(offsetX),
    objectFit: 'cover' as const,
    objectPosition: `${normalizedCrop.x}% ${normalizedCrop.y}%`,
    position: 'absolute' as const,
    top: cropAxisPosition(offsetY),
    transform: `translate(-50%, -50%) scale(${normalizedCrop.zoom})`,
    transformOrigin: 'center center',
    width: '100%',
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function normalizeEditorialMediaValue(value: unknown): string {
  if (typeof value !== 'string') return '';

  const trimmed = value.trim();
  if (!trimmed) return '';

  if (/^data:image\/(?:avif|gif|jpe?g|png|webp);base64,[a-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= MAX_EDITORIAL_DATA_URL_LENGTH ? trimmed : '';
  }

  try {
    const url = new URL(trimmed);
    return url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}

export function normalizeEditorialMediaAttribution(value: unknown): string {
  if (typeof value !== 'string') return '';

  const normalized = value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_EDITORIAL_ATTRIBUTION_LENGTH)
    .trim();

  return normalized.toLowerCase() === 'inserita manualmente' ? '' : normalized;
}

export function getEditorialAuthorSource(
  overrides: EditorialMediaOverrides,
  automaticSource: unknown,
) {
  return getEditorialAuthorManualSource(overrides)
    || normalizeEditorialMediaValue(automaticSource);
}

export function getEditorialAuthorManualSource(overrides: EditorialMediaOverrides) {
  const explicitSource = normalizeEditorialMediaValue(overrides.autore_source);
  if (explicitSource) return explicitSource;

  const legacyOverride = normalizeEditorialMediaValue(overrides.autore);
  return /^data:image\/webp;base64,/i.test(legacyOverride) ? '' : legacyOverride;
}

export function hasEditorialAuthorArtwork(overrides: EditorialMediaOverrides) {
  const activeOverride = normalizeEditorialMediaValue(overrides.autore);
  if (!activeOverride) return false;
  return Boolean(normalizeEditorialMediaValue(overrides.autore_source))
    || /^data:image\/webp;base64,/i.test(activeOverride);
}

export function getEditorialAuthorImage(
  overrides: EditorialMediaOverrides,
  automaticSource: unknown,
) {
  return normalizeEditorialMediaValue(overrides.autore)
    || getEditorialAuthorSource(overrides, automaticSource);
}

/** The poet has an independent image override; automatic metadata belongs only to the automatic photo. */
export function getEditorialPoemMedia(overrides: EditorialMediaOverrides, automatic: ReadingMedia | null): ReadingMedia | null {
  const imageUrl = normalizeEditorialMediaValue(overrides.poesia);
  if (!imageUrl) return automatic;
  const author = normalizeEditorialMediaAttribution(overrides.poesia_artwork_author);
  const title = normalizeEditorialMediaAttribution(overrides.poesia_artwork_title);
  const source = normalizeEditorialMediaAttribution(overrides.poesia_artwork_source);
  const sourceUrl = source.startsWith('https://') ? normalizeEditorialMediaValue(source) : '';
  return { imageUrl, author, title, sourceUrl, license: '', licenseUrl: '', source: 'editorial',
    credit: [author, title, source].filter(Boolean).join(' · ') };
}

export function replaceEditorialAuthorSource(
  overrides: EditorialMediaOverrides,
  source: string,
): EditorialMediaOverrides {
  const next = { ...overrides };
  delete next.autore;
  if (source.trim()) next.autore_source = source;
  else delete next.autore_source;
  return next;
}

export function sanitizeEditorialMediaOverrides(value: unknown): EditorialMediaOverrides {
  if (!isRecord(value)) return {};

  const entries = EDITORIAL_MEDIA_SECTION_IDS.flatMap((section) => {
    const normalized = normalizeEditorialMediaValue(value[section]);
    return normalized ? [[section, normalized] as const] : [];
  });
  const attributionEntries = EDITORIAL_MEDIA_ATTRIBUTION_IDS.flatMap((field) => {
    const normalized = normalizeEditorialMediaAttribution(value[field]);
    return normalized ? [[field, normalized] as const] : [];
  });

  return Object.fromEntries([...entries, ...attributionEntries]) as EditorialMediaOverrides;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function sanitizeEditorialMediaCrop(value: unknown): EditorialMediaCrop | null {
  if (!isRecord(value)) return null;

  const x = Number(value.x);
  const y = Number(value.y);
  const zoom = Number(value.zoom);
  if (![x, y, zoom].every(Number.isFinite)) return null;

  return {
    x: clamp(x, 0, 100),
    y: clamp(y, 0, 100),
    zoom: clamp(zoom, 1, 3),
  };
}

export function sanitizeEditorialMediaCrops(value: unknown): EditorialMediaCrops {
  if (!isRecord(value)) return {};

  const entries = EDITORIAL_MEDIA_CROP_IDS.flatMap((cropId) => {
    const crop = cropId === 'autore_archivio'
      ? isRecord(value[cropId]) ? sanitizeArchivePortraitPosition(value[cropId]) : null
      : sanitizeEditorialMediaCrop(value[cropId]);
    return crop ? [[cropId, crop] as const] : [];
  });

  return Object.fromEntries(entries) as EditorialMediaCrops;
}

/** Persist reveal settings in a namespaced part of the existing crops JSON column. */
export function getStoredEditorialShareReveals(crops: unknown): EditorialShareReveals {
  return sanitizeEditorialShareReveals(isRecord(crops) ? crops.share_reveals : undefined);
}

export function getStoredEditorialShareStyles(crops: unknown): EditorialShareStyles {
  return sanitizeEditorialShareStyles(isRecord(crops) ? crops.share_styles : undefined);
}

export function getStoredQuotePortraitConfig(crops: unknown): QuotePortraitConfig {
  return sanitizeQuotePortraitConfig(isRecord(crops) ? crops.quote_portrait : undefined);
}

export function serializeEditorialMediaCrops(crops: unknown, reveals: unknown, styles?: unknown, portrait?: unknown) {
  const shareReveals = sanitizeEditorialShareReveals(reveals);
  const shareStyles = sanitizeEditorialShareStyles(styles);
  const quotePortrait = sanitizeQuotePortraitConfig(portrait);
  return { ...sanitizeEditorialMediaCrops(crops),
    ...(Object.keys(shareReveals).length ? { share_reveals: shareReveals } : {}),
    ...(Object.keys(shareStyles).length ? { share_styles: shareStyles } : {}),
    ...(Object.keys(quotePortrait).length ? { quote_portrait: quotePortrait } : {}) };
}

export type EditorialMediaPatch = {
  overrides?: unknown;
  crops?: unknown;
  shareReveals?: unknown;
  shareStyles?: unknown;
  quotePortrait?: unknown;
};

/** Omitted sections are preserved verbatim, including legacy/internal JSON. */
export function mergeEditorialMediaPatch(previous: { overrides?: unknown; crops?: unknown } | null, patch: EditorialMediaPatch) {
  const overrides = patch.overrides === undefined
    ? (isRecord(previous?.overrides) ? { ...previous.overrides } : {})
    : sanitizeEditorialMediaOverrides(patch.overrides);
  const crops: Record<string, unknown> = isRecord(previous?.crops) ? { ...previous.crops } : {};
  if (patch.crops !== undefined) {
    for (const key of EDITORIAL_MEDIA_CROP_IDS) delete crops[key];
    Object.assign(crops, sanitizeEditorialMediaCrops(patch.crops));
  }
  for (const [field, key, sanitize] of [
    ['shareReveals', 'share_reveals', sanitizeEditorialShareReveals],
    ['shareStyles', 'share_styles', sanitizeEditorialShareStyles],
    ['quotePortrait', 'quote_portrait', sanitizeQuotePortraitConfig],
  ] as const) {
    if (patch[field] === undefined) continue;
    const value = sanitize(patch[field]);
    delete crops[key];
    if (Object.keys(value).length) crops[key] = value;
  }
  return { overrides, crops };
}

function normalizeDocument(value: unknown): EditorialMediaDocument {
  if (!isRecord(value)) {
    return { overrides: sanitizeEditorialMediaOverrides(value), crops: {} };
  }

  const hasDocumentShape = 'overrides' in value || 'crops' in value || 'shareReveals' in value || 'shareStyles' in value || 'quotePortrait' in value;
  const shareReveals = sanitizeEditorialShareReveals(value.shareReveals ?? getStoredEditorialShareReveals(value.crops));
  const shareStyles = sanitizeEditorialShareStyles(value.shareStyles ?? getStoredEditorialShareStyles(value.crops));
  const quotePortrait = sanitizeQuotePortraitConfig(value.quotePortrait ?? getStoredQuotePortraitConfig(value.crops));
  return {
    overrides: sanitizeEditorialMediaOverrides(hasDocumentShape ? value.overrides : value),
    crops: sanitizeEditorialMediaCrops(hasDocumentShape ? value.crops : {}),
    ...(Object.keys(shareReveals).length ? { shareReveals } : {}),
    ...(Object.keys(shareStyles).length ? { shareStyles } : {}),
    ...(Object.keys(quotePortrait).length ? { quotePortrait } : {}),
  };
}

function readStore(): EditorialMediaStore {
  if (typeof window === 'undefined') return {};

  try {
    const raw = window.localStorage.getItem(EDITORIAL_MEDIA_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!isRecord(parsed)) return {};

    return Object.fromEntries(
      Object.entries(parsed).map(([date, document]) => [date, normalizeDocument(document)])
    );
  } catch {
    return {};
  }
}

export function getEditorialMediaDocument(date: string): EditorialMediaDocument {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { overrides: {}, crops: {} };
  return readStore()[date] ?? { overrides: {}, crops: {} };
}

export function getEditorialMediaOverrides(date: string): EditorialMediaOverrides {
  return getEditorialMediaDocument(date).overrides;
}

export function getEditorialMediaCrops(date: string): EditorialMediaCrops {
  return getEditorialMediaDocument(date).crops;
}

export function saveEditorialMediaDocument(date: string, document: EditorialMediaDocument): boolean {
  if (typeof window === 'undefined' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;

  try {
    const store = readStore();
    const normalized = normalizeDocument(document);
    if (Object.keys(normalized.overrides).length > 0 || Object.keys(normalized.crops).length > 0
      || Object.keys(normalized.shareReveals ?? {}).length > 0 || Object.keys(normalized.shareStyles ?? {}).length > 0
      || Object.keys(normalized.quotePortrait ?? {}).length > 0) {
      store[date] = normalized;
    } else {
      delete store[date];
    }
    window.localStorage.setItem(EDITORIAL_MEDIA_STORAGE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

export function saveEditorialMediaOverrides(date: string, overrides: EditorialMediaOverrides): boolean {
  const current = getEditorialMediaDocument(date);
  return saveEditorialMediaDocument(date, {
    ...current,
    overrides,
  });
}

export function clearEditorialMediaOverrides(date: string): boolean {
  return saveEditorialMediaDocument(date, { overrides: {}, crops: {} });
}
