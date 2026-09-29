import {
  bibliographicAuthorsMatch,
  normalizeBibliographicText,
  type BibliographicWorkCandidate,
} from '@/lib/author-works-bibliography';
import { AUTHOR_WORKS_MAX_WORKS } from '@/lib/author-works';
import type {
  AuthorWorkLocalizationCacheRecord,
  AuthorWorkLocalizationCacheStore,
} from '@/lib/server/author-work-localization-cache';

const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const WIKIDATA_API_URL = new URL(WIKIDATA_API);
const WIKIDATA_API_ORIGIN = WIKIDATA_API_URL.origin;
const WIKIDATA_API_PATH = WIKIDATA_API_URL.pathname;
const WIKIDATA_SPARQL_API = 'https://query.wikidata.org/sparql';
const WIKIDATA_SPARQL_URL = new URL(WIKIDATA_SPARQL_API);
const GOOGLE_BOOKS_API = 'https://www.googleapis.com/books/v1';
const WIKIDATA_ITALIAN_LANGUAGE = 'Q652';
const PROVIDER_RESPONSE_CACHE_TTL_MS = 6 * 60 * 60 * 1_000;
const PROVIDER_RESPONSE_CACHE_MAX_ENTRIES = 300;
const LOCALIZATION_TIMEOUT_MS = 5_000;
const LOCALIZATION_BUDGET_MS = 10_000;
const LOCALIZATION_CONCURRENCY = 3;
const WIKIDATA_REQUEST_INTERVAL_MS = 200;
const MAX_GOOGLE_REQUESTS_PER_RUN = 24;
const MAX_SEARCH_RESULTS_PER_WORK = 8;
const MAX_EDITIONS_PER_WORK = 8;
const MAX_GOOGLE_TITLE_CANDIDATES = 3;

type WikidataValue = string | { id?: string; time?: string; text?: string; language?: string };
type WikidataSnak = { mainsnak?: { datavalue?: { value?: WikidataValue } } };
type WikidataEntity = {
  id?: string;
  labels?: Record<string, { value?: string }>;
  aliases?: Record<string, Array<{ value?: string }>>;
  descriptions?: Record<string, { value?: string }>;
  sitelinks?: Record<string, { title?: string }>;
  claims?: Record<string, WikidataSnak[]>;
};
type WikidataSearchHit = {
  id?: string;
  label?: string;
  description?: string;
  match?: { type?: string; text?: string };
};
type WikidataSparqlBinding = {
  author?: { value?: string };
  matchedAuthorName?: { value?: string };
  matchedItem?: { value?: string };
  matchedTitle?: { value?: string };
  matchedOpenLibraryWorkId?: { value?: string };
};
type GoogleVolume = {
  id?: string;
  volumeInfo?: {
    title?: string;
    authors?: string[];
    language?: string;
    industryIdentifiers?: Array<{ type?: string; identifier?: string }>;
  };
};

export type WorkLocalizationEvidence = {
  originalTitle: string;
  title: string;
  localizedTitle?: string;
  openLibraryWorkId?: string;
  wikidataWorkId?: string;
  wikidataEditionId?: string;
  googleBooksId?: string;
  isbn10?: string;
  isbn13?: string;
  localizationSource: 'cache' | 'live' | 'none';
  status: 'localized' | 'original-fallback';
  reason: string;
};

export type ItalianLocalizationResult = {
  works: BibliographicWorkCandidate[];
  evidence: WorkLocalizationEvidence[];
  requests: {
    openLibrary: number;
    wikidata: number;
    googleBooks: number;
    cacheHits: number;
    responseCacheHits: number;
    liveLocalizationAttempts: number;
    liveLocalizationsPersisted: number;
    originalFallbacks: number;
    cacheReadErrors: number;
    cacheWriteErrors: number;
    durationMs: number;
  };
};

type CacheEntry = { expiresAt: number; value: unknown };
type RequestBudget = { deadlineAt: number };
class LocalizationBudgetExceeded extends Error {}
const responseCache = new Map<string, CacheEntry>();
let wikidataRequestTail: Promise<void> = Promise.resolve();
let nextWikidataRequestAt = 0;

function isWikidataRequest(url: URL) {
  return (url.origin === WIKIDATA_API_ORIGIN && url.pathname === WIKIDATA_API_PATH)
    || (url.origin === WIKIDATA_SPARQL_URL.origin && url.pathname === WIKIDATA_SPARQL_URL.pathname);
}

async function reserveWikidataRequestSlot(deadlineAt: number) {
  const previous = wikidataRequestTail;
  let releaseSlot!: () => void;
  wikidataRequestTail = new Promise<void>((resolve) => { releaseSlot = resolve; });
  try {
    await previous;
    const waitMs = Math.max(0, nextWikidataRequestAt - Date.now());
    if (Date.now() + waitMs >= deadlineAt) throw new LocalizationBudgetExceeded('Author work localization budget exhausted');
    if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
    if (Date.now() >= deadlineAt) throw new LocalizationBudgetExceeded('Author work localization budget exhausted');
    nextWikidataRequestAt = Date.now() + WIKIDATA_REQUEST_INTERVAL_MS;
  } finally {
    releaseSlot();
  }
}

export function clearAuthorWorkProviderResponseCache() {
  responseCache.clear();
}

function claimValues(entity: WikidataEntity, property: string): WikidataValue[] {
  return (entity.claims?.[property] ?? []).flatMap((claim) => {
    const value = claim.mainsnak?.datavalue?.value;
    return value === undefined ? [] : [value];
  });
}

function claimEntityIds(entity: WikidataEntity, property: string) {
  return claimValues(entity, property).flatMap((value) => (
    typeof value === 'object' && value.id ? [value.id] : []
  ));
}

function claimTextValues(entity: WikidataEntity, property: string, language: string) {
  return claimValues(entity, property).flatMap((value) => (
    typeof value === 'object' && value.text && value.language?.toLocaleLowerCase('en') === language
      ? [value.text]
      : []
  ));
}

function claimStringValues(entity: WikidataEntity, property: string) {
  return claimValues(entity, property).filter((value): value is string => typeof value === 'string');
}

function firstYear(value: WikidataValue) {
  if (!value || typeof value !== 'object' || !value.time) return undefined;
  const match = value.time.match(/[+-](\d{4,})-/u);
  return match ? Number.parseInt(match[1], 10) : undefined;
}

function wikidataYear(entity: WikidataEntity) {
  const years = [...claimValues(entity, 'P577'), ...claimValues(entity, 'P571')]
    .map(firstYear)
    .filter((year): year is number => Number.isFinite(year));
  return years.length ? Math.min(...years) : undefined;
}

