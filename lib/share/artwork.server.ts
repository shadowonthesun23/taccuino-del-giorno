import sharp from 'sharp';
import { isDailyTraceStorageUrl } from '../daily-trace-storage.ts';
import { isImageContentType, MAX_REMOTE_IMAGE_BYTES, trustedImageRedirectUrl, trustedImageUrl } from '../remote-images.ts';
import type { ShareArtwork, ShareTheme } from './types.ts';
import { normalizeShareReveal, type ShareRevealConfig } from './reveal.ts';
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

/** Keep the right-hand focal window, with a small reserve for pan on both axes.
 * Zoom-out approaches cover with 2% reserve, rather than exposing empty bands.
 * Saved focal coordinates address the inner 80% of travel; Share pan uses all remaining travel separately. */
export function shareArtworkCover(sourceWidth: number, sourceHeight: number, width: number, height: number,
  crop: ShareArtwork['crop'], settings?: ShareRevealConfig) {
  const adjustments = normalizeShareReveal(settings);
  const coverWidth = Math.ceil(width * 1.48);
  const baseScale = Math.max(coverWidth / sourceWidth, height / sourceHeight) * crop.zoom;
  const minimumZoom = Math.max(0.75 * 1.08, 1.02 / crop.zoom);
  const shareZoom = adjustments.imageScale >= 1 ? 1.08 * adjustments.imageScale
    : minimumZoom + (1.08 - minimumZoom) * (adjustments.imageScale - 0.75) / 0.25;
  const scale = baseScale * shareZoom;
  const scaledWidth = Math.ceil(sourceWidth * scale), scaledHeight = Math.ceil(sourceHeight * scale);
  const pan = (anchor: number, maximum: number, offset: number) => Math.round(offset >= 0
    ? anchor * (1 - offset / 50) : anchor + (maximum - anchor) * (-offset / 50));
  const anchorX = (scaledWidth - coverWidth) * (0.1 + 0.8 * crop.x / 100);
  const anchorY = (scaledHeight - height) * (0.1 + 0.8 * crop.y / 100);
  return { scaledWidth, scaledHeight,
    left: pan(anchorX, scaledWidth - width, adjustments.imageOffsetX),
    top: pan(anchorY, scaledHeight - height, adjustments.imageOffsetY), width, height };
}

/** A dedicated photo window, with the Tavola focal point but its own Share scale.
 * A small cover reserve keeps both pan axes usable even at the minimum zoom. */
export function shareArtworkWindowCover(sourceWidth: number, sourceHeight: number, width: number, height: number,
  crop: ShareArtwork['crop'], settings?: ShareRevealConfig) {
  const adjustments = normalizeShareReveal(settings);
  const zoom = adjustments.imageScale >= 1 ? 1.1 * adjustments.imageScale
    : 1.04 + 0.06 * (adjustments.imageScale - 0.75) / 0.25;
  const scale = Math.max(width / sourceWidth, height / sourceHeight) * zoom;
  const scaledWidth = Math.ceil(sourceWidth * scale), scaledHeight = Math.ceil(sourceHeight * scale);
  const pan = (sourceSize: number, windowSize: number, focal: number, offset: number) => {
    const travel = sourceSize - windowSize;
    const anchor = Math.max(travel * 0.1, Math.min(travel * 0.9, sourceSize * focal / 100 - windowSize / 2));
    return Math.round(offset >= 0 ? anchor * (1 - offset / 50) : anchor + (travel - anchor) * (-offset / 50));
  };
  return { scaledWidth, scaledHeight,
    left: pan(scaledWidth, width, crop.x, adjustments.imageOffsetX),
    top: pan(scaledHeight, height, crop.y, adjustments.imageOffsetY), width, height };
}


/** Decode/crop once; Share adjustments remain relative to the saved editorial crop. */
export async function coverShareArtwork(bytes: Buffer, artwork: ShareArtwork, width: number, height: number, veil: PaperRevealVeil,
  transparentWindow = false) {
  const original = await sharp(bytes, { limitInputPixels: 40_000_000 }).rotate().toBuffer({ resolveWithObject: true });
  if (veil.imageArea) {
    const area = veil.imageArea;
    const { scaledWidth, scaledHeight, ...region } = shareArtworkWindowCover(original.info.width, original.info.height,
      area.width, area.height, artwork.crop, veil.reveal);
    const cropped = sharp(original.data).resize(scaledWidth, scaledHeight, { fit: 'fill' }).extract(region);
    const photo = await (transparentWindow ? cropped : cropped.flatten({ background: '#26221e' })).toColourspace('srgb').png().toBuffer();
    return sharp({ create: { width, height, channels: transparentWindow ? 4 : 3,
      background: transparentWindow ? { r: 0, g: 0, b: 0, alpha: 0 } : '#26221e' } })
      .composite([{ input: photo, left: area.left, top: area.top }]).png().toBuffer();
  }
  const { scaledWidth, scaledHeight, ...region } = shareArtworkCover(original.info.width, original.info.height, width, height, artwork.crop, veil.reveal);
  return sharp(original.data).resize(scaledWidth, scaledHeight, { fit: 'fill' })
    .extract(region).flatten({ background: '#26221e' }).toColourspace('srgb').png().toBuffer();
}

export async function paintShareArtwork(bytes: Buffer, artwork: ShareArtwork, width: number, height: number, theme: ShareTheme,
  veil: PaperRevealVeil, style: 'classic' | 'material') {
  const background = await coverShareArtwork(bytes, artwork, width, height, veil, style === 'classic' && !!veil.imageArea);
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
