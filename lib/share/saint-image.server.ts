import sharp from 'sharp';
import { isDailyTraceStorageUrl } from '../daily-trace-storage.ts';
import { isImageContentType, MAX_REMOTE_IMAGE_BYTES, trustedImageRedirectUrl, trustedImageUrl } from '../remote-images.ts';
import type { SaintShareArtwork, ShareRenderOptions } from './types.ts';
import { createPaperPixels } from './paper.server.ts';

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

function smoothstep(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

export interface SaintPaperVeil {
  readingRight: number;
  footerTop: number;
  top?: number;
  title?: { left: number; top: number; width: number; height: number };
}

/** A wider cover canvas puts the saved subject on the right, without moving it into a bottom strip.
 * Editorial pan/zoom still applies to the cover window; only its composition changes. */
export function saintArtworkCover(sourceWidth: number, sourceHeight: number, width: number, height: number, crop: SaintShareArtwork['crop']) {
  const coverWidth = Math.ceil(width * 1.48);
  const scale = Math.max(coverWidth / sourceWidth, height / sourceHeight) * crop.zoom;
  const scaledWidth = Math.max(coverWidth, Math.ceil(sourceWidth * scale));
  const scaledHeight = Math.max(height, Math.ceil(sourceHeight * scale));
  return { scaledWidth, scaledHeight,
    left: Math.round((scaledWidth - coverWidth) * crop.x / 100),
    top: Math.round((scaledHeight - height) * crop.y / 100), width, height };
}

/** Slow S-shaped displacement, with an airier opening above and a return below. */
export function saintPaperCurve(y: number, width: number, veil: SaintPaperVeil) {
  const top = veil.top ?? 0;
  const phase = Math.max(0, Math.min(1, (y - top) / Math.max(1, veil.footerTop - top)));
  return width * 0.07 * Math.sin((phase - 0.25) * Math.PI * 2);
}

/** Opacity belongs to the paper, never to the image. The continuous left wash
 * protects biography/metadata; only the measured name can cross into the painting. */
export function saintPaperOpacity(x: number, y: number, width: number, theme: ShareRenderOptions['theme'], veil: SaintPaperVeil) {
  const curve = saintPaperCurve(y, width, veil);
  // Bend the broad opening, while keeping its nearly opaque shoulder outside
  // the reading column. No extra narrow strip is used to rescue body contrast.
  const deepWash = smoothstep((x - veil.readingRight + width * 0.18) / (width * 0.62 + curve * 0.9));
  const principal = smoothstep((x - veil.readingRight + width * 0.025) / (width * 0.43 + curve * 0.9));
  const opening = deepWash * 0.08 + principal * 0.92;
  let opacity = 1 - opening * (theme === 'light' ? 0.82 : 0.68);
  if (veil.title && veil.title.width > 0) {
    const title = veil.title;
    const dx = (x - title.left - title.width / 2) / Math.max(1, title.width * 0.75);
    const dy = (y - title.top - title.height / 2) / Math.max(1, title.height * 0.8);
    // A diffuse paper cloud, without a box or a silhouette around the letters.
    const halo = 0.28 * Math.exp(-0.5 * (dx * dx + dy * dy));
    opacity += (1 - opacity) * halo;
  }
  const footer = smoothstep((y - veil.footerTop + width * 0.38) / (width * 0.38));
  return opacity + (1 - opacity) * footer;
}

/** Opaque, full-card cover image, then the existing textured paper as a separate RGBA veil. */
export async function paintSaintArtwork(bytes: Buffer, artwork: SaintShareArtwork, width: number, height: number, theme: ShareRenderOptions['theme'], veil: SaintPaperVeil = { readingRight: width * 0.6, footerTop: height * 0.84 }) {
  const original = await sharp(bytes, { limitInputPixels: 40_000_000 }).rotate().toBuffer({ resolveWithObject: true });
  const { scaledWidth, scaledHeight, ...region } = saintArtworkCover(original.info.width, original.info.height, width, height, artwork.crop);
  const background = await sharp(original.data).resize(scaledWidth, scaledHeight, { fit: 'fill' })
    .extract(region).flatten({ background: '#26221e' }).toColourspace('srgb').png().toBuffer();
  const paper = createPaperPixels(width, height, theme);
  const overlay = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const index = (y * width + x) * 4;
    for (let channel = 0; channel < 3; channel++) overlay[index + channel] = paper[(y * width + x) * 3 + channel];
    overlay[index + 3] = Math.round(255 * saintPaperOpacity(x, y, width, theme, veil));
  }
  const png = await sharp(background).composite([{ input: overlay, raw: { width, height, channels: 4 } }]).png().toBuffer();
  return `data:image/png;base64,${png.toString('base64')}`;
}

/** An unavailable image becomes the natural typography-only layout, not a broken frame. */
export async function prepareSaintArtwork(artwork: SaintShareArtwork | undefined) {
  if (!artwork) return undefined;
  try {
    const bytes = await artworkBytes(artwork.imageUrl);
    await sharp(bytes, { limitInputPixels: 40_000_000 }).metadata();
    return { bytes };
  } catch (error) {
    console.warn('Share Santo: iconografia non disponibile, uso della composizione tipografica.', error instanceof Error ? error.message : '');
    return undefined;
  }
}
