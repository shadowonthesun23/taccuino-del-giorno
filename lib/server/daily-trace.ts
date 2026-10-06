import { load } from 'cheerio';
import { isPreviewableTraceImage, isReusableCommonsLicense } from '../daily-trace-candidate.ts';
import type { DailyTraceCandidate, DailyTraceEditorialTier, DailyTraceMatchSignals, DailyTraceProvider, DailyTraceRelevanceLevel, DailyTraceScoreBreakdown } from '@/lib/types';

const GALLICA_SEARCH_URL = 'https://gallica.bnf.fr/SRU';
const GALLICA_ISSUES_URL = 'https://gallica.bnf.fr/services/Issues';
const EUROPEANA_SEARCH_URL = 'https://api.europeana.eu/record/v2/search.json';
const COMMONS_API_URL = 'https://commons.wikimedia.org/w/api.php';
const MAX_CANDIDATES = 4;
const MAX_RESULTS_PER_QUERY = 8;
const MAX_COMMONS_RESULTS_PER_QUERY = 5;
const MAX_COMMONS_QUERY_PHRASES = 12;
const MAX_DAILY_EVENTS = 12;
export const MAX_DAILY_TRACE_REMOTE_REQUESTS = 24;
const MAX_ISSUE_LOOKUPS = 1;
const MAX_COMMONS_EVENT_FALLBACKS = 3;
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
  diagnostics?: { excludedGenericMaps: number; excludedLocationOnly: number; deduplicated: number };
};

export type DailyTraceProviderStatus = 'ok' | 'partial' | 'failed' | 'not-configured' | 'not-searched';

export type DailyTraceSearchResult = {
  candidates: DailyTraceCandidate[];
  providers: Record<DailyTraceProvider, DailyTraceProviderStatus>;
  diagnostics?: { requestsByProvider: Record<DailyTraceProvider, number>; queries: string[]; found: number; excludedGenericMaps: number; excludedLocationOnly: number; deduplicated: number; elapsedMs: number };
};

export type DailyTraceEventSignature = {
  date: string;
  year?: string;
  people: string[];
  organizations: string[];
  locations: string[];
  eventTerms: string[];
  alternateNames: string[];
};

type SearchIntent = {
  phrase: string;
  variants?: string[];
  exactDateVariants?: string[];
  queryPhrases?: string[];
  reason: string;
  weight: number;
  kind: 'event' | 'author' | 'theme';
  operator?: 'all' | 'any';
  field?: 'dc.creator';
  scope?: 'date-exact' | 'precise' | 'broad';
  eventIndex?: number;
  anchor?: string;
  personLabel?: string;
  year?: string;
  calendarDay?: number;
  calendarMonth?: number;
  calendarYear?: number;
  distinctive?: string[];
  specificTerms?: string[];
  signature?: DailyTraceEventSignature;
};

type SearchBudget = {
  deadline: number;
  requests: number;
  issueLookups: number;
  requestsByProvider: Record<DailyTraceProvider, number>;
  queries: string[];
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
  matchLevel: DailyTraceMatchLevel;
  personKey: string;
  documentary: boolean;
  eventIndex?: number;
};

type DailyTraceMatchLevel = DailyTraceRelevanceLevel;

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
    const normalized = Array.isArray(value) ? asStringArray(value)[0] ?? '' : normalize(value);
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
  'pubblicata', 'pubblicate', 'pubblicati', 'pubblicato', 'pubblicando', 'annuncia', 'annunciano', 'annunciando', 'annunciato',
  'annunciata', 'annuncio', 'decifra', 'decifrando', 'decifrato', 'decifrata', 'presenta', 'presentando', 'presentato',
  'svela', 'svelando', 'svelato', 'rivelando', 'rivelato', 'aver', 'avere', 'avendo', 'firma', 'firmano', 'firmando', 'firmato',
  'fonda', 'fondano', 'fondando', 'fondato', 'formando', 'formato', 'ufficialmente', 'reso',
  'resa', 'resero', 'ist', 'the', 'of', 'on', 'at', 'by', 'from', 'into', 'during', 'after', 'before', 'was', 'were',
  'is', 'are', 'announces', 'announced', 'publishes', 'published', 'founded', 'signs', 'signed', 'reveals', 'revealed',
]);
const NAME_CONNECTORS = new Set(['da', 'de', 'del', 'della', 'di', 'du', 'la', 'le', 'van', 'von']);

type EventSearchParts = { year: string; variants: string[]; anchor: string; personLabel: string; distinctive: string[]; specificTerms: string[] };

const MONTH_NAMES = [
  { it: 'gennaio', en: 'january', fr: 'janvier' },
  { it: 'febbraio', en: 'february', fr: 'février' },
  { it: 'marzo', en: 'march', fr: 'mars' },
  { it: 'aprile', en: 'april', fr: 'avril' },
  { it: 'maggio', en: 'may', fr: 'mai' },
  { it: 'giugno', en: 'june', fr: 'juin' },
  { it: 'luglio', en: 'july', fr: 'juillet' },
  { it: 'agosto', en: 'august', fr: 'août' },
  { it: 'settembre', en: 'september', fr: 'septembre' },
  { it: 'ottobre', en: 'october', fr: 'octobre' },
  { it: 'novembre', en: 'november', fr: 'novembre' },
  { it: 'dicembre', en: 'december', fr: 'décembre' },
];
const MONTH_ABBREVIATIONS = [
  ['gen', 'jan', 'janv'], ['feb', 'févr', 'fevr'], ['mar'], ['apr', 'avr'], ['mag'], ['giu', 'jun'],
  ['lug', 'juil', 'jul'], ['ago', 'août', 'aout', 'aug'], ['set', 'sett', 'sep', 'sept'], ['ott', 'oct'], ['nov'], ['dic', 'déc', 'dec'],
];

function exactDateSearchVariants(day: number, month: number, year: string, anchor: string, distinctive: string[]): string[] {
  if (!day || !month || !year || !anchor || !MONTH_NAMES[month - 1]) return [];
  const names = MONTH_NAMES[month - 1];
  const topic = distinctive.filter((term) => normalizedForMatch(term) !== normalizedForMatch(anchor)).slice(0, 2);
  const entity = [anchor, ...topic].join(' ');
  const dayText = String(day);
  const monthText = String(month).padStart(2, '0');
  return [...new Set([
    `${dayText} ${names.en} ${year} ${entity}`,
    `${dayText} ${names.en} ${year}`,
    `${dayText} ${names.fr} ${year} ${anchor}`,
    `${dayText} ${names.it} ${year} ${anchor}`,
    `${dayText} ${monthText} ${year} ${anchor}`,
    `${anchor} ${dayText} ${names.en} ${year}`,
  ])];
}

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
  return {
    year,
    variants: [...new Set(variants)],
    anchor: fallbackAnchor,
    personLabel: entity.join(' ') || fallbackEntity.join(' '),
    distinctive,
    specificTerms: [...new Set(capitalizedTerms)].slice(0, 4),
  };
}

// Small, controlled equivalence groups. They augment entities found in the event; they never create an entity.
const ENTITY_ALIASES = [
  ['kyiv', 'kiev'], ['babyn yar', 'babi yar'], ['munich', 'munchen', 'münchen', 'monaco'],
  ['thessaloniki', 'salonika', 'salonique', 'salonicco'],
  ['bulgaria', 'bulgarian', 'bulgarie', 'bulgaro'],
];
const EVENT_ALIASES = [
  ['armistizio', 'armistice', 'surrender', 'arrende', 'capitulation'], ['massacro', 'massacre'], ['accordo', 'agreement'],
  ['battaglia', 'battle'], ['offensiva', 'offensive'], ['resa', 'surrender'],
];
const LOCATION_WORDS = /\b(?:a|ad|di|del|della|in|at|of|from|near|presso)\s+([\p{Lu}][\p{L}]+(?:\s+[\p{Lu}][\p{L}]+)?)/gu;

