import { SaintShareName } from '../../components/share/SaintShareDocument.ts';
import type { ShareAssets } from './assets.server.ts';
import { measureShareNodes } from './renderer.server.ts';
import { paintShareArtwork } from './artwork.server.ts';
import type { SaintPaperVeil } from './saint-image.server.ts';
import { SAINT_TYPE } from './saint.ts';
import { ShareLayoutError, type SaintSharePayload, type SaintShareTitle, type SaintShareArtwork, type ShareRenderOptions } from './types.ts';

export { classicPaperCurve as classicSaintPaperCurve, classicPaperOpacity as classicSaintPaperOpacity } from './paper-classic.server.ts';

export async function paintClassicSaintArtwork(bytes: Buffer, artwork: SaintShareArtwork, width: number, height: number, theme: ShareRenderOptions['theme'],
  veil: SaintPaperVeil = { readingRight: width * 0.6, footerTop: height * 0.84 }) {
  return paintShareArtwork(bytes, artwork, width, height, theme, veil, 'classic');
}

/** Original one/two-line fitting, with a safe fallback for unusually long names. */
export async function fitClassicSaintShareTitle(payload: SaintSharePayload, options: ShareRenderOptions, readingWidth: number, contentWidth: number, illustrated: boolean, assets: ShareAssets): Promise<SaintShareTitle | undefined> {
  const standard = (payload.saints.length > 1 ? SAINT_TYPE.multipleName : SAINT_TYPE.name)[options.format];
  const widths = [...new Set([readingWidth, Math.max(readingWidth, Math.round(contentWidth * 0.8)),
    Math.max(readingWidth, Math.round(contentWidth * 0.92)), contentWidth])];
  for (const maxLines of [1, 2] as const) {
    const minimum = standard - (maxLines === 1 ? 10 : 16);
    for (let size = standard; size >= minimum; size -= 2) for (const width of widths) {
      const title = { width, size, lineHeight: 1.4, letterSpacing: 0, overArtwork: illustrated && width > readingWidth };
      const measured = await measureShareNodes([SaintShareName(payload, readingWidth, options, title)], contentWidth, assets);
      const height = measured.get('saint-name');
      if (height === undefined) throw new ShareLayoutError('Misura del nome del Santo mancante.');
      // Explicit 1.4 leading and 8+4px padding; allow the measurement's ceil rounding.
      const lines = Math.max(1, Math.ceil((height - 12 - 1) / (size * 1.4)));
      if (lines <= maxLines) return { ...title, lines: lines as 1 | 2, height, top: 0 };
    }
  }
  return undefined;
}