function exactTitleMatch(expected: string, actual: string) {
  return normalizeBibliographicText(expected) === normalizeBibliographicText(actual);
}

function hasCompatibleLiteraryType(entity: WikidataEntity) {
  if (claimEntityIds(entity, 'P31').length === 0) return false;
  const description = entity.descriptions?.en?.value?.toLocaleLowerCase('en') ?? '';
  return /\b(novel|novella|short stor(?:y|ies)|biography|memoir|autobiography|essay|poem|play|drama|literary tale)\b/u.test(description)
    && !/\b(antholog(?:y|ies)|collection|collected works|film|television|tv series|album|video game|disambiguation|book edition)\b/u.test(description);
}

function entityNames(entity: WikidataEntity, language: string) {
  return [
    entity.labels?.[language]?.value,
    ...((entity.aliases?.[language] ?? []).map((alias) => alias.value)),
  ].filter((value): value is string => Boolean(value?.trim()));
}

function entityHasAuthor(entity: WikidataEntity, authorId: string) {
  return claimEntityIds(entity, 'P50').includes(authorId);
}

function entityHasOriginalTitle(entity: WikidataEntity, originalTitle: string) {
  const titles = [
    entity.labels?.en?.value,
    ...entityNames(entity, 'en'),
    ...claimTextValues(entity, 'P1476', 'en'),
  ].filter((title): title is string => Boolean(title));
  return titles.some((title) => exactTitleMatch(originalTitle, title));
}

function isYearCompatible(work: BibliographicWorkCandidate, entity: WikidataEntity, hasExactOpenLibraryId: boolean) {
  const year = Number.parseInt(work.year ?? '', 10);
  if (!Number.isFinite(year)) return hasExactOpenLibraryId;
  const wikidataYearValue = wikidataYear(entity);
  return wikidataYearValue === undefined
    ? hasExactOpenLibraryId
    : Math.abs(wikidataYearValue - year) <= 2;
}

function isAuthorItem(
  entity: WikidataEntity,
  authorNames: string[],
  verifiedSearchName?: string,
  structuredAuthorId?: string,
) {
  const labels = [...entityNames(entity, 'en'), ...entityNames(entity, 'it')];
  const hasExactCatalogName = labels.some((label) => authorNames.some((authorName) => exactTitleMatch(authorName, label)));
  const hasExactSearchAlias = Boolean(verifiedSearchName)
    && authorNames.some((authorName) => exactTitleMatch(authorName, verifiedSearchName!));
  const hasStructuredAuthorId = Boolean(structuredAuthorId && entity.id === structuredAuthorId);
  return (hasExactCatalogName || hasExactSearchAlias || hasStructuredAuthorId)
    && claimEntityIds(entity, 'P31').includes('Q5');
}

function isVerifiedWorkItem(
  entity: WikidataEntity,
  authorId: string,
  work: BibliographicWorkCandidate,
) {
  const hasExactOpenLibraryId = Boolean(work.openLibraryWorkId)
    && claimStringValues(entity, 'P648').some((id) => id.toLocaleLowerCase('en') === work.openLibraryWorkId?.toLocaleLowerCase('en'));
  return entityHasAuthor(entity, authorId)
    && entityHasOriginalTitle(entity, work.originalTitle ?? work.title)
    && hasCompatibleLiteraryType(entity)
    && isYearCompatible(work, entity, hasExactOpenLibraryId);
}

function normalizedAuthorNames(authorNames: string[], authorEntity: WikidataEntity | undefined, work: BibliographicWorkCandidate) {
  return [...new Set([
    ...authorNames,
    ...entityNames(authorEntity ?? {}, 'en'),
    ...entityNames(authorEntity ?? {}, 'it'),
    ...work.authorNames,
  ])];
}

function googleAuthorsMatch(volume: GoogleVolume, acceptedNames: string[]) {
  return (volume.volumeInfo?.authors ?? []).some((bookAuthor) => (
    acceptedNames.some((name) => bibliographicAuthorsMatch(name, bookAuthor))
  ));
}

function normalizeIsbn(value: string | undefined) {
  return value?.replace(/[^0-9X]/giu, '').toLocaleUpperCase('en');
}

function localizedTitleMatches(candidate: string, volumeTitle: string) {
  return normalizeBibliographicText(candidate) === normalizeBibliographicText(volumeTitle);
}

function italianEditionTitle(entity: WikidataEntity) {
  return [
    ...claimTextValues(entity, 'P1476', 'it'),
    entity.labels?.it?.value,
  ].filter((title): title is string => Boolean(title?.trim()))
    .sort((left, right) => normalizeBibliographicText(left).localeCompare(normalizeBibliographicText(right), 'en')
      || left.localeCompare(right, 'en'))[0]
    ?.trim();
}

function italianEditionIsbn(entity: WikidataEntity) {
  const isbn = [...claimStringValues(entity, 'P212'), ...claimStringValues(entity, 'P957')]
    .map((value) => normalizeIsbn(value))
    .filter((value): value is string => Boolean(value))
    .sort((left, right) => left.localeCompare(right, 'en'))[0];
  return isbn;
}

type TitleCandidate = {
  title: string;
  editionId?: string;
  isbn?: string;
  relation: 'work-item' | 'linked-edition' | 'original-title-alias';
};

function addTitleCandidate(candidates: TitleCandidate[], candidate: TitleCandidate, originalTitle: string) {
  if (!candidate.title.trim() || exactTitleMatch(candidate.title, originalTitle)) return;
  const duplicateIndex = candidates.findIndex((existing) => exactTitleMatch(existing.title, candidate.title));
  if (duplicateIndex >= 0) {
    if (compareTitleCandidates(candidate, candidates[duplicateIndex]) < 0) candidates[duplicateIndex] = candidate;
    return;
  }
  candidates.push(candidate);
}

function compareTitleCandidates(left: TitleCandidate, right: TitleCandidate) {
  const relationRank = { 'linked-edition': 0, 'work-item': 1, 'original-title-alias': 2 };
  return relationRank[left.relation] - relationRank[right.relation]
    || normalizeBibliographicText(left.title).localeCompare(normalizeBibliographicText(right.title), 'en')
    || left.title.localeCompare(right.title, 'en')
    || Number(Boolean(right.isbn)) - Number(Boolean(left.isbn))
    || (left.isbn ?? '').localeCompare(right.isbn ?? '', 'en')
    || (left.editionId ?? '').localeCompare(right.editionId ?? '', 'en');
}