export function buildDailyTraceEventSignature(dateIso: string, rawEvent: string): DailyTraceEventSignature {
  const parts = eventSearchParts(rawEvent);
  const normalized = normalizedForMatch(rawEvent);
  const aliases = [...ENTITY_ALIASES, ...EVENT_ALIASES]
    .filter((group) => group.some((name) => normalized.includes(normalizedForMatch(name))))
    .flatMap((group) => group);
  const locations = [...rawEvent.matchAll(LOCATION_WORDS)].map((match) => match[1]);
  for (const group of ENTITY_ALIASES) {
    if (group.some((name) => normalized.includes(normalizedForMatch(name)))) locations.push(...group);
  }
  const eventTerms = parts.distinctive.filter((term) => !locations.some((location) => normalizedForMatch(location) === normalizedForMatch(term)));
  return {
    date: dateIso,
    year: parts.year || undefined,
    people: parts.personLabel.split(/\s+/u).length >= 2 && !locations.some((location) => normalizedForMatch(location) === normalizedForMatch(parts.personLabel)) ? [parts.personLabel] : [],
    organizations: [],
    locations: [...new Set(locations)],
    eventTerms,
    alternateNames: [...new Set(aliases)],
  };
}

function multilingualEventQueries(rawEvent: string, signature: DailyTraceEventSignature): string[] {
  const normalized = normalizedForMatch(rawEvent);
  const eventGroup = EVENT_ALIASES.find((group) => group.some((name) => normalized.includes(normalizedForMatch(name))));
  const placeAliases = ENTITY_ALIASES
    .filter((group) => group.some((name) => normalized.includes(normalizedForMatch(name))))
    .map((group) => group.find((name) => !normalized.includes(normalizedForMatch(name))) ?? group[0])
    .sort((a, b) => b.length - a.length);
  return eventGroup ? placeAliases.slice(0, 2).flatMap((place) => [
    `${place} ${eventGroup[1]} ${signature.year ?? ''}`.trim(),
    `${signature.year ?? ''} ${eventGroup[1]} ${place}`.trim(),
  ]) : [];
}

function authorSearchIntents(authorInput: string): SearchIntent[] {
  const fullName = normalizeSearchPhrase(authorInput);
  const words = fullName.split(' ').filter(Boolean);
  const surname = words.at(-1) ?? '';
  if (!fullName) return [];
  return [
    { phrase: fullName, reason: 'Collegato alla figura del giorno', weight: 82, kind: 'author', field: 'dc.creator', operator: 'all', scope: 'precise' },
    { phrase: fullName, reason: 'Collegato alla figura del giorno', weight: 78, kind: 'author', operator: 'all', scope: 'broad' },
    ...(surname && surname !== fullName ? [
      { phrase: surname, reason: 'Collegato alla figura del giorno', weight: 72, kind: 'author' as const, field: 'dc.creator' as const, operator: 'all' as const, scope: 'precise' as const },
      { phrase: surname, reason: 'Collegato alla figura del giorno', weight: 68, kind: 'author' as const, operator: 'all' as const, scope: 'broad' as const },
    ] : []),
  ];
}

