import { getAuthorShortDescription, sanitizeAuthorDescription } from './author-description.ts';
import { getAuthorAnniversary, type AuthorAnniversary, type AuthorBiographicalMetadata } from './author-metadata.ts';
import { t } from './translation.ts';
import type { LanguageCode } from './types';

type AnniversaryWord = 'nato' | 'nata' | 'scomparso' | 'scomparsa';
export type AuthorAnniversaryContext = AuthorAnniversary & { word: AnniversaryWord | null };

/** Share the verified event and grammatical form with Social. No name-based gender inference. */
export function getAuthorAnniversaryContext(
  date: string | undefined,
  metadata: AuthorBiographicalMetadata | undefined,
  description: string,
): AuthorAnniversaryContext | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/u.test(date)) return null;
  const parsedDate = new Date(`${date}T12:00:00Z`);
  if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) return null;
  const anniversary = metadata ? getAuthorAnniversary(date, metadata) : null;
  const saved = /^(Nato|Nata|Scomparso|Scomparsa) in (?:questo giorno|questa data) nel (\d{4})\b/iu
    .exec(sanitizeAuthorDescription(description).trim());
  const savedWord = saved?.[1].toLocaleLowerCase('it-IT') as AnniversaryWord | undefined;
  const savedKind = savedWord ? /^nat/u.test(savedWord) ? 'birth' : 'death' : null;
  const savedYear = saved?.[2];
  const kind = anniversary?.kind || savedKind;
  const year = anniversary?.year || savedYear;
  if (!kind || !year) return null;
  if (!anniversary) {
    const lifeDate = kind === 'birth' ? metadata?.birthDate : metadata?.deathDate;
    // A saved deictic phrase cannot override a known date that does not match this day.
    if (lifeDate && (/^\d{4}-\d{2}-\d{2}$/u.test(lifeDate) || /^\d{4}$/u.test(lifeDate) && lifeDate !== year)) return null;
  }
  const matchingSaved = savedWord && savedYear === year && savedKind === kind;
  const gender = metadata?.gender || 'unknown';
  const word = gender === 'unknown'
    ? matchingSaved ? savedWord : null
    : kind === 'birth' ? gender === 'female' ? 'nata' : 'nato' : gender === 'female' ? 'scomparsa' : 'scomparso';
  return { kind, year, word };
}

export function getAuthorAnniversarySentence(context: AuthorAnniversaryContext | null, language: LanguageCode = 'IT'): string {
  if (!context) return '';
  const key = context.word
    ? { nato: 'authorBornMale', nata: 'authorBornFemale', scomparso: 'authorDiedMale', scomparsa: 'authorDiedFemale' }[context.word]
    : context.kind === 'birth' ? 'authorBirthAnniversary' : 'authorDeathAnniversary';
  return t(key, language).replace('{year}', context.year);
}

/** Join complete qualification and anniversary sentences; never truncate either one. */
export function getAuthorShortPresentation(
  description: string,
  { authorName = '', date, metadata, language = 'IT' }: {
    authorName?: string;
    date?: string;
    metadata?: AuthorBiographicalMetadata;
    language?: LanguageCode;
  } = {},
): string {
  const anniversary = getAuthorAnniversarySentence(getAuthorAnniversaryContext(date, metadata, description), language);
  const qualification = getAuthorShortDescription(description, authorName);
  return [qualification, anniversary === qualification ? '' : anniversary].filter(Boolean).join(' ');
}
