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

export function parseVaticanSaints(html: string, sourceUrl: string): VaticanSaintCandidate[] {
  const $ = load(html);
  const heading = $('h1').filter((_, element) => /santo del giorno/iu.test($(element).text())).first();
  const scope = heading.length
    ? heading.parents().filter((_, element) => $(element).find('h2, h3').length > 0).first()
    : $('main').first();
  const candidates: VaticanSaintCandidate[] = [];

  scope.find('h2, h3').each((_, element) => {
    if (candidates.length >= MAX_SAINTS) return false;
    const title = normalize($(element).text());
    if (!title || /santo del giorno/iu.test(title)) return;
    const summary = normalize($(element).nextAll('p').first().text());
    if (!summary) return;
    candidates.push({
      id: `S0${candidates.length + 1}` as VaticanSaintCandidate['id'],
      title,
      summary,
      url: sourceUrl,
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
  if (saints.length === 0) throw new VaticanSaintsError('Nessun santo parsabile da Vatican News.');
  return saints;
}
