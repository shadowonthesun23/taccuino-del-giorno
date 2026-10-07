import type { SaintShareArtwork, ShareRenderOptions } from './types.ts';
import { paintShareArtwork, prepareShareArtwork } from './artwork.server.ts';
import type { PaperRevealVeil } from './paper-reveal.server.ts';

export type SaintPaperVeil = PaperRevealVeil;
export { shareArtworkCover as saintArtworkCover } from './artwork.server.ts';
export { SHARE_TEAR_VARIANTS as SAINT_TORN_PAPER_VARIANTS, resolveShareReveal as saintTornPaperDesign } from './reveal.ts';
export { paperTearBoundary as saintTornPaperBoundary, paperTearLipBoundary as saintTornPaperLipBoundary,
  paperRevealOpacity as saintPaperOpacity } from './paper-reveal.server.ts';

/** Compatibility entry points: the Saint's approved cover and paper remain identical. */
export async function paintSaintArtwork(bytes: Buffer, artwork: SaintShareArtwork, width: number, height: number, theme: ShareRenderOptions['theme'],
  veil: SaintPaperVeil = { readingRight: width * 0.6, footerTop: height * 0.84 }) {
  return paintShareArtwork(bytes, artwork, width, height, theme, veil, 'material');
}

export async function prepareSaintArtwork(artwork: SaintShareArtwork | undefined) {
  return prepareShareArtwork(artwork, 'Share Santo');
}
