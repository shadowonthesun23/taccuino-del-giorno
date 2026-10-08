import sharp from 'sharp';
import type { QuotePortraitDarkPreset } from './quote-portrait.ts';
import { SHARE_PALETTES } from './tokens.ts';

const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** Local drawing structure, never a global tonal negative. Operate on the full
 * cleaned scan before the pan crop, so its window cannot generate false outlines.
 * Broad dark fills leave only a restrained wash; lines retain local contrast. */
export async function prepareDarkPortraitInk(pixels: Buffer, width: number, height: number, preset: QuotePortraitDarkPreset = 'auto'): Promise<Buffer> {
  const count = width * height, luminance = Buffer.alloc(count);
  for (let pixel = 0; pixel < count; pixel++) {
    const offset = pixel * 4, alpha = pixels[offset + 3] / 255;
    const light = pixels[offset] * 0.2126 + pixels[offset + 1] * 0.7152 + pixels[offset + 2] * 0.0722;
    luminance[pixel] = Math.round(255 - (255 - light) * alpha);
  }
  const radius = Math.max(2, Math.min(10, Math.min(width, height) / 100));
  const blur = (sigma: number) => sharp(luminance, { raw: { width, height, channels: 1 } })
    .blur(sigma).toColourspace('b-w').raw().toBuffer();
  const [near, wide] = await Promise.all([blur(radius), blur(radius * 3)]);
  const detail = new Float32Array(count), edge = new Float32Array(count), histogram = new Uint32Array(256);
  let marks = 0, dense = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const pixel = y * width + x, shade = 1 - luminance[pixel] / 255;
    if (shade < 0.025) continue;
    // Narrow dark ridges and wider facial features both contribute, while
    // uniform black hair/shadows cannot turn into a luminous solid plate.
    detail[pixel] = Math.max(0, near[pixel] - luminance[pixel], (wide[pixel] - luminance[pixel]) * 0.65) / 255;
    const left = y * width + Math.max(0, x - 1), right = y * width + Math.min(width - 1, x + 1);
    const top = Math.max(0, y - 1) * width + x, bottom = Math.min(height - 1, y + 1) * width + x;
    edge[pixel] = Math.hypot(near[right] - near[left], near[bottom] - near[top]) / 255;
    const response = Math.max(detail[pixel], edge[pixel]);
    if (response > 0.008) { histogram[Math.min(255, Math.round(response * 255))]++; marks++; }
    if (shade > 0.5 && response < 0.02) dense++;
  }
  let percentile = 1, seen = 0;
  for (; percentile < 255; percentile++) { seen += histogram[percentile]; if (seen >= marks * 0.9) break; }
  // Adapt to faint pencil scans without amplifying near-white stock noise.
  const gain = Math.max(2.5, Math.min(16, 0.68 / Math.max(0.04, percentile / 255)));
  const denseFraction = dense / count;
  const wash = preset === 'contours' ? 0 : preset === 'engraving' ? 0.025 : preset === 'chalk' ? 0.08
    : 0.055 - Math.min(0.025, denseFraction * 0.1);
  const strength = preset === 'chalk' ? 0.9 : preset === 'engraving' ? 0.62 : 0.8;
  const ink = Buffer.from(SHARE_PALETTES.dark.muted.slice(1), 'hex'), output = Buffer.alloc(count * 4);
  for (let pixel = 0; pixel < count; pixel++) {
    const offset = pixel * 4, shade = 1 - luminance[pixel] / 255, alpha = pixels[offset + 3] / 255;
    const response = preset === 'contours' ? edge[pixel] * gain * 1.9
      : Math.max(detail[pixel] * gain, edge[pixel] * gain * 1.25);
    const stroke = 1 - Math.exp(-response * (preset === 'chalk' ? 1.7 : preset === 'engraving' ? 1.05 : 1.4));
    const coverage = clamp((stroke * strength + Math.sqrt(shade) * wash) * clamp((shade - 0.025) / 0.1)) * alpha;
    output.set(ink, offset); output[offset + 3] = Math.round(coverage * 255);
  }
  return output;
}

/** Deposit warm light ink with alpha, preserving the dark paper's grain. Source
 * darkness never cuts holes into the face or replaces the paper with black. */
export function blendDarkPortraitInk(paper: Buffer, portrait: Buffer, width: number, portraitWidth: number,
  portraitHeight: number, left: number, top: number): Buffer {
  const output = Buffer.from(paper);
  for (let y = 0; y < portraitHeight; y++) for (let x = 0; x < portraitWidth; x++) {
    const source = (y * portraitWidth + x) * 4, target = ((top + y) * width + left + x) * 3;
    const alpha = portrait[source + 3] / 255;
    for (let channel = 0; channel < 3; channel++) output[target + channel] = Math.round(paper[target + channel]
      + (portrait[source + channel] - paper[target + channel]) * alpha);
  }
  return output;
}
