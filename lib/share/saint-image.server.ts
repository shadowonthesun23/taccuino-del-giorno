import sharp from 'sharp';
import { isDailyTraceStorageUrl } from '../daily-trace-storage.ts';
import { isImageContentType, MAX_REMOTE_IMAGE_BYTES, trustedImageRedirectUrl, trustedImageUrl } from '../remote-images.ts';
import type { SaintShareArtwork, ShareRenderOptions } from './types.ts';
import { SHARE_PALETTES } from './tokens.ts';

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

export interface SaintInkArea { left: number; top: number; width: number; height: number }

/** Broad, uneven absorption with dry fibres at the margins; no framed silhouette. */
export function saintPaperAlpha(x: number, y: number, width: number, height: number): number {
  const u = x / (width - 1), v = y / (height - 1);
  const edge = (t: number, phase: number) => 0.026 + 0.012 * Math.sin(t * 31 + phase)
    + 0.008 * Math.sin(t * 79 + phase * 2) + 0.004 * Math.sin(t * 193 + phase);
  const distance = Math.min(u - edge(v, 1), 1 - u - edge(v, 3), v - edge(u, 5), 1 - v - edge(u, 7));
  const absorption = smoothstep(distance / 0.21);
  const mass = 0.58 + 0.27 * smoothstep(u) + 0.06 * Math.sin(v * 9 + u * 5);
  const fibre = Math.sin(x * 0.71 + Math.sin(y * 0.11) * 2) * Math.sin(y * 0.39 + x * 0.013);
  const abrasion = 1 - (1 - smoothstep(distance / 0.3)) * (0.12 + 0.14 * Math.max(0, fibre));
  return Math.round(255 * absorption * mass * abrasion);
}

/** Continuous paper wash around measured text blocks, without a visible panel. */
export function saintInkProtection(x: number, y: number, areas: SaintInkArea[], theme: ShareRenderOptions['theme']) {
  let transmission = 1;
  for (const area of areas) {
    const dx = Math.max(area.left - x, 0, x - area.left - area.width);
    const dy = Math.max(area.top - y, 0, y - area.top - area.height);
    transmission = Math.min(transmission, 0.08 + 0.92 * smoothstep(Math.hypot(dx, dy) / 72));
  }
  return theme === 'dark' ? Math.min(1, transmission * 1.1) : transmission;
}

/** Crop uses the same cover, focal x/y and zoom as getEditorialMediaCropImageStyle. */
export async function paintSaintArtwork(bytes: Buffer, artwork: SaintShareArtwork, width: number, height: number, theme: ShareRenderOptions['theme'], inkAreas: SaintInkArea[] = []) {
  const original = await sharp(bytes, { limitInputPixels: 40_000_000 }).rotate().toBuffer({ resolveWithObject: true });
  const scale = Math.max(width / original.info.width, height / original.info.height) * artwork.crop.zoom;
  const scaledWidth = Math.max(width, Math.ceil(original.info.width * scale));
  const scaledHeight = Math.max(height, Math.ceil(original.info.height * scale));
  const { data } = await sharp(original.data).resize(scaledWidth, scaledHeight, { fit: 'fill' })
    .extract({ left: Math.round((scaledWidth - width) * artwork.crop.x / 100),
      top: Math.round((scaledHeight - height) * artwork.crop.y / 100), width, height })
    .toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const paper = Buffer.from(SHARE_PALETTES[theme].paper.slice(1), 'hex');
  let lightness = 0;
  for (let index = 0; index < data.length; index += 4) lightness += (data[index] + data[index + 1] + data[index + 2]) / 3;
  const veil = theme === 'light' ? (lightness / (width * height) < 85 ? 0.12 : 0.07) : 0.06;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const index = (y * width + x) * 4;
    const wash = veil + 0.025 * (1 + Math.sin(x * 0.009 + Math.sin(y * 0.013)));
    for (let channel = 0; channel < 3; channel++) data[index + channel] = Math.round(data[index + channel] * (1 - wash) + paper[channel] * wash);
    data[index + 3] = Math.round(data[index + 3] * saintPaperAlpha(x, y, width, height) / 255
      * saintInkProtection(x, y, inkAreas, theme));
  }
  const png = await sharp(data, { raw: { width, height, channels: 4 } }).png().toBuffer();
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