export function buildDailyTraceSearchIntents(context: DailyTraceSearchContext): SearchIntent[] {
  const calendar = parseIsoDate(context.dateIso);
  const events = context.events.slice(0, MAX_DAILY_EVENTS);
  const eventIntents = events.flatMap((event, eventIndex) => {
    const parts = eventSearchParts(event);
    const variants = parts.variants.filter((phrase) => phrase.length >= 3);
    if (variants.length === 0) return [];
    const signature = buildDailyTraceEventSignature(context.dateIso, event);
    const multilingual = multilingualEventQueries(event, signature);
    const exactDateVariants = [...new Set([
      ...multilingual.map((query) => `${calendar.day} ${MONTH_NAMES[calendar.month - 1]?.en ?? ''} ${query}`),
      ...exactDateSearchVariants(calendar.day, calendar.month, parts.year, parts.anchor, parts.distinctive),
    ])].slice(0, 6);
    return [{
      phrase: variants[0],
      variants: [...new Set([...multilingual, ...variants])],
      exactDateVariants,
      reason: 'Collegato a un avvenimento della giornata',
      weight: 120 - eventIndex,
      kind: 'event' as const,
      operator: 'all' as const,
      scope: 'precise' as const,
      eventIndex,
      anchor: parts.anchor,
      personLabel: parts.personLabel,
      year: parts.year,
      calendarDay: calendar.day,
      calendarMonth: calendar.month,
      calendarYear: calendar.year,
      distinctive: parts.distinctive,
      specificTerms: parts.specificTerms,
      signature,
    }];
  });
  const authors = authorSearchIntents(context.author).map((intent) => ({
    ...intent,
    calendarDay: calendar.day,
    calendarMonth: calendar.month,
    calendarYear: calendar.year,
  }));
  const themeTerms = normalizeSearchPhrase(context.theme).match(/[\p{L}\p{M}]+/gu)
    ?.filter((term) => term.length >= 4 && !TRACE_STOP_WORDS.has(term.toLocaleLowerCase('it')))
    .slice(0, 2) ?? [];
  const theme = themeTerms.join(' ');
  return [
    ...eventIntents,
    ...authors,
    ...(theme ? [{
      phrase: theme,
      reason: 'Collegato al tema complessivo della giornata',
      weight: 55,
      kind: 'theme' as const,
      operator: 'all' as const,
      scope: 'precise' as const,
      calendarDay: calendar.day,
      calendarMonth: calendar.month,
      calendarYear: calendar.year,
    }] : []),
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

type CandidateEvidence = {
  title: string;
  dateText?: string;
  historicalDateText?: string;
  description?: string;
  creator?: string;
  subject?: string;
  categories?: string[];
  type?: string;
  modernCapture?: boolean;
};

type CandidateAssessment = {
  level: DailyTraceMatchLevel;
  documentary: boolean;
  personKey: string;
  reason: string;
  score: number;
  tier: DailyTraceEditorialTier;
  signals: DailyTraceMatchSignals;
  breakdown: DailyTraceScoreBreakdown;
  selectionReason: string;
  documentType: string;
};

const EVENT_TERM_ALIASES: Record<string, string[]> = {
  geroglifici: ['hieroglyph', 'hieroglyphs', 'hiéroglyphe', 'hiéroglyphes', 'hieroglyphique', 'hieroglyphic', 'hieroglyphics'],
  egizi: ['egypt', 'égypte', 'egyptian', 'egyptians', 'égyptien', 'égyptienne', 'égyptiens'],
  stele: ['stela', 'stone'],
};

function escapedRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function parsedCalendarDates(value: string): Array<{ day: number; month: number; year: number }> {
  const normalized = normalizedForMatch(value);
  if (!normalized) return [];
  const dates: Array<{ day: number; month: number; year: number }> = [];
  const add = (dayValue: string, monthValue: string, yearValue: string) => {
    const day = Number(dayValue);
    const month = Number(monthValue);
    const year = Number(yearValue);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 1000 && year <= 2099
      && parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day) {
      dates.push({ day, month, year });
    }
  };

  for (const match of normalized.matchAll(/\b(\d{4})\s+(\d{1,2})\s+(\d{1,2})\b/gu)) add(match[3], match[2], match[1]);
  for (const match of normalized.matchAll(/\b(\d{1,2})\s+(\d{1,2})\s+(\d{4})\b/gu)) add(match[1], match[2], match[3]);

  for (let monthIndex = 0; monthIndex < MONTH_NAMES.length; monthIndex += 1) {
    const month = monthIndex + 1;
    const names = [...Object.values(MONTH_NAMES[monthIndex]), ...MONTH_ABBREVIATIONS[monthIndex]].map(normalizedForMatch);
    for (const name of names) {
      const escapedName = escapedRegex(name);
      const dayFirst = new RegExp(`\\b(\\d{1,2})\\s+${escapedName}\\s+(\\d{4})\\b`, 'gu');
      const monthFirst = new RegExp(`\\b${escapedName}\\s+(\\d{1,2})\\s+(\\d{4})\\b`, 'gu');
      for (const match of normalized.matchAll(dayFirst)) add(match[1], String(month), match[2]);
      for (const match of normalized.matchAll(monthFirst)) add(match[1], String(month), match[2]);
    }
  }
  return dates;
}

function containsYear(value: string, year: string): boolean {
  return Boolean(year && new RegExp(`\\b${escapedRegex(year)}\\b`, 'u').test(normalizedForMatch(value)));
}

function formatItalianDate(day: number, month: number, year: number | string): string {
  return `${day} ${MONTH_NAMES[month - 1]?.it ?? month} ${year}`;
}

function matchesExactEventDate(value: string, intent: SearchIntent): boolean {
  if (!intent.calendarDay || !intent.calendarMonth || !intent.year) return false;
  return parsedCalendarDates(value).some((date) => date.day === intent.calendarDay
    && date.month === intent.calendarMonth
    && date.year === Number(intent.year));
}

function matchingTerms(searchable: string, terms: string[]): number {
  const normalized = normalizedForMatch(searchable);
  return terms.filter((term) => {
    const normalizedTerm = normalizedForMatch(term);
    const aliases = EVENT_TERM_ALIASES[normalizedTerm] ?? [];
    return [normalizedTerm, ...aliases.map(normalizedForMatch)].some((candidate) =>
      candidate.length >= 3 && new RegExp(`\\b${escapedRegex(candidate)}\\b`, 'u').test(normalized));
  }).length;
}

const DOCUMENTARY_PATTERN = /\b(?:letters?|lettres?|manuscripts?|manoscrit\w*|rapports?|reports?|treat(?:y|ies)|trattat\w*|telegrams?|manifestos?|newspapers?|journals?|giornal\w*|periodicals?|archiv\w*|documents?|facsimiles?|editions?|edizion\w*|first page|prima pagina|maps?|mappe?|cartes?|spartit\w*|scores?|posters?|affiches?|locandine?|articles?|articol\w*|book page|pagina di libro|original print|incunabol\w*|fascicol\w*|actes?|decrees?|decreti?|proclamations?|proclami?|contracts?|contratti?|bulletins?|signatures?|autographs?|autographes?|autografi?|firma|firme|signed)\b/iu;
const PUBLICATION_PATTERN = /\b(?:dictionnaires?|dictionary|dictionaries|dizionario|dizionari|grammaires?|grammar|grammars)\b/iu;
const BIOGRAPHICAL_PATTERN = /portrait|ritratto|buste|bust|busto|statue|statua|sculpture|scultura|tomb|tomba|house|maison|casa|bed|lit de|personal object|oggetto personale|museum photograph|photo de musée|foto di museo/iu;
const MAP_PATTERN = /\b(?:map|maps|mappa|mappe|carte(?! postale)|plan|atlas|atlante|cartina|carta geografica)\b/iu;
const GENERIC_MAP_PATTERN = /\b(?:atlas|atlante|administrative|political|physical|geographical|general|country|region|politique|physique|amministrativ|politica|fisica|generale|confini)\b/iu;
const MODERN_IMAGE_PATTERN = /\b(?:modern|today|tourist|touristic|contemporary view|panorama|odierno|turistic|attuale)\b/iu;

function editorialDocumentType(type: string, title: string, description = '', eventSpecificMap = false): string {
  const value = `${type} ${title} ${description}`;
  if (MAP_PATTERN.test(value)) return eventSpecificMap ? 'Mappa dell’evento' : 'Carta geografica';
  if (/\b(?:bust|busto|statue|statua|sculpture|scultura)\b/iu.test(`${type} ${title}`)) return 'Oggetto';
  if (/\b(?:newspaper|journal|giornale|quotidien|periodical|periodico)\b/iu.test(value)) return 'Pagina di giornale';
  if (/\b(?:ticket|draft|treaty|agreement|accordo|telegram|proclamation|document|documento|act|atto|pass|passaporto)\b/iu.test(`${type} ${title}`)) return 'Documento';
  if (/\b(?:photographs?|photographies|fotografi[ae]|photographic|photos?|foto)\b/iu.test(value)) return 'Fotografia';
  if (/\b(?:portrait|ritratto)\b/iu.test(value)) return 'Ritratto';
  if (/\b(?:poster|manifesto|affiche|locandina)\b/iu.test(value)) return 'Manifesto';
  if (/\b(?:engraving|incisione|gravure|etching)\b/iu.test(value)) return 'Incisione';
  if (/\b(?:drawing|disegno|dessin|sketch)\b/iu.test(value)) return 'Disegno';
  if (/\b(?:manuscript|manoscritto|manuscrit|letter|lettre|lettera)\b/iu.test(value)) return 'Manoscritto';
  if (/\b(?:book|libro|livre|page|pagina)\b/iu.test(value)) return 'Pagina di libro';
  if (/\b(?:object|objet|oggetto|artefact|artifact|manufatto)\b/iu.test(value)) return 'Oggetto';
  if (DOCUMENTARY_PATTERN.test(value)) return 'Documento';
  return 'Altro';
}

function assessCandidate(intent: SearchIntent, context: DailyTraceSearchContext, evidence: CandidateEvidence): CandidateAssessment | null {
  const descriptiveText = [evidence.title, evidence.description, evidence.creator, evidence.subject, ...(evidence.categories ?? [])]
    .filter(Boolean).join(' ');
  const historicalText = [descriptiveText, evidence.dateText, evidence.historicalDateText].filter(Boolean).join(' ');
  const documentary = (DOCUMENTARY_PATTERN.test(`${evidence.type ?? ''} ${descriptiveText}`)
    || PUBLICATION_PATTERN.test(`${evidence.type ?? ''} ${descriptiveText}`))
    && !BIOGRAPHICAL_PATTERN.test(`${evidence.type ?? ''} ${evidence.title}`);
  const personText = intent.kind === 'author' ? context.author : intent.personLabel ?? intent.anchor ?? '';
  const normalizedDescription = normalizedForMatch(descriptiveText);
  const anchorMatch = Boolean(intent.anchor && new RegExp(`\\b${escapedRegex(normalizedForMatch(intent.anchor))}\\b`, 'u').test(normalizedDescription));
  const nameMatch = intent.kind === 'author'
    && intent.phrase.split(/\s+/u).filter((term) => term.length >= 3)
      .some((term) => new RegExp(`\\b${escapedRegex(normalizedForMatch(term))}\\b`, 'u').test(normalizedDescription));
  const distinctiveMatches = matchingTerms(descriptiveText, intent.distinctive ?? []);
  const specificMatches = matchingTerms(descriptiveText, intent.specificTerms ?? []);
  const signature = intent.signature;
  const eventTerms = [...(signature?.eventTerms ?? []), ...(signature?.alternateNames ?? []).filter((name) => EVENT_ALIASES.some((group) => group.includes(name)))];
  const eventTermMatch = matchingTerms(descriptiveText, eventTerms) > 0;
  const locationMatch = matchingTerms(descriptiveText, signature?.locations ?? []) > 0;
  const personMatch = matchingTerms(descriptiveText, signature?.people ?? []) > 0 || (intent.kind === 'author' && nameMatch);
  const map = MAP_PATTERN.test(`${evidence.type ?? ''} ${evidence.title}`);
  const eventSpecificMap = map && eventTermMatch && (Boolean(intent.year && containsYear(historicalText, intent.year)) || locationMatch || specificMatches >= 2);
  const genericMap = map && (!eventSpecificMap || GENERIC_MAP_PATTERN.test(evidence.title) && !eventTermMatch);
  const metadataYears = historicalYearsFromText(evidence.dateText ?? '');
  const sameYearInEvidence = Boolean(intent.year && containsYear(historicalText, intent.year)
    && (!metadataYears.length || metadataYears.includes(intent.year)));
  const eventMatch = intent.kind === 'event' && !genericMap
    && (!PUBLICATION_PATTERN.test(`${evidence.type ?? ''} ${evidence.title}`) || sameYearInEvidence)
    && (eventTermMatch && (locationMatch || personMatch) && (sameYearInEvidence || matchingTerms(evidence.title, eventTerms) >= 2)
      || (specificMatches >= 2 && !locationMatch && sameYearInEvidence)
      || (specificMatches >= 1 && anchorMatch && distinctiveMatches >= 1 && !locationMatch && sameYearInEvidence));
  const exactDate = intent.kind === 'event'
    && !evidence.modernCapture
    && matchesExactEventDate(historicalText, intent)
    && (eventMatch || (anchorMatch && documentary));
  const yearMatch = intent.kind === 'event'
    && Boolean(intent.year && containsYear(historicalText, intent.year))
    && (eventMatch || (anchorMatch && documentary));
  const locationOnlyMatch = intent.kind === 'event' && locationMatch && !eventMatch && !personMatch && !exactDate;
  if (genericMap) {
    if (context.diagnostics) context.diagnostics.excludedGenericMaps += 1;
    return null;
  }
  if (locationOnlyMatch) {
    if (context.diagnostics) context.diagnostics.excludedLocationOnly += 1;
    return null;
  }
  let level: DailyTraceMatchLevel;

  if (exactDate) level = 'exact-date';
  else if (eventMatch) level = 'event';
  else if (yearMatch) level = 'year';
  else if (personMatch || (anchorMatch && !locationMatch)) level = 'person';
  else if (intent.kind === 'theme' && matchingTerms(descriptiveText, intent.phrase.split(/\s+/u)) > 0) level = 'theme';
  else return null;

  const { calendarDay, calendarMonth } = intent;
  const reason = level === 'exact-date' && calendarDay && calendarMonth && intent.year
    ? `${documentary ? 'Documento' : 'Materiale'} collegato direttamente al ${formatItalianDate(calendarDay, calendarMonth, intent.year)}`
    : level === 'event'
      ? 'Collegato all’avvenimento del giorno'
      : level === 'year'
        ? `Datato nel ${intent.year}, anno dell’avvenimento`
        : level === 'person'
          ? `Collegato alla figura di ${personText || 'una persona dell’avvenimento'}`
          : 'Collegato al tema della giornata';
  const documentType = editorialDocumentType(evidence.type ?? '', evidence.title, [evidence.description, ...(evidence.categories ?? [])].join(' '), eventSpecificMap);
  const tier: DailyTraceEditorialTier = exactDate && !map ? 'A'
    : eventMatch && !map && (!evidence.modernCapture || documentType === 'Documento' || documentType === 'Pagina di giornale') ? 'B'
      : eventSpecificMap ? 'C' : level === 'year' && documentary && !evidence.modernCapture ? 'B'
        : level === 'person' && !MODERN_IMAGE_PATTERN.test(descriptiveText) ? 'B' : 'D';
  const breakdown: DailyTraceScoreBreakdown = {
    tierBase: tier === 'A' ? 5000 : tier === 'B' ? 4000 : tier === 'C' ? 3000 : 1000,
    exactDate: exactDate ? 400 : 0,
    event: eventMatch ? 350 : 0,
    year: yearMatch ? 120 : 0,
    person: personMatch ? 100 : 0,
    location: locationMatch ? 20 : 0,
    documentType: documentType === 'Altro' ? 0 : map ? 25 : documentary ? 100 : 50,
    penalties: (MODERN_IMAGE_PATTERN.test(descriptiveText) || evidence.modernCapture ? -200 : 0) + (documentType === 'Altro' ? -80 : 0),
    intent: intent.weight,
    provider: 0,
  };
  const score = Object.values(breakdown).reduce((sum, value) => sum + value, 0);
  const selectionReason = evidence.modernCapture && eventMatch ? 'Riproduzione moderna di reperto dell’evento'
    : exactDate && eventMatch ? 'Data esatta + evento'
    : eventSpecificMap ? 'Mappa specifica dell’evento'
      : eventMatch && yearMatch ? 'Evento + anno'
        : eventMatch ? 'Documento collegato all’evento'
          : personMatch && yearMatch ? 'Persona protagonista + anno'
            : level === 'person' ? 'Persona protagonista' : 'Tema specifico';
  return {
    level,
    documentary,
    personKey: normalizedForMatch(personText || intent.anchor || intent.phrase),
    reason,
    score,
    tier,
    signals: { exactDayMatch: exactDate, exactYearMatch: yearMatch, eventPhraseMatch: eventMatch, personMatch, locationOnlyMatch, themeOnlyMatch: level === 'theme' },
    breakdown,
    selectionReason,
    documentType,
  };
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
  if (/portrait|ritratto|buste|\bbust\b|busto/u.test(value)) return /buste|\bbust\b|busto/u.test(value) ? 'Busto o scultura' : 'Ritratto';
  if (/statue|statua|sculpture|scultura/u.test(value)) return 'Statua o scultura';
  if (/tomb|tomba|sépulture/u.test(value)) return 'Luogo di sepoltura';
  if (/house|maison|casa natale/u.test(value)) return 'Luogo storico';
  if (PUBLICATION_PATTERN.test(value)) return 'Libro storico';
  if (/journal|giornale|périodique|periodical|quotidien|rivista/u.test(value)) return 'Pagina di giornale';
  if (/map|carte|mappa|plan/u.test(value)) return 'Mappa storica';
  if (/\bsignature\b|\bfirma\b|\bsigned\b/u.test(value)) return 'Firma autografa';
  if (/manuscript|manuscrit|manoscrit|letter|lettre|lettera/u.test(value)) return /autograph|autographe|autografo/u.test(value) ? 'Manoscritto autografo' : 'Manoscritto o lettera';
  if (/music|partition|spartito|score/u.test(value)) return 'Spartito storico';
  if (/poster|affiche|locandina/u.test(value)) return 'Locandina storica';
  if (/autograph|autographe|autografo/u.test(value)) return 'Documento autografo';
  if (/\b(?:report|rapport|rapporto|treaty|trattato|document|documento|archive|archivio|facsimile|edition|edizione|article|articolo)\b/u.test(value)) return 'Documento d’archivio';
  if (/itinerary|itinéraire|itineraire|itinerario/u.test(value)) return 'Itinerario storico';
  if (/photograph|fotograf|photo/u.test(value)) return 'Fotografia d’archivio';
  if (/book|livre|libro|page|pagina/u.test(value)) return 'Pagina di libro';
  if (/painting|peinture|dipinto|tableau/u.test(value)) return 'Opera d’arte';
  if (/object|objet|oggetto/u.test(value)) return 'Oggetto storico';
  if (/museum|musée|museo/u.test(value)) return 'Materiale museale';
  return 'Materiale storico';
}

function scoredCandidate(candidate: DailyTraceCandidate, assessment: CandidateAssessment, providerBonus = 0, eventIndex?: number): ScoredCandidate {
  return {
    candidate: {
      ...candidate,
      type: assessment.documentType,
      sourcePageUrl: candidate.linkUrl,
      thumbnailUrl: candidate.thumbnailUrl || candidate.imageUrl,
      previewable: true,
      selectionReason: assessment.selectionReason,
      editorialTier: assessment.tier,
      score: assessment.score + providerBonus,
      scoreBreakdown: { ...assessment.breakdown, provider: providerBonus },
      matchSignals: assessment.signals,
    },
    score: assessment.score + providerBonus,
    matchLevel: assessment.level,
    personKey: assessment.personKey,
    documentary: assessment.documentary,
    eventIndex,
  };
}

function readableHistoricalDate(value: string): string {
  if (!value || /\b(?:qs|timestamp|upload(?:ed)?|copyright)\b|©/iu.test(value)) return '';
  const fullDate = parsedCalendarDates(value)[0];
  if (fullDate) return formatItalianDate(fullDate.day, fullDate.month, fullDate.year);
  return historicalYearFromText(value);
}

function historicalYearFromText(value: string): string {
  return value.match(/\b(?:1[0-9]\d{2}|20\d{2})\b/u)?.[0] ?? '';
}

function historicalYearsFromText(value: string): string[] {
  return [...new Set([...value.matchAll(/\b(?:1[0-9]\d{2}|20\d{2})\b/gu)].map((match) => match[0]))];
}

function commonsHistoricalDate(
  title: string,
  description: string,
  categories: string[],
  originalDate: string,
  intent: SearchIntent,
): { label: string; evidence: string } {
  const expectedYear = intent.kind === 'event' ? intent.year ?? '' : '';
  const calendarYear = intent.calendarYear ?? new Date().getFullYear();
  const recentYearThreshold = calendarYear - 10;
  const descriptiveParts = [title, description, ...categories]
    .filter((value) => value && !/\b(?:qs|timestamp|upload(?:ed)?|copyright)\b|©/iu.test(value));
  const descriptive = descriptiveParts.join(' ');
  const isBiographical = BIOGRAPHICAL_PATTERN.test(`${title} ${description} ${categories.join(' ')}`);
  const isDocumentary = DOCUMENTARY_PATTERN.test(`${title} ${description} ${categories.join(' ')}`);
  const descriptiveDates = parsedCalendarDates(descriptive)
    .filter((date) => date.year <= calendarYear
      && (String(date.year) === expectedYear || (date.year < recentYearThreshold && (!isBiographical || isDocumentary))));
  const preferredDate = descriptiveDates.find((date) => date.year === Number(expectedYear)) ?? descriptiveDates[0];
  if (preferredDate) {
    const label = formatItalianDate(preferredDate.day, preferredDate.month, preferredDate.year);
    return { label, evidence: label };
  }

  const describedYears = historicalYearsFromText(descriptive);
  const describedYear = (expectedYear && describedYears.includes(expectedYear) ? expectedYear : '')
    || describedYears.find((year) => Number(year) < recentYearThreshold && Number(year) <= calendarYear)
    || '';
  if (describedYear) return { label: describedYear, evidence: describedYear };

  // DateTimeOriginal can describe a scanned work, while Commons' upload timestamp
  // and modern portrait capture dates do not establish historical relevance.
  if (!originalDate || /\b(?:qs|timestamp|upload(?:ed)?|copyright)\b|©/iu.test(originalDate)) return { label: '', evidence: '' };
  const originalReadable = readableHistoricalDate(originalDate);
  if (!originalReadable) return { label: '', evidence: '' };
  const originalYear = historicalYearFromText(originalReadable);
  if (expectedYear && originalYear === expectedYear) return { label: originalReadable, evidence: originalReadable };
  if (Number(originalYear) >= recentYearThreshold && (!isBiographical || !isDocumentary)) return { label: '', evidence: '' };
  if (Number(originalYear) > calendarYear || Number(originalYear) < 1000 || Number(originalYear) > 2099) return { label: '', evidence: '' };
  return { label: originalReadable, evidence: originalReadable };
}

function mapGallicaRecord(record: GallicaRecord, intent: SearchIntent, context: DailyTraceSearchContext): ScoredCandidate | null {
  const documentUrl = gallicaDocumentUrl(record.identifier);
  const assessment = assessCandidate(intent, context, {
    title: record.title,
    dateText: record.date,
    description: record.description,
    creator: record.creator,
    subject: record.subject,
    type: record.type,
  });
  if (!documentUrl || !record.title || !isRightsCompatible(record.rights, 'gallica') || !assessment) return null;
  const dateLabel = readableHistoricalDate(record.date);

  const candidate: DailyTraceCandidate = {
    id: `gallica:${documentUrl}`,
    enabled: true,
    title: record.title,
    type: inferTraceType(record.type, record.title),
    dateLabel,
    source: record.source || 'Gallica · Bibliothèque nationale de France',
    description: record.description,
    imageUrl: gallicaImageUrl(documentUrl),
    linkUrl: documentUrl,
    linkLabel: 'Apri il documento',
    credit: record.source ? `${record.source} · Gallica` : 'Gallica · BnF',
    provider: 'gallica',
    rights: record.rights || 'Condizioni d’uso Gallica da verificare',
    relevanceReason: assessment.reason,
    provenance: documentUrl,
  };
  return scoredCandidate(candidate, assessment, (record.rights ? 8 : 0) + 8, intent.eventIndex);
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
  const provider: DailyTraceProvider = url.hostname === 'commons.wikimedia.org' ? 'commons' : url.hostname === 'api.europeana.eu' ? 'europeana' : 'gallica';
  budget.requestsByProvider[provider] += 1;
  budget.queries.push(`${provider}: ${url.searchParams.get('query') ?? url.searchParams.get('gsrsearch') ?? url.searchParams.get('ark') ?? ''}`.slice(0, 500));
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
      : intent.scope === 'date-exact'
        ? ['dc.title', 'dc.subject', 'dc.description', 'dc.creator']
      : ['dc.title', 'dc.subject', 'dc.description', ...(intent.kind === 'author' ? ['dc.creator'] : [])];
  return queryPhrases.flatMap((queryPhrase) => fields.map((field) =>
    `(${field} ${intent.operator ?? 'all'} "${queryPhrase}")`)).join(' or ');
}

async function searchGallicaQuery(context: DailyTraceSearchContext, intent: SearchIntent, budget: SearchBudget): Promise<GallicaSearchResult> {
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
      .map((record) => mapGallicaRecord(record, intent, context))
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
    if (!sameDay || dateMatch[1] !== intent.year) return;
    const issueArk = ark.startsWith('ark:/') ? ark : `ark:/12148/${ark}`;
    const documentUrl = `https://gallica.bnf.fr/${issueArk}`;
    const dateLabel = `${dateMatch[3]}/${dateMatch[2]}/${dateMatch[1]}`;
    const candidate: DailyTraceCandidate = {
      id: `gallica:issue:${issueArk}`,
      enabled: true,
      title: `Fascicolo del ${dateLabel}`,
      type: 'Pagina di giornale',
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
      sourcePageUrl: documentUrl,
      thumbnailUrl: gallicaImageUrl(documentUrl),
      previewable: true,
      editorialTier: 'D',
      selectionReason: 'Fascicolo del giorno, contenuto da verificare',
      score: 1120 + intent.weight,
      scoreBreakdown: { tierBase: 1000, exactDate: 0, event: 0, year: 120, person: 0, location: 0, documentType: 0, penalties: 0, intent: intent.weight, provider: 0 },
      matchSignals: { exactDayMatch: false, exactYearMatch: true, eventPhraseMatch: false, personMatch: false, locationOnlyMatch: false, themeOnlyMatch: false },
    };
    const personKey = normalizedForMatch(intent.personLabel ?? intent.anchor ?? intent.phrase);
    candidate.relevanceReason = 'Fascicolo pubblicato nello stesso giorno; contenuto non verificato';
    candidates.push({
      candidate,
      score: candidate.score ?? 0,
      matchLevel: 'year',
      personKey,
      documentary: true,
      eventIndex: intent.eventIndex,
    });
  });
  return candidates;
}

