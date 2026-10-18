import { AsyncLocalStorage } from 'node:async_hooks';
import path from 'node:path';
import sharp from 'sharp';
import { resolveSharePalette, SHARE_TEXTURES, type SharePalette } from './background.ts';
import { SHARE_FORMATS, SHARE_PALETTES } from './tokens.ts';
import type { ShareRenderOptions, ShareTheme } from './types.ts';

interface BackgroundContext { theme: ShareTheme; palette: SharePalette; luminance?: Uint8Array; width: number; height: number }
// Scope covers measuring, artwork/paper compositing and Satori. Parallel requests
// never mutate global theme tokens or leak their selected palette into another export.
const backgrounds = new AsyncLocalStorage<BackgroundContext>();
export function getRenderPalette(theme: ShareTheme): SharePalette {
  const context = backgrounds.getStore();
  return context?.theme === theme ? context.palette : SHARE_PALETTES[theme];
}
export function getPaperBackground(width: number, height: number, theme: ShareTheme) {
  const context = backgrounds.getStore();
  return context?.theme === theme && context.width === width && context.height === height ? context : undefined;
}

export async function withShareBackground<T>(options: ShareRenderOptions, render: () => Promise<T>): Promise<T> {
  const { width, height } = SHARE_FORMATS[options.format];
  const context: BackgroundContext = { theme: options.theme, palette: resolveSharePalette(options.theme, options.palette), width, height };
  const source = SHARE_TEXTURES[options.texture ?? 'none'].source;
  if (source) {
    const file = path.join(process.cwd(), 'public/images/share-textures', `${source}-${options.format}.webp`);
    const { data, info } = await sharp(file).greyscale().raw().toBuffer({ resolveWithObject: true });
    if (info.width !== width || info.height !== height) throw new Error('Dimensioni texture Share non valide.');
    // Remove the photographed white surface and slow lighting variation. A soft
    // high-pass retains real fibres/relief without a white veil or a colour cast.
    const broad = await sharp(data, { raw: { width, height, channels: 1 } }).blur(24).greyscale().raw().toBuffer();
    context.luminance = Uint8Array.from(data, (value, index) => Math.max(0, Math.min(255, 128 + (value - broad[index]) * 3)));
  }
  return backgrounds.run(context, render);
}
