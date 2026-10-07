import sharp from 'sharp';
import { SaintShareName } from '../../components/share/SaintShareDocument.ts';
import type { ShareAssets } from './assets.server.ts';
import { measureShareNodes } from './renderer.server.ts';
import { saintArtworkCover, type SaintPaperVeil } from './saint-image.server.ts';
import { createPaperPixels } from './paper.server.ts';
import { getShareRevealImageCrop } from './reveal.ts';
import { SAINT_TYPE } from './saint.ts';
import { ShareLayoutError, type SaintSharePayload, type SaintShareTitle, type SaintShareArtwork, type ShareRenderOptions } from './types.ts';

// Recovered from 5d641345^ (f67ebca): preserve the online soft paper wash and title fitting.
function smoothstep(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

/** Slow S-shaped displacement, with an airier opening above and a return below. */
export function classicSaintPaperCurve(y: number, width: number, veil: SaintPaperVeil) {
  const top = veil.top ?? 0;
  const phase = Math.max(0, Math.min(1, (y - top) / Math.max(1, veil.footerTop - top)));
  return width * 0.07 * Math.sin((phase - 0.25) * Math.PI * 2);
}

/** Opacity belongs to the paper, never to the image. The continuous left wash
 * protects biography/metadata; only the measured name can cross into the painting. */
export function classicSaintPaperOpacity(x: number, y: number, width: number, theme: ShareRenderOptions['theme'], veil: SaintPaperVeil) {
  const curve = classicSaintPaperCurve(y, width, veil);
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
export async function paintClassicSaintArtwork(bytes: Buffer, artwork: SaintShareArtwork, width: number, height: number, theme: ShareRenderOptions['theme'], veil: SaintPaperVeil = { readingRight: width * 0.6, footerTop: height * 0.84 }) {
  const original = await sharp(bytes, { limitInputPixels: 40_000_000 }).rotate().toBuffer({ resolveWithObject: true });
  const { scaledWidth, scaledHeight, ...region } = saintArtworkCover(original.info.width, original.info.height, width, height, getShareRevealImageCrop(artwork.crop, veil.reveal));
  const background = await sharp(original.data).resize(scaledWidth, scaledHeight, { fit: 'fill' })
    .extract(region).flatten({ background: '#26221e' }).toColourspace('srgb').png().toBuffer();
  const paper = createPaperPixels(width, height, theme);
  const overlay = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const index = (y * width + x) * 4;
    for (let channel = 0; channel < 3; channel++) overlay[index + channel] = paper[(y * width + x) * 3 + channel];
    overlay[index + 3] = Math.round(255 * classicSaintPaperOpacity(x, y, width, theme, veil));
  }
  const png = await sharp(background).composite([{ input: overlay, raw: { width, height, channels: 4 } }]).png().toBuffer();
  return `data:image/png;base64,${png.toString('base64')}`;
}

/** Original one/two-line fitting, with a safe fallback for unusually long names. */
export async function fitClassicSaintShareTitle(payload: SaintSharePayload, options: ShareRenderOptions, readingWidth: number, contentWidth: number, illustrated: boolean, assets: ShareAssets): Promise<SaintShareTitle | undefined> {
  const standard = (payload.saints.length > 1 ? SAINT_TYPE.multipleName : SAINT_TYPE.name)[options.format];
  const widths = [...new Set([readingWidth, Math.max(readingWidth, Math.round(contentWidth * 0.8)),
    Math.max(readingWidth, Math.round(contentWidth * 0.92)), contentWidth])];
  for (const maxLines of [1, 2] as const) {
    const minimum = standard - (maxLines === 1 ? 10 : 16);
    for (let size = standard; size >= minimum; size -= 2) for (const width of widths) {
      const title = { width, size, lineHeight: 1.4, letterSpacing: 0, overArtwork: illustrated && width > readingWidth };
      const measured = await measureShareNodes([SaintShareName(payload, readingWidth, options, title)], contentWidth, assets);
      const height = measured.get('saint-name');
      if (height === undefined) throw new ShareLayoutError('Misura del nome del Santo mancante.');
      // Explicit 1.4 leading and 8+4px padding; allow the measurement's ceil rounding.
      const lines = Math.max(1, Math.ceil((height - 12 - 1) / (size * 1.4)));
      if (lines <= maxLines) return { ...title, lines: lines as 1 | 2, height, top: 0 };
    }
  }
  return undefined;
}
