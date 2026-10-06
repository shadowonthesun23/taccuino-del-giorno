import { sanitizeEditorialMediaCrop, type EditorialMediaCrop, type EditorialMediaOverrides } from '../editorial-media.ts';
import type { SaintArtwork } from '../saint-artwork.ts';
import { buildSaintArtworkCredit, formatSaintArtworkCredit } from '../saint-artwork-credit.ts';
import { getPublicShareUrl } from '../public-urls.ts';
import type { DatiTaccuino } from '../types.ts';
import type { SaintSharePayload } from './types.ts';

export const SAINT_TYPE = {
  name: { post: 74, story: 80 }, role: 32, biography: 36, lineHeight: 1.45,
  multipleName: { post: 64, story: 70 }, multipleRole: 26,
  secondaryName: 46, credit: 23,
} as const;
export const SAINT_SPACE = { section: 26 } as const;

export interface SaintShareMedia {
  artwork?: SaintArtwork | null;
  overrides?: EditorialMediaOverrides;
  crop?: EditorialMediaCrop;
}

/** Pass the saved biography intact. No editorial abbreviation or generated prose. */
export function createSaintSharePayload(
  day: Pick<DatiTaccuino, 'santi'>,
  options: { date: string; url?: string; saintMedia?: SaintShareMedia },
): SaintSharePayload {
  const media = options.saintMedia;
  const overrides = media?.overrides ?? {};
  const artwork = overrides.santi
    ? { imageUrl: overrides.santi, sourceUrl: '', title: '', author: '', license: '', licenseUrl: '', source: 'manual' as const }
    : media?.artwork;
  const credit = formatSaintArtworkCredit(buildSaintArtworkCredit(artwork, overrides));
  return {
    type: 'saint', date: options.date, url: getPublicShareUrl('saint', options.date), seal: 'editorial',
    saints: day.santi.map(saint => ({ name: saint.nome, role: saint.ruolo, years: saint.anni, biography: saint.biografia })),
    ...(artwork?.imageUrl ? { artwork: {
      imageUrl: artwork.imageUrl, credit: credit.replace(/^Iconografia:\s*/u, ''),
      // Without an editorial crop, retain the upper subject rather than centre-cropping a portrait.
      crop: sanitizeEditorialMediaCrop(media?.crop) ?? { x: 50, y: 0, zoom: 1 },
    } } : {}),
  };
}
