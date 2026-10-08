import sharp from 'sharp';
import type { QuotePortraitDarkPreset } from './quote-portrait.ts';
import { SHARE_PALETTES } from './tokens.ts';

const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** Remove only light stock connected to the scan perimeter. Enclosed highlights
 * belong to the face: turning those transparent would leave negative dark holes.
 * Feather inward, never grow a glowing contour outside the original marks. */
async function portraitMatte(pixels: Buffer, light: Buffer, width: number, height: number): Promise<Buffer> {
  const count = width * height, exterior = new Uint8Array(count), queue = new Uint32Array(count);
  let head = 0, tail = 0;
  const visit = (pixel: number) => {
    if (!exterior[pixel] && (pixels[pixel * 4 + 3] < 8 || light[pixel] >= 244)) {
      exterior[pixel] = 1; queue[tail++] = pixel;
    }
  };
  for (let x = 0; x < width; x++) { visit(x); visit((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1); }
  while (head < tail) {
    const pixel = queue[head++], x = pixel % width;
    if (x > 0) visit(pixel - 1);
    if (x < width - 1) visit(pixel + 1);
    if (pixel >= width) visit(pixel - width);
    if (pixel + width < count) visit(pixel + width);
  }
  const matte = Buffer.alloc(count);
  for (let pixel = 0; pixel < count; pixel++) matte[pixel] = exterior[pixel] ? 0 : pixels[pixel * 4 + 3];
  const feather = await sharp(matte, { raw: { width, height, channels: 1 } })
    .blur(0.7).toColourspace('b-w').raw().toBuffer();
  for (let pixel = 0; pixel < count; pixel++) matte[pixel] = exterior[pixel] ? 0 : Math.min(matte[pixel], feather[pixel]);
  return matte;
}

/** Automatic is source selection, not a fourth brightness level. Dense shadows
 * or colour favour the natural transfer; faint pencil favours chalk. */
export function chooseAutomaticDarkPreset(pixels: Buffer, light: Buffer, local: Buffer): Exclude<QuotePortraitDarkPreset, 'auto'> {
  let marks = 0, coloured = 0, dense = 0, faint = 0;
  for (let pixel = 0; pixel < light.length; pixel++) {
    const offset = pixel * 4;
    if (pixels[offset + 3] < 32 || light[pixel] > 239) continue;
    marks++;
    if (Math.max(pixels[offset], pixels[offset + 1], pixels[offset + 2]) - Math.min(pixels[offset], pixels[offset + 1], pixels[offset + 2]) > 24) coloured++;
    if (light[pixel] < 110 && local[pixel] < 130) dense++;
    if (light[pixel] > 150) faint++;
  }
  if (!marks || coloured / marks > 0.08 || dense / marks > 0.45) return 'normal';
  return faint / marks > 0.65 ? 'chalk' : 'engraving';
}

/** Work on the full cleaned scan before pan/crop. All final transfers preserve
 * positive tonal order: original eyes/hair stay darker than facial highlights.
 * Chalk uses inverted density internally, then rebalances it into a warm
 * positive drawing; engraving darkens only local ridges, without absolute edges. */
export async function prepareDarkPortraitInk(pixels: Buffer, width: number, height: number, preset: QuotePortraitDarkPreset = 'normal'): Promise<Buffer> {
  const count = width * height, light = Buffer.alloc(count), histogram = new Uint32Array(256);
  let marks = 0;
  for (let pixel = 0; pixel < count; pixel++) {
    const offset = pixel * 4;
    light[pixel] = pixels[offset + 3] < 8 ? 255
      : Math.round(pixels[offset] * 0.2126 + pixels[offset + 1] * 0.7152 + pixels[offset + 2] * 0.0722);
    if (pixels[offset + 3] >= 32 && light[pixel] < 244) { histogram[255 - light[pixel]]++; marks++; }
  }
  const blur = (sigma: number) => sharp(light, { raw: { width, height, channels: 1 } })
    .blur(sigma).toColourspace('b-w').raw().toBuffer();
  const radius = Math.max(2, Math.min(8, Math.min(width, height) / 100));
  const [matte, local] = await Promise.all([portraitMatte(pixels, light, width, height),
    preset === 'auto' || preset === 'engraving' ? blur(radius) : undefined]);
  const selected = preset === 'auto' ? chooseAutomaticDarkPreset(pixels, light, local!) : preset;
  const soft = selected === 'engraving' ? await blur(0.65) : undefined;
  let blackPoint = 1, seen = 0;
  for (; blackPoint < 255; blackPoint++) { seen += histogram[blackPoint]; if (seen >= marks * 0.95) break; }
  const densityRange = Math.max(0.2, blackPoint / 255);
  const paper = Buffer.from(SHARE_PALETTES.dark.paper.slice(1), 'hex');
  const ink = Buffer.from(SHARE_PALETTES.dark.muted.slice(1), 'hex'), output = Buffer.alloc(count * 4);
  for (let pixel = 0; pixel < count; pixel++) {
    if (!matte[pixel]) continue;
    const offset = pixel * 4;
    let tone = light[pixel] / 255, opacity = 0.84;
    if (selected === 'chalk') {
      const invertedDensity = clamp((255 - light[pixel]) / 255 / densityRange);
      tone = 1 - Math.sqrt(invertedDensity);
      opacity = 0.8 + 0.04 * invertedDensity;
    } else if (selected === 'engraving') {
      const ridge = Math.max(0, local![pixel] - soft![pixel]) / 255;
      tone = Math.pow(clamp(soft![pixel] / 255 - Math.min(0.18, ridge * 0.35)), 0.85);
      opacity = 0.68;
    }
    for (let channel = 0; channel < 3; channel++) {
      const floor = paper[channel] + (ink[channel] - paper[channel]) * (selected === 'normal' ? 0.25 : selected === 'chalk' ? 0.42 : 0.32);
      const value = selected === 'normal' ? pixels[offset + channel] / 255 : tone;
      output[offset + channel] = Math.round(floor + (ink[channel] - floor) * value);
    }
    output[offset + 3] = Math.round(matte[pixel] * opacity);
  }
  return output;
}

/** Deposit ink with alpha, preserving the dark paper's grain. */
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
