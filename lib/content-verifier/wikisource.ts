import { load } from 'cheerio';
import { fetchJson } from './http.ts';
import { matchConservativeExcerpt, normalizeConservativeText } from './matcher.ts';
import {
  createMediaWikiApiUrl,
  createWikiPageUrl,
  normalizePersonName,
  type MediaWikiPage,
  type MediaWikiParseResponse,
  type MediaWikiQueryResponse,
} from './mediawiki.ts';
import type { PoemVerificationInput, VerificationResult, VerifierOptions } from './types.ts';
import { isRecentPoemAuthorRepeat, isRecentPoemWorkRepeat, type PoemHistoryRecord } from '../poem-history.ts';
import { isEligiblePoemIdentity } from '../poem-eligibility.ts';

const SOURCE_NAME = 'Wikisource in italiano';
const ORIGIN = 'https://it.wikisource.org';

export type PoemRetrievalInput = {
  author: string;
  source: string;
  theme: string;
  word: string;
  note: string;
};

export type PoemRetrievalResult = {
  status: 'verified' | 'unverified' | 'error';
  text: string;
  author: string;
  source: string;
  sourceUrl: string | null;
  reason: string;
};

export type PoemRetrievalOptions = VerifierOptions & {
  recentRecords?: PoemHistoryRecord[] | null;
  discoverWorks?: (author: string) => Promise<string[]>;
};

