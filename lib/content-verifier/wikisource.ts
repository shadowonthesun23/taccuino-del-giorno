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

const SOURCE_NAME = 'Wikisource in italiano';
const ORIGIN = 'https://it.wikisource.org';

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
  if (!input.text.trim() || !input.author.trim()) return result('unverified', ORIGIN, null, 'missing_poem_or_author');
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
  body.find('.noprint, .mw-editsection, .ws-noexport, sup.reference, .pagenum').remove();
  body.find('br').replaceWith('\n');
  body.find('p, div').each((_, element) => { $(element).append('\n'); });
  return body.text().split(/\r?\n/u).map((line) => line.replace(/[\t ]+/gu, ' ').trim()).filter(Boolean).join('\n').trim();
}

function result(status: VerificationResult['status'], sourceUrl: string, matchedText: string | null, reason: string): VerificationResult {
  return { status, sourceName: SOURCE_NAME, sourceUrl, matchedText, verificationMethod: 'mediawiki-search-rendered-page-author-and-exact-excerpt', reason };
}