async function searchGallicaSingle(
  context: DailyTraceSearchContext,
  intent: SearchIntent,
  budget: SearchBudget,
  providers: Record<DailyTraceProvider, DailyTraceProviderStatus>,
): Promise<GallicaSearchResult> {
  const result = await searchGallicaQuery(context, intent, budget);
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
      if (!(error instanceof SearchBudgetExceededError)) {
        recordProviderOutcome(providers, 'gallica', 'failure');
        console.warn('Daily Trace: Gallica issue lookup failed.');
      }
    }
  }
  return { candidates: [...result.candidates, ...issueResults.flat()], issueParentArks: result.issueParentArks };
}

function europeanaMedia(item: Record<string, unknown>): { imageUrl: string; thumbnailUrl: string } {
  const shownBy = item.edmIsShownBy;
  const shownByValue = shownBy && typeof shownBy === 'object' && !Array.isArray(shownBy)
    ? (shownBy as Record<string, unknown>).id
    : shownBy;
  const validImage = (values: unknown[]) => values.map((value) => safeHttpsUrl(value))
    .find((value) => isPreviewableTraceImage(value, 'europeana')) ?? '';
  const thumbnailUrl = validImage(asStringArray(item.edmPreview));
  const imageUrl = validImage([...asStringArray(shownByValue), ...asStringArray(item.edmHasView)]) || thumbnailUrl;
  return { imageUrl, thumbnailUrl: thumbnailUrl || imageUrl };
}