export function extractPoemWorkTitle(source: string | undefined): string | null {
  if (!source?.trim()) return null;
  const quoted = source.match(/[“«"]([^”»"]+)[”»"]/u);
  if (quoted?.[1]) return quoted[1].trim();
  const compact = source.replace(/^\s*da\s+/iu, '').replace(/\s*[—–-]\s*\d{4}.*$/u, '').split(',')[0]?.trim();
  return compact || null;
}

export async function verifyPoemWithWikisource(input: PoemVerificationInput, options: VerifierOptions = {}): Promise<VerificationResult> {
  const fetcher = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const workTitle = extractPoemWorkTitle(input.source);
  if (!input.text.trim() || !isEligiblePoemIdentity(input.author, input.source)) return result('unverified', ORIGIN, null, 'missing_or_ineligible_poem');
  const searchUrl = createMediaWikiApiUrl(ORIGIN, {
    action: 'query', generator: 'search', gsrsearch: [workTitle ? `"${workTitle}"` : null, `"${input.author.trim()}"`].filter(Boolean).join(' '),
    gsrnamespace: '0', gsrlimit: '5', prop: 'info',
  });
  try {
    const search = await fetchJson<MediaWikiQueryResponse>(searchUrl, fetcher, timeoutMs);
    const pages = [...(search.query?.pages ?? [])].sort((left, right) => rank(right, workTitle) - rank(left, workTitle));
    let foundAuthor = false;
    let authorUrl: string | null = null;
    for (const page of pages) {
      if (typeof page.pageid !== 'number') continue;
      const pageUrl = createWikiPageUrl(ORIGIN, page.title);
      const parsed = await fetchJson<MediaWikiParseResponse>(createMediaWikiApiUrl(ORIGIN, { action: 'parse', pageid: String(page.pageid), prop: 'text' }), fetcher, timeoutMs);
      const html = parsed.parse?.text;
      if (!html || !renderedPageHasAuthor(html, input.author)) continue;
      foundAuthor = true;
      authorUrl ??= pageUrl;
      const match = matchConservativeExcerpt(input.text, extractRenderedText(html));
      if (match.matched) return result('verified', pageUrl, match.matchedText, 'exact_conservative_match');
    }
    return result('unverified', authorUrl ?? ORIGIN, null, foundAuthor ? 'poem_excerpt_not_found' : 'candidate_author_mismatch');
  } catch (error) {
    return result('error', ORIGIN, null, `http_or_api_error: ${error instanceof Error ? error.message : 'errore sconosciuto'}`);
  }
}

type ParsedPoemPage = {
  author: string;
  source: string;
  sourceUrl: string;
  lines: string[];
  stanzas: string[][];
  score: number;
};

export async function retrievePoemFromWikisource(
  input: PoemRetrievalInput,
  options: PoemRetrievalOptions = {},
): Promise<PoemRetrievalResult> {
  const author = isEligiblePoemIdentity(input.author, input.source) ? input.author.trim() : '';
  const fetcher = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const recentRecords = options.recentRecords ?? null;
  const triedSources = new Set<string>();

  try {
    console.info(`Poetry retrieval: proposta Gemini — autore="${author}", fonte="${input.source.trim()}".`);
    const direct = author && input.source.trim()
      ? await searchPoemPages(
        [`"${input.source.trim()}"`, `"${author}"`].join(' '),
        5,
        author,
        input,
        fetcher,
        timeoutMs,
        recentRecords,
        triedSources,
        input.source,
      )
      : null;
    if (direct) return direct;
    if (author && input.source.trim()) console.info('Poetry retrieval: direct miss.');

    if (author) {
      const byAuthor = await searchPoemPages(
        `"${author}"`,
        6,
        author,
        input,
        fetcher,
        timeoutMs,
        recentRecords,
        triedSources,
      );
      if (byAuthor) return byAuthor;
      console.info('Poetry retrieval: author fallback miss.');
    }

    if (author && options.discoverWorks) {
      const discoveredWorks = await options.discoverWorks(author).catch((error) => {
        console.warn(`Poetry retrieval: work discovery unavailable (${error instanceof Error ? error.message : String(error)}).`);
        return [];
      });
      const discovered = [...new Set(discoveredWorks
        .map((source) => source.trim())
        .filter(Boolean))].slice(0, 3);
      console.info(`Poetry retrieval: le-citazioni discovery ${discovered.length} opere.`);
      for (const source of discovered) {
        const fallback = await searchPoemPages(
          [`"${source}"`, `"${author}"`].join(' '),
          5,
          author,
          { ...input, source },
          fetcher,
          timeoutMs,
          recentRecords,
          triedSources,
          source,
        );
        if (fallback) return fallback;
      }
      console.info('Poetry retrieval: le-citazioni discovery miss.');
    }

    const thematicQueries = buildThematicQueries(input);
    for (const [index, query] of thematicQueries.entries()) {
      console.info(`Poetry retrieval thematic attempt ${index + 1}: ${query}`);
      const thematic = await searchPoemPages(
        query,
        8,
        null,
        input,
        fetcher,
        timeoutMs,
        recentRecords,
        new Set<string>(),
      );
      if (thematic) {
        console.info(`Poetry retrieval thematic fallback → trovato "${thematic.source}" di "${thematic.author}".`);
        return thematic;
      }
    }
    console.warn('Poetry retrieval: nessun candidato autentico dopo tutti i fallback.');
    return emptyRetrieval('not_found');
  } catch (error) {
    console.warn(`Poetry retrieval: Wikisource non disponibile (${error instanceof Error ? error.message : 'errore sconosciuto'}).`);
    return emptyRetrieval(`http_or_api_error: ${error instanceof Error ? error.message : 'errore sconosciuto'}`, 'error');
  }
}

async function searchPoemPages(
  query: string,
  limit: number,
  requestedAuthor: string | null,
  input: PoemRetrievalInput,
  fetcher: NonNullable<VerifierOptions['fetch']>,
  timeoutMs: number,
  recentRecords: PoemHistoryRecord[] | null,
  triedSources: Set<string>,
  strictSource?: string,
): Promise<PoemRetrievalResult | null> {
  if (!query) return null;
  const searchUrl = createMediaWikiApiUrl(ORIGIN, {
    action: 'query', generator: 'search', gsrsearch: query,
    gsrnamespace: '0', gsrlimit: String(limit), prop: 'info',
  });
  let search: MediaWikiQueryResponse;
  try {
    search = await fetchJson<MediaWikiQueryResponse>(searchUrl, fetcher, timeoutMs);
  } catch (error) {
    console.warn(`Poetry retrieval: search unavailable (${error instanceof Error ? error.message : String(error)}).`);
    return null;
  }
  const candidates: ParsedPoemPage[] = [];
  for (const page of search.query?.pages ?? []) {
    if (typeof page.pageid !== 'number') continue;
    const pageUrl = createWikiPageUrl(ORIGIN, page.title);
    if (strictSource && !matchesWorkTitle(page.title, strictSource)) continue;
    if (triedSources.has(pageUrl)) continue;
    triedSources.add(pageUrl);
    let parsed: MediaWikiParseResponse;
    try {
      parsed = await fetchJson<MediaWikiParseResponse>(
        createMediaWikiApiUrl(ORIGIN, { action: 'parse', pageid: String(page.pageid), prop: 'text' }),
        fetcher,
        timeoutMs,
      );
    } catch (error) {
      console.warn(`Poetry retrieval: page ${page.pageid} unavailable (${error instanceof Error ? error.message : String(error)}).`);
      continue;
    }
    const title = parsed.parse?.title ?? page.title;
    if (strictSource && !matchesWorkTitle(title, strictSource)) continue;
    candidates.push(...parseStructuredPoemPage(parsed.parse?.text ?? '', title, pageUrl, requestedAuthor)
      .filter((candidate) => isEligiblePoemIdentity(candidate.author, candidate.source))
      .filter((candidate) => !isRecentPoemAuthorRepeat(candidate.author, recentRecords))
      .filter((candidate) => !isRecentPoemWorkRepeat(candidate.author, candidate.source, recentRecords)));
  }
  const best = candidates.sort((left, right) => right.score - left.score)[0];
  return best ? {
    status: 'verified', text: selectPoemExcerpt(best, input), author: best.author,
    source: best.source, sourceUrl: best.sourceUrl, reason: 'wikisource_structured_poem',
  } : null;
}

function matchesWorkTitle(pageTitle: string, requested: string): boolean {
  const actual = normalizeConservativeText(pageTitle.split('/').at(-1) ?? '').toLocaleLowerCase('it');
  const expected = normalizeConservativeText(extractPoemWorkTitle(requested) ?? requested).toLocaleLowerCase('it');
  return Boolean(actual && expected && actual === expected);
}

function parseStructuredPoemPage(html: string, pageTitle: string, pageUrl: string, requestedAuthor: string | null): ParsedPoemPage[] {
  const $ = load(html);
  const authors = $('a[href*="/wiki/Autore:"]')
    .filter((_, element) => !$(element).closest('.poem, .ws-poem, .poem-container').length)
    .map((_, element) => $(element).text().replace(/\s+/gu, ' ').trim())
    .get()
    .filter(Boolean);
  const author = requestedAuthor
    ? authors.find((value) => normalizePersonName(value) === normalizePersonName(requestedAuthor))
    : authors[0];
  if (!author || /^(?:indice|sommario|frontespizio|apparato|note|prefazione|introduzione)\b/iu.test(pageTitle)) return [];

  const prose = $.root().clone();
  prose.find('.poem, .ws-poem, .poem-container, style, script, .noprint, .mw-editsection, .reference').remove();
  const proseLength = prose.text().replace(/\s+/gu, ' ').trim().length;
  const blocks = $('.poem, .ws-poem, .poem-container').filter((_, node) => !$(node).parents('.poem, .ws-poem, .poem-container').length);
  const parsed: ParsedPoemPage[] = [];
  blocks.each((_, node) => {
    const element = $(node);
    const context = [element.attr('class'), element.parent().attr('class'), element.prev().text().slice(-100)].join(' ');
    if (/epigraf|motto|citazion|frontespiz|indice|apparato|nota editorial/iu.test(context)) return;
    const body = element.clone();
    body.find('style, script, .noprint, .mw-editsection, .ws-noexport, sup.reference, .reference, .pagenum, .numeroriga, .numero-riga, .edit-controls').remove();
    body.find('br').replaceWith('\n');
    body.find('p').each((_, child) => { $(child).append('\n\n'); });
    body.find('div, li').each((_, child) => { $(child).append('\n'); });
    const stanzas = body.text().split(/\n\s*\n/u)
      .map((stanza) => stanza.split(/\r?\n/u).map((line) => line.replace(/[\t ]+/gu, ' ').trim()).filter(Boolean))
      .filter((stanza) => stanza.length > 0);
    const lines = stanzas.flat();
    if (lines.length < 5 || lines.join(' ').length < 20) return;
    const poemLength = lines.join(' ').length;
    if (proseLength > Math.max(700, poemLength * 3) && lines.length < 12) return;
    parsed.push({ author, source: pageTitle.replace(/^Pagina:/iu, '').trim(), sourceUrl: pageUrl,
      lines, stanzas, score: Math.min(lines.length, 30) * 3 + Math.min(poemLength / 40, 20) - proseLength / Math.max(poemLength, 1) });
  });
  return parsed;
}

function buildThematicQueries(input: PoemRetrievalInput): string[] {
  const terms = `${input.theme} ${input.word} ${input.note}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLocaleLowerCase('it-IT')
    .match(/[a-zà-ÿ]{4,}/gu)
    ?.filter((term) => !POEM_STOP_WORDS.has(term)) ?? [];
  const distinct = [...new Set(terms)];
  const first = distinct[0];
  const second = distinct[1];
  return [...new Set([
    first && second ? `"${first}" OR "${second}"` : first ? `"${first}"` : '',
    first ? `"${first}"` : '',
    second && second !== first ? `"${second}"` : '',
  ].filter(Boolean))];
}

function selectPoemExcerpt(poem: ParsedPoemPage, input: PoemRetrievalInput): string {
  const { lines } = poem;
  if (lines.length <= 10) return lines.join('\n');
  const terms = [...new Set(`${input.theme} ${input.word} ${input.note}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLocaleLowerCase('it-IT')
    .match(/[a-zà-ÿ]{4,}/gu) ?? [])]
    .filter((term) => !POEM_STOP_WORDS.has(term));
  const normalizedLines = lines.map((line) => line
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLocaleLowerCase('it-IT'));
  const naturalStanzas = poem.stanzas.filter((stanza) => stanza.length >= 5 && stanza.length <= 10);
  if (naturalStanzas.length) {
    return naturalStanzas.sort((left, right) => scoreLines(right, terms) - scoreLines(left, terms))[0].join('\n');
  }
  let best: { score: number; start: number; size: number } | null = null;
  if (terms.length) {
    for (let size = 5; size <= Math.min(10, lines.length); size += 1) {
      for (let start = 0; start + size <= lines.length; start += 1) {
        const window = normalizedLines.slice(start, start + size).join(' ');
        const score = terms.reduce((total, term) => total + (window.includes(term) ? 1 : 0), 0);
        if (score > 0 && (!best || score > best.score || (score === best.score && size > best.size))) {
          best = { score, start, size };
        }
      }
    }
  }
  if (!best) return lines.slice(0, 8).join('\n');
  return lines.slice(best.start, best.start + best.size).join('\n');
}

