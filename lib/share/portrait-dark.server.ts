import type { QuotePortraitDarkPreset } from './quote-portrait.ts';

/** In Dark opaque scan margins are part of the original image. Measure alpha
 * alone so the unchanged signature gap follows the photo rather than its marks. */
export function getDarkPortraitBounds(pixels: Buffer, width: number, height: number) {
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (pixels[(y * width + x) * 4 + 3] < 12) continue;
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  return right < left ? undefined : { left, top, width: right - left + 1, height: bottom - top + 1 };
}

/** Original resized RGBA only: no white removal, inversion, masks, edge extraction
 * or adaptive recolouring. Normal is exact source-over, including opaque whites.
 * Other presets gently combine the source with actual textured paper pixels. */
export function blendDarkPortraitPixels(paper: Buffer, portrait: Buffer, width: number, portraitWidth: number,
  portraitHeight: number, left: number, top: number, preset: QuotePortraitDarkPreset = 'normal'): Buffer {
  const output = Buffer.from(paper);
  for (let y = 0; y < portraitHeight; y++) for (let x = 0; x < portraitWidth; x++) {
    const source = (y * portraitWidth + x) * 4, target = ((top + y) * width + left + x) * 3;
    const alpha = portrait[source + 3] / 255 * (preset === 'soft' ? 0.82 : preset === 'deep' ? 0.94 : 1);
    for (let channel = 0; channel < 3; channel++) {
      const original = portrait[source + channel] / 255, backdrop = paper[target + channel] / 255;
      let colour = original;
      if (preset === 'paper') {
        // A small soft-light contribution, while the original still supplies 82%.
        const d = backdrop <= 0.25 ? ((16 * backdrop - 12) * backdrop + 4) * backdrop : Math.sqrt(backdrop);
        const softLight = original <= 0.5 ? backdrop - (1 - 2 * original) * backdrop * (1 - backdrop)
          : backdrop + (2 * original - 1) * (d - backdrop);
        colour = original * 0.82 + softLight * 0.18;
      } else if (preset === 'deep') {
        // Restrained multiply contribution; never replace the photo with pure multiply.
        colour = original * 0.72 + original * backdrop * 0.28;
      }
      output[target + channel] = Math.round(paper[target + channel] + (colour * 255 - paper[target + channel]) * alpha);
    }
  }
  return output;
}