function europeanaLink(item: Record<string, unknown>, id: string): string {
  return safeHttpsUrl(
    ...asStringArray(item.edmIsShownAt),
    ...asStringArray(item.edmLandingPage),
  ) || (id ? `https://www.europeana.eu/item${id}` : '');
}

function mapEuropeanaItem(item: Record<string, unknown>, intent: SearchIntent, context: DailyTraceSearchContext): ScoredCandidate | null {
  const id = normalize(item.id, 400);
  const title = firstString(item.title, item.dcTitle, item.dcTitleLangAware);
  const { imageUrl, thumbnailUrl } = europeanaMedia(item);
  const linkUrl = europeanaLink(item, id);
  const rights = firstString(item.rights, item.edmRights);
  const description = firstString(item.dcDescription, item.edmDescription, item.dcSubject);
  const rawDate = firstString(item.year, item.dcDate, item.dctermsIssued, item.dctermsCreated);
  const rawType = firstString(item.type, item.dcType, item.proxyDcType);
  const assessment = assessCandidate(intent, context, {
    title,
    dateText: rawDate,
    description,
    creator: firstString(item.dcCreator),
    subject: asStringArray(item.dcSubject).join(' '),
    type: rawType,
  });
  if (!id || !title || !imageUrl || !linkUrl || !isRightsCompatible(rights, 'europeana') || !assessment) return null;
  const source = firstString(item.dataProvider, item.provider, item.dcSource) || 'Europeana Newspapers';
  const candidate: DailyTraceCandidate = {
    id: `europeana:${id}`,
    enabled: true,
    title,
    type: inferTraceType(rawType, title),
    dateLabel: readableHistoricalDate(rawDate),
    source,
    description,
    imageUrl,
    thumbnailUrl,
    linkUrl,
    linkLabel: 'Apri il documento',
    credit: `${source} · Europeana`,
    provider: 'europeana',
    rights,
    relevanceReason: assessment.reason,
    provenance: `https://www.europeana.eu/item${id}`,
  };
  return scoredCandidate(candidate, assessment, 15 + (rights ? 8 : 0), intent.eventIndex);
}

