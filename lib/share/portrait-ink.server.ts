/** Remove the scan's pale stock before multiplying it onto the editorial paper.
 * Estimate stock from near-neutral border samples; preserve dark/chromatic marks.
 * A flood fill only strengthens cleanup in pale areas connected to the perimeter:
 * no geometric edge mask, vignette, blur or invented strokes. Input is resized RGBA. */
export function preparePortraitInk(pixels: Buffer, width: number, height: number): Buffer {
  const count = width * height, stockSamples: number[][] = [[], [], []];
  const band = Math.max(1, Math.min(12, Math.round(Math.min(width, height) * 0.02)));
  const sample = (x: number, y: number) => {
    const offset = (y * width + x) * 4;
    const r = pixels[offset], g = pixels[offset + 1], b = pixels[offset + 2];
    if (pixels[offset + 3] < 128 || Math.min(r, g, b) < 200 || Math.max(r, g, b) - Math.min(r, g, b) > 40) return;
    stockSamples[0].push(r); stockSamples[1].push(g); stockSamples[2].push(b);
  };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (y < band || y >= height - band || x < band || x >= width - band) sample(x, y);
  }
  const stock = stockSamples.map(samples => samples.length < 8 ? 255 : samples.sort((a, b) => a - b)[Math.floor(samples.length * 0.6)]);
  const output = Buffer.from(pixels), pale = new Uint8Array(count), connected = new Uint8Array(count);
  for (let pixel = 0; pixel < count; pixel++) {
    const offset = pixel * 4;
    for (let channel = 0; channel < 3; channel++) output[offset + channel] = Math.min(255, Math.round(pixels[offset + channel] * 255 / stock[channel]));
    const r = output[offset], g = output[offset + 1], b = output[offset + 2];
    const luminance = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255;
    pale[pixel] = luminance >= 0.84 && Math.max(r, g, b) - Math.min(r, g, b) < 32 ? 1 : 0;
  }
  const queue = new Uint32Array(count); let head = 0, tail = 0;
  const visit = (pixel: number) => {
    if (pale[pixel] && !connected[pixel]) { connected[pixel] = 1; queue[tail++] = pixel; }
  };
  for (let x = 0; x < width; x++) { visit(x); visit((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1); }
  while (head < tail) {
    const pixel = queue[head++], x = pixel % width;
    if (x > 0) visit(pixel - 1); if (x + 1 < width) visit(pixel + 1);
    if (pixel >= width) visit(pixel - width); if (pixel + width < count) visit(pixel + width);
  }
  for (let pixel = 0; pixel < count; pixel++) {
    if (!pale[pixel]) continue;
    const offset = pixel * 4;
    const luminance = (output[offset] * 0.2126 + output[offset + 1] * 0.7152 + output[offset + 2] * 0.0722) / 255;
    const start = connected[pixel] ? 0.88 : 0.96, end = connected[pixel] ? 0.985 : 1;
    const t = Math.max(0, Math.min(1, (luminance - start) / (end - start))), amount = t * t * (3 - 2 * t);
    for (let channel = 0; channel < 3; channel++) output[offset + channel] = Math.round(output[offset + channel] + (255 - output[offset + channel]) * amount);
  }
  return output;
}

/** Visible ink, excluding white/transparent scan margins; never changes the drawing. */
export function getPortraitInkBounds(pixels: Buffer, width: number, height: number) {
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const offset = (y * width + x) * 4;
    const coverage = pixels[offset + 3] / 255 * (1 - (pixels[offset] * 0.2126 + pixels[offset + 1] * 0.7152 + pixels[offset + 2] * 0.0722) / 255);
    if (coverage < 0.045) continue;
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  return right < left ? undefined : { left, top, width: right - left + 1, height: bottom - top + 1 };
}
