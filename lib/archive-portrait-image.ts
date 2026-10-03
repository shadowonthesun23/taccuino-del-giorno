import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { isDailyTraceStorageUrl } from './daily-trace-storage.ts';
import { isImageContentType, MAX_REMOTE_IMAGE_BYTES, trustedImageRedirectUrl, trustedImageUrl } from './remote-images.ts';

// Internal metadata in the existing overrides JSON; never replaces the Home source.
export const ARCHIVE_PORTRAIT_KEY = '__archive_portrait';
export interface ArchivePortraitVariant {
  version: 1 | 2;
  sourceHash: string;
  authorHash?: string;
  dataUrl: string;
}

export function archivePortraitHash(value: string) {
  return createHash('sha256').update(value).digest('hex').slice(0, 16);
}

export function archivePortraitVersion(author: string, updatedAt?: string | null) {
  return archivePortraitHash(`webp-uncropped-320x640-q65-v3:${author}:${updatedAt ?? ''}`);
}

export function readArchivePortraitVariant(value: unknown): ArchivePortraitVariant | null {
  if (!value || typeof value !== 'object') return null;
  const variant = value as Partial<ArchivePortraitVariant>;
  return (variant.version === 1 || variant.version === 2) && typeof variant.sourceHash === 'string'
    && /^[a-f0-9]{16}$/.test(variant.sourceHash)
    && (variant.authorHash === undefined || (typeof variant.authorHash === 'string' && /^[a-f0-9]{16}$/.test(variant.authorHash)))
    && typeof variant.dataUrl === 'string' && variant.dataUrl.length <= 90_000
    && /^data:image\/webp;base64,[a-z0-9+/=]+$/i.test(variant.dataUrl)
    ? variant as ArchivePortraitVariant : null;
}

async function portraitBytes(source: string): Promise<Buffer> {
  if (/^data:image\/(?:avif|gif|jpe?g|png|webp);base64,[a-z0-9+/=]+$/i.test(source)) {
    if (source.length > 700_000) throw new Error('Portrait too large');
    return Buffer.from(source.slice(source.indexOf(',') + 1), 'base64');
  }
  const initialUrl = trustedImageUrl(source) ?? (isDailyTraceStorageUrl(source) ? new URL(source) : null);
  if (!initialUrl) throw new Error('Unsupported portrait source');
  let url: URL = initialUrl;
  const signal = AbortSignal.timeout(5_000);
  for (let redirects = 0; redirects <= 3; redirects++) {
    const response = await fetch(url, {
      redirect: 'manual', signal, cache: 'no-store',
      headers: { 'User-Agent': 'TaccuinoDelGiorno/1.0' },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      const storageRedirect = location ? new URL(location, url).toString() : '';
      const next: URL | null = trustedImageRedirectUrl(url, location)
        ?? (isDailyTraceStorageUrl(storageRedirect) ? new URL(storageRedirect) : null);
      await response.body?.cancel();
      if (!next) throw new Error('Unsupported portrait redirect');
      url = next;
      continue;
    }
    if (!response.ok || !isImageContentType(response.headers.get('content-type')) || !response.body) {
      await response.body?.cancel();
      throw new Error('Portrait unavailable');
    }
    if (Number(response.headers.get('content-length')) > MAX_REMOTE_IMAGE_BYTES) {
      await response.body.cancel();
      throw new Error('Portrait too large');
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > MAX_REMOTE_IMAGE_BYTES) throw new Error('Portrait too large');
        chunks.push(value);
      }
    } finally {
      await reader.cancel();
    }
    return Buffer.concat(chunks);
  }
  throw new Error('Too many portrait redirects');
}

export async function createArchivePortraitVariant(source: string): Promise<ArchivePortraitVariant> {
  const bytes = await portraitBytes(source);
  const thumbnail = await sharp(bytes, { limitInputPixels: 40_000_000 })
    .rotate().resize(320, 640, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 65, effort: 4 }).toBuffer();
  const variant: ArchivePortraitVariant = {
    version: 2, sourceHash: archivePortraitHash(source),
    dataUrl: `data:image/webp;base64,${thumbnail.toString('base64')}`,
  };
  if (!readArchivePortraitVariant(variant)) throw new Error('Thumbnail too large');
  return variant;
}