async function searchEuropeana(context: DailyTraceSearchContext, intent: SearchIntent, budget: SearchBudget): Promise<ScoredCandidate[]> {
  const apiKey = process.env.EUROPEANA_API_KEY?.trim();
  if (!apiKey) return [];
  const url = new URL(EUROPEANA_SEARCH_URL);
  url.searchParams.set('wskey', apiKey);
  const queryPhrases = (intent.scope === 'date-exact'
    ? intent.exactDateVariants ?? []
    : intent.queryPhrases?.length ? intent.queryPhrases : intent.variants?.length ? intent.variants : [intent.phrase])
    .slice(0, intent.scope === 'date-exact' ? 6 : 4).map((phrase) => `"${quotePhrase(phrase)}"`);
  url.searchParams.set('query', queryPhrases.join(' OR '));
  url.searchParams.set('profile', 'rich');
  url.searchParams.set('rows', String(MAX_RESULTS_PER_QUERY));
  url.searchParams.set('media', 'true');
  url.searchParams.set('thumbnail', 'true');
  url.searchParams.set('landingpage', 'true');
  url.searchParams.set('reusability', 'open');
  const payload = JSON.parse(await fetchText(url, budget)) as { items?: unknown };
  if (!Array.isArray(payload.items)) return [];
  return payload.items
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
    .map((item) => mapEuropeanaItem(item, intent, context))
    .filter((candidate): candidate is ScoredCandidate => Boolean(candidate));
}

type CommonsPage = {
  pageid?: unknown;
  title?: unknown;
  fullurl?: unknown;
  categories?: unknown;
  imageinfo?: unknown;
};

type CommonsMappedPage = { candidate: ScoredCandidate | null; reason?: 'missing-id' | 'missing-title' | 'missing-image' | 'missing-page' | 'missing-rights' | 'irrelevant' };

function commonsMetadataText(value: unknown, maxLength = 1_000): string {
  if (!value || typeof value !== 'object' || !('value' in value)) return '';
  const html = normalize((value as { value?: unknown }).value, maxLength * 3);
  return html ? load(html).text().replace(/\s+/gu, ' ').trim().slice(0, maxLength) : '';
}

function mapCommonsPage(page: CommonsPage, intent: SearchIntent, context: DailyTraceSearchContext): CommonsMappedPage {
  const pageId = Number(page.pageid);
  if (!Number.isSafeInteger(pageId) || pageId <= 0) return { candidate: null, reason: 'missing-id' };
  const title = normalize(page.title, 240);
  if (!title) return { candidate: null, reason: 'missing-title' };
  const imageInfo = Array.isArray(page.imageinfo) && isRecord(page.imageinfo[0]) ? page.imageinfo[0] : {};
  const thumbnailUrl = safeHttpsUrl(imageInfo.thumburl);
  const originalUrl = safeHttpsUrl(imageInfo.url);
  const imageUrl = isPreviewableTraceImage(originalUrl, 'commons') ? originalUrl
    : isPreviewableTraceImage(thumbnailUrl, 'commons') ? thumbnailUrl : '';
  if (!imageUrl) return { candidate: null, reason: 'missing-image' };
  const pageUrl = safeHttpsUrl(imageInfo.descriptionurl, page.fullurl);
  if (!pageUrl) return { candidate: null, reason: 'missing-page' };
  const metadata = isRecord(imageInfo.extmetadata) ? imageInfo.extmetadata : {};
  const license = commonsMetadataText(metadata.LicenseShortName, 160)
    || commonsMetadataText(metadata.UsageTerms, 240);
  if (!isRightsCompatible(license, 'commons')) return { candidate: null, reason: 'missing-rights' };
  const artist = commonsMetadataText(metadata.Artist, 320);
  const description = commonsMetadataText(metadata.ImageDescription, 900);
  const categories = Array.isArray(page.categories)
    ? page.categories.filter(isRecord).map((category) => normalize(category.title, 200)).filter(Boolean)
    : [];
  const originalDate = commonsMetadataText(metadata.DateTimeOriginal, 160);
  const recentThreshold = (intent.calendarYear ?? new Date().getFullYear()) - 20;
  const modernYearInTitle = historicalYearsFromText(title).some((year) => Number(year) >= recentThreshold && Number(year) !== Number(intent.year));
  const modernCapture = modernYearInTitle && /museum|museo|photo|foto|photograph/iu.test(title)
    || MODERN_IMAGE_PATTERN.test(description) && historicalYearsFromText(originalDate).some((year) => Number(year) >= recentThreshold);
  const historicDate = commonsHistoricalDate(title, description, categories, originalDate, intent);
  const assessment = assessCandidate(intent, context, {
    title,
    description,
    creator: artist,
    categories,
    historicalDateText: historicDate.evidence,
    modernCapture,
  });
  if (!assessment) return { candidate: null, reason: 'irrelevant' };
  const dateLabel = historicDate.label;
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
    thumbnailUrl: isPreviewableTraceImage(thumbnailUrl, 'commons') ? thumbnailUrl : imageUrl,
    linkUrl: pageUrl,
    linkLabel: 'Apri la pagina del file',
    credit: artist ? `${artist} · Wikimedia Commons` : source,
    provider: 'commons',
    rights: license,
    relevanceReason: assessment.reason,
    provenance: pageUrl,
  };
  return { candidate: scoredCandidate(candidate, assessment, 20, intent.eventIndex) };
}

