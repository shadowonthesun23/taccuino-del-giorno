import type { SeasonalArtwork } from './seasonal-artwork.ts';

export function normalizeSeasonalArtworkSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('it-IT')
    .trim()
    .replace(/\s+/gu, ' ');
}

export function filterSeasonalArtworkSearch<T extends Pick<SeasonalArtwork, 'title' | 'artist' | 'year'>>(
  artworks: readonly T[],
  query: string,
): T[] {
  const normalizedQuery = normalizeSeasonalArtworkSearchText(query);
  if (!normalizedQuery) return [...artworks];

  return artworks.filter((artwork) => [artwork.title, artwork.artist, artwork.year]
    .some((value) => normalizeSeasonalArtworkSearchText(value).includes(normalizedQuery)));
}
