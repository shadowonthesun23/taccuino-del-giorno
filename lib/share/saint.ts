import { sanitizeEditorialMediaCrop, type EditorialMediaCrop, type EditorialMediaOverrides } from '../editorial-media.ts';
import type { SaintArtwork } from '../saint-artwork.ts';
import { buildSaintArtworkCredit, formatSaintArtworkCredit } from '../saint-artwork-credit.ts';
import { getPublicShareUrl } from '../public-urls.ts';
import type { DatiTaccuino } from '../types.ts';
import type { SaintSharePayload, SaintShareTypography } from './types.ts';
import { normalizeShareReveal, type ShareRevealConfig } from './reveal.ts';
import { normalizeShareCardStyleConfig, type ShareCardStyleConfig } from './card-style.ts';

export const SAINT_TYPE = {
  name: { post: 74, story: 80 }, role: 32, biography: 36, lineHeight: 1.45,
  multipleName: { post: 64, story: 70 }, multipleRole: 26,
  secondaryName: 46, credit: 23,
} as const;
export const SAINT_SPACE = { section: 26 } as const;
export const SAINT_STANDARD_TYPOGRAPHY: SaintShareTypography = {
  biographySize: SAINT_TYPE.biography, biographyLineHeight: SAINT_TYPE.lineHeight,
  headerInnerGap: 16, fragmentGap: 12, sectionGap: SAINT_SPACE.section,
  roleSize: SAINT_TYPE.role, secondaryRoleSize: SAINT_TYPE.multipleRole, creditGap: 16,
};
export const SAINT_MIN_BODY_SIZE = 28;

/** Ordered, measured fitting: body first, leading next, secondary spacing next.
 * The standard card is always the first candidate; no content is abbreviated. */
export function saintTypographyCandidates(): SaintShareTypography[] {
  const standard = SAINT_STANDARD_TYPOGRAPHY;
  const candidates: SaintShareTypography[] = [];
  for (let biographySize = standard.biographySize; biographySize >= 32; biographySize--)
    candidates.push({ ...standard, biographySize });
  for (const biographyLineHeight of [1.4, 1.35, 1.3])
    candidates.push({ ...standard, biographySize: 32, biographyLineHeight });
  for (const gap of [14, 12, 10]) candidates.push({ ...standard,
    biographySize: 32, biographyLineHeight: 1.3, headerInnerGap: gap,
    fragmentGap: gap - 4, sectionGap: gap + 8, creditGap: gap + 2,
    roleSize: gap + 18, secondaryRoleSize: gap / 2 + 19,
  });
  const compact = candidates.at(-1)!;
  for (let biographySize = 31; biographySize >= SAINT_MIN_BODY_SIZE; biographySize--) {
    candidates.push({ ...compact, biographySize });
    candidates.push({ ...compact, biographySize, biographyLineHeight: 1.25 });
  }
  return candidates;
}

export interface SaintShareMedia {
  artwork?: SaintArtwork | null;
  overrides?: EditorialMediaOverrides;
  crop?: EditorialMediaCrop;
}

/** Pass the saved biography intact. No editorial abbreviation or generated prose. */
export function createSaintSharePayload(
  day: Pick<DatiTaccuino, 'santi'>,
  options: { date: string; url?: string; saintMedia?: SaintShareMedia; shareReveal?: ShareRevealConfig; shareStyles?: ShareCardStyleConfig },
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
    ...(options.shareReveal ? { shareReveal: normalizeShareReveal(options.shareReveal) } : {}),
    ...(options.shareStyles ? { shareStyles: normalizeShareCardStyleConfig(options.shareStyles) } : {}),
    ...(artwork?.imageUrl ? { artwork: {
      imageUrl: artwork.imageUrl, credit: credit.replace(/^Iconografia:\s*/u, ''),
      // Without an editorial crop, retain the upper subject rather than centre-cropping a portrait.
      crop: sanitizeEditorialMediaCrop(media?.crop) ?? { x: 50, y: 0, zoom: 1 },
    } } : {}),
  };
}