async function searchCommons(intentInput: SearchIntent | SearchIntent[], budget: SearchBudget, context: DailyTraceSearchContext): Promise<ScoredCandidate[]> {
  const intents = Array.isArray(intentInput) ? intentInput : [intentInput];
  const broadEvent = intents.length === 1 && intents[0].scope === 'broad' && intents[0].kind === 'event';
  const queryPhrases = [...new Set(intents.flatMap((intent) => (intent.scope === 'date-exact'
    ? intent.exactDateVariants ?? []
    : intent.variants?.length ? intent.variants : [intent.phrase]).slice(0, broadEvent ? 1 : 3)))]
    .slice(0, MAX_COMMONS_QUERY_PHRASES);
  const url = new URL(COMMONS_API_URL);
  url.searchParams.set('action', 'query');
  url.searchParams.set('generator', 'search');
  url.searchParams.set('gsrsearch', broadEvent ? quotePhrase(queryPhrases[0] ?? '') : queryPhrases.map((phrase) => `"${quotePhrase(phrase)}"`).join(' OR '));
  url.searchParams.set('gsrnamespace', '6');
  url.searchParams.set('gsrlimit', String(MAX_COMMONS_RESULTS_PER_QUERY));
  url.searchParams.set('prop', 'imageinfo|info|categories');
  url.searchParams.set('cllimit', 'max');
  url.searchParams.set('inprop', 'url');
  url.searchParams.set('iiprop', 'url|extmetadata');
  url.searchParams.set('iiurlwidth', '640');
  url.searchParams.set('iiextmetadatafilter', 'LicenseShortName|UsageTerms|Artist|ImageDescription|DateTimeOriginal|Credit');
  url.searchParams.set('format', 'json');
  url.searchParams.set('formatversion', '2');
  const payload = JSON.parse(await fetchText(url, budget)) as { query?: { pages?: unknown } };
  const pages = Array.isArray(payload.query?.pages)
    ? payload.query?.pages
    : payload.query?.pages && typeof payload.query.pages === 'object'
      ? Object.values(payload.query.pages as Record<string, unknown>)
      : [];
  const skipped = new Set<string>();
  const candidates = pages.filter(isRecord).flatMap((page) => intents.map((intent) => {
    const result = mapCommonsPage(page, intent, context);
    if (!result.candidate && result.reason) skipped.add(result.reason);
    return result.candidate;
  }).filter((candidate): candidate is ScoredCandidate => Boolean(candidate)));
  if (process.env.NODE_ENV !== 'production' && skipped.size) {
    console.debug('Daily Trace Commons skipped candidates:', [...skipped].join(', '));
  }
  const unique = deduplicateScoredCandidates(candidates);
  if (context.diagnostics) context.diagnostics.deduplicated += candidates.length - unique.length;
  return unique;
}

function deduplicateScoredCandidates(candidates: ScoredCandidate[]): ScoredCandidate[] {
  const seen = new Set<string>();
  const unique: ScoredCandidate[] = [];
  const biographicalCounts = new Map<string, number>();
  for (const item of [...candidates].sort((a, b) => b.score - a.score)) {
    const imageKey = normalizedForMatch((item.candidate.imageUrl ?? '').split('?')[0]);
    const title = normalizedForMatch(item.candidate.title ?? '')
      .replace(/\b(?:\d{2,4}px|\d{2,4}x\d{2,4}|thumbnail|thumb|small|large)\b/gu, '')
      .replace(/\s+(?:jpg|jpeg|png|tif|tiff|pdf|djvu|webp)$/u, '')
      .replace(/\s+/gu, ' ').trim();
    const date = normalizedForMatch(item.candidate.dateLabel ?? '').match(/\b(?:1[0-9]\d{2}|20\d{2})\b/u)?.[0] ?? '';
    const keys = [imageKey ? `image:${imageKey}` : ''];
    const source = item.candidate.sourcePageUrl ?? item.candidate.linkUrl ?? '';
    if (source) keys.push(`source:${source.replace(/[?#].*$/u, '').replace(/\/f\d+$/u, '')}`);
    if (item.candidate.id) keys.push(`id:${item.candidate.id}`);
    if (title.length >= 12) keys.push(`title:${title}|${date}`);
    if (keys.some((key) => key && seen.has(key))) continue;
    const isBiographicalFallback = item.matchLevel === 'person' && !item.documentary;
    const personCount = biographicalCounts.get(item.personKey) ?? 0;
    if (isBiographicalFallback && item.personKey && personCount >= 2) continue;
    unique.push(item);
    if (isBiographicalFallback && item.personKey) biographicalCounts.set(item.personKey, personCount + 1);
    keys.filter(Boolean).forEach((key) => seen.add(key));
  }
  return unique;
}

function deduplicateCandidates(candidates: ScoredCandidate[]): DailyTraceCandidate[] {
  const unique = deduplicateScoredCandidates(candidates);
  const usable = unique.filter((item) => item.candidate.editorialTier !== 'D');
  const pool = usable.length ? usable : unique;
  const selected: ScoredCandidate[] = [];
  const categoryCounts = new Map<string, number>();
  const eventCounts = new Map<number, number>();
  for (const item of pool) {
    const category = item.candidate.type ?? 'Altro';
    if ((categoryCounts.get(category) ?? 0) >= 2 || (item.eventIndex !== undefined && (eventCounts.get(item.eventIndex) ?? 0) >= 2)) continue;
    selected.push(item);
    categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);
    if (item.eventIndex !== undefined) eventCounts.set(item.eventIndex, (eventCounts.get(item.eventIndex) ?? 0) + 1);
    if (selected.length >= MAX_CANDIDATES) break;
  }
  for (const item of pool) {
    if (selected.length >= MAX_CANDIDATES) break;
    if (!selected.includes(item)) selected.push(item);
  }
  return selected.map(({ candidate, matchLevel }) => ({
    ...candidate,
    relevanceLevel: matchLevel,
    ...(candidate.editorialTier === 'D' ? { selectionReason: `${candidate.selectionReason || 'Contesto debole'} · verifica editoriale necessaria` } : {}),
  }));
}

type SearchStage = 'event-date-exact' | 'event-commons' | 'event-europeana' | 'event-broad-all' | 'event-broad-any' | 'author' | 'theme';

function recordProviderOutcome(
  providers: Record<DailyTraceProvider, DailyTraceProviderStatus>,
  provider: DailyTraceProvider,
  outcome: 'success' | 'failure',
): void {
  const current = providers[provider];
  if (current === 'not-configured') return;

  const hasSuccess = current === 'ok' || current === 'partial' || outcome === 'success';
  const hasFailure = current === 'failed' || current === 'partial' || outcome === 'failure';
  providers[provider] = hasSuccess && hasFailure ? 'partial' : hasSuccess ? 'ok' : 'failed';
}

function buildSearchBudget(): SearchBudget {
  return { deadline: Date.now() + MAX_SEARCH_DURATION_MS, requests: 0, issueLookups: 0, requestsByProvider: { gallica: 0, commons: 0, europeana: 0 }, queries: [] };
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
    recordProviderOutcome(providers, provider, 'success');
    return result;
  } catch (error) {
    if (!(error instanceof SearchBudgetExceededError)) {
      recordProviderOutcome(providers, provider, 'failure');
      console.warn(`Daily Trace provider unavailable (${provider}, ${stage}).`);
    }
    return undefined;
  }
}

