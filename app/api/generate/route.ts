import { createClient } from '@supabase/supabase-js';
import { after } from 'next/server';
import { scheduleArchivePortraitVariant } from '@/lib/archive-portrait-server';
import {
  GoogleGenerativeAI,
  GoogleGenerativeAIAbortError,
  GoogleGenerativeAIError,
  GoogleGenerativeAIFetchError,
  GoogleGenerativeAIRequestInputError,
  GoogleGenerativeAIResponseError,
  type GenerateContentResult,
  type GenerativeModel,
} from "@google/generative-ai";
import { getEditorAuthorization } from '@/lib/editor-auth';
import { annotationMode, replaceAnnotationSet, validateAutomaticProposals } from '@/lib/annotations';
import type { DatiTaccuino } from '@/lib/types';
import { normalizeGuidingTheme } from '@/lib/guiding-theme';
import { getAuthorAnniversary, getAuthorMetadata, validateAuthorAnniversaryDescription, type AuthorMetadata } from '@/lib/author-metadata';
import { buildDailyFigureSeedPrompt, findUsedDailyFigure, isSameDailyFigure, loadDailyFigureHistory, type DailyFigureHistoryEntry, type DailyFigureIdentity } from '@/lib/daily-figure';
import { generateAuthorSeedWithTechnicalFallback as runAuthorSeedWithTechnicalFallback, generateInitialAuthorSeedWithRecovery, type AuthorSeedAttemptBudget } from '@/lib/author-seed-recovery';
import { fetchWikiquoteCandidates } from '@/lib/content-verifier/wikiquote';
import { fetchLeCitazioniCandidates } from '@/lib/content-verifier/le-citazioni';
import { createPoliteCachedFetch } from '@/lib/content-verifier/rate-limited-fetch';
import {
  formatEditorialQuoteCandidates,
  injectSelectedEditorialQuote,
  retrieveEarlyEditorialQuotes,
  type AuthorSeed,
} from '@/lib/editorial-quote-candidates';
import { finalizeGeneratedBible } from '@/lib/finalize-generated-bible';
import { finalizeGeneratedPoem } from '@/lib/finalize-generated-poem';
import {
  evaluateGenerationGuard,
  isExplicitGenerationAutomationEnabled,
  isGenerationMode,
  type GenerationMode,
} from '@/lib/generation-control';
import { isValidGeneratedSaintPayload, isValidResolvedSaintList, resolveGeneratedSaints } from '@/lib/editorial-saint-guards';
import { formatRecentPoemExclusions } from '@/lib/poem-history';
import { GENERIC_DAILY_WORDS } from '@/lib/editorial-rules';
import { getRecentMusicHistory, musicHistoryWindowStart, repairMusicOnly, validateGeneratedMusic, type MusicHistoryIssue, type RecentMusicHistoryEntry } from '@/lib/music-history';
import { fetchVaticanSaints, type VaticanSaintCandidate } from '@/lib/vatican-saints';

export const maxDuration = 180;

// gemini-2.5-flash was deprecated on 2026-12-01 and auto-routes to
// gemini-3.5-flash-lite. Primary is the stronger free-tier Flash for
// editorial quality; fallback is a genuinely different free-tier model
// (also used first for the cheaper author-seed step) for 503/quota periods.
const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';
const FALLBACK_GEMINI_MODEL = 'gemini-3.5-flash-lite';
// Keep each request bounded so retry, repair, and fallback can share the
// global generation budget. The remaining time is computed per attempt.
const GEMINI_ATTEMPT_TIMEOUT_MS = 40_000;
const GEMINI_GENERATION_BUDGET_MS = 165_000;
const GEMINI_BUDGET_RESERVE_MS = 500;
const GEMINI_AUTHOR_SEED_MAX_TIMEOUT_MS = 20_000;
// Keep enough time for the final editorial check and Supabase upsert after a
// successful targeted repair.
const GEMINI_FINALIZATION_RESERVE_MS = 2_000;
const GEMINI_MIN_REQUEST_TIMEOUT_MS = 4_000;
const GEMINI_MIN_FALLBACK_TIMEOUT_MS = 8_000;
const MAX_FULL_GENERATION_ATTEMPTS = 4;
const MAX_WORD_REPAIR_ATTEMPTS = 2;
const RETRY_BACKOFF_BASE_MS = 1_000;
const RETRY_BACKOFF_MAX_MS = 8_000;
const wikiquoteFetch = createPoliteCachedFetch({ serializedHosts: ['it.wikiquote.org'] });
const leCitazioniFetch = createPoliteCachedFetch({ serializedHosts: ['le-citazioni.it'] });

class GenerationBudgetError extends Error {}

class InvalidGeneratedJsonError extends Error {}

class MissingGeneratedResponseError extends Error {}

