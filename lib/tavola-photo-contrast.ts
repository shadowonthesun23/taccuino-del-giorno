const linear = (channel: number) => {
  const value = channel / 255;
  return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
};
const luminance = (r: number, g: number, b: number) => .2126 * linear(r) + .7152 * linear(g) + .0722 * linear(b);
export type TavolaInk = 'dark' | 'light';
export const TAVOLA_PHOTO_FOCUS_SATURATION = .68;
export const TAVOLA_PHOTO_FOCUS_CONTRAST = .95;
/** The Figure keeps white captions unless nearly the entire caption area
 * is exceptionally bright. Isolated highlights must not flip its typography. */
export function getTavolaFigureInk(pixels: ArrayLike<number>): TavolaInk {
  let bright = 0, total = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const alpha = pixels[i + 3] / 255;
    total += alpha;
    if (luminance(pixels[i], pixels[i + 1], pixels[i + 2]) > .78) bright += alpha;
  }
  return total > 0 && bright / total >= .95 ? 'dark' : 'light';
}
export type TavolaContentRect = { x: number; y: number; width: number; height: number };
const inks = { dark: [48, 40, 32], light: [255, 248, 237] } as const;

/** Compare both inks across the pixels under a single visible text block.
 * Log scores prevent a few extreme highlights from overruling the rest. */
export function getTavolaPhotoInk(pixels: ArrayLike<number>, mixedInk?: TavolaInk): TavolaInk {
  const dark = luminance(48, 40, 32);
  const light = luminance(255, 248, 237);
  let score = 0;
  let darkPixels = 0, palePixels = 0, weight = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const background = luminance(pixels[i], pixels[i + 1], pixels[i + 2]);
    const contrast = (ink: number) => (Math.max(ink, background) + .05) / (Math.min(ink, background) + .05);
    const alpha = pixels[i + 3] / 255;
    weight += alpha;
    if (background < .12) darkPixels += alpha;
    if (background > .55) palePixels += alpha;
    score += alpha * Math.log(contrast(dark) / contrast(light));
  }
  // On a strongly bipolar photograph, use a consistent ink and a local
  // photographic correction rather than switching on the mean brightness.
  if (mixedInk && darkPixels > weight * .12 && palePixels > weight * .12) return mixedInk;
  return score > 0 ? 'dark' : 'light';
}

/** Find a large photographic/engraved panel inside an embedded pale matte.
 * Only used for trace and music previews, never for portraits or source files.
 * A conservative rejection keeps ordinary edge-to-edge covers unchanged. */
export function getTavolaContentRect(pixels: ArrayLike<number>, width: number, height: number): TavolaContentRect | null {
  const tone = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return luminance(pixels[i], pixels[i + 1], pixels[i + 2]);
  };
  let paleEdges = 0;
  for (let y = 0; y < height; y++) {
    if (tone(0, y) > .65 && tone(width - 1, y) > .65) paleEdges++;
  }
  if (paleEdges < height * .9) return null;
  const longest = (values: boolean[], tolerance: number) => {
    let start = 0, last = -1, best: [number, number] = [0, 0];
    values.forEach((found, i) => {
      if (!found) return;
      if (i - last > tolerance + 1) start = i;
      last = i;
      if (i - start > best[1] - best[0]) best = [start, i];
    });
    return best;
  };
  const rows = Array.from({ length: height }, (_, y) => {
    let dark = 0;
    for (let x = 0; x < width; x++) if (tone(x, y) < .65) dark++;
    return dark / width > .14;
  });
  const [top, bottom] = longest(rows, Math.ceil(height * .025));
  if (bottom - top < height * .35) return null;
  const columns = Array.from({ length: width }, (_, x) => {
    let dark = 0;
    for (let y = top; y <= bottom; y++) if (tone(x, y) < .65) dark++;
    return dark / (bottom - top + 1) > .12;
  });
  const [left, right] = longest(columns, Math.ceil(width * .025));
  if (right - left < width * .5 || left < width * .035 || width - right < width * .035) return null;
  // Inset one sample pixel to leave printed rules outside the preview crop.
  return { x: (left + 1) / width, y: (top + 1) / height,
    width: (right - left - 2) / width, height: (bottom - top - 2) / height };
}

/** Minimum photographic correction needed under an individual text pixel.
 * The output is composited on the photo, with a feathered spatial mask by the
 * caller. It never changes text pixels or paints an opaque caption rectangle. */
export function getTavolaToneAlpha(r: number, g: number, b: number, ink: TavolaInk, ratio = 4.5): number {
  const selected = inks[ink];
  const inkLuminance = luminance(selected[0], selected[1], selected[2]);
  const contrast = (alpha: number) => {
    const target = inks[ink === 'dark' ? 'light' : 'dark'];
    const background = luminance(r + (target[0] - r) * alpha, g + (target[1] - g) * alpha, b + (target[2] - b) * alpha);
    return (Math.max(inkLuminance, background) + .05) / (Math.min(inkLuminance, background) + .05);
  };
  if (contrast(0) >= ratio) return 0;
  let low = 0, high = 1;
  for (let step = 0; step < 9; step++) {
    const middle = (low + high) / 2;
    if (contrast(middle) >= ratio) high = middle;
    else low = middle;
  }
  return high;
}

/** Bound every channel over the CSS saturation/contrast transition. The four
 * corners also cover interrupted transitions, without resampling on hover.
 * CSS filter saturation uses sRGB coefficients, not linear WCAG luminance. */
export function getTavolaPhotoFocusToneAlpha(r: number, g: number, b: number, ink: TavolaInk): number {
  const grey = .213 * r + .715 * g + .072 * b;
  const worst = [r, g, b].map(channel => {
    const values = [TAVOLA_PHOTO_FOCUS_SATURATION, 1].flatMap(saturation =>
      [TAVOLA_PHOTO_FOCUS_CONTRAST, 1].map(contrast =>
        ((grey + (channel - grey) * saturation) - 127.5) * contrast + 127.5));
    return ink === 'light' ? Math.max(...values) : Math.min(...values);
  });
  return getTavolaToneAlpha(worst[0], worst[1], worst[2], ink);
}
