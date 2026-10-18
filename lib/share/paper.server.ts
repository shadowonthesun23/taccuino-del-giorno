import { SHARE_PALETTES, SHARE_PAPER } from './tokens.ts';
import type { ShareTheme } from './types.ts';
import { getPaperBackground } from './background.server.ts';

function paperNoise(x: number, y: number): number {
  let hash = Math.imul(x, 374761393) + Math.imul(y, 668265263) + 0x1a71a5;
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  return ((hash ^ (hash >>> 16)) >>> 0) / 0xffffffff * 2 - 1;
}

function softPaperNoise(x: number, y: number, scaleX: number, scaleY: number): number {
  const gridX = x / scaleX;
  const gridY = y / scaleY;
  const cellX = Math.floor(gridX);
  const cellY = Math.floor(gridY);
  const dx = gridX - cellX;
  const dy = gridY - cellY;
  const sx = dx * dx * (3 - 2 * dx);
  const sy = dy * dy * (3 - 2 * dy);
  const top = paperNoise(cellX, cellY) * (1 - sx) + paperNoise(cellX + 1, cellY) * sx;
  const bottom = paperNoise(cellX, cellY + 1) * (1 - sx) + paperNoise(cellX + 1, cellY + 1) * sx;
  return top * (1 - sy) + bottom * sy;
}

/** Subtle paper grain, fibres and broad tonal variation, with a fixed seed. */
export function createPaperPixels(width: number, height: number, theme: ShareTheme): Buffer {
  const background = getPaperBackground(width, height, theme);
  const colour = Buffer.from((background?.palette ?? SHARE_PALETTES[theme]).paper.replace('#', ''), 'hex');
  const texture = SHARE_PAPER[theme];
  const pixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const variation = paperNoise(x, y) * texture.grain
      + softPaperNoise(x, y, 18, 3) * texture.fibres
      + softPaperNoise(x, y, 128, 128) * texture.mottling;
    const offset = (y * width + x) * 3;
    for (let channel = 0; channel < 3; channel += 1) {
      const detail = background?.luminance ? (background.luminance[y * width + x] - 128) / 128 : 0;
      // Multiplicative modulation keeps RGB ratios (hue) and the dark base.
      const modulation = 1 + detail * (theme === 'dark' ? 0.42 : 0.10);
      pixels[offset + channel] = Math.max(0, Math.min(255, Math.round((colour[channel] + variation) * modulation)));
    }
  }
  return pixels;
}