function getItalianEditionCandidates(
  root: WikidataEntity,
  searchCandidates: WikidataEntity[],
  editionEntities: WikidataEntity[],
  originalTitle: string,
): TitleCandidate[] {
  const candidates: TitleCandidate[] = [];
  const rootId = root.id ?? '';
  for (const entity of editionEntities) {
    if (!claimEntityIds(entity, 'P407').includes(WIKIDATA_ITALIAN_LANGUAGE)) continue;
    const title = italianEditionTitle(entity);
    if (!title) continue;
    const parentWorkIds = claimEntityIds(entity, 'P629');
    const directlyLinked = parentWorkIds.includes(rootId);
    const exactOriginalAlias = entityNames(entity, 'en').some((alias) => exactTitleMatch(alias, originalTitle));
    if (parentWorkIds.length > 0 && !directlyLinked) continue;
    if (!directlyLinked && !exactOriginalAlias) continue;
    addTitleCandidate(candidates, {
      title,
      editionId: entity.id,
      isbn: italianEditionIsbn(entity),
      relation: directlyLinked ? 'linked-edition' : 'original-title-alias',
    }, originalTitle);
  }

  for (const title of [...entityNames(root, 'it'), ...claimTextValues(root, 'P1476', 'it')]) {
    addTitleCandidate(candidates, { title, relation: 'work-item' }, originalTitle);
  }
  const italianSitelink = root.sitelinks?.itwiki?.title;
  if (italianSitelink) {
    const shortTitle = italianSitelink.replace(/\s+\([^()]+\)$/u, '').trim();
    addTitleCandidate(candidates, { title: shortTitle, relation: 'work-item' }, originalTitle);
  }

  for (const entity of searchCandidates) {
    if (!claimEntityIds(entity, 'P407').includes(WIKIDATA_ITALIAN_LANGUAGE)) continue;
    const title = italianEditionTitle(entity);
    const exactOriginalAlias = entityNames(entity, 'en').some((alias) => exactTitleMatch(alias, originalTitle));
    const parentWorkIds = claimEntityIds(entity, 'P629');
    const directlyLinked = parentWorkIds.includes(rootId);
    if (parentWorkIds.length > 0 && !directlyLinked) continue;
    if (!title || (!directlyLinked && !exactOriginalAlias)) continue;
    addTitleCandidate(candidates, {
      title,
      editionId: entity.id,
      isbn: italianEditionIsbn(entity),
      relation: directlyLinked ? 'linked-edition' : 'original-title-alias',
    }, originalTitle);
  }

  return candidates.sort(compareTitleCandidates).slice(0, MAX_GOOGLE_TITLE_CANDIDATES);
}

function cacheKey(url: URL) {
  return url.toString();
}

async function cachedJson<T>(url: URL, budget: RequestBudget): Promise<{ value: T; cacheHit: boolean }> {
  const key = cacheKey(url);
  const cached = responseCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return { value: cached.value as T, cacheHit: true };
  if (cached) responseCache.delete(key);

  if (isWikidataRequest(url)) await reserveWikidataRequestSlot(budget.deadlineAt);
  const remainingBudgetMs = budget.deadlineAt - Date.now();
  if (remainingBudgetMs <= 0) throw new LocalizationBudgetExceeded('Author work localization budget exhausted');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.min(LOCALIZATION_TIMEOUT_MS, remainingBudgetMs));
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      headers: isWikidataRequest(url)
        ? { Accept: 'application/json', 'User-Agent': 'Day Atlas/1.0 (author work localization)' }
        : url.origin === 'https://openlibrary.org'
          ? {
            Accept: 'application/json',
            'User-Agent': process.env.DAY_ATLAS_BIBLIOGRAPHY_CONTACT?.trim()
              ? `Day Atlas/1.0 (bibliographic curation; ${process.env.DAY_ATLAS_BIBLIOGRAPHY_CONTACT.trim()})`
              : 'Day Atlas/1.0 (bibliographic curation)',
          }
          : { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Localization provider failed with ${response.status}`);
    const value = await response.json() as T;
    responseCache.set(key, { value, expiresAt: Date.now() + PROVIDER_RESPONSE_CACHE_TTL_MS });
    if (responseCache.size > PROVIDER_RESPONSE_CACHE_MAX_ENTRIES) {
      const oldestKey = responseCache.keys().next().value;
      if (oldestKey) responseCache.delete(oldestKey);
    }
    return { value, cacheHit: false };
  } finally {
    clearTimeout(timeout);
  }
}

function wikidataApiUrl(params: Record<string, string>) {
  const url = new URL(WIKIDATA_API);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url;
}

function sparqlLiteral(value: string) {
  return `"${value.replace(/\\/gu, '\\\\').replace(/"/gu, '\\"').replace(/[\r\n\t]/gu, ' ')}"`;
}

function buildWikidataWorksQuery(
  works: BibliographicWorkCandidate[],
  authorNames: string[],
  wikidataAuthorId?: string,
) {
  const queryAuthorNames = [...new Set(authorNames
    .map((name) => name.trim())
    .filter((name) => normalizeBibliographicText(name).split(' ').filter(Boolean).length > 1))]
    .slice(0, 12);
  const originalTitles = [...new Set(works.map((work) => work.originalTitle ?? work.title)
    .map((title) => title.trim())
    .filter(Boolean))];
  const titleValues = originalTitles.map((title) => sparqlLiteral(title.toLocaleLowerCase('en'))).join(', ');
  const authorIdentityPattern = /^Q\d+$/u.test(wikidataAuthorId ?? '')
    ? [
      `  VALUES ?author { wd:${wikidataAuthorId} }`,
      '  ?author wdt:P31 wd:Q5 .',
      `  BIND(${sparqlLiteral(authorNames[0] ?? '')} AS ?matchedAuthorName)`,
    ]
    : [
      `  VALUES ?requestedAuthorName { ${queryAuthorNames.map(sparqlLiteral).join(' ')} }`,
      '  ?author wdt:P31 wd:Q5 ; (rdfs:label|skos:altLabel) ?matchedAuthorName .',
      '  FILTER(LCASE(STR(?matchedAuthorName)) = LCASE(STR(?requestedAuthorName)))',
    ];

  return [
    'PREFIX wd: <http://www.wikidata.org/entity/>',
    'PREFIX wdt: <http://www.wikidata.org/prop/direct/>',
    'PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>',
    'PREFIX skos: <http://www.w3.org/2004/02/skos/core#>',
    'SELECT DISTINCT ?author ?matchedAuthorName ?matchedItem ?matchedTitle ?matchedOpenLibraryWorkId WHERE {',
    ...authorIdentityPattern,
    '  OPTIONAL {',
    '    ?matchedItem wdt:P50 ?author .',
    '    { ?matchedItem wdt:P1476 ?matchedTitle . }',
    '    UNION { ?matchedItem rdfs:label ?matchedTitle . }',
    '    UNION { ?matchedItem skos:altLabel ?matchedTitle . }',
    `    FILTER(LANG(?matchedTitle) = "en" && LCASE(STR(?matchedTitle)) IN (${titleValues}))`,
    '    OPTIONAL { ?matchedItem wdt:P648 ?matchedOpenLibraryWorkId . }',
    '  }',
    '}',
  ].join('\n');
}

