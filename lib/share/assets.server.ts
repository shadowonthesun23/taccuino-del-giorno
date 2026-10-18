import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import type { Font } from 'satori';
import { SHARE_FONTS, SHARE_PALETTES } from './tokens.ts';
import { getRenderPalette } from './background.server.ts';
import type { ShareRenderOptions } from './types.ts';

/** Tint only the selected export's seal; cached original copies remain unchanged. */
export async function shareAssetsForBackground(assets: ShareAssets, options: ShareRenderOptions): Promise<ShareAssets> {
  if (!options.palette || options.palette === 'original-light' || options.palette === 'original-dark') return assets;
  const colour = Buffer.from(getRenderPalette(options.theme).ink.slice(1), 'hex');
  const { data, info } = await sharp(Buffer.from(assets.sealDataUrl.split(',')[1], 'base64')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let index = 0; index < data.length; index += 4) {
    for (let channel = 0; channel < 3; channel++) data[index + channel] = colour[channel];
  }
  const seal = `data:image/png;base64,${(await sharp(data, { raw: info }).png().toBuffer()).toString('base64')}`;
  return { ...assets, sealDataUrl: seal, darkSealDataUrl: seal };
}

export interface ShareAssets {
  fonts: Font[];
  sealDataUrl: string;
  darkSealDataUrl: string;
  monoDescription: string;
}

let assetsPromise: Promise<ShareAssets> | undefined;
let dayAssetsPromise: Promise<ShareAssets> | undefined;

/** Read existing assets. The dark seal is derived in memory; no master is written. */
export function loadShareAssets(seal: 'editorial' | 'day' = 'editorial'): Promise<ShareAssets> {
  if (seal === 'day') {
    dayAssetsPromise ??= Promise.all([
      loadShareAssets(), readFile(join(process.cwd(), 'public/brand/day-atlas/seals/seal-day.png')).then(createSealRenderCopies),
    ]).then(([assets, copies]) => ({ ...assets, ...copies }));
    return dayAssetsPromise;
  }
  assetsPromise ??= readShareAssets();
  return assetsPromise;
}

async function createSealRenderCopies(seal: Buffer): Promise<Pick<ShareAssets, 'sealDataUrl' | 'darkSealDataUrl'>> {
  // Keep the exact master alpha and silhouette, changing RGB only in memory.
  const { data: darkSealPixels, info } = await sharp(seal).toColourspace('srgb').ensureAlpha()
    .raw().toBuffer({ resolveWithObject: true });
  const ivory = Buffer.from(SHARE_PALETTES.dark.ink.replace('#', ''), 'hex');
  for (let offset = 0; offset < darkSealPixels.length; offset += 4) {
    darkSealPixels[offset] = ivory[0];
    darkSealPixels[offset + 1] = ivory[1];
    darkSealPixels[offset + 2] = ivory[2];
  }
  const darkSeal = await sharp(darkSealPixels, {
    raw: { width: info.width, height: info.height, channels: 4 },
  }).png().toBuffer();
  return {
    sealDataUrl: `data:image/png;base64,${seal.toString('base64')}`,
    darkSealDataUrl: `data:image/png;base64,${darkSeal.toString('base64')}`,
  };
}

async function readShareAssets(): Promise<ShareAssets> {
  const [jane, regular, italic, mono, seal] = await Promise.all([
    readFile(join(process.cwd(), 'public/fonts/JaneAust.ttf')),
    readFile(join(process.cwd(), 'public/fonts/IMFellDoublePica-Regular.ttf')),
    readFile(join(process.cwd(), 'public/fonts/IMFellDoublePica-Italic.ttf')),
    // Official static Regular 400, bundled with its OFL; no OS font or runtime fetch.
    // vercel/geist-font@10dc7658f13c38a474cde201bb09a4617267545b
    readFile(join(process.cwd(), 'public/fonts/GeistMono-Regular.ttf')),
    readFile(join(process.cwd(), 'public/brand/day-atlas/seals/seal-editorial.png')),
  ]);
  const copies = await createSealRenderCopies(seal);
  return {
    fonts: [
      { name: SHARE_FONTS.display, data: jane, weight: 400, style: 'normal' },
      { name: SHARE_FONTS.editorial, data: regular, weight: 400, style: 'normal' },
      { name: SHARE_FONTS.editorial, data: italic, weight: 400, style: 'italic' },
      { name: SHARE_FONTS.mono, data: mono, weight: 400, style: 'normal' },
    ],
    ...copies,
    monoDescription: 'Geist Mono Regular 400 (TTF locale)',
  };
}
