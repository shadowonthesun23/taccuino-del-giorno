import { load } from 'cheerio';
import type { DailyTraceCandidate, DailyTraceProvider } from '@/lib/types';

const GALLICA_SEARCH_URL = 'https://gallica.bnf.fr/services/engine/search/sru';
const GALLICA_ISSUES_URL = 'https://gallica.bnf.fr/services/Issues';
const EUROPEANA_SEARCH_URL = 'https://api.europeana.eu/record/v2/search.json';
const MAX_CANDIDATES = 10;
const MAX_RESULTS_PER_QUERY = 8;
const REQUEST_TIMEOUT_MS = 8_000;

export type DailyTraceSearchContext = {
  dateIso: string;
  author: string;
  events: string[];
  theme: string;
};

export type DailyTraceProviderStatus = 'ok' | 'failed' | 'not-configured';

export type DailyTraceSearchResult = {
  candidates: DailyTraceCandidate[];
  providers: Record<DailyTraceProvider, DailyTraceProviderStatus>;
};

type SearchIntent = {
  phrase: string;
  reason: string;
  weight: number;
  kind: 'event' | 'author' | 'theme';
  operator?: 'all' | 'any';
  field?: 'dc.creator';
};

type ScoredCandidate = {
  candidate: DailyTraceCandidate;
  score: number;
};

type GallicaRecord = {
  title: string;
  date: string;
  source: string;
  rights: string;
  type: string;
  description: string;
  identifier: string;
};

type GallicaSearchResult = {
  candidates: ScoredCandidate[];
  issueParentArks: string[];
};

function normalize(value: unknown, maxLength = 320): string {
  return typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim().slice(0, maxLength) : '';
}

function firstString(...values: unknown[]): string {
  for (const value of values) {
    const normalized = normalize(value);
    if (normalized) return normalized;
  }
  return '';
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => normalize(item)).filter(Boolean);
  return value ? [normalize(value)].filter(Boolean) : [];
}

function safeHttpsUrl(...values: unknown[]): string {
  for (const value of values) {
    const candidate = normalize(value, 2_000);
    if (!candidate) continue;
    try {
      const url = new URL(candidate);
      if (url.protocol === 'https:') return url.toString();
    } catch {
      // Continue with the next media/link alternative.
    }
  }
  return '';
}