async function searchDailyTraceCandidatesInternal(context: DailyTraceSearchContext): Promise<DailyTraceSearchResult> {
  const rejectionCounts = { excludedGenericMaps: 0, excludedLocationOnly: 0, deduplicated: 0 };
  context = { ...context, diagnostics: rejectionCounts };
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
  const strongEventCandidates = () => deduplicateScoredCandidates(eventCandidates)
    .filter(({ candidate }) => candidate.editorialTier === 'A' || candidate.editorialTier === 'B' && (candidate.matchSignals?.eventPhraseMatch || candidate.matchSignals?.exactDayMatch));
  const eventComplete = () => strongEventCandidates().length >= MIN_CONVINCING_EVENT_CANDIDATES
    && new Set(strongEventCandidates().map((item) => item.eventIndex)).size >= Math.min(2, eventIntents.length);

  // Search exact calendar dates before event-only terms; batches preserve priority and stop on convincing matches.
  for (let offset = 0; offset < eventIntents.length && !eventComplete(); offset += EVENT_SEARCH_CONCURRENCY) {
    const batch = eventIntents.slice(offset, offset + EVENT_SEARCH_CONCURRENCY);
    await Promise.all(batch.map(async (intent) => {
      const exactVariants = intent.exactDateVariants?.length ? intent.exactDateVariants : [intent.variants?.[0] ?? intent.phrase];
      const initial = {
        ...intent,
        phrase: exactVariants[0],
        variants: exactVariants,
        queryPhrases: exactVariants,
        scope: intent.exactDateVariants?.length ? 'date-exact' as const : 'precise' as const,
        operator: 'all' as const,
      };
      const gallica = await runProviderSearch('gallica', 'event-date-exact', providers, async () => (await searchGallicaSingle(context, initial, budget, providers)).candidates);
      if (gallica?.some(({ matchLevel }) => matchLevel !== 'person' && matchLevel !== 'theme')) gallicaEventsWithResults.add(intent.eventIndex ?? -1);
      add(gallica, eventCandidates);
    }));
  }

  const missingGallicaEvents = () => eventIntents.filter((intent) => !gallicaEventsWithResults.has(intent.eventIndex ?? -1));

  // Commons tests date-focused variants for the leading unresolved events in one bounded request.
  let commonsFallbackIntents: SearchIntent[] = [];
  if (!eventComplete() && Date.now() < budget.deadline) {
    commonsFallbackIntents = missingGallicaEvents().slice(0, MAX_COMMONS_EVENT_FALLBACKS);
    const exactDateIntents = commonsFallbackIntents.map((intent) => ({
      ...intent,
      scope: intent.exactDateVariants?.length ? 'date-exact' as const : intent.scope,
    }));
    await Promise.all(exactDateIntents.map(async (intent) => {
      const result = await runProviderSearch('commons', 'event-commons', providers, () =>
        searchCommons(intent, budget, context));
      add(result, eventCandidates);
    }));
  }

  // Europeana gets one precise event query; its key is optional and status remains explicit when absent.
  if (!eventComplete() && MAX_EUROPEANA_EVENT_FALLBACKS > 0 && providers.europeana !== 'not-configured' && Date.now() < budget.deadline) {
    const intent = missingGallicaEvents()[0] ?? eventIntents[0];
    if (intent) {
      const result = await runProviderSearch('europeana', 'event-europeana', providers, () =>
        searchEuropeana(context, {
          ...intent,
          scope: intent.exactDateVariants?.length ? 'date-exact' : intent.scope,
          queryPhrases: intent.exactDateVariants?.length ? intent.exactDateVariants : intent.variants,
        }, budget));
      add(result, eventCandidates);
    }
  }

  // After exact-date searches, use the same Commons request budget for event-only terms.
  if (!eventComplete() && MAX_COMMONS_EVENT_FALLBACKS > 1 && commonsFallbackIntents.length > 0 && Date.now() < budget.deadline) {
    const eventOnlyIntents = commonsFallbackIntents.map((intent) => {
      const eventWords = [...(intent.signature?.eventTerms ?? []), ...(intent.signature?.alternateNames ?? []).filter((name) => EVENT_ALIASES.some((group) => group.includes(name)))];
      const variants = [...new Set((intent.variants ?? []).filter((value) => value.split(/\s+/u).length >= 2 && matchingTerms(value, eventWords) > 0))];
      return {
        ...intent,
        phrase: variants[0] || intent.phrase,
        variants,
        exactDateVariants: [],
        scope: 'broad' as const,
        operator: 'all' as const,
      };
    });
    await Promise.all(eventOnlyIntents.map(async (intent) => {
      const result = await runProviderSearch('commons', 'event-commons', providers, () =>
        searchCommons(intent, budget, context));
      add(result, eventCandidates);
    }));
  }

  // Broaden Gallica only for the leading unresolved event, preserving all-before-any ordering.
  if (!eventComplete() && MAX_GALLICA_EVENT_BROAD_ALL_FALLBACKS > 0 && Date.now() < budget.deadline) {
    const intent = missingGallicaEvents()[0] ?? eventIntents[0];
    const eventWords = [...(intent?.signature?.eventTerms ?? []), ...(intent?.signature?.alternateNames ?? []).filter((name) => EVENT_ALIASES.some((group) => group.includes(name)))];
    const phraseVariants = intent?.variants?.slice(1).filter((value) => matchingTerms(value, eventWords) > 0) ?? [];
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
        (await searchGallicaSingle(context, queryIntent, budget, providers)).candidates);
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
        (await searchGallicaSingle(context, queryIntent, budget, providers)).candidates);
      if (result?.length) gallicaEventsWithResults.add(intent.eventIndex ?? -1);
      add(result, eventCandidates);
    }
  }

  if (!eventComplete() && authorCandidateCount() < MIN_CONVINCING_EVENT_CANDIDATES && Date.now() < budget.deadline) {
    for (let index = 0; index < authorIntents.length && authorCandidateCount() < MIN_CONVINCING_EVENT_CANDIDATES; index += 1) {
      const intent = authorIntents[index];
      const isFullNameCreator = index === 0;
      if (isFullNameCreator) {
        const [gallica, commons] = await Promise.all([
          runProviderSearch('gallica', 'author', providers, async () => (await searchGallicaSingle(context, intent, budget, providers)).candidates),
          runProviderSearch('commons', 'author', providers, () => searchCommons({ ...intent, variants: [intent.phrase] }, budget, context)),
        ]);
        add(gallica);
        add(commons);
      } else {
        const result = await runProviderSearch('gallica', 'author', providers, async () => (await searchGallicaSingle(context, intent, budget, providers)).candidates);
        add(result);
      }
    }
  }

  if (themeIntent && authorCandidateCount() < MIN_CONVINCING_EVENT_CANDIDATES && Date.now() < budget.deadline) {
    const result = await runProviderSearch('gallica', 'theme', providers, async () =>
      (await searchGallicaSingle(context, themeIntent, budget, providers)).candidates);
    add(result);
  }

  const selected = deduplicateCandidates(candidates);
  return { candidates: selected, providers, diagnostics: {
    requestsByProvider: budget.requestsByProvider,
    queries: budget.queries,
    found: candidates.length,
    excludedGenericMaps: rejectionCounts.excludedGenericMaps,
    excludedLocationOnly: rejectionCounts.excludedLocationOnly,
    deduplicated: rejectionCounts.deduplicated + candidates.length - deduplicateScoredCandidates(candidates).length,
    elapsedMs: MAX_SEARCH_DURATION_MS - Math.max(0, budget.deadline - Date.now()),
  } };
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
