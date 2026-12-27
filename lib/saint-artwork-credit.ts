import type { SaintArtwork } from './saint-artwork.ts';
import {
  normalizeEditorialMediaAttribution,
  normalizeEditorialMediaValue,
  type EditorialMediaOverrides,
} from './editorial-media.ts';

export interface SaintArtworkCredit {
  kind: 'manual' | 'automatic';
  author: string;
  title: string;
  location: string;
  sourceLabel: string;
  license: string;
  licenseUrl: string;
  href: string;
}

function cleanCreditValue(value: unknown) {
  // Wikimedia Commons extmetadata sometimes appends structured-data
  // statements to the plain title/author, e.g.
  // 'The Apostle Saint John title QS:P1476,en:"..." label QS:Len,"..."'.
  // Keep only the human-readable part before those markers.
  return normalizeEditorialMediaAttribution(value)
    .replace(/\s+(?:title|label)\s+QS:.*$/i, '')
    .replace(/\s+QS:[A-Za-z0-9:]+.*$/i, '')
    .replace(/^["“]|["”]$/g, '')
    .trim();
}

function safeSourceHref(value: unknown, imageUrl: string) {
  const normalized = normalizeEditorialMediaValue(value);
  return normalized.startsWith('https://') && normalized !== imageUrl ? normalized : '';
}

export function buildSaintArtworkCredit(
  artwork: SaintArtwork | null | undefined,
  overrides: EditorialMediaOverrides,
): SaintArtworkCredit | null {
  if (!artwork) return null;

  if (artwork.source === 'manual') {
    const imageUrl = normalizeEditorialMediaValue(overrides.santi);
    if (!imageUrl) return null;

    const author = cleanCreditValue(overrides.santi_artwork_author);
    const title = cleanCreditValue(overrides.santi_artwork_title);
    const location = cleanCreditValue(overrides.santi_artwork_source);
    if (!author && !title && !location) return null;

    return {
      kind: 'manual',
      author,
      title,
      location,
      sourceLabel: '',
      license: '',
      licenseUrl: '',
      href: safeSourceHref(location, imageUrl),
    };
  }

  const sourceLabel = artwork.source === 'met' ? 'The Met' : 'Wikimedia Commons';
  const author = cleanCreditValue(artwork.author);
  const title = cleanCreditValue(artwork.title);
  const license = cleanCreditValue(artwork.license);
  const licenseUrl = normalizeEditorialMediaValue(artwork.licenseUrl);
  const href = safeSourceHref(artwork.sourceUrl, normalizeEditorialMediaValue(artwork.imageUrl));

  if (!author && !title && !license && !sourceLabel) return null;

  return {
    kind: 'automatic',
    author,
    title,
    location: '',
    sourceLabel,
    license,
    licenseUrl,
    href,
  };
}

export function formatSaintArtworkCredit(
  credit: SaintArtworkCredit | null,
  label = 'Iconografia',
) {
  if (!credit) return '';

  const work = credit.author && credit.title
    ? credit.author + ' — ' + credit.title
    : credit.author || credit.title;
  const parts = [
    work,
    credit.location,
    credit.sourceLabel,
    credit.license,
  ].filter(Boolean);

  return parts.length ? label + ': ' + parts.join(' · ') : '';
}

export function getSaintArtworkCreditAccessibleText(
  credit: SaintArtworkCredit,
  label = 'Iconografia',
) {
  return formatSaintArtworkCredit(credit, label);
}