function scoreLines(lines: string[], terms: string[]): number {
  const text = lines.join(' ').normalize('NFD').replace(/[\u0300-\u036f]/gu, '').toLocaleLowerCase('it');
  return terms.reduce((total, term) => total + (text.includes(term) ? 1 : 0), 0);
}

const POEM_STOP_WORDS = new Set(['della', 'delle', 'degli', 'questo', 'questa', 'come', 'sono', 'nella', 'nelle', 'tema', 'giorno']);

function emptyRetrieval(reason: string, status: 'unverified' | 'error' = 'unverified'): PoemRetrievalResult {
  return { status, text: '', author: '', source: '', sourceUrl: null, reason };
}

function rank(page: MediaWikiPage, workTitle: string | null): number {
  if (!workTitle) return 0;
  return normalizeConservativeText(page.title.split('/').at(-1) ?? '').toLocaleLowerCase('it') === normalizeConservativeText(workTitle).toLocaleLowerCase('it') ? 1 : 0;
}

function renderedPageHasAuthor(html: string, author: string): boolean {
  const $ = load(html);
  const names = $('a[href*="/wiki/Autore:"]').map((_, element) => normalizePersonName($(element).text())).get();
  return names.includes(normalizePersonName(author));
}

function extractRenderedText(html: string): string {
  const $ = load(html);
  const body = $('.poem, .ws-poem, .poem-container').first().clone();
  body.find('style, script, .noprint, .mw-editsection, .ws-noexport, sup.reference, .reference, .pagenum, .numeroriga, .numero-riga').remove();
  body.find('br').replaceWith('\n');
  body.find('p, div').each((_, element) => { $(element).append('\n'); });
  return body.text().split(/\r?\n/u).map((line) => line.replace(/[\t ]+/gu, ' ').trim()).filter(Boolean).join('\n').trim();
}

function result(status: VerificationResult['status'], sourceUrl: string, matchedText: string | null, reason: string): VerificationResult {
  return { status, sourceName: SOURCE_NAME, sourceUrl, matchedText, verificationMethod: 'mediawiki-search-rendered-page-author-and-exact-excerpt', reason };
}
