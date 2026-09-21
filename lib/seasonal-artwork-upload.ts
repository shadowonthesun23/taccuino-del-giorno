import 'server-only';

import sharp from 'sharp';
import {
  SEASONAL_ARTWORK_MAX_BYTES,
  SEASONAL_ARTWORK_MAX_DIMENSION,
  SEASONAL_ARTWORK_MAX_PIXELS,
} from './seasonal-artwork-storage';

export interface SeasonalArtworkUploadValidation {
  buffer: Buffer;
  byteSize: number;
  width: number;
  height: number;
}

export async function validateSeasonalArtworkUpload(file: File): Promise<
  { ok: true; asset: SeasonalArtworkUploadValidation; originalName: string }
  | { ok: false; error: string }
> {
  if (file.type !== 'image/webp') {
    return { ok: false, error: 'Sono ammessi esclusivamente file WebP.' };
  }
  if (file.size < 1 || file.size > SEASONAL_ARTWORK_MAX_BYTES) {
    return { ok: false, error: 'Il file WebP deve essere inferiore a 4 MB.' };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  try {
    const metadata = await sharp(buffer).metadata();
    const width = metadata.width ?? 0;
    const height = metadata.height ?? 0;
    if (metadata.format !== 'webp') {
      return { ok: false, error: 'Il contenuto del file non è un WebP valido.' };
    }
    if (!width || !height) {
      return { ok: false, error: 'Il WebP non contiene dimensioni leggibili.' };
    }
    if (metadata.pages && metadata.pages > 1) {
      return { ok: false, error: 'I WebP animati non sono supportati.' };
    }
    if (width > SEASONAL_ARTWORK_MAX_DIMENSION || height > SEASONAL_ARTWORK_MAX_DIMENSION) {
      return { ok: false, error: `Le dimensioni massime consentite sono ${SEASONAL_ARTWORK_MAX_DIMENSION} × ${SEASONAL_ARTWORK_MAX_DIMENSION} px.` };
    }
    if (width * height > SEASONAL_ARTWORK_MAX_PIXELS) {
      return { ok: false, error: 'La superficie dell’immagine è troppo grande.' };
    }

    return {
      ok: true,
      originalName: file.name.replace(/\s+/gu, ' ').trim().slice(0, 240) || 'opera.webp',
      asset: { buffer, byteSize: buffer.byteLength, width, height },
    };
  } catch {
    return { ok: false, error: 'Il file WebP è corrotto o non leggibile.' };
  }
}
