import type { DatiTaccuino } from '../types';
import type { AuthorMetadata } from '../author-metadata';
import { getAuthorAnniversary } from '../author-metadata.ts';
import type { SeasonalArtwork } from '../seasonal-artwork';

export const INSTAGRAM_STYLES = ['editoriale', 'riflessivo', 'essenziale'] as const;
export type InstagramStyle = typeof INSTAGRAM_STYLES[number];

export type InstagramDay = {
  date: string;
  data: DatiTaccuino;
  authorMetadata: AuthorMetadata;
  seasonalArtwork: SeasonalArtwork | null;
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
  let opening = day.data.breve_descrizione?.trim().replace(/\s+/gu, ' ') || '';
  const name = day.data.autore_giorno?.trim().replace(/\s+/gu, ' ');
  const escapedName = name?.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const anchor = escapedName
    ? new RegExp(`(?<![\\p{L}\\p{N}])${escapedName}(?=\\s)`, 'iu').exec(opening)
    : null;
  if (anchor) {
    // Ignore the complete chronological/geographical preamble, including its commas.
    opening = opening.slice(anchor.index + anchor[0].length).trimStart();
  } else {
    // Preserve the conservative fallback for biographies that omit the author's name.
    opening = opening.replace(/^(?:Nato|Nata|Scomparso|Scomparsa)\b[^.!?…]*?,\s*/iu, '');
  }
  const identification = /^(?:è stato|è stata|fu)\s+(.+)/iu.exec(opening)?.[1];
  if (!identification) return '';
  const qualification = identification.split(/[.!?…]/u, 1)[0]
    .split(/,\s+(?:figura\b|tra le figure\b|celebre\b|considerat[oa]\b)/iu, 1)[0].trim();
  // Keep a short, complete phrase: do not truncate a long identification by character count.
  if (qualification.length < 15 || qualification.length > 110 || /[<>:;\n]/u.test(qualification)
    || /[,–—-]$/u.test(qualification)) return '';
  return qualification;
}

/** Reuse the verified event/gender, or the exact saved anniversary wording. Never guess by name. */
export function instagramAuthorRemembrance(day: InstagramDay) {
  const name = day.data.autore_giorno?.trim();
  if (!name) return '';
  const anniversary = getAuthorAnniversary(day.date, day.authorMetadata);
  const saved = /^(Nato|Nata) in questo giorno nel (\d{4})\b|^(Scomparso|Scomparsa) in questa data nel (\d{4})\b/iu
    .exec(day.data.breve_descrizione?.trim() || '');
  const savedWord = saved?.[1] || saved?.[3];
  const savedYear = saved?.[2] || saved?.[4];
  const kind = anniversary?.kind || (savedWord ? /^nat/iu.test(savedWord) ? 'birth' : 'death' : null);
  const year = anniversary?.year || savedYear;
  if (!kind || !year) return `Oggi ricordiamo ${name}.`;
  const gender = day.authorMetadata.gender;
  const matchingSaved = savedWord && savedYear === year
    && (/^nat/iu.test(savedWord) ? 'birth' : 'death') === kind;
  const word = gender === 'unknown'
    ? matchingSaved ? savedWord.toLocaleLowerCase('it-IT') : ''
    : kind === 'birth' ? gender === 'female' ? 'nata' : 'nato' : gender === 'female' ? 'scomparsa' : 'scomparso';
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
