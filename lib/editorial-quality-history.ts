import { editorialDaysAgo, normalizeEditorialIdentity } from './editorial-heuristics.ts';
import type { RecentMusicHistoryEntry } from './music-history.ts';

export type RecentEditorialWord = { date: string; word: string };
export type RecentEditorialPoem = { date: string; author: string; source: string };
export type RecentEditorialAuthor = { date: string; author: string };
export type RecentEditorialQuote = { date: string; textKey: string; author: string };
export type RecentEditorialEvents = { date: string; textKeys: string[] };
export type EditorialQualityHistory = {
  date: string;
  recentMusic: RecentMusicHistoryEntry[];
  recentWords: RecentEditorialWord[];
  recentPoems: RecentEditorialPoem[];
  recentAuthors: RecentEditorialAuthor[];
  recentQuotes: RecentEditorialQuote[];
  recentEvents: RecentEditorialEvents[];
};

// Both projections omit poems, Bible texts, notes, media and authentication data.
// The second query is needed because overrides have no PostgREST relationship.
export const EDITORIAL_HISTORY_SELECT = 'data,autore_giorno,music_title:musica->>brano,music_author:musica->>autore,music_genre:musica->>genere,word:parola_giorno->>parola,poet:poesia->>autore,poem_source:poesia->>fonte,quote_text:citazione->>testo,quote_author:citazione->>autore,avvenimenti';
export const EDITORIAL_HISTORY_OVERRIDES_SELECT = 'data,word:overrides->parola_giorno->>parola,poet:overrides->poesia->>autore,poem_source:overrides->poesia->>fonte,quote_text:overrides->citazione->>testo,quote_author:overrides->citazione->>autore,avvenimenti:overrides->avvenimenti';

const string = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : '';

export function buildEditorialQualityHistory(date: string, rows: readonly Record<string, unknown>[], overrides: readonly Record<string, unknown>[] = []): EditorialQualityHistory {
  const history: EditorialQualityHistory = { date, recentMusic: [], recentWords: [], recentPoems: [], recentAuthors: [], recentQuotes: [], recentEvents: [] };
  const byDate = new Map(overrides.map((row) => [row.data, row]));
  for (const base of rows.slice(0, 90)) {
    const previous = string(base.data, 10);
    if (editorialDaysAgo(date, previous) === null) continue;
    const row = { ...base };
    const override = byDate.get(previous);
    for (const field of ['word', 'poet', 'poem_source', 'quote_text', 'quote_author', 'avvenimenti']) {
      // null is an absent JSON path. An explicitly empty value is an override.
      if (override?.[field] !== null && override?.[field] !== undefined) row[field] = override[field];
    }
    const title = string(row.music_title, 500);
    const musicAuthor = string(row.music_author, 240);
    if (title || musicAuthor) history.recentMusic.push({ date: previous, title, author: musicAuthor, genre: string(row.music_genre, 240) });
    const word = string(row.word, 240);
    if (word) history.recentWords.push({ date: previous, word });
    const poet = string(row.poet, 240);
    const source = string(row.poem_source, 240);
    if (poet || source) history.recentPoems.push({ date: previous, author: poet, source });
    const author = string(row.autore_giorno, 240);
    if (author) history.recentAuthors.push({ date: previous, author });
    // Keep complete normalized identities: never compare truncated prefixes.
    const quote = typeof row.quote_text === 'string' && row.quote_text.length <= 12_000 ? row.quote_text : '';
    const textKey = normalizeEditorialIdentity(quote);
    if (textKey) history.recentQuotes.push({ date: previous, textKey, author: string(row.quote_author, 240) });
    const textKeys = Array.isArray(row.avvenimenti) ? row.avvenimenti.slice(0, 12)
      .filter((value): value is string => typeof value === 'string' && value.length <= 4_000)
      .map(normalizeEditorialIdentity).filter(Boolean) : [];
    if (textKeys.length) history.recentEvents.push({ date: previous, textKeys });
  }
  return history;
}