async function searchWikidataWorks(
  works: BibliographicWorkCandidate[],
  authorNames: string[],
  budget: RequestBudget,
  wikidataAuthorId?: string,
) {
  const url = new URL(WIKIDATA_SPARQL_API);
  url.searchParams.set('query', buildWikidataWorksQuery(works, authorNames, wikidataAuthorId));
  url.searchParams.set('format', 'json');
  return cachedJson<{ results?: { bindings?: WikidataSparqlBinding[] } }>(url, budget);
}

async function findOpenLibraryWikidataAuthorId(openLibraryAuthorId: string, budget: RequestBudget) {
  if (!/^OL\d+A$/u.test(openLibraryAuthorId)) return undefined;
  const url = new URL(`/authors/${encodeURIComponent(openLibraryAuthorId)}.json`, 'https://openlibrary.org');
  const result = await cachedJson<{ remote_ids?: { wikidata?: string } }>(url, budget);
  const wikidataId = result.value.remote_ids?.wikidata;
  return /^Q\d+$/u.test(wikidataId ?? '') ? { id: wikidataId!, cacheHit: result.cacheHit } : { id: undefined, cacheHit: result.cacheHit };
}

function wikidataIdFromUri(value: string | undefined) {
  return value?.match(/(?:^|\/)(Q\d+)$/u)?.[1];
}

function getWikidataAuthorAndWorkHits(
  bindings: WikidataSparqlBinding[],
  works: BibliographicWorkCandidate[],
  authorNames: string[],
  authorName: string,
) {
  const authors = new Map<string, string>();
  const hitsByWork = new Map(works.map((work) => [work.id, [] as WikidataSearchHit[]]));
  for (const binding of bindings) {
    const authorId = wikidataIdFromUri(binding.author?.value);
    const matchedAuthorName = binding.matchedAuthorName?.value;
    if (authorId && matchedAuthorName && authorNames.some((name) => exactTitleMatch(name, matchedAuthorName))) {
      const previousName = authors.get(authorId);
      if (!previousName || matchedAuthorName.localeCompare(previousName, 'en') < 0) {
        authors.set(authorId, matchedAuthorName);
      }
    }
    const matchedItemId = wikidataIdFromUri(binding.matchedItem?.value);
    if (!matchedItemId) continue;
    const matchedTitle = binding.matchedTitle?.value;
    if (!matchedTitle) continue;
    for (const work of works) {
      const originalTitle = work.originalTitle ?? work.title;
      if (!exactTitleMatch(originalTitle, matchedTitle)) continue;
      const workHits = hitsByWork.get(work.id) ?? [];
      const exactOpenLibraryMatch = Boolean(work.openLibraryWorkId)
        && binding.matchedOpenLibraryWorkId?.value?.toLocaleLowerCase('en')
          === work.openLibraryWorkId?.toLocaleLowerCase('en');
      const existingHitIndex = workHits.findIndex((hit) => hit.id === matchedItemId);
      if (existingHitIndex >= 0) {
        if (exactOpenLibraryMatch && !workHits[existingHitIndex].description?.includes('open library id match')) {
          workHits[existingHitIndex] = {
            ...workHits[existingHitIndex],
            description: `open library id match; literary work by ${authorName}`,
          };
        }
        continue;
      }
      workHits.push({
        id: matchedItemId,
        label: matchedTitle,
        description: `${exactOpenLibraryMatch ? 'open library id match; ' : ''}literary work by ${authorName}`,
      });
      hitsByWork.set(work.id, workHits);
    }
  }
  return { authors, hitsByWork };
}

async function fetchWikidataEntities(ids: string[], budget: RequestBudget) {
  const uniqueIds = [...new Set(ids.filter((id) => /^Q\d+$/u.test(id)))];
  if (uniqueIds.length === 0) {
    return { entities: {} as Record<string, WikidataEntity>, cacheHits: 0, requests: 0, failedRequests: 0 };
  }
  const chunks: string[][] = [];
  for (let index = 0; index < uniqueIds.length; index += 50) chunks.push(uniqueIds.slice(index, index + 50));
  const entries = await Promise.allSettled(chunks.map(async (chunk) => {
    const url = wikidataApiUrl({
      action: 'wbgetentities', ids: chunk.join('|'), props: 'claims|labels|aliases|descriptions|sitelinks',
      languages: 'en|it', format: 'json',
    });
    const result = await cachedJson<{ entities?: Record<string, WikidataEntity> }>(url, budget);
    return { entities: result.value.entities ?? {}, cacheHit: result.cacheHit };
  }));
  const fulfilled = entries.flatMap((entry) => entry.status === 'fulfilled' ? [entry.value] : []);
  const networkRequests = fulfilled.filter((entry) => !entry.cacheHit).length
    + entries.filter((entry) => entry.status === 'rejected'
      && !(entry.reason instanceof LocalizationBudgetExceeded)).length;
  return {
    entities: Object.assign({}, ...fulfilled.map((entry) => entry.entities)),
    cacheHits: fulfilled.filter((entry) => entry.cacheHit).length,
    requests: networkRequests,
    failedRequests: entries.filter((entry) => entry.status === 'rejected').length,
  };
}

function searchCandidateIds(hits: WikidataSearchHit[], authorName: string) {
  const expectedAuthor = normalizeBibliographicText(authorName).split(' ').at(-1) ?? '';
  const sorted = [...hits].sort((left, right) => {
    const score = (hit: WikidataSearchHit) => {
      const description = normalizeBibliographicText(hit.description ?? '');
      return Number(description.includes('open library id match')) * 8
        + Number(description.includes(expectedAuthor)) * 3
        + Number(/novel|novella|short stor|literary work|written work|book|story|romanzo|racconto|opera letteraria|libro/u.test(description));
    };
    return score(right) - score(left) || (left.id ?? '').localeCompare(right.id ?? '', 'en');
  });
  return [...new Set(sorted.flatMap((hit) => hit.id ? [hit.id] : []))].slice(0, MAX_SEARCH_RESULTS_PER_WORK);
}

async function googleVolumesByTitle(authorName: string, title: string, apiKey: string, budget: RequestBudget) {
  const url = new URL('/books/v1/volumes', GOOGLE_BOOKS_API);
  url.searchParams.set('q', `inauthor:"${authorName}" intitle:"${title}"`);
  url.searchParams.set('maxResults', '40');
  url.searchParams.set('printType', 'books');
  url.searchParams.set('langRestrict', 'it');
  url.searchParams.set('key', apiKey);
  return cachedJson<{ items?: GoogleVolume[] }>(url, budget);
}

