export const READING_CHAPTERS = {
  parola: { number: '01', label: 'Parola' },
  poesia: { number: '02', label: 'Poesia del giorno' },
  bibbia: { number: '03', label: 'Passaggio biblico' },
  santi: { number: '04', label: 'Santo del giorno' },
  avvenimenti: { number: '05', label: 'Accadde oggi' },
  traccia: { number: '06', label: 'Traccia del giorno' },
  musica: { number: '07', label: 'Musica' },
  cielo: { number: '08', label: 'Foto astronomica del giorno' },
  opera: { number: '09', label: 'Opera del giorno' },
} as const;

export type ReadingChapter = keyof typeof READING_CHAPTERS;

export function readingChapterFromHash(hash: string): ReadingChapter | null {
  const chapter = hash.replace(/^#/u, '');
  return Object.hasOwn(READING_CHAPTERS, chapter) ? chapter as ReadingChapter : null;
}
