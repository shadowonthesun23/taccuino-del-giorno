import sharp from 'sharp';
import { createPaperPixels } from './paper.server.ts';
import type { PaperRevealVeil } from './paper-reveal.server.ts';
import type { ShareTheme } from './types.ts';

// Original Saint soft wash: shared without changing coefficients or raster compositing.
function smoothstep(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

/** Slow S-shaped displacement, with an airier opening above and a return below. */
export function classicPaperCurve(y: number, width: number, veil: PaperRevealVeil) {
  const top = veil.top ?? 0;
  const phase = Math.max(0, Math.min(1, (y - top) / Math.max(1, veil.footerTop - top)));
  return (veil.imageArea?.width ?? width) * 0.07 * Math.sin((phase - 0.25) * Math.PI * 2);
}

/** Opacity belongs to the paper, never to the image. The continuous left wash
 * protects biography/metadata; only the measured name can cross into the painting. */
export function classicPaperOpacity(x: number, y: number, width: number, theme: ShareTheme, veil: PaperRevealVeil) {
  const curve = classicPaperCurve(y, width, veil);
  const washWidth = veil.imageArea?.width ?? width;
  // Bend the broad opening, while keeping its nearly opaque shoulder outside
  // the reading column. No extra narrow strip is used to rescue body contrast.
  const deepWash = smoothstep((x - veil.readingRight + washWidth * 0.18) / (washWidth * 0.62 + curve * 0.9));
  const principalWidth = veil.imageArea ? 0.62 : 0.43;
  const principal = smoothstep((x - veil.readingRight + washWidth * 0.025) / (washWidth * principalWidth + curve * 0.9));
  const opening = deepWash * 0.08 + principal * 0.92;
  let opacity = 1 - opening * (theme === 'light' ? 0.82 : 0.68);
  // The poem keeps all text on intact paper; the wash begins in its photo window.
  if (veil.imageArea) opacity = 1 - (1 - opacity) * smoothstep((x - veil.readingRight) / (washWidth * 0.04));
  if (veil.title && veil.title.width > 0) {
    const title = veil.title;
    const dx = (x - title.left - title.width / 2) / Math.max(1, title.width * 0.75);
    const dy = (y - title.top - title.height / 2) / Math.max(1, title.height * 0.8);
    // A diffuse paper cloud, without a box or a silhouette around the letters.
    const halo = 0.28 * Math.exp(-0.5 * (dx * dx + dy * dy));
    opacity += (1 - opacity) * halo;
  }
  const footer = smoothstep((y - veil.footerTop + washWidth * 0.38) / (washWidth * 0.38));
  return opacity + (1 - opacity) * footer;
}


export async function paintClassicPaper(background: Buffer, width: number, height: number, theme: ShareTheme, veil: PaperRevealVeil) {
  const paper = createPaperPixels(width, height, theme);
  const overlay = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const index = (y * width + x) * 4;
    for (let channel = 0; channel < 3; channel++) overlay[index + channel] = paper[(y * width + x) * 3 + channel];
    overlay[index + 3] = Math.round(255 * classicPaperOpacity(x, y, width, theme, veil));
  }
  const png = await sharp(background).composite([{ input: overlay, raw: { width, height, channels: 4 } }]).png().toBuffer();
  return png;
}