async function googleVolumesByIsbn(isbn: string, apiKey: string, budget: RequestBudget) {
  const url = new URL('/books/v1/volumes', GOOGLE_BOOKS_API);
  url.searchParams.set('q', `isbn:${isbn}`);
  url.searchParams.set('maxResults', '10');
  url.searchParams.set('printType', 'books');
  url.searchParams.set('langRestrict', 'it');
  url.searchParams.set('key', apiKey);
  return cachedJson<{ items?: GoogleVolume[] }>(url, budget);
}

function findVerifiedGoogleVolume(
  volumes: GoogleVolume[],
  candidate: TitleCandidate,
  acceptedAuthors: string[],
) {
  const candidateIsbn = normalizeIsbn(candidate.isbn);
  const matchesCandidateIsbn = (volume: GoogleVolume) => Boolean(candidateIsbn
    && volume.volumeInfo?.industryIdentifiers?.some((identifier) => (
      normalizeIsbn(identifier.identifier) === candidateIsbn
    )));
  const stableMetadataKey = (volume: GoogleVolume) => JSON.stringify({
    title: volume.volumeInfo?.title ?? '',
    language: volume.volumeInfo?.language ?? '',
    authors: [...(volume.volumeInfo?.authors ?? [])].sort((left, right) => left.localeCompare(right, 'en')),
    identifiers: (volume.volumeInfo?.industryIdentifiers ?? [])
      .map((identifier) => `${identifier.type ?? ''}:${normalizeIsbn(identifier.identifier) ?? ''}`)
      .sort((left, right) => left.localeCompare(right, 'en')),
  });
  return volumes
    .filter((volume) => Boolean(volume.id && volume.volumeInfo?.title))
    .filter((volume) => ['it', 'ita'].includes(volume.volumeInfo?.language?.toLocaleLowerCase('en') ?? ''))
    .filter((volume) => googleAuthorsMatch(volume, acceptedAuthors))
    .filter((volume) => localizedTitleMatches(candidate.title, volume.volumeInfo?.title ?? ''))
    .sort((left, right) => (
      Number(matchesCandidateIsbn(right)) - Number(matchesCandidateIsbn(left))
      || Number(Boolean(right.volumeInfo?.industryIdentifiers?.length))
        - Number(Boolean(left.volumeInfo?.industryIdentifiers?.length))
      || (left.id ?? '').localeCompare(right.id ?? '', 'en')
      || stableMetadataKey(left).localeCompare(stableMetadataKey(right), 'en')
    ))[0];
}

