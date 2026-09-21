import { load } from 'cheerio';

const ORIGIN = 'https://www.vaticannews.va';
const MAX_SAINTS = 3;
const TIMEOUT_MS = 8_000;

export type VaticanSaintCandidate = {
  id: `S0${1 | 2 | 3}`;
  title: string;
  summary: string;
  url: string;
};

export class VaticanSaintsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VaticanSaintsError';
  }
}

function normalize(value: string): string {
  return value.replace(/\s+/gu, ' ').trim();
}

function isSaintTitle(title: string): boolean {
  return /^(?:S(?:an|anta|anto)\b|Sant['’]|Ss\.\s|Beato\b|Beata\b)/iu.test(title);
}

function individualSaintUrl(href: string, sourceUrl: string): string {
  try {
    const source = new URL(sourceUrl);
    const url = new URL(href, sourceUrl);
    const sourceMatch = source.pathname.match(/\/santo-del-giorno\/(\d{2})\/(\d{2})\.html$/u);
    const candidateMatch = url.pathname.match(/\/santo-del-giorno\/(\d{2})\/(\d{2})\/[^/]+\.html$/u);
    if (!candidateMatch || !sourceMatch || candidateMatch[1] !== sourceMatch[1] || candidateMatch[2] !== sourceMatch[2]) return '';
    if (url.origin !== source.origin && url.origin !== ORIGIN) return '';
    return url.toString();
  } catch {
    return '';
  }
}

function findNearbySummary(node: ReturnType<ReturnType<typeof load>>): string {
  const sibling = normalize(node.nextAll('p').first().text());
  if (sibling) return sibling;
  return normalize(node.parent().find('p').first().text());
}

function findNearbyIndividualUrl(node: ReturnType<ReturnType<typeof load>>, sourceUrl: string): string {
  const direct = [...node.find('a').toArray(), ...node.nextAll('a').toArray()]
    .map((anchor) => individualSaintUrl(String(anchor.attribs?.href ?? ''), sourceUrl))
    .find(Boolean);
  return direct ?? '';
}

function extractIndividualSummary(html: string): string {
  const $ = load(html);
  const heading = $('h1').first();
  if (!heading.length) return '';
  return normalize(heading.nextAll('p').first().text()) || normalize(heading.parent().find('p').first().text());
}

export function parseVaticanSaints(html: string, sourceUrl: string): VaticanSaintCandidate[] {
  const $ = load(html);
  const candidates: VaticanSaintCandidate[] = [];
  const seen = new Set<string>();

  $('h2, h3').each((_, element) => {
    if (candidates.length >= MAX_SAINTS) return false;
    const node = $(element);
    if (node.closest('header, nav, footer').length) return;
    const title = normalize(node.text());
    if (!isSaintTitle(title)) return;
    const block = node.parent();
    const url = findNearbyIndividualUrl(block, sourceUrl) || sourceUrl;
    const key = `${url}|${title.toLocaleLowerCase('it')}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({
      id: `S0${candidates.length + 1}` as VaticanSaintCandidate['id'],
      title,
      summary: findNearbySummary(node),
      url,
    });
  });

  return candidates;
}

export async function fetchVaticanSaints(
  month: number,
  day: number,
  fetcher: typeof fetch = fetch,
): Promise<VaticanSaintCandidate[]> {
  const sourceUrl = `${ORIGIN}/it/santo-del-giorno/${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}.html`;
  let response: Response;
  try {
    response = await fetcher(sourceUrl, {
      headers: { 'user-agent': 'taccuino-del-giorno/1.0' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new VaticanSaintsError(`Vatican News non raggiungibile: ${error instanceof Error ? error.message : 'errore HTTP'}`);
  }
  if (!response.ok) throw new VaticanSaintsError(`Vatican News ha risposto con HTTP ${response.status}.`);

  let html: string;
  try {
    html = await response.text();
  } catch {
    throw new VaticanSaintsError('Vatican News ha restituito una pagina non leggibile.');
  }
  const saints = parseVaticanSaints(html, sourceUrl);
  for (const saint of saints) {
    if (saint.summary || saint.url === sourceUrl) continue;
    try {
      const individualResponse = await fetcher(saint.url, {
        headers: { 'user-agent': 'taccuino-del-giorno/1.0' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (individualResponse.ok) saint.summary = extractIndividualSummary(await individualResponse.text());
    } catch {
      // The daily page remains authoritative; an individual-page failure is soft.
    }
  }
  if (saints.length === 0) throw new VaticanSaintsError('Nessun santo parsabile da Vatican News.');
  return saints;
}
