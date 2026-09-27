import { load } from 'cheerio';
import { isReusableCommonsLicense } from '../daily-trace-candidate.ts';
import type { DailyTraceCandidate, DailyTraceProvider } from '@/lib/types';

const GALLICA_SEARCH_URL = 'https://gallica.bnf.fr/SRU';
const GALLICA_ISSUES_URL = 'https://gallica.bnf.fr/services/Issues';
const EUROPEANA_SEARCH_URL = 'https://api.europeana.eu/record/v2/search.json';
const COMMONS_API_URL = 'https://commons.wikimedia.org/w/api.php';
const MAX_CANDIDATES = 10;
const MAX_RESULTS_PER_QUERY = 8;
const MAX_DAILY_EVENTS = 12;
export const MAX_DAILY_TRACE_REMOTE_REQUESTS = 24;
const MAX_ISSUE_LOOKUPS = 1;
const MAX_COMMONS_EVENT_FALLBACKS = 2;
const MAX_EUROPEANA_EVENT_FALLBACKS = 1;
const MAX_GALLICA_EVENT_BROAD_ALL_FALLBACKS = 1;
const MAX_GALLICA_EVENT_BROAD_ANY_FALLBACKS = 1;
const MAX_SEARCH_DURATION_MS = 18_000;
const REQUEST_TIMEOUT_MS = 4_500;
const EVENT_SEARCH_CONCURRENCY = 4;
const MIN_CONVINCING_EVENT_CANDIDATES = 3;

export type DailyTraceSearchContext = {
  dateIso: string;
  author: string;
  events: string[];
  theme: string;
};

export type DailyTraceProviderStatus = 'ok' | 'failed' | 'not-configured' | 'not-searched';

export type DailyTraceSearchResult = {
  candidates: DailyTraceCandidate[];
  providers: Record<DailyTraceProvider, DailyTraceProviderStatus>;
};

type SearchIntent = {
  phrase: string;
  variants?: string[];
  queryPhrases?: string[];
  reason: string;
  weight: number;
  kind: 'event' | 'author' | 'theme';
  operator?: 'all' | 'any';
  field?: 'dc.creator';
  scope?: 'precise' | 'broad';
  eventIndex?: number;
  anchor?: string;
  year?: string;
  distinctive?: string[];
};

type SearchBudget = {
  deadline: number;
  requests: number;
  issueLookups: number;
};

class SearchBudgetExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SearchBudgetExceededError';
  }
}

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
  creator: string;
  subject: string;
};

type GallicaSearchResult = {
  candidates: ScoredCandidate[];
  issueParentArks: string[];
};