async function withConcurrency<T, R>(items: T[], limit: number, callback: (item: T) => Promise<R>) {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) return;
      results[index] = await callback(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

function fallbackEvidence(work: BibliographicWorkCandidate, reason: string): WorkLocalizationEvidence {
  const originalTitle = work.originalTitle ?? work.title;
  return {
    originalTitle,
    title: work.localizedTitle ?? originalTitle,
    localizedTitle: work.localizedTitle,
    openLibraryWorkId: work.openLibraryWorkId,
    wikidataWorkId: work.wikidataWorkId,
    googleBooksId: work.googleBooksId,
    localizationSource: work.localizationSource ?? (work.localizedTitle ? 'live' : 'none'),
    status: work.localizedTitle ? 'localized' : 'original-fallback',
    reason,
  };
}

function authorCacheIdentityMatches(recordName: string, expectedNames: string[]) {
  return expectedNames.some((expectedName) => {
    if (bibliographicAuthorsMatch(expectedName, recordName)) return true;
    const expected = normalizeBibliographicText(expectedName).split(' ').filter(Boolean);
    const actual = normalizeBibliographicText(recordName).split(' ').filter(Boolean);
    return expected.length >= 2 && actual.length >= 2
      && expected[0] === actual[0]
      && expected.at(-1) === actual.at(-1);
  });
}

function isVerifiedBibliographicLocalizationSource(source: string | null | undefined) {
  return (source ?? '').toLocaleLowerCase('en').replace(/[^a-z0-9]/gu, '') === 'wikidatagooglebooks';
}

function isEditorVerifiedLocalization(record: AuthorWorkLocalizationCacheRecord, work: BibliographicWorkCandidate) {
  return record.source === 'editor_google_books'
    && record.confidence === 'editor_verified'
    && record.evidence?.editorConfirmed === true
    && record.evidence?.isbnVerified === true
    && Boolean(record.googleBooksId && (record.isbn10 || record.isbn13))
    && record.evidence?.canonicalWorkId === work.openLibraryWorkId;
}

function isDirectTitleVerifiedLocalization(record: AuthorWorkLocalizationCacheRecord, work: BibliographicWorkCandidate) {
  return record.source === 'openlibrary_google_books_title'
    && record.confidence === 'verified'
    && record.evidence?.canonicalWorkId === work.openLibraryWorkId
    && record.evidence?.originalTitleInEditionTitle === true
    && record.evidence?.isbnVerified === true
    && Boolean(record.googleBooksId && (record.isbn10 || record.isbn13))
    && normalizeBibliographicText(record.localizedTitle)
      .startsWith(`${normalizeBibliographicText(record.originalTitle)} `);
}

function isVerifiedCacheRecord(
  record: AuthorWorkLocalizationCacheRecord,
  work: BibliographicWorkCandidate,
  acceptedAuthorNames: string[],
) {
  return Boolean(work.openLibraryWorkId)
    && record.openLibraryWorkId === work.openLibraryWorkId
    && normalizeBibliographicText(record.originalTitle) === normalizeBibliographicText(work.originalTitle ?? work.title)
    && ['it', 'ita'].includes(record.language.toLocaleLowerCase('en'))
    && ((isVerifiedBibliographicLocalizationSource(record.source) && record.confidence === 'verified')
      || isEditorVerifiedLocalization(record, work)
      || isDirectTitleVerifiedLocalization(record, work))
    && Boolean(record.localizedTitle.trim())
    && (!record.authorName || authorCacheIdentityMatches(record.authorName, acceptedAuthorNames));
}

function itemHasExpectedYear(entity: WikidataEntity, work: BibliographicWorkCandidate) {
  const year = Number.parseInt(work.year ?? '', 10);
  const itemYear = wikidataYear(entity);
  return Number.isFinite(year) && itemYear !== undefined && Math.abs(itemYear - year) <= 2;
}

function isVerifiedWork(entity: WikidataEntity, authorId: string, work: BibliographicWorkCandidate) {
  const idMatches = Boolean(work.openLibraryWorkId)
    && claimStringValues(entity, 'P648').some((id) => id.toLocaleLowerCase('en') === work.openLibraryWorkId?.toLocaleLowerCase('en'));
  return isVerifiedWorkItem(entity, authorId, work)
    && (idMatches || itemHasExpectedYear(entity, work));
}

function bestWorkEntity(entities: WikidataEntity[], authorId: string, work: BibliographicWorkCandidate) {
  const verified = entities.filter((entity) => isVerifiedWork(entity, authorId, work));
  verified.sort((left, right) => {
    const isbIdMatch = (entity: WikidataEntity) => claimStringValues(entity, 'P648')
      .some((id) => id.toLocaleLowerCase('en') === work.openLibraryWorkId?.toLocaleLowerCase('en'));
    return Number(isbIdMatch(right)) - Number(isbIdMatch(left))
      || (left.id ?? '').localeCompare(right.id ?? '', 'en');
  });
  if (verified.length > 1) {
    const topHasId = claimStringValues(verified[0], 'P648')
      .some((id) => id.toLocaleLowerCase('en') === work.openLibraryWorkId?.toLocaleLowerCase('en'));
    if (!topHasId) return { entity: undefined, ambiguous: true };
  }
  return { entity: verified[0], ambiguous: false };
}

function allSearchEntitiesForWork(work: BibliographicWorkCandidate, hits: WikidataSearchHit[], entities: Record<string, WikidataEntity>) {
  const title = work.originalTitle ?? work.title;
  return searchCandidateIds(hits, work.authorNames[0] ?? '').flatMap((id) => {
    const entity = entities[id];
    if (!entity) return [];
    const hasExactTitleAlias = entityNames(entity, 'en').some((alias) => exactTitleMatch(alias, title));
    return hasExactTitleAlias || entityHasOriginalTitle(entity, title) ? [entity] : [];
  });
}

function localizedIsbn(volume: GoogleVolume, type: 'ISBN_10' | 'ISBN_13') {
  const identifier = volume.volumeInfo?.industryIdentifiers
    ?.filter((item) => item.type === type)
    .map((item) => item.identifier)
    .filter((value): value is string => Boolean(value))
    .sort((left, right) => normalizeIsbn(left)!.localeCompare(normalizeIsbn(right)!, 'en'))[0];
  return normalizeIsbn(identifier);
}

export async function localizeAuthorWorksInItalian(
  works: BibliographicWorkCandidate[],
  authorName: string,
  authorAliases: string[] = [],
  openLibraryAuthorId?: string,
  options: { cacheStore?: AuthorWorkLocalizationCacheStore } = {},
): Promise<ItalianLocalizationResult> {
  const startedAt = Date.now();
  const budget = { deadlineAt: startedAt + LOCALIZATION_BUDGET_MS };
  const acceptedAuthorNames = [...new Set([authorName, ...authorAliases].map((name) => name.trim()).filter(Boolean))];
  const canonicalAuthorTokens = normalizeBibliographicText(authorName).split(' ').filter(Boolean);
  const simpleAuthorName = acceptedAuthorNames.find((name) => {
    const tokens = normalizeBibliographicText(name).split(' ').filter(Boolean);
    return tokens.length === 2 && tokens[0] === canonicalAuthorTokens[0]
      && tokens.at(-1) === canonicalAuthorTokens.at(-1);
  });
  const googleAuthorName = simpleAuthorName ?? authorName;
  const requests = {
    openLibrary: 0,
    wikidata: 0,
    googleBooks: 0,
    cacheHits: 0,
    responseCacheHits: 0,
    liveLocalizationAttempts: 0,
    liveLocalizationsPersisted: 0,
    originalFallbacks: 0,
    cacheReadErrors: 0,
    cacheWriteErrors: 0,
    durationMs: 0,
  };
  const evidence = new Map<string, WorkLocalizationEvidence>();
  let resultWorks = works.slice(0, AUTHOR_WORKS_MAX_WORKS);

  const cacheableIds = [...new Set(resultWorks.flatMap((work) => (
    work.openLibraryWorkId ? [work.openLibraryWorkId] : []
  )))];
  let cacheStore = options.cacheStore;
  if (!cacheStore && cacheableIds.length && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const cacheModule = await import('./author-work-localization-cache');
      cacheStore = {
        read: cacheModule.readAuthorWorkLocalizations,
        saveOrGet: cacheModule.saveOrGetAuthorWorkLocalization,
      };
    } catch {
      requests.cacheReadErrors += 1;
    }
  }

  if (cacheStore && cacheableIds.length) {
    try {
      const records = await cacheStore.read(cacheableIds);
      const recordByWorkId = new Map(records.map((record) => [record.openLibraryWorkId, record]));
      resultWorks = resultWorks.map((work) => {
        const record = work.openLibraryWorkId ? recordByWorkId.get(work.openLibraryWorkId) : undefined;
        if (!record || !isVerifiedCacheRecord(record, work, acceptedAuthorNames)) return work;

        requests.cacheHits += 1;
        const localizedWork: BibliographicWorkCandidate = {
          ...work,
          title: record.localizedTitle,
          originalTitle: record.originalTitle,
          localizedTitle: record.localizedTitle,
          googleBooksId: record.googleBooksId ?? work.googleBooksId,
          wikidataWorkId: record.wikidataId ?? undefined,
          localizationSource: 'cache',
        };
        evidence.set(work.id, {
          originalTitle: record.originalTitle,
          title: record.localizedTitle,
          localizedTitle: record.localizedTitle,
          openLibraryWorkId: record.openLibraryWorkId,
          wikidataWorkId: record.wikidataId ?? undefined,
          googleBooksId: record.googleBooksId ?? undefined,
          isbn10: record.isbn10 ?? undefined,
          isbn13: record.isbn13 ?? undefined,
          localizationSource: 'cache',
          status: 'localized',
          reason: `Localizzazione bibliografica persistita e verificata (${record.source}; ${record.confidence}).`,
        });
        return localizedWork;
      });
    } catch {
      requests.cacheReadErrors += 1;
    }
  }

  resultWorks = resultWorks.map((work) => {
    if (work.localizationSource === 'cache') return work;
    const source = work.localizationSource ?? (work.localizedTitle ? 'live' : 'none');
    const taggedWork = { ...work, localizationSource: source };
    if (taggedWork.localizedTitle && !evidence.has(taggedWork.id)) {
      evidence.set(taggedWork.id, fallbackEvidence(taggedWork, 'Titolo italiano già collegato all’opera da Open Library.'));
    }
    return taggedWork;
  });

  const fallbackWorks = resultWorks.filter((work) => !work.localizedTitle);
  function finish() {
    requests.originalFallbacks = resultWorks.filter((work) => work.localizationSource === 'none').length;
    requests.durationMs = Date.now() - startedAt;
    return {
      works: resultWorks,
      evidence: resultWorks.map((work) => ({
        ...(evidence.get(work.id) ?? fallbackEvidence(work, 'Nessuna localizzazione italiana verificata; titolo originale preservato.')),
        localizationSource: work.localizationSource ?? 'none',
      })),
      requests,
    };
  }

  if (fallbackWorks.length === 0) return finish();

  const apiKey = process.env.GOOGLE_BOOKS_API_KEY?.trim();
  if (!apiKey) {
    for (const work of fallbackWorks) evidence.set(work.id, fallbackEvidence(work, 'Google Books non configurato: titolo originale preservato.'));
    return finish();
  }
  requests.liveLocalizationAttempts += fallbackWorks.length;
  let wikidataAuthorId: string | undefined;
  if (openLibraryAuthorId) {
    try {
      const authorLookup = await findOpenLibraryWikidataAuthorId(openLibraryAuthorId, budget);
      if (authorLookup) {
        requests.openLibrary += Number(!authorLookup.cacheHit);
        requests.responseCacheHits += Number(authorLookup.cacheHit);
        wikidataAuthorId = authorLookup.id;
      }
    } catch (error) {
      requests.openLibrary += Number(!(error instanceof LocalizationBudgetExceeded));
    }
  }

  const wikidataLookup = await searchWikidataWorks(fallbackWorks, acceptedAuthorNames, budget, wikidataAuthorId).catch((error: unknown) => {
    requests.wikidata += Number(!(error instanceof LocalizationBudgetExceeded));
    return null;
  });
  if (!wikidataLookup) {
    for (const work of fallbackWorks) evidence.set(work.id, fallbackEvidence(work, 'Wikidata non disponibile: titolo originale preservato.'));
    return finish();
  }
  requests.wikidata += Number(!wikidataLookup.cacheHit);
  requests.responseCacheHits += Number(wikidataLookup.cacheHit);
  const { authors: matchedAuthors, hitsByWork: searchHitsByWork } = getWikidataAuthorAndWorkHits(
    wikidataLookup.value.results?.bindings ?? [],
    fallbackWorks,
    acceptedAuthorNames,
    authorName,
  );
  if (matchedAuthors.size !== 1) {
    const reason = matchedAuthors.size === 0
      ? 'Wikidata non ha identificato l’autore con certezza.'
      : 'Wikidata restituisce più identità compatibili per l’autore.';
    for (const work of fallbackWorks) evidence.set(work.id, fallbackEvidence(work, reason));
    return finish();
  }
  const authorId = matchedAuthors.keys().next().value as string;
  const authorSearchName = matchedAuthors.get(authorId) as string;
  const candidateIds = fallbackWorks.flatMap((work) => (
    (searchHitsByWork.get(work.id) ?? []).length
      ? searchCandidateIds(searchHitsByWork.get(work.id) ?? [], authorName).map((id) => ({ workId: work.id, id }))
      : []
  )).sort((left, right) => (
    left.workId.localeCompare(right.workId, 'en') || left.id.localeCompare(right.id, 'en')
  ));
  const entityResult = await fetchWikidataEntities([
    authorId,
    ...candidateIds.map((candidate) => candidate.id),
  ], budget).catch(() => ({
    entities: {} as Record<string, WikidataEntity>,
    cacheHits: 0,
    requests: 1,
    failedRequests: 1,
  }));
  requests.wikidata += entityResult.requests;
  requests.responseCacheHits += entityResult.cacheHits;
  const authorEntity = entityResult.entities[authorId];
  if (!authorEntity || !isAuthorItem(authorEntity, acceptedAuthorNames, authorSearchName, wikidataAuthorId)) {
    const reason = !authorEntity && entityResult.failedRequests > 0
      ? 'Wikidata non disponibile per la verifica dell’autore: titolo originale preservato.'
      : 'L’item Wikidata dell’autore non supera la verifica di identità.';
    for (const work of fallbackWorks) evidence.set(work.id, fallbackEvidence(work, reason));
    return finish();
  }

  const validated = new Map<string, { root: WikidataEntity; titleSearchEntities: WikidataEntity[] }>();
  const editionIds = new Set<string>();
  for (const work of fallbackWorks) {
    const hits = searchHitsByWork.get(work.id) ?? [];
    const candidates = allSearchEntitiesForWork(work, hits, entityResult.entities);
    const match = bestWorkEntity(candidates, authorEntity.id ?? authorId, work);
    if (!match.entity) {
      evidence.set(work.id, fallbackEvidence(work, match.ambiguous
        ? 'Wikidata restituisce più opere compatibili, senza un identificatore Open Library discriminante.'
        : 'Nessun item Wikidata soddisfa insieme autore, titolo originale, tipo e anno compatibile.'));
      continue;
    }
    const root = match.entity;
    const titleSearchEntities = candidates.filter((entity) => entity.id !== root.id);
    validated.set(work.id, { root, titleSearchEntities });
    for (const id of [...claimEntityIds(root, 'P747')].sort((left, right) => left.localeCompare(right, 'en')).slice(0, MAX_EDITIONS_PER_WORK)) {
      editionIds.add(id);
    }
    for (const entity of titleSearchEntities) {
      if (claimEntityIds(entity, 'P407').includes(WIKIDATA_ITALIAN_LANGUAGE)) editionIds.add(entity.id ?? '');
    }
  }

  const editionResult = await fetchWikidataEntities([...editionIds].sort((left, right) => left.localeCompare(right, 'en')), budget).catch(() => (
    { entities: {} as Record<string, WikidataEntity>, cacheHits: 0, requests: 0 }
  ));
  requests.wikidata += editionResult.requests;
  requests.responseCacheHits += editionResult.cacheHits;

  let googleLookupAttempts = 0;
  async function budgetedGoogleLookup<T>(lookup: () => Promise<{ value: T; cacheHit: boolean }>) {
    if (googleLookupAttempts >= MAX_GOOGLE_REQUESTS_PER_RUN) return null;
    googleLookupAttempts += 1;
    try {
      const result = await lookup();
      requests.googleBooks += Number(!result.cacheHit);
      requests.responseCacheHits += Number(result.cacheHit);
      return result;
    } catch (error) {
      requests.googleBooks += Number(!(error instanceof LocalizationBudgetExceeded));
      return null;
    }
  }

  const localizedResults = await withConcurrency(fallbackWorks, LOCALIZATION_CONCURRENCY, async (work) => {
    const rootEvidence = validated.get(work.id);
    if (!rootEvidence) return { work, localizedTitle: undefined, google: undefined, localizationSource: 'none' as const, reason: evidence.get(work.id)?.reason };
    const candidates = getItalianEditionCandidates(
      rootEvidence.root,
      rootEvidence.titleSearchEntities,
      Object.values(editionResult.entities),
      work.originalTitle ?? work.title,
    );
    if (candidates.length === 0) {
      return { work, localizedTitle: undefined, google: undefined, localizationSource: 'none' as const, reason: 'L’item Wikidata è verificato ma non espone un titolo italiano collegato all’opera.' };
    }
    if (!apiKey) {
      return { work, localizedTitle: undefined, google: undefined, localizationSource: 'none' as const, reason: 'Google Books non configurato: titolo originale preservato.' };
    }
    for (const candidate of candidates) {
      const titleSearch = await budgetedGoogleLookup(() => googleVolumesByTitle(googleAuthorName, candidate.title, apiKey, budget));
      let volume = titleSearch
        ? findVerifiedGoogleVolume(titleSearch.value.items ?? [], candidate, normalizedAuthorNames(acceptedAuthorNames, authorEntity, work))
        : undefined;
      if (!volume && candidate.isbn) {
        const isbnSearch = await budgetedGoogleLookup(() => googleVolumesByIsbn(candidate.isbn!, apiKey, budget));
        volume = isbnSearch
          ? findVerifiedGoogleVolume(isbnSearch.value.items ?? [], candidate, normalizedAuthorNames(acceptedAuthorNames, authorEntity, work))
          : undefined;
      }
      if (!volume?.id || !volume.volumeInfo?.title) continue;
      if (exactTitleMatch(volume.volumeInfo.title, work.originalTitle ?? work.title)) {
        return { work, localizedTitle: undefined, google: volume, localizationSource: 'none' as const, reason: 'L’edizione italiana mantiene lo stesso titolo dell’originale.' };
      }
      const volumeIsbn = localizedIsbn(volume, 'ISBN_13') ?? localizedIsbn(volume, 'ISBN_10');
      if (!volumeIsbn) continue;
      const isbnLookup = await budgetedGoogleLookup(() => googleVolumesByIsbn(volumeIsbn, apiKey, budget));
      const isbnVerified = isbnLookup?.value.items?.some((item) => (
        item.id === volume.id
        && item.volumeInfo?.industryIdentifiers?.some((identifier) => normalizeIsbn(identifier.identifier) === volumeIsbn)
        && ['it', 'ita'].includes(item.volumeInfo?.language?.toLocaleLowerCase('en') ?? '')
        && googleAuthorsMatch(item, normalizedAuthorNames(acceptedAuthorNames, authorEntity, work))
        && localizedTitleMatches(volume.volumeInfo!.title!, item.volumeInfo?.title ?? '')
      ));
      if (!isbnVerified) continue;
      const proposedRecord: AuthorWorkLocalizationCacheRecord | undefined = work.openLibraryWorkId ? {
        openLibraryWorkId: work.openLibraryWorkId,
        originalTitle: work.originalTitle ?? work.title,
        localizedTitle: volume.volumeInfo.title.trim(),
        language: 'it',
        authorName,
        wikidataId: rootEvidence.root.id,
        googleBooksId: volume.id,
        isbn10: localizedIsbn(volume, 'ISBN_10'),
        isbn13: localizedIsbn(volume, 'ISBN_13'),
        source: 'wikidata_google_books',
        confidence: 'verified',
        verifiedAt: new Date().toISOString(),
        evidence: {
          wikidataWorkId: rootEvidence.root.id,
          wikidataEditionId: candidate.editionId,
          googleBooksId: volume.id,
          isbn10: localizedIsbn(volume, 'ISBN_10'),
          isbn13: localizedIsbn(volume, 'ISBN_13'),
          isbnVerified: true,
        },
      } : undefined;
      let localizedTitle = proposedRecord?.localizedTitle;
      let localizationSource: 'cache' | 'live' | 'none' = 'live';
      if (proposedRecord) {
        if (!cacheStore) {
          requests.cacheWriteErrors += 1;
        } else {
          try {
            const saved = await cacheStore.saveOrGet(proposedRecord);
            if (saved.inserted) requests.liveLocalizationsPersisted += 1;
            else if (isVerifiedCacheRecord(saved.record, work, acceptedAuthorNames)) {
              requests.cacheHits += 1;
              localizedTitle = saved.record.localizedTitle;
              localizationSource = 'cache';
            } else requests.cacheWriteErrors += 1;
          } catch {
            requests.cacheWriteErrors += 1;
          }
        }
      }
      return { work, localizedTitle, google: volume, candidate, localizationSource, reason: undefined };
    }
    return { work, localizedTitle: undefined, google: undefined, localizationSource: 'none' as const, reason: 'Nessun volume Google Books soddisfa insieme titolo, autore e lingua italiana.' };
  });

  resultWorks = resultWorks.map((work) => {
    const result = localizedResults.find((entry) => entry.work.id === work.id);
    if (!result?.localizedTitle || !result.google) return work;
    evidence.set(work.id, {
      originalTitle: work.originalTitle ?? work.title,
      title: result.localizedTitle,
      localizedTitle: result.localizedTitle,
      openLibraryWorkId: work.openLibraryWorkId,
      wikidataWorkId: validated.get(work.id)?.root.id,
      wikidataEditionId: result.candidate?.editionId,
      googleBooksId: result.google.id,
      isbn10: localizedIsbn(result.google, 'ISBN_10'),
      isbn13: localizedIsbn(result.google, 'ISBN_13'),
      localizationSource: result.localizationSource,
      status: 'localized',
      reason: `Wikidata ${validated.get(work.id)?.root.id} identifica l’opera; Google Books ${result.google.id} conferma titolo, autore e lingua it${result.candidate?.editionId ? ` sull’edizione Wikidata ${result.candidate.editionId}` : ''}.`,
    });
    return {
      ...work,
      title: result.localizedTitle,
      localizedTitle: result.localizedTitle,
      googleBooksId: result.google.id,
      wikidataWorkId: validated.get(work.id)?.root.id,
      localizationSource: result.localizationSource,
    };
  });

  for (const result of localizedResults) {
    if (evidence.has(result.work.id)) continue;
    const reason = result.reason ?? 'Nessuna localizzazione italiana verificata; titolo originale preservato.';
    evidence.set(result.work.id, {
      ...fallbackEvidence(result.work, reason),
      wikidataWorkId: validated.get(result.work.id)?.root.id,
      googleBooksId: result.google?.id,
      localizationSource: 'none',
      isbn10: result.google ? localizedIsbn(result.google, 'ISBN_10') : undefined,
      isbn13: result.google ? localizedIsbn(result.google, 'ISBN_13') : undefined,
    });
  }

  return finish();
}