class EditorialQualityError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Controllo editoriale fallito: ${issues.join('; ')}`);
    this.issues = issues;
  }
}

class InvalidAutomaticAuthorSeedError extends EditorialQualityError {
  readonly rejectedAuthor: string;

  constructor(issues: string[], rejectedAuthor: string) {
    super(issues);
    this.rejectedAuthor = rejectedAuthor;
  }
}

type TechnicalErrorKind = 'timeout' | 'network' | 'api' | 'json' | 'response' | 'budget';

function getElapsedGenerationMs(startedAt: number): number {
  return Math.max(0, Date.now() - startedAt);
}

function getRemainingGenerationMs(startedAt: number): number {
  return Math.max(0, GEMINI_GENERATION_BUDGET_MS - getElapsedGenerationMs(startedAt));
}

function getGenerationTiming(startedAt: number): string {
  return `trascorsi ${getElapsedGenerationMs(startedAt)}ms, budget residuo ${getRemainingGenerationMs(startedAt)}ms`;
}

type GeminiAttemptOptions = {
  reserveMs?: number;
  maxTimeoutMs?: number;
  minTimeoutMs?: number;
};

function getGeminiAttemptTimeout(startedAt: number, options: GeminiAttemptOptions = {}): number | null {
  const minTimeoutMs = options.minTimeoutMs ?? GEMINI_MIN_REQUEST_TIMEOUT_MS;
  const availableMs = getRemainingGenerationMs(startedAt)
    - GEMINI_BUDGET_RESERVE_MS
    - (options.reserveMs ?? 0);
  if (availableMs < minTimeoutMs) return null;
  return Math.min(options.maxTimeoutMs ?? GEMINI_ATTEMPT_TIMEOUT_MS, availableMs);
}

function createGenerationBudgetError(operation: string, startedAt: number): GenerationBudgetError {
  return new GenerationBudgetError(`${operation} interrotta: budget Gemini esaurito (${getGenerationTiming(startedAt)}).`);
}

function getSafeErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : 'errore sconosciuto';
  return message
    .replace(/AIza[0-9A-Za-z_-]+/gu, '[redacted]')
    .slice(0, 240);
}

function classifyTechnicalError(error: unknown): TechnicalErrorKind {
  if (error instanceof GenerationBudgetError) return 'budget';
  if (error instanceof InvalidGeneratedJsonError) return 'json';
  if (error instanceof MissingGeneratedResponseError || error instanceof GoogleGenerativeAIResponseError) return 'response';
  if (
    error instanceof GoogleGenerativeAIAbortError
    || (error instanceof Error && /abort|timeout|timed out|oltre \d+(?:\.\d+)?s/iu.test(error.message))
  ) {
    return 'timeout';
  }
  if (
    error instanceof GoogleGenerativeAIFetchError
    || (error instanceof Error && /fetch|network|econn|etimedout|enotfound|socket/iu.test(error.message))
  ) {
    return 'network';
  }
  return 'api';
}

function logTechnicalError(operation: string, modelName: string, error: unknown, startedAt: number) {
  const kind = classifyTechnicalError(error);
  console.warn(
    `Errore tecnico Gemini (${kind}) — ${operation}, modello ${modelName}; ${getGenerationTiming(startedAt)}: ${getSafeErrorMessage(error)}`,
  );
}

function getUserFacingGenerationError(error: unknown): string {
  if (error instanceof EditorialQualityError) {
    return `La generazione non ha superato i controlli editoriali: ${error.issues.join('; ')}`;
  }

  switch (classifyTechnicalError(error)) {
    case 'timeout':
      return 'La generazione ha impiegato troppo tempo. Riprova tra poco.';
    case 'network':
    case 'api':
    case 'response':
      return 'Il servizio di generazione non è momentaneamente disponibile. Riprova tra poco.';
    case 'budget':
      return 'La generazione ha superato il tempo disponibile. Riprova tra poco.';
    case 'json':
      return 'La risposta generata non era valida. Riprova tra poco.';
    default:
      return 'Generazione non riuscita. Riprova tra poco.';
  }
}

async function waitBeforeRetry(startedAt: number, attempt = 1) {
  const remainingMs = getRemainingGenerationMs(startedAt);
  // Exponential backoff (1s, 2s, 4s, capped at 8s) so 503/429 overload
  // periods get breathing room without eating the whole budget.
  const backoffMs = Math.min(RETRY_BACKOFF_MAX_MS, RETRY_BACKOFF_BASE_MS * 2 ** Math.max(0, attempt - 1));
  const delayMs = Math.min(backoffMs, Math.max(0, remainingMs - GEMINI_BUDGET_RESERVE_MS - GEMINI_MIN_REQUEST_TIMEOUT_MS));
  if (delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
}

async function generateWithBudget(
  model: GenerativeModel,
  modelName: string,
  prompt: string,
  startedAt: number,
  operation: string,
  options: GeminiAttemptOptions = {},
): Promise<GenerateContentResult> {
  const timeoutMs = getGeminiAttemptTimeout(startedAt, options);
  if (timeoutMs === null) {
    throw createGenerationBudgetError(operation, startedAt);
  }

  console.info(`${operation} modello ${modelName}, timeout ${timeoutMs}ms; ${getGenerationTiming(startedAt)}.`);
  const controller = new AbortController();

  try {
    return await model.generateContent(prompt, { timeout: timeoutMs, signal: controller.signal });
  } finally {
    controller.abort();
  }
}

function getRomeDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const dataIso = `${values.year}-${values.month}-${values.day}`;
  const dataDiOggiStr = new Intl.DateTimeFormat('it-IT', {
    timeZone: 'Europe/Rome',
    day: 'numeric',
    month: 'long',
  }).format(date);

  return { dataIso, dataDiOggiStr };
}

function getDatePartsFromIso(dataIso: string) {
  const [year, month, day] = dataIso.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const dataDiOggiStr = new Intl.DateTimeFormat('it-IT', {
    timeZone: 'Europe/Rome',
    day: 'numeric',
    month: 'long',
  }).format(date);

  return { dataIso, dataDiOggiStr };
}

type GeminiGenerationConfig = {
  responseMimeType: 'application/json';
  thinkingConfig?: {
    thinkingLevel: 'medium';
  };
};

function getGeminiGenerationConfig(modelName: string): GeminiGenerationConfig {
  const config: GeminiGenerationConfig = {
    responseMimeType: 'application/json',
  };

  if (/^gemini-3(?:\.|-)/u.test(modelName)) {
    config.thinkingConfig = { thinkingLevel: 'medium' };
  }

  return config;
}

function uniqueModelCandidates(primaryModel?: string) {
  return [primaryModel?.trim(), DEFAULT_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]
    .filter((model): model is string => Boolean(model))
    .filter((model, index, models) => models.indexOf(model) === index);
}

function stripJsonCodeFences(text: string) {
  return text.replace(/```json/gi, '').replace(/```/g, '').trim();
}

function extractFirstJsonObject(text: string) {
  const start = text.indexOf('{');

  if (start === -1) {
    throw new Error('La risposta del modello non contiene un oggetto JSON.');
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const char = text[i];

    if (escaped) {
      escaped = false;
      continue;
    }

    if (char === '\\') {
      escaped = inString;
      continue;
    }

    if (char === '"') {
      inString = !inString;
      continue;
    }

    if (inString) {
      continue;
    }

    if (char === '{') {
      depth++;
    } else if (char === '}') {
      depth--;

      if (depth === 0) {
        return text.slice(start, i + 1);
      }
    }
  }

  throw new Error('La risposta del modello contiene un JSON incompleto.');
}

type GeneratedDailyData = Record<string, unknown> & {
  tema_guida?: unknown;
  citazione?: Record<string, unknown>;
  parola_giorno?: Record<string, unknown> & { parola?: unknown };
  bibbia?: { testo?: unknown; fonte?: unknown; nota?: unknown };
  poesia?: Record<string, unknown> & { autore?: unknown; fonte?: unknown; testo?: unknown };
};

function parseGeneratedJson(responseText: string): GeneratedDailyData {
  const cleanedText = stripJsonCodeFences(responseText);
  try {
    const jsonText = extractFirstJsonObject(cleanedText);
    const parsed = JSON.parse(jsonText);
    if (!isRecord(parsed)) {
      throw new Error('Il JSON generato non è un oggetto.');
    }
    return parsed as GeneratedDailyData;
  } catch (err) {
    throw new InvalidGeneratedJsonError(
      `Risposta Gemini non parsabile: ${getSafeErrorMessage(err)}`,
    );
  }
}

function hasExactlyKeys(value: Record<string, unknown>, keys: string[]): boolean {
  const actualKeys = Object.keys(value).sort();
  return actualKeys.length === keys.length && actualKeys.every((key, index) => key === [...keys].sort()[index]);
}

function parseGeneratedAuthorSeed(responseText: string): AuthorSeed {
  const parsed = parseGeneratedJson(responseText);
  if (
    !hasExactlyKeys(parsed, ['autore_giorno', 'breve_descrizione'])
    || typeof parsed.autore_giorno !== 'string'
    || typeof parsed.breve_descrizione !== 'string'
    || !parsed.autore_giorno.trim()
    || !parsed.breve_descrizione.trim()
  ) {
    throw new InvalidGeneratedJsonError('La risposta author seed non contiene esattamente lo schema richiesto.');
  }
  return Object.freeze({
    autore_giorno: parsed.autore_giorno.trim(),
    breve_descrizione: parsed.breve_descrizione.trim(),
  });
}

function parseGeneratedEditorialContent(
  responseText: string,
  vaticanSourceAvailable: boolean,
): GeneratedDailyData & { selected_quote_id: string; quote_original_language: string; quote_translation_it: string } {
  const parsed = parseGeneratedJson(responseText);
  const word = isRecord(parsed.parola_giorno) ? parsed.parola_giorno : null;
  const bible = isRecord(parsed.bibbia) ? parsed.bibbia : null;
  const poem = isRecord(parsed.poesia) ? parsed.poesia : null;
  const music = isRecord(parsed.musica) ? parsed.musica : null;
  const events = Array.isArray(parsed.avvenimenti) ? parsed.avvenimenti : null;
  const normalizedParsed = {
    ...parsed,
    tema_guida: normalizeGuidingTheme(parsed.tema_guida),
    santi: Array.isArray(parsed.santi) ? parsed.santi : [],
  };
  const valid = hasExactlyKeys(normalizedParsed, [
    'selected_quote_id', 'quote_original_language', 'quote_translation_it', 'tema_guida', 'avvenimenti', 'parola_giorno', 'santi',
    'bibbia', 'poesia', 'musica', 'keyword_arte_en', 'annotations',
  ])
    && typeof parsed.selected_quote_id === 'string'
    && /^Q\d{2,}$/u.test(parsed.selected_quote_id.trim())
    && typeof parsed.quote_original_language === 'string' && /^[a-z]{2,3}$/u.test(parsed.quote_original_language)
    && typeof parsed.quote_translation_it === 'string'
    && typeof parsed.keyword_arte_en === 'string'
    && events !== null && events.every((event) => typeof event === 'string')
    && isValidGeneratedSaintPayload(normalizedParsed.santi, vaticanSourceAvailable)
    && word !== null && hasExactlyKeys(word, ['parola', 'definizione', 'etimologia', 'esempio', 'nota'])
    && typeof word.parola === 'string' && typeof word.definizione === 'string'
    && typeof word.etimologia === 'string' && typeof word.esempio === 'string' && typeof word.nota === 'string'
    && bible !== null && hasExactlyKeys(bible, ['testo', 'fonte', 'nota'])
    && bible.testo === '' && typeof bible.fonte === 'string' && typeof bible.nota === 'string'
    && poem !== null && hasExactlyKeys(poem, ['testo', 'autore', 'fonte', 'nota'])
    && poem.testo === '' && typeof poem.autore === 'string'
    && typeof poem.fonte === 'string' && typeof poem.nota === 'string'
    && music !== null && hasExactlyKeys(music, ['brano', 'autore', 'genere', 'motivo', 'chiave_ricerca'])
    && typeof music.brano === 'string' && typeof music.autore === 'string'
    && typeof music.genere === 'string' && typeof music.motivo === 'string' && typeof music.chiave_ricerca === 'string';

  if (!valid) {
    throw new InvalidGeneratedJsonError('La risposta editoriale non contiene esattamente lo schema richiesto.');
  }

  return normalizedParsed as unknown as GeneratedDailyData & { selected_quote_id: string; quote_original_language: string; quote_translation_it: string };
}

function getGeneratedResponseText(result: GenerateContentResult): string {
  const responseText = result.response.text();
  if (!responseText.trim()) {
    throw new MissingGeneratedResponseError('Gemini ha restituito una risposta vuota.');
  }
  return responseText;
}

function parseGeneratedDailyWord(responseText: string): GeneratedDailyWord {
  const parsed = parseGeneratedJson(responseText);
  const fields: Array<keyof GeneratedDailyWord> = ['parola', 'definizione', 'etimologia', 'esempio', 'nota'];

  if (fields.some((field) => typeof parsed[field] !== 'string')) {
    throw new InvalidGeneratedJsonError('La risposta per parola_giorno non contiene tutti i campi testuali richiesti.');
  }

  return {
    parola: parsed.parola as string,
    definizione: parsed.definizione as string,
    etimologia: parsed.etimologia as string,
    esempio: parsed.esempio as string,
    nota: parsed.nota as string,
  };
}

type RecentContentRecord = {
  data?: unknown;
  autore_giorno?: unknown;
  musica: {
    brano?: unknown;
    autore?: unknown;
    genere?: unknown;
  } | null;
  parola_giorno: {
    parola?: unknown;
  } | null;
  poesia: {
    autore?: unknown;
    fonte?: unknown;
    testo?: unknown;
    nota?: unknown;
  } | null;
};

const DAILY_WORD_EDITORIAL_RULES = `PAROLA DEL GIORNO: scegli un lemma italiano preciso, colto ma realmente attestato, capace di aprire una sfumatura inattesa del tema. NON usare il semplice nome astratto del tema e non proporre parole generiche come libertà, responsabilità, amore, speranza, fede, verità, vita, memoria, anima, coscienza, scelta, identità, tempo o solitudine. Privilegia termini lessicalmente interessanti, con un'etimologia verificabile e una definizione comprensibile. Non ripetere parole recenti. Non penalizzare mai un lemma perché è lungo: il fitting tipografico è responsabilità della UI, non della selezione editoriale.`;
const DAILY_MUSIC_EDITORIAL_RULES = `Scegli un consiglio musicale coerente con il tema, non commerciale e non trap. Non rifugiarti automaticamente nella classica; usala solo quando è davvero la scelta più forte. Cerca varietà fra jazz, folk, cantautorato non mainstream, ambient/minimal, elettronica, post-rock, soul, blues, world music, colonne sonore d'autore, sperimentale accessibile, musica sacra non ovvia e indie. Evita brani e artisti troppo ovvi, radiofonici o da classifica. Rispetta integralmente la blacklist recente. In "chiave_ricerca" inserisci soltanto artista e titolo esatti, senza genere o commenti.`;

type GeneratedDailyWord = {
  parola: string;
  definizione: string;
  etimologia: string;
  esempio: string;
  nota: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeEditorialValue(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function getRecentMusicEntries(records: RecentContentRecord[] | null, date: string): RecentMusicHistoryEntry[] {
  const entries = (records ?? []).flatMap((record) => {
    const music = record.musica;
    if (typeof record.data !== 'string' || !music) return [];
    return [{
      date: record.data,
      title: typeof music.brano === 'string' ? music.brano.trim() : '',
      author: typeof music.autore === 'string' ? music.autore.trim() : '',
    }];
  });
  return getRecentMusicHistory(entries, date);
}

function formatRecentMusicExclusions(records: RecentContentRecord[] | null, date: string): string {
  return getRecentMusicEntries(records, date)
    .filter((entry) => entry.title || entry.author)
    .map((entry) => {
      const record = records?.find((candidate) => candidate.data === entry.date);
      const genre = typeof record?.musica?.genere === 'string' ? record.musica.genere.trim() : '';
      return `- ${entry.date}: ${entry.title || '(titolo assente)'} — ${entry.author || '(autore assente)'}${genre ? ` [${genre}]` : ''}`;
    })
    .join('\n');
}

function formatRecentWordExclusions(records: RecentContentRecord[] | null): string {
  return [...new Set((records ?? [])
    .map((record) => typeof record.parola_giorno?.parola === 'string' ? record.parola_giorno.parola.trim() : '')
    .filter(Boolean))]
    .slice(0, 60)
    .map((word) => `- ${word}`)
    .join('\n');
}

function validateEditorialQuality(
  data: GeneratedDailyData,
  recentRows: RecentContentRecord[] | null,
  forcedAuthor = '',
  vaticanSourceAvailable: boolean,
): string[] {
  const issues: string[] = [];
  if (forcedAuthor) {
    const generatedAuthor = typeof data.autore_giorno === 'string' ? data.autore_giorno.trim() : '';
    const citationAuthor = typeof data.citazione?.autore === 'string' ? data.citazione.autore.trim() : '';
    if (normalizeEditorialValue(generatedAuthor) !== normalizeEditorialValue(forcedAuthor)) {
      issues.push(`la figura obbligatoria deve essere "${forcedAuthor}"`);
    }
    if (normalizeEditorialValue(citationAuthor) !== normalizeEditorialValue(forcedAuthor)) {
      issues.push(`la citazione deve appartenere a "${forcedAuthor}"`);
    }
  }
  const word = typeof data?.parola_giorno?.parola === 'string' ? data.parola_giorno.parola.trim() : '';
  const wordKey = normalizeEditorialValue(word);
  const recentWords = new Set((recentRows ?? [])
    .map((record) => typeof record.parola_giorno?.parola === 'string'
      ? normalizeEditorialValue(record.parola_giorno.parola)
      : '')
    .filter(Boolean));

  if (!word) issues.push('la parola del giorno è assente');
  if (wordKey && GENERIC_DAILY_WORDS.has(wordKey)) issues.push(`la parola "${word}" è troppo generica`);
  if (wordKey && recentWords.has(wordKey)) issues.push(`la parola "${word}" è già stata usata di recente`);

  const poet = typeof data?.poesia?.autore === 'string' ? data.poesia.autore.trim() : '';
  if (!poet) issues.push('l’autore della poesia è assente');
  if (!isValidResolvedSaintList(data.santi, vaticanSourceAvailable)) {
    issues.push('almeno un santo del giorno è obbligatorio');
  }

  return issues;
}

function getGeneratedAuthor(data: { autore_giorno?: unknown }): string {
  return typeof data.autore_giorno === 'string' ? data.autore_giorno.trim() : '';
}

function getGeneratedAuthorDescription(data: { breve_descrizione?: unknown }): string {
  return typeof data.breve_descrizione === 'string' ? data.breve_descrizione.trim() : '';
}

async function validateAutomaticAuthor(
  data: AuthorSeed,
  dataIso: string,
  dataDiOggiStr: string,
  selection: FigureSelectionContext,
): Promise<string[]> {
  const author = getGeneratedAuthor(data);
  if (!author) return ['la figura del giorno è assente'];

  const metadata = selection.metadata.get(author) ?? await getAuthorMetadata(author);
  selection.metadata.set(author, metadata);
  const identity = { name: author, wikidataId: metadata.wikidataId, aliases: metadata.aliases };
  const previous = findUsedDailyFigure(identity, selection.history);
  if (previous) return [`la figura "${author}" è già stata utilizzata il ${previous.date} come "${previous.name}"`];
  if (selection.rejected.some(entry => isSameDailyFigure(identity, entry))) {
    return ['il recovery ha riproposto una figura esclusa, anche considerando QID e alias'];
  }
  const anniversary = getAuthorAnniversary(dataIso, metadata);
  if (!anniversary) {
    const availableDates = [metadata.birthDate, metadata.deathDate].filter(Boolean).join(' / ');
    return [
      availableDates
        ? `la figura del giorno "${author}" non ha una nascita o una morte il ${dataDiOggiStr} (date verificate: ${availableDates})`
        : `la data biografica della figura del giorno "${author}" non è verificabile`,
    ];
  }

  const description = getGeneratedAuthorDescription(data);
  return validateAuthorAnniversaryDescription(description, anniversary, metadata.gender);
}

function isDailyWordIssue(issue: string): boolean {
  return issue === 'la parola del giorno è assente'
    || /^la parola "[^"]*" è (?:troppo generica|già stata usata di recente)$/u.test(issue);
}

function isWordOnlyQualityIssue(issues: string[]): boolean {
  return issues.length > 0 && issues.every(isDailyWordIssue);
}

type FigureSelectionContext = {
  history: DailyFigureHistoryEntry[];
  rejected: DailyFigureIdentity[];
  metadata: Map<string, AuthorMetadata>;
};

async function generateAuthorSeed(
  genAI: GoogleGenerativeAI,
  modelCandidates: string[],
  dataIso: string,
  dataDiOggiStr: string,
  startedAt: number,
  selection: FigureSelectionContext,
  forcedAuthor = '',
  rejectedAuthor = '',
  modelNameOverride?: string,
  operationOverride?: string,
): Promise<AuthorSeed> {
  const modelName = modelNameOverride ?? (modelCandidates.includes(FALLBACK_GEMINI_MODEL)
    ? FALLBACK_GEMINI_MODEL
    : modelCandidates[0]);
  if (!modelName) throw new GenerationBudgetError('Author seed impossibile: nessun modello disponibile.');
  const model = genAI.getGenerativeModel({
    model: modelName,
    generationConfig: getGeminiGenerationConfig(modelName),
  });
  const operation = operationOverride ?? (rejectedAuthor ? 'Recovery unico author seed...' : 'Author seed Gemini...');
  const result = await generateWithBudget(
    model,
    modelName,
    buildDailyFigureSeedPrompt(dataIso, dataDiOggiStr, forcedAuthor, selection.history, selection.rejected),
    startedAt,
    operation,
    { maxTimeoutMs: GEMINI_AUTHOR_SEED_MAX_TIMEOUT_MS, reserveMs: GEMINI_FINALIZATION_RESERVE_MS },
  );
  const authorSeed = parseGeneratedAuthorSeed(getGeneratedResponseText(result));
  if (forcedAuthor && authorSeed.autore_giorno !== forcedAuthor) {
    throw new EditorialQualityError([`la figura obbligatoria deve essere "${forcedAuthor}"`]);
  }
  if (!forcedAuthor) {
    const issues = await validateAutomaticAuthor(authorSeed, dataIso, dataDiOggiStr, selection);
    if (issues.length > 0) {
      const metadata = selection.metadata.get(authorSeed.autore_giorno);
      selection.rejected.push({ name: authorSeed.autore_giorno, wikidataId: metadata?.wikidataId, aliases: metadata?.aliases });
      throw new InvalidAutomaticAuthorSeedError(issues, authorSeed.autore_giorno);
    }
  }
  return authorSeed;
}

function getAuthorSeedModelOrder(modelCandidates: string[]): string[] {
  return [FALLBACK_GEMINI_MODEL, DEFAULT_GEMINI_MODEL, ...modelCandidates]
    .filter((model, index, models) => models.indexOf(model) === index)
    .filter((model) => modelCandidates.includes(model));
}

function isRetryableAuthorSeedTechnicalError(error: unknown): boolean {
  if (error instanceof GenerationBudgetError
    || error instanceof EditorialQualityError
    || error instanceof GoogleGenerativeAIRequestInputError) {
    return false;
  }
  return error instanceof InvalidGeneratedJsonError
    || error instanceof MissingGeneratedResponseError
    || error instanceof GoogleGenerativeAIAbortError
    || error instanceof GoogleGenerativeAIFetchError
    || error instanceof GoogleGenerativeAIResponseError
    || error instanceof GoogleGenerativeAIError
    || (error instanceof Error && /abort|timeout|timed out|fetch|network|econn|etimedout|enotfound|socket|gemini|api|response/iu.test(`${error.name} ${error.message}`));
}

async function generateAuthorSeedWithTechnicalFallback(
  genAI: GoogleGenerativeAI,
  modelCandidates: string[],
  dataIso: string,
  dataDiOggiStr: string,
  startedAt: number,
  forcedAuthor: string,
  rejectedAuthor: string,
  attemptBudget: AuthorSeedAttemptBudget,
  selection: FigureSelectionContext,
): Promise<AuthorSeed> {
  const [primaryModel, alternateModel] = getAuthorSeedModelOrder(modelCandidates);
  if (!primaryModel) throw new GenerationBudgetError('Author seed impossibile: nessun modello disponibile.');
  if (rejectedAuthor && !selection.rejected.some(entry => entry.name === rejectedAuthor)) {
    const metadata = selection.metadata.get(rejectedAuthor);
    selection.rejected.push({ name: rejectedAuthor, wikidataId: metadata?.wikidataId, aliases: metadata?.aliases });
  }

  return runAuthorSeedWithTechnicalFallback(
    () => generateAuthorSeed(
      genAI,
      modelCandidates,
      dataIso,
      dataDiOggiStr,
      startedAt,
      selection,
      forcedAuthor,
      rejectedAuthor,
      primaryModel,
    ),
    () => {
      if (!alternateModel) throw new GenerationBudgetError('Fallback tecnico author seed impossibile: nessun modello alternativo.');
      return generateAuthorSeed(
        genAI,
        modelCandidates,
        dataIso,
        dataDiOggiStr,
        startedAt,
        selection,
        forcedAuthor,
        rejectedAuthor,
        alternateModel,
        'Author seed fallback tecnico Gemini...',
      );
    },
    {
      budget: attemptBudget,
      isRetryableTechnicalError: isRetryableAuthorSeedTechnicalError,
      onTechnicalError: (error) => {
        logTechnicalError('author seed', primaryModel, error, startedAt);
        console.warn(`fallback tecnico author seed su ${alternateModel ?? '(nessun modello alternativo)'}.`);
      },
      onFallbackSucceeded: () => {
        console.info(`Author seed fallback tecnico riuscito con ${alternateModel}.`);
      },
    },
  );
}

function formatGeneratedContentContext(data: GeneratedDailyData): string {
  return JSON.stringify({
    data_odierna: data.data_odierna,
    autore_giorno: data.autore_giorno,
    tema_guida: data.tema_guida,
    breve_descrizione: data.breve_descrizione,
    citazione: data.citazione,
    avvenimenti: data.avvenimenti,
    santi: data.santi,
    bibbia: data.bibbia,
    poesia: data.poesia,
    musica: data.musica,
  }, null, 2).slice(0, 16_000);
}

function formatVaticanSaints(candidates: VaticanSaintCandidate[]): string {
  return candidates.map((candidate) => `${candidate.id} — titolo autentico: ${candidate.title}\nSommario autentico: ${candidate.summary}\nURL: ${candidate.url}`).join('\n\n');
}

function buildDailyWordRepairPrompt(
  candidateData: GeneratedDailyData,
  dataDiOggiStr: string,
  recentWordExclusions: string,
  rejectedWords: string[],
): string {
  const latestRejectedWord = rejectedWords[rejectedWords.length - 1] ?? '';
  const rejectedWordList = rejectedWords.length > 0
    ? rejectedWords.map((word) => `- ${word}`).join('\n')
    : '- Nessuna parola specifica: controlla comunque tutte le regole.';

  return `Il JSON completo per il ${dataDiOggiStr} è già stato generato e ha superato tutti i controlli editoriali tranne quelli relativi alla parola del giorno. Non rigenerare né modificare nessun altro campo.

CONTESTO DEL CONTENUTO APPENA GENERATO:
${formatGeneratedContentContext(candidateData)}

PAROLE RECENTI DA NON RIPETERE:
${recentWordExclusions || '- Nessuna parola storica disponibile.'}

PAROLE RIFIUTATE IN QUESTA GENERAZIONE:
${rejectedWordList}
${latestRejectedWord ? `\nL'ultima parola proposta e rifiutata è "${latestRejectedWord}".` : ''}

REGOLE EDITORIALI:
${DAILY_WORD_EDITORIAL_RULES}
La citazione autentica mostrata nel contesto è immutabile e tema_guida è immutabile: non modificarli. Scegli la nuova parola esclusivamente in funzione di CITAZIONE + TEMA, tenendo conto della parola rifiutata e delle parole recenti escluse. Restituisci esclusivamente un unico piccolo oggetto JSON valido, senza testo prima o dopo, con esattamente questa forma:
{
  "parola": "...",
  "definizione": "...",
  "etimologia": "...",
  "esempio": "...",
  "nota": "..."
}`;
}

async function regenerateDailyWord(
  model: GenerativeModel,
  modelName: string,
  candidateData: GeneratedDailyData,
  dataDiOggiStr: string,
  recentWordExclusions: string,
  recentRows: RecentContentRecord[] | null,
  forcedAuthor: string,
  vaticanSourceAvailable: boolean,
  rejectedWord: string,
  startedAt: number,
): Promise<GeneratedDailyData> {
  const rejectedWords = new Set<string>();
  if (rejectedWord) rejectedWords.add(rejectedWord);

  let lastError: unknown = null;

  for (let attempt = 1; attempt <= MAX_WORD_REPAIR_ATTEMPTS; attempt++) {
    try {
      const repairPrompt = buildDailyWordRepairPrompt(
        candidateData,
        dataDiOggiStr,
        recentWordExclusions,
        [...rejectedWords],
      );
      const attemptResult = await generateWithBudget(
        model,
        modelName,
        repairPrompt,
        startedAt,
        'Rigenerazione mirata parola_giorno...',
      );
      const replacementWord = parseGeneratedDailyWord(getGeneratedResponseText(attemptResult));
      const repairedData: GeneratedDailyData = {
        ...candidateData,
        parola_giorno: replacementWord,
      };
      const qualityIssues = validateEditorialQuality(repairedData, recentRows, forcedAuthor, vaticanSourceAvailable);

      if (qualityIssues.length === 0) {
        console.info(`Parola sostitutiva accettata (${replacementWord.parola.trim()}); ${getGenerationTiming(startedAt)}.`);
        return repairedData;
      }

      lastError = new EditorialQualityError(qualityIssues);
      if (replacementWord.parola.trim()) rejectedWords.add(replacementWord.parola.trim());
      console.warn(`Rifiuto editoriale: ${qualityIssues.join('; ')}; ${getGenerationTiming(startedAt)}.`);
      if (!isWordOnlyQualityIssue(qualityIssues)) break;
    } catch (error) {
      lastError = error;
      if (error instanceof GenerationBudgetError) {
        console.warn(`Budget Gemini esaurito durante la rigenerazione mirata; ${getGenerationTiming(startedAt)}.`);
        break;
      }
      if (!(error instanceof EditorialQualityError)) {
        logTechnicalError('rigenerazione mirata parola_giorno', modelName, error, startedAt);
      }
    }

    if (attempt < MAX_WORD_REPAIR_ATTEMPTS) {
      if (getGeminiAttemptTimeout(startedAt) === null) {
        lastError = createGenerationBudgetError('Rigenerazione mirata parola_giorno', startedAt);
        break;
      }
      await waitBeforeRetry(startedAt);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Nessuna parola sostitutiva ricevuta dal modello.');
}

function buildDailyMusicRepairPrompt(
  candidateData: GeneratedDailyData,
  rejectedProposal: unknown,
  recentMusic: RecentMusicHistoryEntry[],
  issues: MusicHistoryIssue[],
): string {
  const context = {
    tema_guida: candidateData.tema_guida,
    autore_giorno: candidateData.autore_giorno,
    citazione: candidateData.citazione,
    parola_giorno: candidateData.parola_giorno,
  };
  const blacklist = recentMusic.length
    ? recentMusic.map(({ date, title, author }) => `- ${date}: ${title || '(titolo assente)'} — ${author || '(autore assente)'}`).join('\n')
    : '- Storico recente vuoto.';
  return `La giornata è già stata generata e tutti gli altri contenuti sono validi. Ripara esclusivamente musica; non riscrivere né restituire altri campi.\n\nCONTESTO EDITORIALE (immutabile):\n${JSON.stringify(context, null, 2)}\n\nPROPOSTA MUSICALE RIFIUTATA:\n${JSON.stringify(rejectedProposal, null, 2)}\n\nMOTIVI DEL RIFIUTO:\n${issues.map(({ message }) => `- ${message}`).join('\n') || '- La proposta precedente non ha superato la validazione musicale.'}\n\nBLACKLIST ESPLICITA DEGLI ULTIMI 90 GIORNI (data: brano — autore):\n${blacklist}\n\nREGOLE MUSICALI:\n${DAILY_MUSIC_EDITORIAL_RULES}\nNon proporre la stessa coppia brano + autore della blacklist; non proporre autori usati negli ultimi 30 giorni né autori presenti almeno 4 volte negli ultimi 90 giorni.\n\nRestituisci soltanto un oggetto JSON con esattamente questi cinque campi testuali:\n{\n  "brano": "...",\n  "autore": "...",\n  "genere": "...",\n  "motivo": "...",\n  "chiave_ricerca": "..."\n}`;
}

async function regenerateDailyMusic(
  model: GenerativeModel,
  modelName: string,
  candidateData: GeneratedDailyData,
  recentRows: RecentContentRecord[] | null,
  recentMusicIssues: MusicHistoryIssue[],
  dataIso: string,
  startedAt: number,
): Promise<GeneratedDailyData> {
  const recentMusic = getRecentMusicEntries(recentRows, dataIso);
  const repaired = await repairMusicOnly(candidateData, {
    date: dataIso,
    history: recentMusic,
    initialIssues: recentMusicIssues,
    generateProposal: async ({ attempt, rejectedProposal, issues }) => {
      const repairPrompt = buildDailyMusicRepairPrompt(candidateData, rejectedProposal, recentMusic, issues);
      const result = await generateWithBudget(
        model,
        modelName,
        repairPrompt,
        startedAt,
        `Rigenerazione mirata musica (${attempt}/2)...`,
      );
      try {
        return parseGeneratedJson(getGeneratedResponseText(result));
      } catch (error) {
        if (error instanceof InvalidGeneratedJsonError) return {};
        throw error;
      }
    },
  });
  console.info(`Musica sostitutiva accettata (${repaired.musica.brano.trim()} — ${repaired.musica.autore.trim()}); ${getGenerationTiming(startedAt)}.`);
  return repaired;
}

type GenerationLogEntry = {
  data: string | null;
  source: 'cron' | 'editor';
  outcome: 'success' | 'failure' | 'skipped';
  model: string | null;
  error: string | null;
  duration_ms: number;
};

// Persistent generation log: Vercel Hobby runtime logs expire after ~1 hour,
// so every cron/editor outcome is recorded in Supabase. Preferred store is
// the generation_log table (see supabase/migrations); until that migration
// is applied, entries are appended (capped) to seasonal_artwork_config.
// Logging must never break generation: all failures here are swallowed.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function recordGenerationLog(supabase: any, entry: GenerationLogEntry) {
  try {
    const { error } = await supabase.from('generation_log').insert(entry);
    if (!error) return;
    const { data, error: readError } = await supabase
      .from('site_settings')
      .select('seasonal_artwork_config')
      .eq('id', 'global')
      .maybeSingle();
    if (readError || !data) return;
    const config = (data.seasonal_artwork_config ?? {}) as Record<string, unknown>;
    const previous = Array.isArray(config.generationLog) ? config.generationLog : [];
    const generationLog = [...previous, { ...entry, at: new Date().toISOString() }].slice(-60);
    await supabase
      .from('site_settings')
      .update({ seasonal_artwork_config: { ...config, generationLog } })
      .eq('id', 'global');
  } catch {
    // Intentionally ignored: observability must not break generation.
  }
}

async function handleGenerate(request: Request, allowEditorRequest: boolean) {
  const generationStartedAt = Date.now();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let logSupabase: any = null;
  let logDataIso: string | null = null;
  let logSource: 'cron' | 'editor' = 'editor';
  let logModel: string | null = null;

  try {
    const requestUrl = new URL(request.url);
    const authHeader = request.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;
    const isVercelCron = Boolean(cronSecret) && authHeader === `Bearer ${cronSecret}`;

    if (!isVercelCron) {
      if (!allowEditorRequest) {
        return new Response('Non autorizzato', { status: 401 });
      }

      const editorAuthorization = await getEditorAuthorization(request);
      if (!editorAuthorization.ok) {
        return new Response(editorAuthorization.message, { status: editorAuthorization.status });
      }
    }

    const isManualCall = !isVercelCron;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL as string;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY as string;
    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error('Configurazione Supabase incompleta: verifica NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.');
    }
    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    logSupabase = supabase;
    logSource = isVercelCron ? 'cron' : 'editor';

    const dataParam = requestUrl.searchParams.get('data')?.trim();
    const forcedAuthor = isManualCall ? requestUrl.searchParams.get('autore')?.trim() ?? '' : '';
    const editorialNotes = isManualCall ? requestUrl.searchParams.get('note')?.trim() ?? '' : '';
    const { dataIso, dataDiOggiStr } = dataParam && /^\d{4}-\d{2}-\d{2}$/.test(dataParam)
      ? getDatePartsFromIso(dataParam)
      : getRomeDateParts();
    logDataIso = dataIso;

    const readGenerationMode = async (): Promise<GenerationMode> => {
      const { data, error } = await supabase
        .from('contenuti_giornalieri')
        .select('generation_mode')
        .eq('data', dataIso)
        .maybeSingle();
      if (error) throw error;
      return isGenerationMode(data?.generation_mode) ? data.generation_mode : 'automatic';
    };

    const generationGuard = await evaluateGenerationGuard(
      isVercelCron ? 'cron' : 'editor',
      dataIso,
      {
        readAutomationEnabled: async () => {
          const { data, error } = await supabase
            .from('site_settings')
            .select('generation_automation_enabled')
            .eq('id', 'global')
            .maybeSingle();
          if (error) throw error;
          return isExplicitGenerationAutomationEnabled(data?.generation_automation_enabled);
        },
        readGenerationMode,
      },
    );

    if (generationGuard.action === 'skip') {
      console.info(generationGuard.message);
      await recordGenerationLog(supabase, {
        data: dataIso, source: logSource, outcome: 'skipped', model: null,
        error: generationGuard.reason, duration_ms: getElapsedGenerationMs(generationStartedAt),
      });
      return Response.json({ ok: true, skipped: true, reason: generationGuard.reason });
    }

    // The 09:05 CET retry cron (after the Gemini free-tier quota reset at
    // 09:00 CET) must never overwrite a day the night cron already made.
    if (isVercelCron) {
      const { data: existingDay } = await supabase
        .from('contenuti_giornalieri')
        .select('data')
        .eq('data', dataIso)
        .maybeSingle();
      if (existingDay) {
        await recordGenerationLog(supabase, {
          data: dataIso, source: 'cron', outcome: 'skipped', model: null,
          error: 'already-generated', duration_ms: getElapsedGenerationMs(generationStartedAt),
        });
        return Response.json({ ok: true, skipped: true, reason: 'already-generated' });
      }
    }
    if (generationGuard.action === 'conflict') {
      return new Response(generationGuard.message, { status: 409 });
    }

    const apiKey = process.env.GEMINI_API_KEY as string;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY mancante.');
    }
    const genAI = new GoogleGenerativeAI(apiKey);

    console.info(`Avvio /api/generate per ${dataIso}; ${getGenerationTiming(generationStartedAt)}.`);

    const { data: recentContentRows, error: recentContentError } = await supabase
      .from('contenuti_giornalieri')
      .select('data, autore_giorno, musica, parola_giorno, poesia')
      .gte('data', musicHistoryWindowStart(dataIso))
      .lt('data', dataIso)
      .order('data', { ascending: false })
      .limit(90);

    if (recentContentError) {
      console.warn('Impossibile leggere lo storico editoriale recente:', recentContentError.message);
      throw new EditorialQualityError(['lo storico musicale non è disponibile e la ripetizione non può essere validata']);
    }

    const recentRows = recentContentRows as RecentContentRecord[] | null;
    const recentMusicExclusions = formatRecentMusicExclusions(
      recentRows,
      dataIso,
    );
    const recentWordExclusions = formatRecentWordExclusions(recentRows);
    const recentPoemExclusions = formatRecentPoemExclusions(recentRows);
    const figureSelection: FigureSelectionContext = { history: [], rejected: [], metadata: new Map() };
    if (!forcedAuthor) {
      try {
        figureSelection.history = await loadDailyFigureHistory(dataIso, async (from, to) => {
          const { data, error } = await supabase.from('contenuti_giornalieri')
            .select('data, autore_giorno').lt('data', dataIso)
            .order('data', { ascending: false }).range(from, to);
          if (error || !Array.isArray(data)) throw error ?? new Error('Storico figure non disponibile.');
          return data;
        });
      } catch {
        throw new EditorialQualityError(['lo storico completo delle figure non è disponibile: impossibile escludere i duplicati']);
      }
    }
    let vaticanSaints: VaticanSaintCandidate[] = [];
    let vaticanSourceAvailable = false;
    try {
      vaticanSaints = await fetchVaticanSaints(
        Number(dataIso.slice(5, 7)),
        Number(dataIso.slice(8, 10)),
      );
      vaticanSourceAvailable = vaticanSaints.length > 0;
      console.info(`Vatican News: ${vaticanSaints.length} santi autentici recuperati per ${dataIso}.`);
    } catch (error) {
      console.warn(
        `Vatican News non disponibile per ${dataIso}: ${getSafeErrorMessage(error)}; generazione prosegue senza santo.`,
      );
    }
    const modelCandidates = uniqueModelCandidates(process.env.GEMINI_MODEL);
    logModel = modelCandidates[0] ?? null;
    const authorSeedAttemptBudget: AuthorSeedAttemptBudget = { remaining: 3 };
    const initialAuthorSeed = await generateInitialAuthorSeedWithRecovery(
      () => generateAuthorSeedWithTechnicalFallback(
        genAI,
        modelCandidates,
        dataIso,
        dataDiOggiStr,
        generationStartedAt,
        forcedAuthor,
        '',
        authorSeedAttemptBudget,
        figureSelection,
      ),
      (rejectedAuthor) => generateAuthorSeedWithTechnicalFallback(
        genAI,
        modelCandidates,
        dataIso,
        dataDiOggiStr,
        generationStartedAt,
        '',
        rejectedAuthor,
        authorSeedAttemptBudget,
        figureSelection,
      ),
      {
        forcedAuthor,
        maxRecoveries: 2,
        getRecoveryInfo: (error) => error instanceof InvalidAutomaticAuthorSeedError
          ? { rejectedAuthor: error.rejectedAuthor }
          : null,
        onRecoveryStarted: (rejectedAuthor) => {
          console.warn(
            `Figura rifiutata: "${rejectedAuthor}"; scelgo la successiva escludendo identità e alias.`,
          );
        },
        onRecoverySucceeded: (author) => {
          console.info(`Recovery author seed riuscito con "${author}".`);
        },
      },
    );
    const { authorSeed, quotes: editorialQuotes } = await retrieveEarlyEditorialQuotes(
      initialAuthorSeed,
      {
        forcedAuthor,
        fetchCandidates: async (author) => {
          const [wikiquote, leCitazioni] = await Promise.all([
            fetchWikiquoteCandidates(author, { fetch: wikiquoteFetch, timeoutMs: 8_000 }),
            fetchLeCitazioniCandidates(author, { fetch: leCitazioniFetch, timeoutMs: 8_000 }),
          ]);
          console.info(
            `Citazioni per "${author}": Wikiquote ${wikiquote.candidates.length}, le-citazioni.it ${leCitazioni.candidates.length}, pool deduplicato ${new Set([...wikiquote.candidates, ...leCitazioni.candidates].map((candidate) => candidate.text.normalize('NFKC').toLocaleLowerCase('it-IT').replace(/[\s\u00a0]+/gu, ' ').replace(/[“”«»„‟]/gu, '"').replace(/[’‘]/gu, "'").trim())).size}.`,
          );
          return [wikiquote, leCitazioni];
        },
        recoverAuthor: (rejectedAuthor) => generateInitialAuthorSeedWithRecovery(
          () => generateAuthorSeedWithTechnicalFallback(
            genAI, modelCandidates, dataIso, dataDiOggiStr, generationStartedAt,
            '', rejectedAuthor, authorSeedAttemptBudget, figureSelection,
          ),
          (nextRejectedAuthor) => generateAuthorSeedWithTechnicalFallback(
            genAI, modelCandidates, dataIso, dataDiOggiStr, generationStartedAt,
            '', nextRejectedAuthor, authorSeedAttemptBudget, figureSelection,
          ),
          {
            forcedAuthor: '', maxRecoveries: 2,
            getRecoveryInfo: (error) => error instanceof InvalidAutomaticAuthorSeedError
              ? { rejectedAuthor: error.rejectedAuthor } : null,
          },
        ),
      },
    );
    console.info(`Author seed e ${editorialQuotes.length} citazioni multi-source pronti prima della generazione editoriale; ${getGenerationTiming(generationStartedAt)}.`);
    const manualDirection = forcedAuthor || editorialNotes
      ? `
DIREZIONE EDITORIALE MANUALE — PRIORITÀ MASSIMA:
${forcedAuthor ? `- La figura imposta e già validata è: ${forcedAuthor}. Non proporre né restituire una figura diversa.` : ''}
${editorialNotes ? `- Note curatoriale da rispettare: ${editorialNotes}` : ''}
`
      : '';

    const saintsPrompt = vaticanSourceAvailable
      ? `SANTO PRINCIPALE OBBLIGATORIO DA VATICAN NEWS (S01):
${formatVaticanSaints(vaticanSaints.slice(0, 1))}
Restituisci S01. Ruolo, anni e biografia devono derivare esclusivamente dal titolo e dal sommario di S01. Non aggiungere informazioni di altri santi; se il sommario non fornisce un dato, lascia vuoto il relativo campo.`
      : `SANTI:
La fonte autenticata non è disponibile.
Restituisci esattamente:
"santi": []
Non inventare nomi, festività o biografie.`;
    const saintsJsonSchema = vaticanSourceAvailable
      ? '"santi": [ { "source_saint_id": "S01", "ruolo": "...", "anni": "...", "biografia": "..." } ]'
      : '"santi": []';
    const prompt = `Sei un curatore di cultura, arti e pensiero, con competenza letteraria e teologica. Cura "Il giorno da custodire" per il ${dataDiOggiStr} (${dataIso}).

${manualDirection}

FIGURA DEL GIORNO (chiave tecnica autore_giorno invariata):
${authorSeed.autore_giorno}

DESCRIZIONE:
${authorSeed.breve_descrizione}

CITAZIONI AUTENTICHE DISPONIBILI:
${formatEditorialQuoteCandidates(editorialQuotes)}

${saintsPrompt}

REGOLE DI CURATELA:
0. CITAZIONE PRIMA DEL TEMA: non esiste ancora un tema del giorno. La figura principale e il suo lascito determinano il nucleo della giornata. Scegli prima la citazione più fertile, significativa e autosufficiente tra quelle autentiche disponibili. DOPO aver scelto la citazione, deduci tema_guida dal suo nucleo concettuale e dal lascito della figura, anche artistico o musicale. Non scegliere una citazione per adattarla a un tema preconcetto e non chiamare scrittore chi non lo è.
1. CITAZIONE AUTENTICA SEMPRE IN ITALIANO: restituisci selected_quote_id e quote_original_language (codice lingua ISO dell'esatto testo disponibile). Se il testo è già in italiano, quote_original_language deve essere "it" e quote_translation_it deve essere "": non riscrivere, accorciare, completare o inventare nulla. Se l'originale è in un'altra lingua, quote_translation_it deve contenere la traduzione integrale in italiano, fedele e naturale, senza aggiunte, parafrasi libere o tagli. Mai lasciare citazione.testo in inglese, francese, tedesco o altre lingue. Autore, fonte originale e attribuzione restano immutabili e appartengono al server, che aggiunge "traduzione editoriale Day Atlas" alla fonte quando necessario. Nessuna citazione nuova oltre a quella identificata da selected_quote_id.
2. TEMA GUIDA: dopo la scelta della citazione, formula un titolo editoriale breve, elegante ed evocativo, preferibilmente da 3 a 7 parole. Deve esprimere il nucleo profondo della citazione e del lascito della Figura del giorno. Privilegia immagini concettuali precise, contrasti significativi e formulazioni memorabili. Evita genericità, banalità, formule didascaliche e ripetizioni letterali della citazione. Non attribuire il titolo alla figura come se fosse una sua frase autentica. Esempi di qualità, non formule da imitare: Léopold Sédar Senghor — Le radici e l'universale; Giuseppe Verdi — L'arte di inventare il vero. Gli altri contenuti pertinenti devono discendere da questo asse; il santo resta scelto per la ricorrenza, senza obbligo tematico. Se non trovi un titolo utilizzabile, restituisci tema_guida: null e conserva le altre sezioni valide; non inventare un ripiego generico.
3. GERARCHIA: CITAZIONE AUTENTICA → TEMA_GUIDA → PAROLA_GIORNO → POESIA / BIBBIA / MUSICA / ARTE.
4. AVVENIMENTI: Max 5. Fatti storici, scoperte scientifiche, INVENZIONI e BREVETTI registrati oggi.
5. BIBBIA: scegli soltanto fonte/riferimento e nota; "testo" deve essere "" perché il server recupererà la CEI 2008. Scegli un passaggio collegato al tema derivato dalla citazione, non per sola somiglianza lessicale con la parola. Privilegia una piccola unità compiuta di 6-12 versetti consecutivi; evita riferimenti di soli 1-2 versetti salvo che costituiscano davvero un'unità completa e insostituibile. Attingi all'intero arco dei libri sapienziali e profetici, non soltanto ai Salmi: Giobbe, Proverbi, Qoelet, Cantico dei Cantici, Sapienza, Siracide, Isaia, Geremia, Baruc, Ezechiele, Daniele e i Dodici Profeti. Varia le fonti nel tempo. La nota deve essere impersonale o in terza persona.
6. ${DAILY_WORD_EDITORIAL_RULES}
7. POESIA: scegli una poesia autentica di un poeta reale, con autore e fonte obbligatori, coerente con il tema. Niente "Anonimo" come scorciatoia e niente testi liturgici spacciati per poesia; preferisci 5-10 versi consecutivi e naturali. In "fonte" inserisci il titolo preciso della poesia effettivamente attribuita al poeta indicato in "autore": NON il titolo di un romanzo, un'opera in prosa, una traduzione, un volume generico o un libro che contenga incidentalmente versi. NON proporre motti, epigrafi, citazioni poetiche o frammenti nel frontespizio di un'altra opera. NON generare, citare o ricordare versi: il campo "testo" deve essere SEMPRE "". In "nota" spiega il collegamento editoriale al tema. Non privilegiare poeti italiani o stranieri: esplora liberamente epoche, lingue, correnti e tradizioni diverse e scegli in base a qualità, pertinenza e verificabilità. Evita un poeta già usato negli ultimi 14 giorni finché esistono alternative valide; non ripetere la stessa opera negli ultimi 45 giorni. Dopo 14 giorni un poeta può tornare con un'opera diversa. Per un autore straniero privilegia una traduzione italiana pubblicata e identificabile quando disponibile; non inventare traduzioni. Scrivi la nota in forma impersonale o terza persona, senza mai usare la prima persona ("ho scelto", "mi sembra", ecc.). Il server tenterà di recuperare 5-10 versi consecutivi autentici da Wikisource, Wikiquote e fonti librarie machine-readable, con fallback finale allo storico già verificato per non lasciare la sezione vuota.
8. MUSICA: ${DAILY_MUSIC_EDITORIAL_RULES}
9. KEYWORD_ARTE_EN: Una singola parola o breve frase in INGLESE (max 2 parole) che rappresenti il tema concettuale del giorno per una ricerca nel Metropolitan Museum of Art. Deve essere un concetto visivo evocativo (es. "solitude", "divine light", "triumph", "contemplation", "vanity"). NON usare nomi propri di persone.
10. ANNOTAZIONI: scegli 4-6 passaggi significativi lungo la home, o meno se il materiale non lo consente. Massimo una annotazione per sezione, evita sezioni consecutive se possibile, massimo 2 highlight; le altre underline. Scegli parole o espressioni di 2-4 parole che seguano il tema guida, non nomi, date o parole generiche. Copia letteralmente il testo esistente; target può essere breve_descrizione, citazione.testo, avvenimenti.0 (o altro indice), parola_giorno.definizione/etimologia/esempio/nota, santi.0.biografia (o altro indice), poesia.nota, bibbia.nota, musica.motivo. Non proporre poesia.testo o bibbia.testo: saranno recuperati dopo. Restituisci occurrence zero-based se il passaggio ricorre più volte. Una proposta non valida sarà semplicemente scartata dal server.

PAROLE RECENTI DA NON RIPETERE:
${recentWordExclusions || '- Nessuna parola storica disponibile: evita comunque i concetti generici elencati sopra.'}

POESIE RECENTI DA NON RIPETERE:
${recentPoemExclusions || '- Nessuno storico disponibile: scegli comunque un autore non ovvio e varia il canone.'}

CONSIGLI MUSICALI RECENTI DA NON RIPETERE:
${recentMusicExclusions || '- Nessuno storico disponibile: varia comunque genere, epoca e area geografica.'}

COERENZA EDITORIALE: parola_giorno deve illuminare una sfumatura concreta della citazione e del tema_guida; la poesia deve dialogare con il loro nucleo concettuale e la nota deve spiegare il collegamento; Bibbia, musica e keyword_arte_en devono seguire lo stesso asse citazione → tema. La scelta avviene prima per selected_quote_id, poi per tema, poi per parola/poesia/Bibbia/musica/arte. Non forzare riferimenti artificiali o didascalici alla figura in ogni sezione. Qualità e coerenza prevalgono sulla rigidità meccanica: conserva contenuti autentici meno ricchi quando una fonte secondaria fallisce, senza inventare né lasciare sezioni principali vuote; il santo indisponibile resta facoltativo.

Restituisci esclusivamente un unico oggetto JSON valido. Non aggiungere testo prima o dopo il JSON.

Restituisci questo JSON:
{
  "selected_quote_id": "Qxx",
  "quote_original_language": "it",
  "quote_translation_it": "",
  "tema_guida": "titolo editoriale, preferibilmente 3-7 parole, oppure null",
  "avvenimenti": [ "ANNO: Descrizione evento o brevetto..." ],
  "parola_giorno": { "parola": "...", "definizione": "...", "etimologia": "...", "esempio": "...", "nota": "..." },
  ${saintsJsonSchema},
  "bibbia": { "testo": "", "fonte": "...", "nota": "..." },
  "poesia": { "testo": "", "autore": "...", "fonte": "...", "nota": "..." },
  "musica": { "brano": "...", "autore": "...", "genere": "...", "motivo": "...", "chiave_ricerca": "..." },
  "keyword_arte_en": "...",
  "annotations": [ { "target": "...", "text": "...", "occurrence": 0, "style": "underline" } ]
}`;

    let generatedData: GeneratedDailyData | null = null;
    let lastGenerationError: unknown = null;
    let qualityFeedback = '';
    let fullGenerationAttempts = 0;
    let modelIndex = 0;

    while (
      !generatedData
      && fullGenerationAttempts < MAX_FULL_GENERATION_ATTEMPTS
      && modelIndex < modelCandidates.length
    ) {
      const modelName = modelCandidates[modelIndex];
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: getGeminiGenerationConfig(modelName),
      });

      const fullAttemptNumber = fullGenerationAttempts + 1;
      fullGenerationAttempts = fullAttemptNumber;

      try {
        const attemptResult = await generateWithBudget(
          model,
          modelName,
          `${prompt}${qualityFeedback}`,
          generationStartedAt,
          'Generazione editoriale quote-first Gemini...',
        );
        const editorialData = parseGeneratedEditorialContent(getGeneratedResponseText(attemptResult), vaticanSourceAvailable);
        let acceptedCandidate: GeneratedDailyData;
        try {
          acceptedCandidate = injectSelectedEditorialQuote(
            editorialData,
            authorSeed,
            editorialQuotes,
            dataDiOggiStr,
          );
        } catch (error) {
          throw new InvalidGeneratedJsonError(getSafeErrorMessage(error));
        }
        acceptedCandidate = {
          ...acceptedCandidate,
          santi: resolveGeneratedSaints(editorialData.santi, vaticanSaints, vaticanSourceAvailable),
        };
        const qualityIssues = validateEditorialQuality(acceptedCandidate, recentRows, forcedAuthor, vaticanSourceAvailable);
        const musicIssues = validateGeneratedMusic(acceptedCandidate.musica, getRecentMusicEntries(recentRows, dataIso), dataIso);
        const allQualityIssues = [...qualityIssues, ...musicIssues.map(({ message }) => message)];

        if (allQualityIssues.length > 0) {
          console.warn(`Rifiuto editoriale: ${allQualityIssues.join('; ')}; ${getGenerationTiming(generationStartedAt)}.`);

          if (qualityIssues.length === 0 || isWordOnlyQualityIssue(qualityIssues)) {
            try {
              let repairedCandidate = acceptedCandidate;
              if (qualityIssues.length > 0) {
                repairedCandidate = await regenerateDailyWord(
                  model,
                  modelName,
                  repairedCandidate,
                  dataDiOggiStr,
                  recentWordExclusions,
                  recentRows,
                  forcedAuthor,
                  vaticanSourceAvailable,
                  typeof repairedCandidate.parola_giorno?.parola === 'string'
                    ? repairedCandidate.parola_giorno.parola.trim()
                    : '',
                  generationStartedAt,
                );
                const postWordQualityIssues = validateEditorialQuality(repairedCandidate, recentRows, forcedAuthor, vaticanSourceAvailable);
                if (postWordQualityIssues.length > 0) {
                  throw new EditorialQualityError(postWordQualityIssues);
                }
              }
              const currentMusicIssues = validateGeneratedMusic(repairedCandidate.musica, getRecentMusicEntries(recentRows, dataIso), dataIso);
              if (currentMusicIssues.length > 0) {
                repairedCandidate = await regenerateDailyMusic(
                  model,
                  modelName,
                  repairedCandidate,
                  recentRows,
                  currentMusicIssues,
                  dataIso,
                  generationStartedAt,
                );
              }
              const finalQualityIssues = validateEditorialQuality(repairedCandidate, recentRows, forcedAuthor, vaticanSourceAvailable);
              const finalMusicIssues = validateGeneratedMusic(repairedCandidate.musica, getRecentMusicEntries(recentRows, dataIso), dataIso);
              if (finalQualityIssues.length || finalMusicIssues.length) {
                throw new EditorialQualityError([...finalQualityIssues, ...finalMusicIssues.map(({ message }) => message)]);
              }
              generatedData = repairedCandidate;
            } catch (error) {
              lastGenerationError = error;
              break;
            }
            console.info(`Contenuto completo mantenuto con le riparazioni mirate necessarie; ${getGenerationTiming(generationStartedAt)}.`);
            break;
          }

          lastGenerationError = new EditorialQualityError(allQualityIssues);
          if (
            fullGenerationAttempts >= MAX_FULL_GENERATION_ATTEMPTS
            || getGeminiAttemptTimeout(generationStartedAt) === null
          ) {
            break;
          }

          qualityFeedback = `\n\nLa proposta precedente è stata rifiutata perché ${allQualityIssues.join('; ')}. `
            + 'Rigenera l’intero JSON correggendo rigorosamente questi problemi.';
          await waitBeforeRetry(generationStartedAt, fullGenerationAttempts);
          continue;
        }

        generatedData = acceptedCandidate;
        console.info(`Contenuto generato con ${modelName} al tentativo completo ${fullAttemptNumber}; ${getGenerationTiming(generationStartedAt)}.`);
      } catch (error) {
        lastGenerationError = error;
        if (error instanceof GenerationBudgetError) {
          console.warn(`Budget Gemini esaurito prima di un nuovo tentativo; ${getGenerationTiming(generationStartedAt)}.`);
          break;
        }

        logTechnicalError('generazione completa', modelName, error, generationStartedAt);
        if (
          fullGenerationAttempts >= MAX_FULL_GENERATION_ATTEMPTS
          || (getGeminiAttemptTimeout(generationStartedAt) ?? 0) < GEMINI_MIN_FALLBACK_TIMEOUT_MS
        ) {
          break;
        }

        // Cycle primary -> fallback -> primary ... so transient 503/429
        // periods get several chances across genuinely different models.
        modelIndex = (modelIndex + 1) % modelCandidates.length;
        const fallbackModel = modelCandidates[modelIndex];
        logModel = fallbackModel;
        qualityFeedback = '';
        console.info(`Tentativo fallback Gemini... modello ${fallbackModel}; ${getGenerationTiming(generationStartedAt)}.`);
        await waitBeforeRetry(generationStartedAt, fullGenerationAttempts);
      }
    }

    if (!generatedData) {
      throw lastGenerationError instanceof Error
        ? lastGenerationError
        : new Error('Nessuna risposta ricevuta dal modello.');
    }
    const candidateForFinalization = generatedData;

    let finalizedData: GeneratedDailyData;
    let ceiWarning: string | null = null;
    try {
      generatedData = await finalizeGeneratedPoem(candidateForFinalization, {
        timeoutMs: 10_000,
        recentRecords: recentRows,
        discoverWorks: async (author) => {
          const [leCitazioni, wikiquote] = await Promise.all([
            fetchLeCitazioniCandidates(author, { fetch: leCitazioniFetch, timeoutMs: 8_000 }),
            fetchWikiquoteCandidates(author, { fetch: wikiquoteFetch, timeoutMs: 8_000 }),
          ]);
          return [...new Set([
            ...(leCitazioni.ok ? leCitazioni.candidates : []),
            ...(wikiquote.ok ? wikiquote.candidates : []),
          ].map((candidate) => candidate.source?.trim() ?? '').filter(Boolean))].slice(0, 6);
        },
      });
      // CEI finalization is failure-safe: a BibbiaEdu timeout/outage keeps
      // the generated bible content and only records a warning, it must
      // never abort the whole generation (22 Dec 2026 night run).
      finalizedData = await finalizeGeneratedBible(generatedData, {
        timeoutMs: 4_000,
        onWarning: (warning) => { ceiWarning = warning; },
      });
      const finalizedPoemText = typeof finalizedData.poesia?.testo === 'string' ? finalizedData.poesia.testo : '';
      console.info(`${finalizedPoemText.trim() ? 'Poesia autenticata da fonti server' : 'Poesia non reperita nemmeno nei fallback verificati'}${ceiWarning ? ', passaggio CEI 2008 non recuperato (avviso nel log di generazione)' : ' e passaggio BibbiaEdu CEI 2008 finalizzati'} prima dell'upsert; ${getGenerationTiming(generationStartedAt)}.`);
    } catch (error) {
      console.error(
        `Finalizzazione contenuti autenticati interrotta prima dell'upsert: ${getSafeErrorMessage(error)}`,
      );
      throw error;
    }

    const { annotations: proposedAnnotations, ...persistableData } = finalizedData;
    const automaticAnnotations = validateAutomaticProposals(finalizedData as unknown as Partial<DatiTaccuino>, proposedAnnotations);
    const data = {
      ...persistableData,
      tema_guida: normalizeGuidingTheme(finalizedData.tema_guida),
      // The date is derived from the route timezone, never from model prose.
      data_odierna: dataDiOggiStr,
    };

    const finalGenerationMode = await readGenerationMode();
    if (finalGenerationMode === 'manual') {
      const message = isVercelCron
        ? `Giornata ${dataIso} in modalità manuale; cron ignorato.`
        : 'Giornata manuale protetta. Rendila nuovamente automatica prima di rigenerarla.';
      console.info(message);
      return isVercelCron
        ? Response.json({ ok: true, skipped: true, reason: 'manual-day' })
        : new Response(message, { status: 409 });
    }

    const { data: existingAnnotations, error: annotationsReadError } = await supabase
      .from('contenuti_giornalieri').select('annotation_mode, annotations').eq('data', dataIso).maybeSingle();
    if (annotationsReadError) throw annotationsReadError;
    const { error } = await supabase.from('contenuti_giornalieri').upsert(
      {
        ...data,
        data: dataIso,
        generation_mode: 'automatic',
        annotation_mode: existingAnnotations ? annotationMode(existingAnnotations.annotation_mode) : 'auto',
        annotations: replaceAnnotationSet(existingAnnotations?.annotations, 'auto', automaticAnnotations),
      },
      { onConflict: 'data' }
    );

    if (error) {
      console.error("Errore Supabase durante upsert:", error);
      throw error;
    }

    console.info(`Salvataggio Supabase e /api/generate completati; ${getGenerationTiming(generationStartedAt)}.`);

    // Schedule only after the successful day upsert. Neither scheduling nor image work
    // may change the successful generation response.
    scheduleArchivePortraitVariant(dataIso, getGeneratedAuthor({ autore_giorno: finalizedData.autore_giorno }), supabase, after);

    await recordGenerationLog(supabase, {
      data: dataIso, source: logSource, outcome: 'success', model: logModel,
      // A soft CEI failure still succeeds, but stays visible in the log.
      error: ceiWarning ? `warning: ${ceiWarning}` : null,
      duration_ms: getElapsedGenerationMs(generationStartedAt),
    });
    return new Response('Successo!');
  } catch (err) {
    const message = getUserFacingGenerationError(err);

    console.error(`Errore fatale in /api/generate; ${getGenerationTiming(generationStartedAt)}:`, err);
    if (logSupabase) {
      await recordGenerationLog(logSupabase, {
        data: logDataIso, source: logSource, outcome: 'failure', model: logModel,
        error: getSafeErrorMessage(err), duration_ms: getElapsedGenerationMs(generationStartedAt),
      });
    }
    return new Response(message, { status: 500 });
  }
}

// Vercel Cron calls this route with GET and the server-only CRON_SECRET.
// Manual generation is POST-only so a top-level cross-site GET cannot mutate content.
export async function GET(request: Request) {
  return handleGenerate(request, false);
}

export async function POST(request: Request) {
  return handleGenerate(request, true);
}
