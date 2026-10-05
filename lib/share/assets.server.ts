import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import type { Font } from 'satori';
import { SHARE_FONTS, SHARE_PALETTES } from './tokens.ts';

export interface ShareAssets {
  fonts: Font[];
  sealDataUrl: string;
  darkSealDataUrl: string;
  monoDescription: string;
}

let assetsPromise: Promise<ShareAssets> | undefined;

/** Read existing assets. The dark seal is derived in memory; no master is written. */
export function loadShareAssets(): Promise<ShareAssets> {
  assetsPromise ??= readShareAssets();
  return assetsPromise;
}

async function readShareAssets(): Promise<ShareAssets> {
  const monoPath = process.env.SHARE_MONO_FONT_PATH
    || (process.platform === 'darwin' ? '/System/Library/Fonts/Supplemental/Courier New.ttf' : '');
  if (!monoPath) {
    throw new Error('Il renderer locale richiede un monospace di sistema: configurare SHARE_MONO_FONT_PATH senza aggiungere font al progetto.');
  }
  const [jane, regular, italic, mono, seal] = await Promise.all([
    readFile(join(process.cwd(), 'public/fonts/JaneAust.ttf')),
    readFile(join(process.cwd(), 'public/fonts/IMFellDoublePica-Regular.ttf')),
    readFile(join(process.cwd(), 'public/fonts/IMFellDoublePica-Italic.ttf')),
    // This font belongs to the local operating system, not a deployable asset.
    // Excluding its configurable path from tracing avoids tracing the whole repo.
    readFile(/* turbopackIgnore: true */ monoPath),
    readFile(join(process.cwd(), 'public/brand/day-atlas/seals/seal-editorial.png')),
  ]);
  // Only the render copy changes colour. Keep the original alpha, dimensions and
  // distressed silhouette, with no rectangle, shadow or additional background.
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
    fonts: [
      { name: SHARE_FONTS.display, data: jane, weight: 400, style: 'normal' },
      { name: SHARE_FONTS.editorial, data: regular, weight: 400, style: 'normal' },
      { name: SHARE_FONTS.editorial, data: italic, weight: 400, style: 'italic' },
      { name: SHARE_FONTS.mono, data: mono, weight: 400, style: 'normal' },
    ],
    sealDataUrl: `data:image/png;base64,${seal.toString('base64')}`,
    darkSealDataUrl: `data:image/png;base64,${darkSeal.toString('base64')}`,
    monoDescription: process.env.SHARE_MONO_FONT_PATH ? 'Monospace di sistema configurato' : 'Courier New del sistema',
  };
}