function quotePhrase(value: string): string {
  return value.replace(/["']/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 140);
}

function normalizeSearchPhrase(value: string): string {
  return normalize(value, 140)
    .replace(/^\d{1,4}\s*[:–-]\s*/u, '')
    .replace(/[()[\]{}]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

function parseIsoDate(dateIso: string) {
  const [year, month, day] = dateIso.split('-').map(Number);
  return { year, month, day };
}

const TRACE_STOP_WORDS = new Set(['della', 'delle', 'degli', 'dello', 'dalla', 'dalle', 'dopo', 'prima', 'durante', 'presso', 'nella', 'nelle', 'sulla', 'sulle', 'viene', 'sono', 'italiano', 'italiana', 'giorno', 'anno', 'nasce', 'muore', 'pubblica', 'pubblicata', 'pubblicato']);

function eventSearchPhrase(value: string): string {
  const normalized = normalizeSearchPhrase(value);
  const year = normalized.match(/\b(?:1[0-9]\d{2}|20\d{2})\b/u)?.[0];
  const terms = normalized.toLocaleLowerCase('it').match(/[\p{L}]{4,}/gu)
    ?.filter((term) => !TRACE_STOP_WORDS.has(term)) ?? [];
  return [year, ...new Set(terms).values()].filter(Boolean).slice(0, year ? 4 : 3).join(' ');
}

export function buildDailyTraceSearchIntents(context: DailyTraceSearchContext): SearchIntent[] {
  const intents: SearchIntent[] = [];
  const event = context.events
    .map(eventSearchPhrase)
    .find((value) => value.length >= 4);
  if (event) {
    intents.push({
      phrase: event,
      reason: 'Collegato a un avvenimento della giornata',
      weight: 100,
      kind: 'event',
    });
  }

  const author = normalizeSearchPhrase(context.author);
  if (author) {
    intents.push({
      phrase: author,
      reason: 'Collegato all’autore del giorno',
      weight: 80,
      kind: 'author',
    });
  }

  const theme = eventSearchPhrase(context.theme).split(' ').slice(0, 2).join(' ');
  if (theme) {
    intents.push({
      phrase: theme,
      reason: 'Collegato al tema complessivo della giornata',
      weight: 60,
      kind: 'theme',
    });
  }

  const seen = new Set<string>();
  return intents.filter((intent) => {
    const key = intent.phrase.toLocaleLowerCase('it');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function hasLocalName(value: unknown, localName: string): boolean {
  return value !== null
    && value !== undefined
    && typeof value === 'object'
    && 'tagName' in value
    && typeof value.tagName === 'string'
    && value.tagName.split(':').pop() === localName;
}

function localXmlValues(scope: ReturnType<ReturnType<typeof load>>, localName: string): string[] {
  return scope
    .find('*')
    .filter((_, element) => element.tagName?.split(':').pop() === localName)
    .map((_, element) => normalize(scope.find(element).text()))
    .get()
    .filter(Boolean);
}

function isRightsCompatible(rights: string, provider: DailyTraceProvider): boolean {
  const normalized = rights.toLocaleLowerCase('en');
  if (provider === 'europeana' && !normalized) return false;
  if (!normalized) return true;
  if (/(all rights reserved|tous droits réservés|droits réservés|in copyright|restricted|unknown)/u.test(normalized)) {
    return /(public domain|domaine public|cc0|creativecommons|open|vrije|public domain mark)/u.test(normalized);
  }
  return true;
}

function gallicaDocumentUrl(identifier: string): string {
  const match = identifier.match(/(?:https?:\/\/gallica\.bnf\.fr\/)?(?:info:)?ark:\/12148\/([^\s?#]+)/iu);
  return match ? `https://gallica.bnf.fr/ark:/12148/${match[1].replace(/\/$/u, '')}` : '';
}

function gallicaImageUrl(documentUrl: string): string {
  return documentUrl ? `${documentUrl.replace('https://gallica.bnf.fr/', 'https://gallica.bnf.fr/iiif/')}/f1/full/600,/0/native.jpg` : '';
}

function inferTraceType(type: string, title: string): string {
  const value = `${type} ${title}`.toLocaleLowerCase('it');
  if (/journal|giornale|périodique|periodical|quotidien|rivista/u.test(value)) return 'Pagina di giornale';
  if (/map|carte|mappa|plan/u.test(value)) return 'Mappa storica';
  if (/photograph|fotograf|photo/u.test(value)) return 'Fotografia d’archivio';
  if (/manuscript|manoscrit|letter|lettre|lettera/u.test(value)) return 'Manoscritto o lettera';
  if (/music|partition|spartito|score/u.test(value)) return 'Spartito storico';
  if (/poster|affiche|locandina/u.test(value)) return 'Locandina storica';
  return 'Documento d’archivio';
}

function mapGallicaRecord(record: GallicaRecord, intent: SearchIntent): ScoredCandidate | null {
  const documentUrl = gallicaDocumentUrl(record.identifier);
  if (!documentUrl || !record.title || !isRightsCompatible(record.rights, 'gallica')) return null;

  const candidate: DailyTraceCandidate = {
    id: `gallica:${documentUrl}`,
    enabled: true,
    title: record.title,
    type: inferTraceType(record.type, record.title),
    dateLabel: record.date,
    source: record.source || 'Gallica · Bibliothèque nationale de France',
    description: '',
    imageUrl: gallicaImageUrl(documentUrl),
    linkUrl: documentUrl,
    linkLabel: 'Apri il documento',
    credit: record.source ? `${record.source} · Gallica` : 'Gallica · BnF',
    provider: 'gallica',
    rights: record.rights || 'Condizioni d’uso Gallica da verificare',
    relevanceReason: intent.reason,
    provenance: documentUrl,
  };
  return { candidate, score: intent.weight + (record.rights ? 8 : 0) + 8 };
}

function parseGallicaRecords(xml: string): { records: GallicaRecord[]; issueParentArks: string[] } {
  const $ = load(xml, { xmlMode: true });
  const records: GallicaRecord[] = [];
  const issueParentArks: string[] = [];
  $('*').filter((_, element) => hasLocalName(element, 'record')).each((_, element) => {
    const record = $(element);
    const data = record.find('*').filter((_, child) => hasLocalName(child, 'recordData')).first();
    const scope = data.length ? data : record;
    const identifiers = localXmlValues(scope, 'identifier');
    const identifier = identifiers.find((value) => Boolean(gallicaDocumentUrl(value))) ?? '';
    if (!identifier) return;
    const issueParent = identifier.match(/(ark:\/12148\/[^\s/]+\/date)/iu)?.[1];
    if (issueParent) issueParentArks.push(issueParent);
    records.push({
      title: firstString(...localXmlValues(scope, 'title')),
      date: firstString(...localXmlValues(scope, 'date')),
      source: firstString(...localXmlValues(scope, 'source'), ...localXmlValues(scope, 'publisher')),
      rights: firstString(...localXmlValues(scope, 'rights')),
      type: firstString(...localXmlValues(scope, 'type')),
      description: firstString(...localXmlValues(scope, 'description')),
      identifier,
    });
  });
  return { records, issueParentArks: [...new Set(issueParentArks)] };
}

async function fetchText(url: URL): Promise<string> {
  const response = await fetch(url, {
    cache: 'no-store',
    headers: { accept: 'application/xml, text/xml, application/json', 'user-agent': 'DayAtlas/1.0' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

export function buildGallicaQuery(intent: Pick<SearchIntent, 'phrase' | 'kind' | 'operator' | 'field'>): string {
  const queryPhrase = quotePhrase(intent.phrase);
  const fields = intent.field ? [intent.field] : ['dc.title', 'dc.subject', 'dc.description'];
  if (intent.kind === 'author' && !intent.field) fields.push('dc.creator');
  return fields.map((field) => `(${field} ${intent.operator ?? 'all'} "${queryPhrase}")`).join(' or ');
}

async function searchGallicaQuery(intent: SearchIntent): Promise<GallicaSearchResult> {
  const url = new URL(GALLICA_SEARCH_URL);
  url.searchParams.set('operation', 'searchRetrieve');
  url.searchParams.set('version', '1.2');
  url.searchParams.set('maximumRecords', String(MAX_RESULTS_PER_QUERY));
  url.searchParams.set('collapsing', 'false');
  url.searchParams.set('query', buildGallicaQuery(intent));
  const parsed = parseGallicaRecords(await fetchText(url));
  return {
    candidates: parsed.records
      .map((record) => mapGallicaRecord(record, intent))
      .filter((candidate): candidate is ScoredCandidate => Boolean(candidate)),
    issueParentArks: parsed.issueParentArks,
  };
}

function parseGallicaIssueCandidates(
  xml: string,
  parentArk: string,
  intent: SearchIntent,
  context: DailyTraceSearchContext,
): ScoredCandidate[] {
  const $ = load(xml, { xmlMode: true });
  const { month, day } = parseIsoDate(context.dateIso);
  const candidates: ScoredCandidate[] = [];
  $('*').filter((_, element) => hasLocalName(element, 'issue')).each((_, element) => {
    const node = $(element);
    const ark = normalize(node.attr('ark'));
    const label = normalize(node.text());
    const dateMatch = label.match(/(\d{4})\/(\d{2})\/(\d{2})/u);
    if (!ark || !dateMatch) return;
    const sameDay = Number(dateMatch[2]) === month && Number(dateMatch[3]) === day;
    if (!sameDay && candidates.length >= 3) return;
    const issueArk = ark.startsWith('ark:/') ? ark : `ark:/12148/${ark}`;
    const documentUrl = `https://gallica.bnf.fr/${issueArk}`;
    const dateLabel = `${dateMatch[3]}/${dateMatch[2]}/${dateMatch[1]}`;
    const candidate: DailyTraceCandidate = {
      id: `gallica:issue:${issueArk}`,
      enabled: true,
      title: `Fascicolo del ${dateLabel}`,
      type: 'Fascicolo di periodico',
      dateLabel,
      source: 'Gallica · fascicolo storico',
      description: '',
      imageUrl: gallicaImageUrl(documentUrl),
      linkUrl: documentUrl,
      linkLabel: 'Apri il documento',
      credit: 'Gallica · Bibliothèque nationale de France',
      provider: 'gallica',
      rights: 'Condizioni d’uso Gallica da verificare',
      relevanceReason: sameDay ? intent.reason : 'Fascicolo storico della stessa testata',
      provenance: `${GALLICA_ISSUES_URL}?ark=${encodeURIComponent(parentArk)}`,
    };
    candidates.push({ candidate, score: intent.weight + (sameDay ? 25 : 5) });
  });
  return candidates;
}

async function searchGallicaSingle(context: DailyTraceSearchContext, intent: SearchIntent): Promise<GallicaSearchResult> {
  const result = await searchGallicaQuery(intent);
  if (result.issueParentArks.length === 0) return result;

  const issueResults = await Promise.all(result.issueParentArks.slice(0, 2).map(async (parentArk) => {
    const url = new URL(GALLICA_ISSUES_URL);
    url.searchParams.set('ark', parentArk);
    url.searchParams.set('date', String(parseIsoDate(context.dateIso).year));
    try {
      return parseGallicaIssueCandidates(await fetchText(url), parentArk, intent, context);
    } catch {
      return [];
    }
  }));
  return { candidates: [...result.candidates, ...issueResults.flat()], issueParentArks: result.issueParentArks };
}

function europeanaImage(item: Record<string, unknown>): string {
  const shownBy = item.edmIsShownBy;
  const shownByValue = shownBy && typeof shownBy === 'object' && !Array.isArray(shownBy)
    ? (shownBy as Record<string, unknown>).id
    : shownBy;
  return safeHttpsUrl(
    ...asStringArray(item.edmPreview),
    ...asStringArray(shownByValue),
    ...asStringArray(item.edmHasView),
  );
}

function europeanaLink(item: Record<string, unknown>, id: string): string {
  return safeHttpsUrl(
    ...asStringArray(item.edmIsShownAt),
    ...asStringArray(item.edmLandingPage),
  ) || (id ? `https://www.europeana.eu/item${id}` : '');
}

function mapEuropeanaItem(item: Record<string, unknown>, intent: SearchIntent): ScoredCandidate | null {
  const id = normalize(item.id, 400);
  const title = firstString(item.title, item.dcTitle, item.dcTitleLangAware);
  const imageUrl = europeanaImage(item);
  const linkUrl = europeanaLink(item, id);
  const rights = firstString(item.rights, item.edmRights);
  if (!id || !title || !imageUrl || !linkUrl || !isRightsCompatible(rights, 'europeana')) return null;
  const source = firstString(item.dataProvider, item.provider, item.dcSource) || 'Europeana Newspapers';
  const rawType = firstString(item.type, item.dcType, item.proxyDcType);
  const candidate: DailyTraceCandidate = {
    id: `europeana:${id}`,
    enabled: true,
    title,
    type: inferTraceType(rawType, title),
    dateLabel: firstString(item.year, item.dcDate, item.dctermsIssued, item.dctermsCreated),
    source,
    description: '',
    imageUrl,
    linkUrl,
    linkLabel: 'Apri il documento',
    credit: `${source} · Europeana`,
    provider: 'europeana',
    rights,
    relevanceReason: intent.reason,
    provenance: `https://www.europeana.eu/item${id}`,
  };
  return { candidate, score: intent.weight + 15 + (rights ? 8 : 0) };
}

async function searchEuropeana(context: DailyTraceSearchContext, intent: SearchIntent): Promise<ScoredCandidate[]> {
  const apiKey = process.env.EUROPEANA_API_KEY?.trim();
  if (!apiKey) return [];
  const url = new URL(EUROPEANA_SEARCH_URL);
  url.searchParams.set('wskey', apiKey);
  url.searchParams.set('query', quotePhrase(intent.phrase));
  url.searchParams.set('profile', 'rich');
  url.searchParams.set('rows', String(MAX_RESULTS_PER_QUERY));
  url.searchParams.set('media', 'true');
  url.searchParams.set('thumbnail', 'true');
  url.searchParams.set('landingpage', 'true');
  url.searchParams.set('reusability', 'open');
  if (intent.kind === 'event') url.searchParams.set('theme', 'newspaper');

  const payload = JSON.parse(await fetchText(url)) as { items?: unknown };
  if (!Array.isArray(payload.items)) return [];
  return payload.items
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
    .map((item) => mapEuropeanaItem(item, intent))
    .filter((candidate): candidate is ScoredCandidate => Boolean(candidate));
}

function deduplicateCandidates(candidates: ScoredCandidate[]): DailyTraceCandidate[] {
  const byKey = new Map<string, ScoredCandidate>();
  for (const item of candidates) {
    const key = `${item.candidate.provider}:${item.candidate.linkUrl || item.candidate.imageUrl}`;
    const previous = byKey.get(key);
    if (!previous || item.score > previous.score) byKey.set(key, item);
  }
  return [...byKey.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_CANDIDATES)
    .map(({ candidate }) => candidate);
}

function buildAuthorFallbackPhrases(author: string, event: string | undefined) {
  const words = normalizeSearchPhrase(author).split(' ').filter(Boolean);
  const surname = words.at(-1) ?? '';
  const year = event?.match(/\b(?:1[5-9]\d{2}|20\d{2})\b/u)?.[0];
  const eventTerm = eventSearchPhrase(event ?? '').split(' ').find((word) => word.length >= 4 && !/^\d+$/u.test(word));
  return {
    fullName: normalizeSearchPhrase(author),
    surname,
    surnameYear: surname ? `${surname} ${year ?? eventTerm ?? ''}`.trim() : '',
  };
}

async function searchGallica(context: DailyTraceSearchContext, intent: SearchIntent): Promise<GallicaSearchResult> {
  const event = context.events.map(eventSearchPhrase).find(Boolean);
  const phrases = buildAuthorFallbackPhrases(intent.phrase, event);
  const attempts: SearchIntent[] = intent.kind === 'author'
    ? [
      { ...intent, phrase: phrases.fullName, field: 'dc.creator', operator: 'all' },
      { ...intent, phrase: phrases.surname, field: 'dc.creator', operator: 'all', weight: intent.weight - 5 },
      { ...intent, phrase: phrases.surnameYear, operator: 'any', weight: intent.weight - 15 },
    ]
    : intent.kind === 'event'
      ? [{ ...intent, operator: 'all' }, { ...intent, phrase: intent.phrase.split(' ').slice(0, 2).join(' '), operator: 'any', weight: intent.weight - 15 }]
      : [{ ...intent, operator: 'any' }];
  const candidates: ScoredCandidate[] = [];
  const issueParentArks: string[] = [];
  for (const [index, attempt] of attempts.filter((item) => item.phrase).entries()) {
    try {
      const result = await searchGallicaSingle(context, attempt);
      candidates.push(...result.candidates);
      issueParentArks.push(...result.issueParentArks);
      console.info(`Daily Trace Gallica ${intent.kind} fallback ${index + 1}/${attempts.length}: ${buildGallicaQuery(attempt)} → ${result.candidates.length} candidati`);
      if (result.candidates.length > 0) break;
    } catch (error) {
      console.warn(`Daily Trace Gallica ${intent.kind} fallback ${index + 1} failed: ${error instanceof Error ? error.message : String(error)}`);
      if (index === attempts.length - 1) throw error;
    }
  }
  return { candidates, issueParentArks: [...new Set(issueParentArks)] };
}

export async function searchDailyTraceCandidates(context: DailyTraceSearchContext): Promise<DailyTraceSearchResult> {
  const intents = buildDailyTraceSearchIntents(context);
  const providers: Record<DailyTraceProvider, DailyTraceProviderStatus> = {
    gallica: 'ok',
    europeana: process.env.EUROPEANA_API_KEY?.trim() ? 'ok' : 'not-configured',
  };
  const candidates: ScoredCandidate[] = [];
  const attemptedMainIntents = new Set<SearchIntent['kind']>();

  for (const intent of intents) {
    if (intent.kind === 'theme' && candidates.length > 0) break;
    if (intent.kind === 'event' || intent.kind === 'author') attemptedMainIntents.add(intent.kind);
    const [gallica, europeana] = await Promise.allSettled([
      searchGallica(context, intent),
      searchEuropeana(context, intent),
    ]);
    if (gallica.status === 'fulfilled') candidates.push(...gallica.value.candidates);
    else providers.gallica = 'failed';
    if (europeana.status === 'fulfilled') candidates.push(...europeana.value);
    else if (providers.europeana !== 'not-configured') providers.europeana = 'failed';
    if (deduplicateCandidates(candidates).length >= MAX_CANDIDATES && attemptedMainIntents.has('event') && attemptedMainIntents.has('author')) break;
  }

  const result = { candidates: deduplicateCandidates(candidates), providers };
  console.info(`Daily Trace: ${result.candidates.filter((candidate) => candidate.provider === 'gallica').length} candidati Gallica / ${result.candidates.filter((candidate) => candidate.provider === 'europeana').length} Europeana.`);
  return result;
}