function normalize(value: unknown, maxLength = 320): string {
  return typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim().slice(0, maxLength) : '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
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

const TRACE_STOP_WORDS = new Set([
  'a', 'ad', 'agli', 'ai', 'al', 'alla', 'alle', 'anche', 'che', 'chi', 'con', 'contro', 'da', 'dal', 'dalla',
  'dalle', 'dallo', 'dei', 'del', 'della', 'delle', 'dello', 'di', 'dopo', 'durante', 'e', 'ed', 'era', 'erano',
  'gli', 'il', 'in', 'la', 'le', 'lo', 'ma', 'nei', 'nel', 'nella', 'nelle', 'nello', 'non', 'o', 'oggi', 'per',
  'presso', 'prima', 'si', 'su', 'sul', 'sulla', 'sulle', 'un', 'una', 'uno', 'viene', 'vengono', 'sono', 'fu',
  'furono', 'giorno', 'anno', 'anni', 'celebre', 'famosa', 'famoso', 'importante', 'pubblica', 'pubblicano',
  'pubblicata', 'pubblicate', 'pubblicati', 'pubblicato', 'annuncia', 'annunciano', 'annunciando', 'annunciato',
  'annunciata', 'decifra', 'decifrando', 'decifrato', 'decifrata', 'presenta', 'presentando', 'presentato',
  'firma', 'firmano', 'firmando', 'firmato', 'fonda', 'fondano', 'fondando', 'fondato', 'ufficialmente', 'reso',
  'resa', 'resero', 'ist', 'the', 'of', 'on', 'at', 'by', 'from', 'into', 'during', 'after', 'before', 'was', 'were',
  'is', 'are', 'announces', 'announced', 'publishes', 'published', 'founded', 'signs', 'signed', 'reveals', 'revealed',
]);
const NAME_CONNECTORS = new Set(['da', 'de', 'del', 'della', 'di', 'du', 'la', 'le', 'van', 'von']);

type EventSearchParts = { year: string; variants: string[]; anchor: string; distinctive: string[] };

function eventSearchParts(rawEvent: string): EventSearchParts {
  // Capture the year from the raw event before normalizeSearchPhrase strips editorial year prefixes.
  const year = rawEvent.match(/\b(?:1[0-9]\d{2}|20\d{2})\b/u)?.[0] ?? '';
  const normalized = normalizeSearchPhrase(rawEvent);
  const tokenPattern = /[\p{L}\p{M}]+(?:[-’'][\p{L}\p{M}]+)*/gu;
  const rawTokens = [...normalized.matchAll(tokenPattern)].map((match) => ({
    value: match[0],
    index: match.index ?? 0,
    end: (match.index ?? 0) + match[0].length,
  }));
  const clusters: string[][] = [];
  for (let index = 0; index < rawTokens.length; index += 1) {
    const token = rawTokens[index];
    if (!/^\p{Lu}/u.test(token.value) || TRACE_STOP_WORDS.has(token.value.toLocaleLowerCase('it'))) continue;
    const cluster = [token.value];
    let cursor = index;
    while (cursor + 1 < rawTokens.length && cluster.length < 5) {
      const current = rawTokens[cursor];
      const next = rawTokens[cursor + 1];
      const separator = normalized.slice(current.end, next.index);
      if (/[,:;.!?]/u.test(separator)) break;
      if (/^\p{Lu}/u.test(next.value)) {
        cluster.push(next.value);
        cursor += 1;
        continue;
      }
      const following = rawTokens[cursor + 2];
      if (NAME_CONNECTORS.has(next.value.toLocaleLowerCase('it'))
        && following && /^\p{Lu}/u.test(following.value)
        && !/[,:;.!?]/u.test(normalized.slice(next.end, following.index))) {
        cluster.push(next.value, following.value);
        cursor += 2;
        continue;
      }
      break;
    }
    clusters.push(cluster);
    index = cursor;
  }

  const entity = clusters[0] ?? [];
  const entityTokens = new Set(entity.flatMap((part) => part.toLocaleLowerCase('it').split(/[-’']/u)));
  const capitalizedTerms = clusters.slice(1).flat().filter((term) => !NAME_CONNECTORS.has(term.toLocaleLowerCase('it')));
  const contentTerms = rawTokens
    .map(({ value }) => value)
    .filter((term) => term.length >= 4
      && !TRACE_STOP_WORDS.has(term.toLocaleLowerCase('it'))
      && !/^\d+$/u.test(term)
      && !entityTokens.has(term.toLocaleLowerCase('it').split(/[-’']/u)[0] ?? ''));
  const distinctive = [...new Map([...capitalizedTerms, ...contentTerms]
    .map((term) => [term.toLocaleLowerCase('it'), term])).values()].slice(0, 4);
  const fallbackEntity = contentTerms.slice(0, 2);
  const mainEntity = entity.length ? entity.join(' ') : fallbackEntity.join(' ');
  const fallbackAnchor = entity.at(-1) ?? fallbackEntity.at(-1) ?? '';
  const yearPrefix = year ? `${year} ` : '';
  const variants = [
    `${yearPrefix}${mainEntity} ${distinctive.slice(0, 3).join(' ')}`.trim(),
    `${yearPrefix}${mainEntity}`.trim(),
    `${fallbackAnchor} ${distinctive.slice(0, 2).join(' ')}`.trim(),
    fallbackAnchor,
  ].filter(Boolean);
  return { year, variants: [...new Set(variants)], anchor: fallbackAnchor, distinctive };
}

function authorSearchIntents(authorInput: string): SearchIntent[] {
  const fullName = normalizeSearchPhrase(authorInput);
  const words = fullName.split(' ').filter(Boolean);
  const surname = words.at(-1) ?? '';
  if (!fullName) return [];
  return [
    { phrase: fullName, reason: 'Collegato all’autore del giorno', weight: 82, kind: 'author', field: 'dc.creator', operator: 'all', scope: 'precise' },
    { phrase: fullName, reason: 'Collegato all’autore del giorno', weight: 78, kind: 'author', operator: 'all', scope: 'broad' },
    ...(surname && surname !== fullName ? [
      { phrase: surname, reason: 'Collegato all’autore del giorno', weight: 72, kind: 'author' as const, field: 'dc.creator' as const, operator: 'all' as const, scope: 'precise' as const },
      { phrase: surname, reason: 'Collegato all’autore del giorno', weight: 68, kind: 'author' as const, operator: 'all' as const, scope: 'broad' as const },
    ] : []),
  ];
}

export function buildDailyTraceSearchIntents(context: DailyTraceSearchContext): SearchIntent[] {
  const events = context.events.slice(0, MAX_DAILY_EVENTS);
  const eventIntents = events.flatMap((event, eventIndex) => {
    const parts = eventSearchParts(event);
    const variants = parts.variants.filter((phrase) => phrase.length >= 3);
    if (variants.length === 0) return [];
    return [{
      phrase: variants[0],
      variants,
      reason: 'Collegato a un avvenimento della giornata',
      weight: 120 - eventIndex,
      kind: 'event' as const,
      operator: 'all' as const,
      scope: 'precise' as const,
      eventIndex,
      anchor: parts.anchor,
      year: parts.year,
      distinctive: parts.distinctive,
    }];
  });
  const authors = authorSearchIntents(context.author);
  const themeTerms = normalizeSearchPhrase(context.theme).match(/[\p{L}\p{M}]+/gu)
    ?.filter((term) => term.length >= 4 && !TRACE_STOP_WORDS.has(term.toLocaleLowerCase('it')))
    .slice(0, 2) ?? [];
  const theme = themeTerms.join(' ');
  return [
    ...eventIntents,
    ...authors,
    ...(theme ? [{ phrase: theme, reason: 'Collegato al tema complessivo della giornata', weight: 55, kind: 'theme' as const, operator: 'all' as const, scope: 'precise' as const }] : []),
  ];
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
  if (provider === 'commons') {
    return isReusableCommonsLicense(normalized);
  }
  if (provider === 'europeana' && !normalized) return false;
  if (!normalized) return true;
  if (/(all rights reserved|tous droits réservés|droits réservés|in copyright|restricted|unknown)/u.test(normalized)) {
    return /(public domain|domaine public|cc0|creativecommons|open|vrije|public domain mark)/u.test(normalized);
  }
  return true;
}

function normalizedForMatch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/gu, '').toLocaleLowerCase('it')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/gu, ' ').trim();
}

function isCandidateRelevant(candidateText: string, intent: SearchIntent): boolean {
  const searchable = normalizedForMatch(candidateText);
  if (!searchable) return false;
  const includes = (term: string) => searchable.includes(normalizedForMatch(term));
  if (intent.kind === 'event') {
    if (intent.anchor && includes(intent.anchor)) return true;
    const distinctiveMatches = (intent.distinctive ?? []).filter(includes).length;
    const yearMatches = Boolean(intent.year && includes(intent.year));
    return distinctiveMatches >= 2 || (yearMatches && distinctiveMatches >= 1);
  }
  if (intent.kind === 'author') {
    const nameTerms = intent.phrase.split(/\s+/u).filter((term) => term.length >= 3);
    return nameTerms.some(includes);
  }
  return intent.phrase.split(/\s+/u).filter((term) => term.length >= 4).some(includes);
}

function relevanceBoost(candidateText: string, intent: SearchIntent): number {
  const searchable = normalizedForMatch(candidateText);
  const yearMatch = Boolean(intent.year && searchable.includes(normalizedForMatch(intent.year)));
  const exactAnchorMatch = Boolean(intent.anchor && searchable.includes(normalizedForMatch(intent.anchor)));
  const distinctives = (intent.distinctive ?? []).filter((term) => searchable.includes(normalizedForMatch(term))).length;
  return (exactAnchorMatch ? 14 : 0) + (yearMatch ? 10 : 0) + Math.min(distinctives, 4) * 3;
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
  const searchable = [record.title, record.date, record.description, record.creator, record.subject].join(' ');
  if (!documentUrl || !record.title || !isRightsCompatible(record.rights, 'gallica') || !isCandidateRelevant(searchable, intent)) return null;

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
  return { candidate, score: intent.weight + relevanceBoost(searchable, intent) + (record.rights ? 8 : 0) + 8 };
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
      creator: firstString(...localXmlValues(scope, 'creator')),
      subject: firstString(...localXmlValues(scope, 'subject')),
    });
  });
  return { records, issueParentArks: [...new Set(issueParentArks)] };
}

async function fetchText(url: URL, budget: SearchBudget, accept = 'application/json, application/xml'): Promise<string> {
  if (budget.requests >= MAX_DAILY_TRACE_REMOTE_REQUESTS) throw new SearchBudgetExceededError('request-limit');
  const remainingMs = budget.deadline - Date.now();
  if (remainingMs <= 0) throw new SearchBudgetExceededError('time-limit');
  budget.requests += 1;
  const response = await fetch(url, {
    cache: 'no-store',
    headers: {
      accept,
      'user-agent': 'Daily Trace/1.0 (https://github.com/shadowonthesun23/taccuino-del-giorno)',
    },
    signal: AbortSignal.timeout(Math.max(1, Math.min(REQUEST_TIMEOUT_MS, remainingMs))),
  });
  if (!response.ok) throw new Error(`upstream-${response.status}`);
  return response.text();
}

export function buildGallicaQuery(intent: Pick<SearchIntent, 'phrase' | 'kind' | 'operator' | 'field' | 'scope' | 'queryPhrases'>): string {
  const queryPhrases = (intent.queryPhrases?.length ? intent.queryPhrases : [intent.phrase])
    .map(quotePhrase).filter(Boolean);
  const fields = intent.field
    ? [intent.field]
    : intent.scope === 'broad'
      ? ['dc.title', 'dc.subject', 'dc.description', 'dc.creator']
      : ['dc.title', 'dc.subject', 'dc.description', ...(intent.kind === 'author' ? ['dc.creator'] : [])];
  return queryPhrases.flatMap((queryPhrase) => fields.map((field) =>
    `(${field} ${intent.operator ?? 'all'} "${queryPhrase}")`)).join(' or ');
}

async function searchGallicaQuery(intent: SearchIntent, budget: SearchBudget): Promise<GallicaSearchResult> {
  const url = new URL(GALLICA_SEARCH_URL);
  url.searchParams.set('operation', 'searchRetrieve');
  url.searchParams.set('version', '1.2');
  url.searchParams.set('maximumRecords', String(MAX_RESULTS_PER_QUERY));
  url.searchParams.set('collapsing', 'false');
  url.searchParams.set('suggest', '0');
  url.searchParams.set('query', buildGallicaQuery(intent));
  const parsed = parseGallicaRecords(await fetchText(url, budget, 'application/xml'));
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

async function searchGallicaSingle(context: DailyTraceSearchContext, intent: SearchIntent, budget: SearchBudget): Promise<GallicaSearchResult> {
  const result = await searchGallicaQuery(intent, budget);
  if (result.issueParentArks.length === 0) return result;

  const issueResults: ScoredCandidate[][] = [];
  for (const parentArk of result.issueParentArks) {
    if (budget.issueLookups >= MAX_ISSUE_LOOKUPS || budget.requests >= MAX_DAILY_TRACE_REMOTE_REQUESTS || Date.now() >= budget.deadline) break;
    budget.issueLookups += 1;
    const url = new URL(GALLICA_ISSUES_URL);
    url.searchParams.set('ark', parentArk);
    url.searchParams.set('date', String(parseIsoDate(context.dateIso).year));
    try {
      issueResults.push(parseGallicaIssueCandidates(await fetchText(url, budget, 'application/xml'), parentArk, intent, context));
    } catch (error) {
      if (!(error instanceof SearchBudgetExceededError)) console.warn('Daily Trace: Gallica issue lookup failed.');
    }
  }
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
  const description = firstString(item.dcDescription, item.edmDescription, item.dcSubject);
  if (!id || !title || !imageUrl || !linkUrl || !isRightsCompatible(rights, 'europeana')
    || !isCandidateRelevant([title, description, item.dcCreator, item.year, item.dcDate].join(' '), intent)) return null;
  const source = firstString(item.dataProvider, item.provider, item.dcSource) || 'Europeana Newspapers';
  const rawType = firstString(item.type, item.dcType, item.proxyDcType);
  const candidate: DailyTraceCandidate = {
    id: `europeana:${id}`,
    enabled: true,
    title,
    type: inferTraceType(rawType, title),
    dateLabel: firstString(item.year, item.dcDate, item.dctermsIssued, item.dctermsCreated),
    source,
    description,
    imageUrl,
    linkUrl,
    linkLabel: 'Apri il documento',
    credit: `${source} · Europeana`,
    provider: 'europeana',
    rights,
    relevanceReason: intent.reason,
    provenance: `https://www.europeana.eu/item${id}`,
  };
  return { candidate, score: intent.weight + 15 + relevanceBoost([title, description, item.dcCreator, item.year, item.dcDate].join(' '), intent) + (rights ? 8 : 0) };
}

async function searchEuropeana(context: DailyTraceSearchContext, intent: SearchIntent, budget: SearchBudget): Promise<ScoredCandidate[]> {
  const apiKey = process.env.EUROPEANA_API_KEY?.trim();
  if (!apiKey) return [];
  const url = new URL(EUROPEANA_SEARCH_URL);
  url.searchParams.set('wskey', apiKey);
  const queryPhrases = (intent.queryPhrases?.length ? intent.queryPhrases : intent.variants?.length ? intent.variants : [intent.phrase])
    .slice(0, 4).map((phrase) => `"${quotePhrase(phrase)}"`);
  url.searchParams.set('query', queryPhrases.join(' OR '));
  url.searchParams.set('profile', 'rich');
  url.searchParams.set('rows', String(MAX_RESULTS_PER_QUERY));
  url.searchParams.set('media', 'true');
  url.searchParams.set('thumbnail', 'true');
  url.searchParams.set('landingpage', 'true');
  url.searchParams.set('reusability', 'open');
  if (intent.kind === 'event') url.searchParams.set('theme', 'newspaper');

  const payload = JSON.parse(await fetchText(url, budget)) as { items?: unknown };
  if (!Array.isArray(payload.items)) return [];
  return payload.items
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
    .map((item) => mapEuropeanaItem(item, intent))
    .filter((candidate): candidate is ScoredCandidate => Boolean(candidate));
}

type CommonsPage = {
  pageid?: unknown;
  title?: unknown;
  fullurl?: unknown;
  imageinfo?: unknown;
};

type CommonsMappedPage = { candidate: ScoredCandidate | null; reason?: 'missing-id' | 'missing-title' | 'missing-image' | 'missing-page' | 'missing-rights' | 'irrelevant' };

function commonsMetadataText(value: unknown, maxLength = 1_000): string {
  if (!value || typeof value !== 'object' || !('value' in value)) return '';
  const html = normalize((value as { value?: unknown }).value, maxLength * 3);
  return html ? load(html).text().replace(/\s+/gu, ' ').trim().slice(0, maxLength) : '';
}

function mapCommonsPage(page: CommonsPage, intent: SearchIntent): CommonsMappedPage {
  const pageId = Number(page.pageid);
  if (!Number.isSafeInteger(pageId) || pageId <= 0) return { candidate: null, reason: 'missing-id' };
  const title = normalize(page.title, 240);
  if (!title) return { candidate: null, reason: 'missing-title' };
  const imageInfo = Array.isArray(page.imageinfo) && isRecord(page.imageinfo[0]) ? page.imageinfo[0] : {};
  const imageUrl = safeHttpsUrl(imageInfo.thumburl, imageInfo.url);
  if (!imageUrl) return { candidate: null, reason: 'missing-image' };
  const pageUrl = safeHttpsUrl(imageInfo.descriptionurl, page.fullurl);
  if (!pageUrl) return { candidate: null, reason: 'missing-page' };
  const metadata = isRecord(imageInfo.extmetadata) ? imageInfo.extmetadata : {};
  const license = commonsMetadataText(metadata.LicenseShortName, 160)
    || commonsMetadataText(metadata.UsageTerms, 240);
  if (!isRightsCompatible(license, 'commons')) return { candidate: null, reason: 'missing-rights' };
  const artist = commonsMetadataText(metadata.Artist, 320);
  const description = commonsMetadataText(metadata.ImageDescription, 900);
  const dateLabel = commonsMetadataText(metadata.DateTimeOriginal, 120)
    || commonsMetadataText(metadata.DateTime, 120);
  const creditText = [artist, commonsMetadataText(metadata.Credit, 240), title, description, dateLabel].filter(Boolean).join(' ');
  if (!isCandidateRelevant(creditText, intent)) return { candidate: null, reason: 'irrelevant' };
  const source = 'Wikimedia Commons';
  const candidate: DailyTraceCandidate = {
    id: `commons:${pageId}`,
    enabled: true,
    title: title.replace(/^File:/iu, ''),
    type: inferTraceType('commons', title),
    dateLabel,
    source,
    description,
    imageUrl,
    linkUrl: pageUrl,
    linkLabel: 'Apri la pagina del file',
    credit: artist ? `${artist} · Wikimedia Commons` : source,
    provider: 'commons',
    rights: license,
    relevanceReason: intent.reason,
    provenance: pageUrl,
  };
  return { candidate: { candidate, score: intent.weight + 20 + relevanceBoost(creditText, intent) } };
}

async function searchCommons(intent: SearchIntent, budget: SearchBudget): Promise<ScoredCandidate[]> {
  const queryPhrases = (intent.variants?.length ? intent.variants : [intent.phrase]).slice(0, 4);
  const url = new URL(COMMONS_API_URL);
  url.searchParams.set('action', 'query');
  url.searchParams.set('generator', 'search');
  url.searchParams.set('gsrsearch', queryPhrases.map((phrase) => `"${quotePhrase(phrase)}"`).join(' OR '));
  url.searchParams.set('gsrnamespace', '6');
  url.searchParams.set('gsrlimit', String(MAX_RESULTS_PER_QUERY));
  url.searchParams.set('prop', 'imageinfo|info');
  url.searchParams.set('inprop', 'url');
  url.searchParams.set('iiprop', 'url|extmetadata');
  url.searchParams.set('iiurlwidth', '640');
  url.searchParams.set('iiextmetadatafilter', 'LicenseShortName|UsageTerms|Artist|ImageDescription|DateTimeOriginal|DateTime|Credit');
  url.searchParams.set('format', 'json');
  url.searchParams.set('formatversion', '2');
  const payload = JSON.parse(await fetchText(url, budget)) as { query?: { pages?: unknown } };
  const pages = Array.isArray(payload.query?.pages)
    ? payload.query?.pages
    : payload.query?.pages && typeof payload.query.pages === 'object'
      ? Object.values(payload.query.pages as Record<string, unknown>)
      : [];
  const skipped = new Set<string>();
  const candidates = pages.filter(isRecord).map((page) => {
    const result = mapCommonsPage(page, intent);
    if (!result.candidate && result.reason) skipped.add(result.reason);
    return result.candidate;
  }).filter((candidate): candidate is ScoredCandidate => Boolean(candidate));
  if (process.env.NODE_ENV !== 'production' && skipped.size) {
    console.debug('Daily Trace Commons skipped candidates:', [...skipped].join(', '));
  }
  return candidates;
}

function deduplicateScoredCandidates(candidates: ScoredCandidate[]): ScoredCandidate[] {
  const seen = new Set<string>();
  const unique: ScoredCandidate[] = [];
  for (const item of [...candidates].sort((a, b) => b.score - a.score)) {
    const imageKey = normalizedForMatch((item.candidate.imageUrl ?? '').split('?')[0]);
    const title = normalizedForMatch(item.candidate.title ?? '').replace(/\s+(?:jpg|jpeg|png|tif|tiff|pdf|djvu|webp)$/u, '');
    const date = normalizedForMatch(item.candidate.dateLabel ?? '').match(/\b(?:1[0-9]\d{2}|20\d{2})\b/u)?.[0] ?? '';
    const keys = [imageKey ? `image:${imageKey}` : ''];
    if (title.length >= 12) keys.push(`title:${title}|${date}`);
    if (keys.some((key) => key && seen.has(key))) continue;
    unique.push(item);
    keys.filter(Boolean).forEach((key) => seen.add(key));
  }
  return unique;
}

function deduplicateCandidates(candidates: ScoredCandidate[]): DailyTraceCandidate[] {
  return deduplicateScoredCandidates(candidates).slice(0, MAX_CANDIDATES).map(({ candidate }) => candidate);
}

type SearchStage = 'event-precise' | 'event-commons' | 'event-europeana' | 'event-broad-all' | 'event-broad-any' | 'author' | 'theme';

function buildSearchBudget(): SearchBudget {
  return { deadline: Date.now() + MAX_SEARCH_DURATION_MS, requests: 0, issueLookups: 0 };
}

async function runProviderSearch<T>(
  provider: DailyTraceProvider,
  stage: SearchStage,
  providers: Record<DailyTraceProvider, DailyTraceProviderStatus>,
  search: () => Promise<T>,
): Promise<T | undefined> {
  if (providers[provider] === 'not-configured') return undefined;
  try {
    const result = await search();
    if (providers[provider] !== 'failed') providers[provider] = 'ok';
    return result;
  } catch (error) {
    if (!(error instanceof SearchBudgetExceededError)) {
      providers[provider] = 'failed';
      console.warn(`Daily Trace provider unavailable (${provider}, ${stage}).`);
    }
    return undefined;
  }
}

async function searchDailyTraceCandidatesInternal(context: DailyTraceSearchContext): Promise<DailyTraceSearchResult> {
  const intents = buildDailyTraceSearchIntents(context);
  const eventIntents = intents.filter((intent) => intent.kind === 'event');
  const authorIntents = intents.filter((intent) => intent.kind === 'author');
  const themeIntent = intents.find((intent) => intent.kind === 'theme');
  const providers: Record<DailyTraceProvider, DailyTraceProviderStatus> = {
    gallica: 'not-searched',
    europeana: process.env.EUROPEANA_API_KEY?.trim() ? 'not-searched' : 'not-configured',
    commons: 'not-searched',
  };
  const budget = buildSearchBudget();
  const candidates: ScoredCandidate[] = [];
  const eventCandidates: ScoredCandidate[] = [];
  const gallicaEventsWithResults = new Set<number>();
  const authorCandidateCount = () => deduplicateScoredCandidates(candidates).length;
  const add = (items: ScoredCandidate[] | undefined, destination: ScoredCandidate[] = candidates) => {
    if (items?.length) {
      destination.push(...items);
      if (destination !== candidates) candidates.push(...items);
    }
  };
  const eventComplete = () => deduplicateScoredCandidates(eventCandidates).length >= MIN_CONVINCING_EVENT_CANDIDATES;

  // Search every event precisely in priority order, but stop once three useful records are found.
  for (let offset = 0; offset < eventIntents.length && !eventComplete(); offset += EVENT_SEARCH_CONCURRENCY) {
    const batch = eventIntents.slice(offset, offset + EVENT_SEARCH_CONCURRENCY);
    await Promise.all(batch.map(async (intent) => {
      const initial = { ...intent, queryPhrases: [intent.variants?.[0] ?? intent.phrase], scope: 'precise' as const, operator: 'all' as const };
      const gallica = await runProviderSearch('gallica', 'event-precise', providers, async () => (await searchGallicaSingle(context, initial, budget)).candidates);
      if (gallica?.length) gallicaEventsWithResults.add(intent.eventIndex ?? -1);
      add(gallica, eventCandidates);
    }));
  }

  const missingGallicaEvents = () => eventIntents.filter((intent) => !gallicaEventsWithResults.has(intent.eventIndex ?? -1));

  // Commons is the first fallback for the two highest-priority events still without a Gallica match.
  if (!eventComplete() && Date.now() < budget.deadline) {
    const fallbackIntents = missingGallicaEvents().slice(0, MAX_COMMONS_EVENT_FALLBACKS);
    const commonsResults = await Promise.all(fallbackIntents.map((intent) =>
      runProviderSearch('commons', 'event-commons', providers, () => searchCommons(intent, budget))));
    for (const result of commonsResults) add(result, eventCandidates);
  }

  // Europeana gets one precise event query; its key is optional and status remains explicit when absent.
  if (!eventComplete() && MAX_EUROPEANA_EVENT_FALLBACKS > 0 && providers.europeana !== 'not-configured' && Date.now() < budget.deadline) {
    const intent = missingGallicaEvents()[0] ?? eventIntents[0];
    if (intent) {
      const result = await runProviderSearch('europeana', 'event-europeana', providers, () =>
        searchEuropeana(context, { ...intent, queryPhrases: intent.variants }, budget));
      add(result, eventCandidates);
    }
  }

  // Broaden Gallica only for the leading unresolved event, preserving all-before-any ordering.
  if (!eventComplete() && MAX_GALLICA_EVENT_BROAD_ALL_FALLBACKS > 0 && Date.now() < budget.deadline) {
    const intent = missingGallicaEvents()[0] ?? eventIntents[0];
    const phraseVariants = intent?.variants?.slice(1).filter(Boolean) ?? [];
    if (intent && phraseVariants.length) {
      const queryIntent: SearchIntent = {
        ...intent,
        phrase: phraseVariants[0],
        queryPhrases: phraseVariants,
        scope: 'broad',
        operator: 'all',
        weight: intent.weight - 3,
      };
      const result = await runProviderSearch('gallica', 'event-broad-all', providers, async () =>
        (await searchGallicaSingle(context, queryIntent, budget)).candidates);
      if (result?.length) gallicaEventsWithResults.add(intent.eventIndex ?? -1);
      add(result, eventCandidates);
    }
  }

  if (!eventComplete() && MAX_GALLICA_EVENT_BROAD_ANY_FALLBACKS > 0 && Date.now() < budget.deadline) {
    const intent = missingGallicaEvents()[0] ?? eventIntents[0];
    if (intent) {
      const queryIntent: SearchIntent = {
        ...intent,
        phrase: intent.variants?.[0] ?? intent.phrase,
        queryPhrases: intent.variants,
        scope: 'broad',
        operator: 'any',
        weight: intent.weight - 10,
      };
      const result = await runProviderSearch('gallica', 'event-broad-any', providers, async () =>
        (await searchGallicaSingle(context, queryIntent, budget)).candidates);
      if (result?.length) gallicaEventsWithResults.add(intent.eventIndex ?? -1);
      add(result, eventCandidates);
    }
  }

  if (authorCandidateCount() < MIN_CONVINCING_EVENT_CANDIDATES && Date.now() < budget.deadline) {
    for (let index = 0; index < authorIntents.length && authorCandidateCount() < MIN_CONVINCING_EVENT_CANDIDATES; index += 1) {
      const intent = authorIntents[index];
      const isFullNameCreator = index === 0;
      if (isFullNameCreator) {
        const [gallica, commons] = await Promise.all([
          runProviderSearch('gallica', 'author', providers, async () => (await searchGallicaSingle(context, intent, budget)).candidates),
          runProviderSearch('commons', 'author', providers, () => searchCommons({ ...intent, variants: [intent.phrase] }, budget)),
        ]);
        add(gallica);
        add(commons);
      } else {
        const result = await runProviderSearch('gallica', 'author', providers, async () => (await searchGallicaSingle(context, intent, budget)).candidates);
        add(result);
      }
    }
  }

  if (themeIntent && authorCandidateCount() < MIN_CONVINCING_EVENT_CANDIDATES && Date.now() < budget.deadline) {
    const result = await runProviderSearch('gallica', 'theme', providers, async () =>
      (await searchGallicaSingle(context, themeIntent, budget)).candidates);
    add(result);
  }

  return { candidates: deduplicateCandidates(candidates), providers };
}

export async function searchDailyTraceCandidates(context: DailyTraceSearchContext): Promise<DailyTraceSearchResult> {
  try {
    return await searchDailyTraceCandidatesInternal(context);
  } catch {
    return {
      candidates: [],
      providers: {
        gallica: 'failed',
        europeana: process.env.EUROPEANA_API_KEY?.trim() ? 'failed' : 'not-configured',
        commons: 'failed',
      },
    };
  }
}
