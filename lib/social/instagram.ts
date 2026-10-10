import type { DatiTaccuino } from '../types';
import type { AuthorMetadata } from '../author-metadata';
import { getAuthorQualification } from '../author-description.ts';
import { getAuthorAnniversaryContext } from '../author-presentation.ts';
import type { SeasonalArtwork } from '../seasonal-artwork';
import type { EditorialMediaCrops, EditorialMediaOverrides } from '../editorial-media';

export const INSTAGRAM_STYLES = ['editoriale', 'riflessivo', 'essenziale'] as const;
export type InstagramStyle = typeof INSTAGRAM_STYLES[number];

export type InstagramDay = {
  date: string;
  data: DatiTaccuino;
  authorMetadata: AuthorMetadata;
  seasonalArtwork: SeasonalArtwork | null;
  editorialMedia?: EditorialMediaOverrides;
  editorialMediaCrops?: EditorialMediaCrops;
};

export function normalizeInstagramHashtag(value: string) {
  const name = value.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}_]/gu, '');
  return name && /\p{L}/u.test(name) ? `#${name}` : '';
}

export function deduplicateInstagramHashtags(values: string[]) {
  const seen = new Set<string>();
  return values.flatMap((value) => {
    const tag = normalizeInstagramHashtag(value);
    const key = tag.toLocaleLowerCase('it-IT');
    if (!tag || seen.has(key)) return [];
    seen.add(key);
    return [tag];
  }).slice(0, 6);
}

export function instagramHashtags(day: InstagramDay) {
  return deduplicateInstagramHashtags([
    'DayAtlas', 'IlGiornoDaCustodire', day.data.autore_giorno || '',
    day.seasonalArtwork?.artist || '',
    day.data.citazione?.testo?.trim() ? 'CitazioneDelGiorno' : '',
  ]);
}

/** Extract only an explicit identification from the saved biography; never summarize it. */
export function instagramAuthorQualification(day: InstagramDay) {
  return getAuthorQualification(day.data.breve_descrizione || '', day.data.autore_giorno);
}

/** Reuse the verified event/gender, or the exact saved anniversary wording. Never guess by name. */
export function instagramAuthorRemembrance(day: InstagramDay) {
  const name = day.data.autore_giorno?.trim();
  if (!name) return '';
  const anniversary = getAuthorAnniversaryContext(day.date, day.authorMetadata, day.data.breve_descrizione || '');
  if (!anniversary) return `Oggi ricordiamo ${name}.`;
  const { kind, year, word } = anniversary;
  const date = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', timeZone: 'UTC' })
    .format(new Date(`${day.date}T12:00:00Z`));
  const qualification = instagramAuthorQualification(day);
  const remembered = `Oggi ricordiamo ${name}${qualification ? `, ${qualification}` : ''}`;
  return word
    ? `${remembered}, ${word} il ${date} ${year}.`
    : `${remembered}, nell’anniversario ${kind === 'birth' ? 'della nascita' : 'della scomparsa'} (${year}).`;
}

export function composeInstagramCaption(day: InstagramDay, thought = '') {
  const quote = day.data.citazione;
  const attribution = [quote?.autore?.trim(), quote?.fonte?.trim()].filter(Boolean).join(', ');
  const artwork = day.seasonalArtwork;
  const artworkCopy = artwork?.title?.trim()
    ? `Opera del giorno: ${artwork.title.trim()}${artwork.artist?.trim() ? `, ${artwork.artist.trim()}` : ''}${artwork.year ? ` (${artwork.year})` : ''}.`
    : '';
  return [
    quote?.testo?.trim() ? `“${quote.testo.trim()}”${attribution ? ` — ${attribution}` : ''}` : '',
    thought.trim(), instagramAuthorRemembrance(day), artworkCopy,
    'dayatlas.vercel.app', instagramHashtags(day).join(' '),
  ].filter(Boolean).join('\n\n');
}
