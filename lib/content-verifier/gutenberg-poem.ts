import { load } from 'cheerio';
import { normalizeConservativeText } from './matcher.ts';
import type { FetchLike } from './types.ts';
import { isEligiblePoemIdentity } from '../poem-eligibility.ts';
import {
  isRecentPoemAuthorRepeat,
  isRecentPoemWorkRepeat,
  type PoemHistoryRecord,
} from '../poem-history.ts';
import type { PoemRetrievalInput, PoemRetrievalResult } from './wikisource.ts';

const ORIGIN = 'https://www.gutenberg.org';
const USER_AGENT = 'day-atlas-poetry/1.0 (+https://github.com/shadowonthesun23/taccuino-del-giorno)';

type Options = {
  fetch?: FetchLike;
  timeoutMs?: number;
  recentRecords?: PoemHistoryRecord[] | null;
};

function normalize(value: string): string {
  return normalizeConservativeText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLocaleLowerCase('it-IT')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function extractPoemAroundHeading(text: string, requestedSource: string): string | null {
  const expected = normalize(requestedSource);
  if (!expected) return null;
  const lines = text.split(/\r?\n/u).map((line) => line.replace(/[\t ]+/gu, ' ').trim());
  const headingIndex = lines.findIndex((line) => {
    const key = normalize(line);
    return key === expected || (key.length <= expected.length + 12 && (key.includes(expected) || expected.includes(key)));
  });
  if (headingIndex < 0) return null;

  const collected: string[] = [];
  for (let index = headingIndex + 1; index < lines.length && index <= headingIndex + 28; index += 1) {
    const line = lines[index];
    if (!line) {
      if (collected.length >= 5) break;
      continue;
    }
    if (/project gutenberg|ebook|copyright|contents|chapter|www\./iu.test(line)) continue;
    if (line.length > 170) return null;
    collected.push(line);
    if (collected.length === 10) break;
  }

  if (collected.length < 5) return null;
  const averageLength = collected.reduce((sum, line) => sum + line.length, 0) / collected.length;
  if (averageLength > 110) return null;
  return collected.join('\n');
}

export async function retrievePoemFromGutenberg(
  input: PoemRetrievalInput,
  options: Options = {},
): Promise<PoemRetrievalResult> {
  const author = input.author.trim();
  const source = input.source.trim();
  if (!author || !source || !isEligiblePoemIdentity(author, source)) return empty('missing_or_ineligible_poem');
  if (isRecentPoemAuthorRepeat(author, options.recentRecords ?? null)) return empty('recent_author_cooldown');
  if (isRecentPoemWorkRepeat(author, source, options.recentRecords ?? null)) return empty('recent_work_cooldown');

  const fetcher = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? 8_000;
  const searchUrl = new URL('/ebooks/search.opds/', ORIGIN);
  searchUrl.searchParams.set('query', `${author} ${source}`);

  try {
    const response = await fetcher(searchUrl, {
      headers: { 'user-agent': USER_AGENT, accept: 'application/atom+xml, application/xml;q=0.9' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return empty(`opds_http_${response.status}`, 'error');
    const xml = await response.text();
    const $ = load(xml, { xmlMode: true });
    const entries = $('entry').toArray().slice(0, 4);

    for (const entry of entries) {
      const node = $(entry);
      const entryAuthor = node.find('author > name').first().text().trim();
      if (entryAuthor && normalize(entryAuthor) !== normalize(author)) continue;

      const language = node.find('dcterms\\:language, language').first().text().trim().toLocaleLowerCase('it-IT');
      if (language && language !== 'it') continue;

      const plainLink = node.find('link').toArray()
        .map((link) => ({
          href: String(link.attribs?.href ?? ''),
          type: String(link.attribs?.type ?? ''),
        }))
        .find((link) => link.href && /^text\/plain\b/iu.test(link.type));
      if (!plainLink) continue;

      const textUrl = new URL(plainLink.href, ORIGIN).toString();
      const bookResponse = await fetcher(textUrl, {
        headers: { 'user-agent': USER_AGENT, accept: 'text/plain' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!bookResponse.ok) continue;
      const excerpt = extractPoemAroundHeading(await bookResponse.text(), source);
      if (!excerpt) continue;

      const sourceUrl = node.find('id').first().text().trim() || textUrl;
      return {
        status: 'verified',
        text: excerpt,
        author: entryAuthor || author,
        source,
        sourceUrl,
        reason: 'gutenberg_opds_exact_heading_excerpt',
      };
    }
    return empty('not_found');
  } catch (error) {
    return empty(`http_or_opds_error: ${error instanceof Error ? error.message : 'errore sconosciuto'}`, 'error');
  }
}

function empty(
  reason: string,
  status: 'unverified' | 'error' = 'unverified',
): PoemRetrievalResult {
  return { status, text: '', author: '', source: '', sourceUrl: null, reason };
}
