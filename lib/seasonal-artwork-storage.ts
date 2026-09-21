export const SEASONAL_ARTWORK_BUCKET = 'seasonal-artwork';
export const SEASONAL_ARTWORK_MAX_BYTES = 4 * 1024 * 1024;
export const SEASONAL_ARTWORK_MAX_DIMENSION = 6_000;
export const SEASONAL_ARTWORK_MAX_PIXELS = 40_000_000;

export interface SeasonalArtworkStorageAsset {
  path: string;
  url: string;
  originalName?: string;
  byteSize?: number;
  width?: number;
  height?: number;
  isCurrent?: boolean;
}

export function isSeasonalArtworkStoragePath(value: unknown): value is string {
  return typeof value === 'string'
    && /^seasonal\/[a-z0-9][a-z0-9-]{2,100}\/[a-z0-9][a-z0-9-]{2,100}\.webp$/u.test(value);
}

export function getSeasonalArtworkStorageUrl(storagePath: string): string {
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/u, '');
  if (!baseUrl || !isSeasonalArtworkStoragePath(storagePath)) return '';
  return `${baseUrl}/storage/v1/object/public/${SEASONAL_ARTWORK_BUCKET}/${storagePath.split('/').map(encodeURIComponent).join('/')}`;
}
