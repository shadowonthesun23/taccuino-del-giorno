import sharp from 'sharp';
import { isDailyTraceStorageUrl } from '../daily-trace-storage.ts';
import { isImageContentType, MAX_REMOTE_IMAGE_BYTES, trustedImageRedirectUrl, trustedImageUrl } from '../remote-images.ts';
import type { ShareArtwork, ShareTheme } from './types.ts';
import { getShareRevealImageCrop } from './reveal.ts';
import { paintPaperReveal, type PaperRevealVeil } from './paper-reveal.server.ts';
import { paintClassicPaper } from './paper-classic.server.ts';

async function artworkBytes(source: string): Promise<Buffer> {
  if (/^data:image\/(?:avif|gif|jpe?g|png|webp);base64,[a-z0-9+/=]+$/iu.test(source)) {
    if (source.length > 700_000) throw new Error('Iconografia troppo grande.');
    return Buffer.from(source.slice(source.indexOf(',') + 1), 'base64');
  }
  const initial = trustedImageUrl(source) ?? (isDailyTraceStorageUrl(source) ? new URL(source) : null);
  if (!initial) throw new Error('Fonte iconografica non consentita.');
  let url: URL = initial;
  const signal = AbortSignal.timeout(8_000);
  for (let redirects = 0; redirects <= 2; redirects++) {
    const response = await fetch(url, { redirect: 'manual', cache: 'no-store', signal,
      headers: { 'User-Agent': 'TaccuinoDelGiorno/1.0' } });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      const target = location ? new URL(location, url).toString() : '';
      const next: URL | null = trustedImageRedirectUrl(url, location) ?? (isDailyTraceStorageUrl(target) ? new URL(target) : null);
      await response.body?.cancel();
      if (!next || redirects === 2) throw new Error('Redirect iconografico non consentito.');
      url = next;
      continue;
    }
    if (!response.ok || !response.body || !isImageContentType(response.headers.get('content-type'))
      || Number(response.headers.get('content-length')) > MAX_REMOTE_IMAGE_BYTES) {
      await response.body?.cancel();
      throw new Error('Iconografia non disponibile.');
    }
    const reader = response.body.getReader(), chunks: Uint8Array[] = [];
    let length = 0;
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        length += chunk.value.byteLength;
        if (length > MAX_REMOTE_IMAGE_BYTES) throw new Error('Iconografia troppo grande.');
        chunks.push(chunk.value);
      }
    } finally { await reader.cancel(); }
    return Buffer.concat(chunks);
  }
  throw new Error('Iconografia non disponibile.');
}

/** A wider cover canvas puts the saved subject on the right, without moving it into a bottom strip.
 * Editorial pan/zoom still applies to the cover window; only its composition changes. */
export function shareArtworkCover(sourceWidth: number, sourceHeight: number, width: number, height: number, crop: ShareArtwork['crop']) {
  const coverWidth = Math.ceil(width * 1.48);
  const scale = Math.max(coverWidth / sourceWidth, height / sourceHeight) * crop.zoom;
  const scaledWidth = Math.max(coverWidth, Math.ceil(sourceWidth * scale));
  const scaledHeight = Math.max(height, Math.ceil(sourceHeight * scale));
  return { scaledWidth, scaledHeight,
    left: Math.round((scaledWidth - coverWidth) * crop.x / 100),
    top: Math.round((scaledHeight - height) * crop.y / 100), width, height };
}


/** Decode/crop once; Share adjustments remain relative to the saved editorial crop. */
export async function coverShareArtwork(bytes: Buffer, artwork: ShareArtwork, width: number, height: number, veil: PaperRevealVeil) {
  const original = await sharp(bytes, { limitInputPixels: 40_000_000 }).rotate().toBuffer({ resolveWithObject: true });
  const { scaledWidth, scaledHeight, ...region } = shareArtworkCover(original.info.width, original.info.height, width, height, getShareRevealImageCrop(artwork.crop, veil.reveal));
  return sharp(original.data).resize(scaledWidth, scaledHeight, { fit: 'fill' })
    .extract(region).flatten({ background: '#26221e' }).toColourspace('srgb').png().toBuffer();
}

export async function paintShareArtwork(bytes: Buffer, artwork: ShareArtwork, width: number, height: number, theme: ShareTheme,
  veil: PaperRevealVeil, style: 'classic' | 'material') {
  const background = await coverShareArtwork(bytes, artwork, width, height, veil);
  const png = await (style === 'classic' ? paintClassicPaper : paintPaperReveal)(background, width, height, theme, veil);
  return `data:image/png;base64,${png.toString('base64')}`;
}

/** An unavailable image becomes the natural typography-only layout, not a broken frame. */
export async function prepareShareArtwork(artwork: ShareArtwork | undefined, label = 'Share image') {
  if (!artwork) return undefined;
  try {
    const bytes = await artworkBytes(artwork.imageUrl);
    await sharp(bytes, { limitInputPixels: 40_000_000 }).metadata();
    return { bytes };
  } catch (error) {
    console.warn(`${label}: iconografia non disponibile, uso della composizione tipografica.`, error instanceof Error ? error.message : '');
    return undefined;
  }
}
