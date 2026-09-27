import { load } from 'cheerio';
import type { Element } from 'domhandler';
import { fetchText } from './http.ts';
import type { FetchLike, QuoteCandidate } from './types.ts';
import { sanitizeQuoteSource } from './quote-source.ts';

const ORIGIN = 'https://le-citazioni.it';
const SOURCE_NAME = 'le-citazioni.it';
const MAX_PAGES = 2;
const DEFAULT_TIMEOUT_MS = 8_000;

export type LeCitazioniCandidate = QuoteCandidate;

export type LeCitazioniRetrievalResult = {
  ok: true;
  requestedAuthor: string;
  resolvedAuthor: string;
  pageFound: true;
  sourceUrl: string;
  sourceName: string;
  pagesFetched: number;
  candidates: LeCitazioniCandidate[];
} | {
  ok: false;
  requestedAuthor: string;
  resolvedAuthor: null;
  pageFound: false;
  sourceUrl: string;
  sourceName: string;
  pagesFetched: number;
  candidates: [];
  error: { code: 'invalid_author' | 'http_error' | 'author_mismatch'; message: string };
};

export function createLeCitazioniAuthorUrl(author: string, page = 1): string {
  const slug = author.normalize('NFKD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLocaleLowerCase('it-IT')
    .replace(/['’]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/gu, '');
  const suffix = page > 1 ? `?page=${page}` : '';
  return `${ORIGIN}/autori/${slug}/${suffix}`;
}

export async function fetchLeCitazioniCandidates(
  authorInput: string,
  options: { fetch?: FetchLike; timeoutMs?: number } = {},
): Promise<LeCitazioniRetrievalResult> {
  const requestedAuthor = authorInput.trim();
  const sourceUrl = createLeCitazioniAuthorUrl(requestedAuthor || 'autore');
  if (!requestedAuthor) return failure(requestedAuthor, sourceUrl, 0, 'invalid_author', 'Autore mancante.');

  const fetcher = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const candidates: LeCitazioniCandidate[] = [];
  let resolvedAuthor = '';
  let pagesFetched = 0;

  try {
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const pageUrl = createLeCitazioniAuthorUrl(requestedAuthor, page);
      const html = await fetchText(new URL(pageUrl), fetcher, timeoutMs);
      pagesFetched += 1;
      const parsed = parseLeCitazioniAuthorPage(html, requestedAuthor, pageUrl);
      if (page === 1) resolvedAuthor = parsed.author;
      candidates.push(...parsed.candidates);
      if (!parsed.hasNextPage) break;
    }
  } catch (error) {
    const code = error instanceof LeCitazioniAuthorMismatchError ? 'author_mismatch' : 'http_error';
    return failure(
      requestedAuthor,
      error instanceof LeCitazioniAuthorMismatchError ? error.sourceUrl : sourceUrl,
      pagesFetched,
      code,
      error instanceof Error ? error.message : 'Errore HTTP sconosciuto.',
    );
  }

  return {
    ok: true,
    requestedAuthor,
    resolvedAuthor,
    pageFound: true,
    sourceUrl,
    sourceName: SOURCE_NAME,
    pagesFetched,
    candidates,
  };
}

export function parseLeCitazioniAuthorPage(
  html: string,
  requestedAuthor: string,
  sourceUrl: string,
): { author: string; candidates: LeCitazioniCandidate[]; hasNextPage: boolean } {
  const $ = load(html);
  const heading = $('h1').first().text().replace(/\s+/gu, ' ').trim();
  const match = heading.match(/^Frasi di (.+?)(?:\s*\(\d+ frasi\))?$/iu);
  const resolvedAuthor = match?.[1]?.trim() ?? '';
  if (!resolvedAuthor || normalizeAuthor(resolvedAuthor) !== normalizeAuthor(requestedAuthor)) {
    throw new LeCitazioniAuthorMismatchError(sourceUrl);
  }

  const candidates: LeCitazioniCandidate[] = [];
  $('.blockquote').each((_, block) => {
    const quoteLink = $(block).find('.blockquote-text a[data-quote-content], .blockquote-text a[href^="/frasi/"]').first();
    const authorLink = $(block).find('.blockquote-origin a[href^="/autori/"]').first();
    const blockAuthor = authorLink.text().replace(/\s+/gu, ' ').trim();
    if (!quoteLink.length || normalizeAuthor(blockAuthor) !== normalizeAuthor(resolvedAuthor)) return;

    const quoteText = quoteLink.text().trim();
    const surroundingText = $(block).closest('.quote-body').text().replace(/\s+/gu, ' ').trim();
    if (hasQualityWarning(surroundingText)) return;

    const source = extractSource($, block);
    const href = quoteLink.attr('href');
    if (!href || !quoteText) return;
    candidates.push({
      author: resolvedAuthor,
      text: quoteText,
      source,
      sourceUrl: new URL(href, ORIGIN).toString(),
      provider: 'le-citazioni',
    });
  });

  const hasNextPage = $('a[href*="?page="]')
    .toArray()
    .some((link) => Number(new URL($(link).attr('href') ?? '', ORIGIN).searchParams.get('page')) > 1);
  return { author: resolvedAuthor, candidates, hasNextPage };
}

function extractSource($: ReturnType<typeof load>, block: Element): string | null {
  const node = $(block);
  const sourceText = node.find('.readmore-textual, .blockquote-footnote, [class*="quote-note"]').text().trim();
  if (!sourceText) return null;
  return sanitizeQuoteSource(sourceText);
}

function hasQualityWarning(value: string): boolean {
  return /(citazione\s+(?:errata|necessaria)|attribuzione\s+dubbia|attribuit[ae]|in attesa di revisione|help us translate|non verificat[ao]|dubbia)/iu.test(value);
}

function normalizeAuthor(value: string): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLocaleLowerCase('it-IT');
}

function failure(
  requestedAuthor: string,
  sourceUrl: string,
  pagesFetched: number,
  code: 'invalid_author' | 'http_error' | 'author_mismatch',
  message: string,
): LeCitazioniRetrievalResult {
  return { ok: false, requestedAuthor, resolvedAuthor: null, pageFound: false, sourceUrl, sourceName: SOURCE_NAME, pagesFetched, candidates: [], error: { code, message } };
}

class LeCitazioniAuthorMismatchError extends Error {
  readonly sourceUrl: string;
  constructor(sourceUrl: string) {
    super('La pagina le-citazioni.it risolta appartiene a un autore diverso.');
    this.name = 'LeCitazioniAuthorMismatchError';
    this.sourceUrl = sourceUrl;
  }
}
