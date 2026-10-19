import sharp from 'sharp';

function smoothstep(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

function paperHash(index: number, seed: number) {
  let value = Math.imul(index ^ seed, 0x45d9f3b);
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  return ((value ^ (value >>> 16)) >>> 0) / 0xffffffff;
}

// The Saint's material uses the same principle: jittered, unequal noise spans
// and sparse tapered fibres. This contour has no dependency on its card layout.
function paperNoise(position: number, span: number, seed: number) {
  const knot = (index: number) => (index + (paperHash(index, seed ^ 0x68bc21eb) - 0.5) * 0.6) * span;
  let cell = Math.floor(position / span);
  if (position < knot(cell)) cell--;
  else if (position >= knot(cell + 1)) cell++;
  const mix = smoothstep((position - knot(cell)) / (knot(cell + 1) - knot(cell)));
  return (paperHash(cell, seed) * (1 - mix) + paperHash(cell + 1, seed) * mix) * 2 - 1;
}

function edgeProfile(position: number, scale: number, seed: number) {
  const p = position / scale;
  return scale * Math.max(1.5, 6 + 3.5 * paperNoise(p, 137, seed)
    + 1.6 * paperNoise(p, 31, seed ^ 0x137a) + 0.7 * paperNoise(p, 5.3, seed ^ 0x625d)
    + 0.3 * (paperHash(Math.floor(p * 2), seed ^ 0x971b) - 0.5));
}

function edgeFibre(along: number, distance: number, scale: number, seed: number) {
  if (distance >= 0 || distance < -5 * scale) return 0;
  const p = along / scale, cell = Math.floor(p / 23);
  if (paperHash(cell, seed) > 0.2) return 0;
  const root = cell * 23 + 4 + 15 * paperHash(cell, seed ^ 0x764d);
  const length = 1.8 + 3 * paperHash(cell, seed ^ 0x395b);
  const width = 0.35 + 0.45 * paperHash(cell, seed ^ 0x815c);
  const bend = distance / scale * (paperHash(cell, seed ^ 0x352d) - 0.5) * 0.5;
  const thickness = width * (1 - 0.7 * smoothstep(-distance / (scale * length)));
  return (1 - smoothstep((Math.abs(p - root - bend) - thickness / 2 + 0.35) / 0.7))
    * (1 - smoothstep(-distance / (scale * length))) * 0.8;
}

/** Identify the existing pale stock at the corners, never create replacement paper. */
export function cornerPaper(pixels: Buffer, width: number, height: number) {
  const samples: number[][] = [[], [], []];
  const side = Math.max(1, Math.min(width, height, Math.round(Math.min(width, height) * 0.045)));
  for (const [left, top] of [[0, 0], [width - side, 0], [0, height - side], [width - side, height - side]]) {
    for (let y = top; y < top + side; y += 2) for (let x = left; x < left + side; x += 2) {
      const i = (y * width + x) * 4;
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
      if (pixels[i + 3] < 250 || Math.min(r, g, b) < 214 || Math.max(r, g, b) - Math.min(r, g, b) > 30) continue;
      samples[0].push(r); samples[1].push(g); samples[2].push(b);
    }
  }
  if (samples[0].length < 4) return undefined;
  return samples.map(channel => channel.sort((a, b) => a - b)[Math.floor(channel.length / 2)]);
}

/** Full export-resolution alpha only. RGB, including the drawing, stays original.
 * The same restrained material contour is used on all four sides, with no fade.
 * Image mode masks the source directly, independently of corner colours/marks.
 * The default paper mode retains the original behaviour for unconfigured days. */
export async function maskPortraitPaper(original: Buffer, width: number, height: number, mode: 'paper' | 'image' = 'paper') {
  const pixels = Buffer.from(original), alpha = Buffer.alloc(width * height);
  const stock = mode === 'paper' ? cornerPaper(original, width, height) : undefined;
  const scale = Math.max(0.2, Math.min(width, height) / 800);
  if (!stock && mode === 'paper') {
    // A photo without recognisable paper is never treated as blank stock.
    for (let p = 0; p < alpha.length; p++) alpha[p] = original[p * 4 + 3];
    return { pixels, alpha, paperDetected: false };
  }
  const marks = Buffer.alloc(width * height);
  for (let p = 0; mode === 'paper' && stock && p < marks.length; p++) {
    const i = p * 4;
    const distance = Math.max(...stock.map((value, channel) => Math.abs(original[i + channel] - value)));
    if (distance >= 18) marks[p] = 255;
  }
  // Only this protection mask is expanded softly, never the portrait itself.
  const protectedMarks = mode === 'paper' ? await sharp(marks, { raw: { width, height, channels: 1 } })
    .blur(Math.max(0.6, scale * 1.2)).threshold(1).greyscale().raw().toBuffer() : marks;
  const left = Float64Array.from({ length: height }, (_, y) => edgeProfile(y, scale, 0x7a13));
  const right = Float64Array.from({ length: height }, (_, y) => edgeProfile(y, scale, 0x43b9));
  const top = Float64Array.from({ length: width }, (_, x) => edgeProfile(x, scale, 0x9173));
  const bottom = Float64Array.from({ length: width }, (_, x) => edgeProfile(x, scale, 0x625a));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = y * width + x, i = p * 4;
    let coverage = 1;
    if (!protectedMarks[p]) {
      const distances = [x + 0.5 - left[y], width - x - 0.5 - right[y], y + 0.5 - top[x], height - y - 0.5 - bottom[x]];
      const distance = Math.min(...distances), edge = distances.indexOf(distance);
      const fibre = edgeFibre(edge < 2 ? y : x, distance, scale, [0x153a, 0x67b1, 0x4c39, 0x81e7][edge]);
      coverage = Math.max(smoothstep((distance + 0.65) / 1.3), fibre);
    }
    alpha[p] = Math.round(original[i + 3] * coverage);
    pixels[i + 3] = alpha[p];
  }
  return { pixels, alpha, paperDetected: !!stock };
}
