import type { QuoteCandidate, QuoteProvider } from './content-verifier/types.ts';
import type { WikiquoteCandidate, WikiquoteRetrievalResult } from './content-verifier/wikiquote.ts';
import { sanitizeQuoteSource } from './content-verifier/quote-source.ts';
import { normalizeEditorialQuoteText } from './editorial-quote-text.ts';
import { resolveItalianEditorialQuote } from './editorial-quote-language.ts';

export const MIN_QUOTE_WORDS = 4;
export const MIN_QUOTE_CHARACTERS = 18;
export const MAX_QUOTE_WORDS = 45;
export const MAX_QUOTE_CHARACTERS = 360;
export const DEFAULT_MAX_EDITORIAL_QUOTES = 48;

export type EditorialQuoteCandidate = Readonly<{
  id: string;
  author: string;
  text: string;
  source: string | null;
  sourceUrl: string;
  provider: QuoteProvider;
}>;

export type AuthorSeed = Readonly<{
  autore_giorno: string;
  breve_descrizione: string;
}>;

export class EarlyWikiquoteError extends Error {
  readonly code: 'invalid_author' | 'http_error' | 'author_mismatch' | 'no_candidates';

  constructor(code: EarlyWikiquoteError['code'], message: string) {
    super(message);
    this.name = 'EarlyWikiquoteError';
    this.code = code;
  }
}

function normalizeForDeduplication(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase('it-IT')
    .replace(/[\s\u00a0]+/gu, ' ')
    .replace(/[“”«»„‟]/gu, '"')
    .replace(/[’‘]/gu, "'")
    .trim();
}

function normalizeSource(value: string | null): string {
  return normalizeForDeduplication(value ?? '') || '(senza fonte)';
}

function wordCount(value: string): number {
  return value.trim().split(/\s+/u).filter(Boolean).length;
}

function isUsable(candidate: QuoteCandidate): boolean {
  const text = candidate.text.trim();
  const words = wordCount(text);
  return text.length >= MIN_QUOTE_CHARACTERS
    && words >= MIN_QUOTE_WORDS
    && words <= MAX_QUOTE_WORDS
    && text.length <= MAX_QUOTE_CHARACTERS;
}

function editorialLengthTier(candidate: QuoteCandidate): number {
  const words = wordCount(candidate.text);
  if (words >= 8 && words <= 30) return 0;
  if (words >= 31 && words <= MAX_QUOTE_WORDS) return 1;
  return 2;
}

/** Filters without rewriting quote text, then caps with stable source round-robin sampling. */
export function prepareEditorialQuoteCandidates(
  input: readonly QuoteCandidate[],
  maxCandidates = DEFAULT_MAX_EDITORIAL_QUOTES,
): EditorialQuoteCandidate[] {
  if (maxCandidates <= 0) return [];

  const deduplicated = new Map<string, QuoteCandidate>();

  for (const candidate of input) {
    if (!isUsable(candidate)) continue;
    const textKey = normalizeForDeduplication(candidate.text);
    const previous = deduplicated.get(textKey);
    if (previous && compareCandidateQuality(candidate, previous) <= 0) continue;
    deduplicated.set(textKey, candidate);
  }

  const groups = new Map<string, QuoteCandidate[]>();
  for (const candidate of deduplicated.values()) {
    const sourceKey = normalizeSource(candidate.source);
    const group = groups.get(sourceKey) ?? [];
    group.push(candidate);
    groups.set(sourceKey, group);
  }

  const selected: QuoteCandidate[] = [];
  const queues = [...groups.values()].map((group) => group
    .map((candidate, index) => ({ candidate, index }))
    .sort((left, right) => editorialLengthTier(left.candidate) - editorialLengthTier(right.candidate)
      || left.index - right.index)
    .map(({ candidate }) => candidate));
  for (let offset = 0; selected.length < maxCandidates; offset += 1) {
    let added = false;
    for (const group of queues) {
      const candidate = group[offset];
      if (!candidate) continue;
      selected.push(candidate);
      added = true;
      if (selected.length === maxCandidates) break;
    }
    if (!added) break;
  }

  return selected.map((candidate, index) => Object.freeze({
    id: `Q${String(index + 1).padStart(2, '0')}`,
    author: candidate.author,
    text: candidate.text,
    source: candidate.source,
    sourceUrl: candidate.sourceUrl,
    provider: candidate.provider,
  }));
}

