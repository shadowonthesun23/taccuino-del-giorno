import { fetchWikiquoteCandidates } from './wikiquote.ts';
import { normalizeConservativeText } from './matcher.ts';
import type { FetchLike } from './types.ts';
import { isEligiblePoemIdentity } from '../poem-eligibility.ts';
import {
  isRecentPoemAuthorRepeat,
  isRecentPoemWorkRepeat,
  type PoemHistoryRecord,
} from '../poem-history.ts';
import type { PoemRetrievalInput, PoemRetrievalResult } from './wikisource.ts';

type Options = {
  fetch?: FetchLike;
  timeoutMs?: number;
  recentRecords?: PoemHistoryRecord[] | null;
  allowRecentAuthor?: boolean;
};

const STOPWORDS = new Set([
  'della', 'delle', 'degli', 'questo', 'questa', 'come', 'sono', 'nella', 'nelle',
  'tema', 'giorno', 'anche', 'dalla', 'dallo', 'degli', 'delle', 'alla', 'allo',
]);

function normalize(value: string): string {
  return normalizeConservativeText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLocaleLowerCase('it-IT')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function themeTerms(input: PoemRetrievalInput): string[] {
  return [...new Set(`${input.theme} ${input.word} ${input.note}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLocaleLowerCase('it-IT')
    .match(/[a-zà-ÿ]{4,}/gu) ?? [])]
    .filter((term) => !STOPWORDS.has(term));
}

function excerptLines(text: string, terms: string[]): string | null {
  const lines = text.split(/\r?\n/u)
    .map((line) => line.replace(/[\t ]+/gu, ' ').trim())
    .filter(Boolean);
  if (lines.length < 5) return null;
  if (lines.length <= 10) return lines.join('\n');

  let bestStart = 0;
  let bestScore = -1;
  const size = 8;
  for (let start = 0; start + size <= lines.length; start += 1) {
    const haystack = normalize(lines.slice(start, start + size).join(' '));
    const score = terms.reduce((total, term) => total + (haystack.includes(normalize(term)) ? 1 : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      bestStart = start;
    }
  }
  return lines.slice(bestStart, bestStart + size).join('\n');
}

export async function retrievePoemFromWikiquote(
  input: PoemRetrievalInput,
  options: Options = {},
): Promise<PoemRetrievalResult> {
  const author = input.author.trim();
  if (!author) return empty('missing_author');
  if (!options.allowRecentAuthor && isRecentPoemAuthorRepeat(author, options.recentRecords ?? null)) {
    return empty('recent_author_cooldown');
  }

  const result = await fetchWikiquoteCandidates(author, {
    fetch: options.fetch,
    timeoutMs: options.timeoutMs ?? 8_000,
  });
  if (!result.ok) return empty(`wikiquote_${result.error.code}`, 'error');

  const expectedSource = normalize(input.source);
  const terms = themeTerms(input);
  const ranked = result.candidates
    .map((candidate) => {
      const source = candidate.source?.trim() ?? '';
      if (!source || !isEligiblePoemIdentity(candidate.author, source)) return null;
      if (isRecentPoemWorkRepeat(candidate.author, source, options.recentRecords ?? null)) return null;
      const text = excerptLines(candidate.text, terms);
      if (!text) return null;

      const normalizedSource = normalize(source);
      let score = 0;
      if (expectedSource && normalizedSource === expectedSource) score += 100_000;
      else if (expectedSource && (normalizedSource.includes(expectedSource) || expectedSource.includes(normalizedSource))) score += 20_000;
      const normalizedText = normalize(text);
      score += terms.reduce((total, term) => total + (normalizedText.includes(normalize(term)) ? 200 : 0), 0);
      score += Math.min(text.split('\n').length, 10);
      return { candidate, source, text, score };
    })
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))
    .sort((left, right) => right.score - left.score);

  const selected = ranked[0];
  if (!selected) return empty('no_structured_poetic_excerpt');

  return {
    status: 'verified',
    text: selected.text,
    author: selected.candidate.author,
    source: selected.source,
    sourceUrl: selected.candidate.sourceUrl,
    reason: 'wikiquote_structured_poetic_excerpt',
  };
}

function empty(
  reason: string,
  status: 'unverified' | 'error' = 'unverified',
): PoemRetrievalResult {
  return { status, text: '', author: '', source: '', sourceUrl: null, reason };
}