type EarlyRetrievalOptions = {
  forcedAuthor?: string;
  fetchCandidates: (author: string) => Promise<QuoteRetrievalResult | QuoteRetrievalResult[]>;
  recoverAuthor: (rejectedAuthor: string) => Promise<AuthorSeed>;
};

export async function retrieveEarlyEditorialQuotes(
  initialAuthor: AuthorSeed,
  { forcedAuthor = '', fetchCandidates, recoverAuthor }: EarlyRetrievalOptions,
): Promise<{ authorSeed: AuthorSeed; quotes: EditorialQuoteCandidate[] }> {
  let authorSeed = initialAuthor;

  for (let retrieval = 1; retrieval <= 2; retrieval += 1) {
    const fetched = await fetchCandidates(authorSeed.autore_giorno);
    const results = Array.isArray(fetched) ? fetched : [fetched];
    const candidates = results.flatMap((result) => result.ok ? result.candidates : []);
    const quotes = prepareEditorialQuoteCandidates(candidates);
    if (quotes.length > 0) return { authorSeed, quotes };
    const failed = results.find((result) => !result.ok);
    if (failed && results.every(result => !result.ok) && !forcedAuthor.trim()) {
      throw new EarlyWikiquoteError(failed.error.code, failed.error.message);
    }

    if (forcedAuthor.trim() || retrieval === 2) {
      throw new EarlyWikiquoteError(
        'no_candidates',
        `Nessuna citazione editorialmente utilizzabile per ${authorSeed.autore_giorno}.`,
      );
    }

    const rejectedAuthor = authorSeed.autore_giorno;
    authorSeed = await recoverAuthor(rejectedAuthor);
    if (normalizeForDeduplication(authorSeed.autore_giorno) === normalizeForDeduplication(rejectedAuthor)) {
      throw new EarlyWikiquoteError('no_candidates', 'Il recovery ha riproposto la figura senza citazioni utilizzabili.');
    }
  }

  throw new EarlyWikiquoteError('no_candidates', 'Nessuna citazione Wikiquote editorialmente utilizzabile.');
}

export function formatEditorialQuoteCandidates(quotes: readonly EditorialQuoteCandidate[]): string {
  return quotes.map((quote) => `${quote.id} | ${quote.source ?? `${quote.provider === 'wikiquote' ? 'Wikiquote' : 'le-citazioni.it'} — ${quote.author}`} | ${quote.text}`).join('\n');
}

export function injectSelectedEditorialQuote<T extends Record<string, unknown>>(
  generated: T & { selected_quote_id?: unknown; quote_original_language?: unknown; quote_translation_it?: unknown },
  authorSeed: AuthorSeed,
  quotes: readonly EditorialQuoteCandidate[],
  dataOdierna: string,
): Omit<T, 'selected_quote_id' | 'quote_original_language' | 'quote_translation_it'> & Record<string, unknown> {
  const selectedQuoteId = typeof generated.selected_quote_id === 'string'
    ? generated.selected_quote_id.trim()
    : '';
  const selected = quotes.find((quote) => quote.id === selectedQuoteId);
  if (!selected) throw new Error(`selected_quote_id sconosciuto: ${selectedQuoteId || '(assente)'}`);

  const { selected_quote_id: _selectedQuoteId, quote_original_language: language, quote_translation_it: translation, ...editorialFields } = generated;
  const italianQuote = resolveItalianEditorialQuote(selected.text,
    typeof language === 'string' ? language : 'it', typeof translation === 'string' ? translation : '');
  const source = sanitizeQuoteSource(selected.source) ?? `${selected.provider === 'wikiquote' ? 'Wikiquote' : 'le-citazioni.it'} — ${selected.author}`;
  return {
    ...editorialFields,
    data_odierna: dataOdierna,
    autore_giorno: authorSeed.autore_giorno,
    breve_descrizione: authorSeed.breve_descrizione,
    citazione: {
      testo: normalizeEditorialQuoteText(italianQuote.text),
      autore: selected.author,
      fonte: italianQuote.translated ? `${source} — traduzione editoriale Day Atlas` : source,
    },
  };
}

export type QuoteRetrievalResult = WikiquoteRetrievalResult | import('./content-verifier/le-citazioni.ts').LeCitazioniRetrievalResult;

function compareCandidateQuality(left: QuoteCandidate, right: QuoteCandidate): number {
  const leftHasSource = left.source ? 1 : 0;
  const rightHasSource = right.source ? 1 : 0;
  return leftHasSource - rightHasSource
    || (left.provider === 'wikiquote' ? 1 : 0) - (right.provider === 'wikiquote' ? 1 : 0);
}
