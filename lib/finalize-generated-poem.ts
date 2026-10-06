import { retrievePoemFromWikisource, type PoemRetrievalInput, type PoemRetrievalOptions, type PoemRetrievalResult } from './content-verifier/wikisource.ts';
import { retrievePoemFromWikiquote } from './content-verifier/wikiquote-poem.ts';
import { retrievePoemFromGutenberg } from './content-verifier/gutenberg-poem.ts';
import { isEligiblePoemIdentity } from './poem-eligibility.ts';
import {
  normalizePoemText,
  POEM_AUTHOR_COOLDOWN_DAYS,
  POEM_WORK_COOLDOWN_DAYS,
  type PoemHistoryRecord,
} from './poem-history.ts';

type GeneratedPoem = { testo?: unknown; autore?: unknown; fonte?: unknown; nota?: unknown };
type GeneratedWithPoem = Record<string, unknown> & {
  tema_guida?: unknown;
  parola_giorno?: { parola?: unknown };
  poesia?: GeneratedPoem;
};

function emptyPoem(): { testo: string; autore: string; fonte: string; nota: string } {
  return { testo: '', autore: '', fonte: '', nota: '' };
}

function normalizePoemIdentity(value: unknown): string {
  return typeof value === 'string'
    ? value.normalize('NFKC').toLocaleLowerCase('it').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    : '';
}

function preservesProposedPoem(poem: GeneratedPoem, author: string, source: string): boolean {
  const proposedAuthor = normalizePoemIdentity(poem.autore);
  const resolvedAuthor = normalizePoemIdentity(author);
  if (!proposedAuthor || proposedAuthor !== resolvedAuthor) return false;

  const proposedSource = normalizePoemIdentity(poem.fonte);
  const resolvedSource = normalizePoemIdentity(source);
  return Boolean(proposedSource && proposedSource === resolvedSource);
}

export class PoemFinalizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PoemFinalizationError';
  }
}

type Retriever = (
  input: PoemRetrievalInput,
  options?: PoemRetrievalOptions,
) => Promise<PoemRetrievalResult>;

type Options = PoemRetrievalOptions & {
  retrievePoem?: Retriever;
  retrieveWikiquotePoem?: Retriever;
  retrieveGutenbergPoem?: Retriever;
};

function normalizeLines(value: unknown): string[] {
  return typeof value === 'string'
    ? value.split(/\r?\n/u).map((line) => line.replace(/[\t ]+/gu, ' ').trim()).filter(Boolean)
    : [];
}

function thematicTerms(input: PoemRetrievalInput): string[] {
  return [...new Set(`${input.theme} ${input.word} ${input.note}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLocaleLowerCase('it-IT')
    .match(/[a-zà-ÿ]{4,}/gu) ?? [])];
}

function archivedExcerpt(text: unknown, terms: string[]): string | null {
  const lines = normalizeLines(text);
  if (lines.length < 5) return null;
  if (lines.length <= 10) return lines.join('\n');

  const size = 8;
  let bestStart = 0;
  let bestScore = -1;
  for (let start = 0; start + size <= lines.length; start += 1) {
    const key = normalizePoemText(lines.slice(start, start + size).join(' '));
    const score = terms.reduce((total, term) => total + (key.includes(normalizePoemText(term)) ? 1 : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      bestStart = start;
    }
  }
  return lines.slice(bestStart, bestStart + size).join('\n');
}

function archivedFallback(
  records: PoemHistoryRecord[] | null | undefined,
  input: PoemRetrievalInput,
  minimumAge: number,
): { text: string; author: string; source: string; note: string } | null {
  const terms = thematicTerms(input);
  const ranked = (records ?? []).slice(minimumAge)
    .map((record, index) => {
      const author = typeof record.poesia?.autore === 'string' ? record.poesia.autore.trim() : '';
      const source = typeof record.poesia?.fonte === 'string' ? record.poesia.fonte.trim() : '';
      if (!isEligiblePoemIdentity(author, source)) return null;
      const text = archivedExcerpt(record.poesia?.testo, terms);
      if (!text) return null;
      const note = typeof record.poesia?.nota === 'string' ? record.poesia.nota.trim() : '';
      const haystack = normalizePoemText(`${source} ${text} ${note}`);
      const score = terms.reduce((total, term) => total + (haystack.includes(normalizePoemText(term)) ? 100 : 0), 0) - index;
      return { text, author, source, note, score };
    })
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))
    .sort((left, right) => right.score - left.score);

  return ranked[0] ?? null;
}

function applyVerified<T extends GeneratedWithPoem>(
  data: T,
  poem: GeneratedPoem,
  result: PoemRetrievalResult,
  replacementNote = '',
): T & { poesia: GeneratedPoem & { testo: string } } {
  return {
    ...data,
    poesia: {
      ...poem,
      testo: result.text,
      autore: result.author,
      fonte: result.source,
      nota: preservesProposedPoem(poem, result.author, result.source)
        ? poem.nota
        : replacementNote,
    },
  } as T & { poesia: GeneratedPoem & { testo: string } };
}

function verified(result: PoemRetrievalResult): boolean {
  return result.status === 'verified'
    && Boolean(result.text && result.author && result.source)
    && isEligiblePoemIdentity(result.author, result.source);
}

export async function finalizeGeneratedPoem<T extends GeneratedWithPoem>(
  data: T,
  options: Options = {},
): Promise<T & { poesia: GeneratedPoem & { testo: string } }> {
  const poem = data.poesia ?? {};
  const retrievalInput: PoemRetrievalInput = {
    author: typeof poem.autore === 'string' ? poem.autore : '',
    source: typeof poem.fonte === 'string' ? poem.fonte : '',
    theme: typeof data.tema_guida === 'string' ? data.tema_guida : '',
    word: typeof data.parola_giorno?.parola === 'string' ? data.parola_giorno.parola : '',
    note: typeof poem.nota === 'string' ? poem.nota : '',
  };
  const retrieve = options.retrievePoem ?? retrievePoemFromWikisource;
  const retrievalOptions = { ...options };
  delete retrievalOptions.retrievePoem;
  delete retrievalOptions.retrieveWikiquotePoem;
  delete retrievalOptions.retrieveGutenbergPoem;

  try {
    const result = await retrieve(retrievalInput, retrievalOptions);
    if (verified(result)) return applyVerified(data, poem, result);
    console.warn(`Poesia non risolta su Wikisource (${result.reason}); provo le fonti di fallback.`);
  } catch (error) {
    console.warn(`Wikisource poesia non disponibile; provo i fallback: ${error instanceof Error ? error.message : 'errore sconosciuto'}`);
  }

  // Custom retrievers used by unit tests stay isolated unless a custom fallback is explicitly supplied.
  if (!options.retrievePoem || options.retrieveWikiquotePoem) {
    try {
      const wikiquoteResult = await (options.retrieveWikiquotePoem ?? retrievePoemFromWikiquote)(
        retrievalInput,
        retrievalOptions,
      );
      if (verified(wikiquoteResult)) return applyVerified(data, poem, wikiquoteResult);
      console.info(`Fallback poesia Wikiquote non risolutivo (${wikiquoteResult.reason}).`);
    } catch (error) {
      console.warn(`Fallback poesia Wikiquote non disponibile: ${error instanceof Error ? error.message : 'errore sconosciuto'}`);
    }
  }

  if (!options.retrievePoem || options.retrieveGutenbergPoem) {
    try {
      const gutenbergResult = await (options.retrieveGutenbergPoem ?? retrievePoemFromGutenberg)(
        retrievalInput,
        retrievalOptions,
      );
      if (verified(gutenbergResult)) return applyVerified(data, poem, gutenbergResult);
      console.info(`Fallback poesia Project Gutenberg non risolutivo (${gutenbergResult.reason}).`);
    } catch (error) {
      console.warn(`Fallback poesia Project Gutenberg non disponibile: ${error instanceof Error ? error.message : 'errore sconosciuto'}`);
    }
  }

  const archiveStrict = archivedFallback(options.recentRecords, retrievalInput, POEM_WORK_COOLDOWN_DAYS);
  if (archiveStrict) {
    console.warn('Poesia esterna non reperita: riuso controllato di una poesia verificata oltre il cooldown opera.');
    return applyVerified(data, poem, {
      status: 'verified',
      text: archiveStrict.text,
      author: archiveStrict.author,
      source: archiveStrict.source,
      sourceUrl: null,
      reason: 'verified_archive_fallback',
    }, archiveStrict.note);
  }

  const archiveAuthorSafe = archivedFallback(options.recentRecords, retrievalInput, POEM_AUTHOR_COOLDOWN_DAYS);
  if (archiveAuthorSafe) {
    console.warn('Poesia esterna non reperita: riuso d’archivio oltre il cooldown autore per evitare una sezione vuota.');
    return applyVerified(data, poem, {
      status: 'verified',
      text: archiveAuthorSafe.text,
      author: archiveAuthorSafe.author,
      source: archiveAuthorSafe.source,
      sourceUrl: null,
      reason: 'verified_archive_relaxed_work_fallback',
    }, archiveAuthorSafe.note);
  }

  const archiveEmergency = archivedFallback(options.recentRecords, retrievalInput, 0);
  if (archiveEmergency) {
    console.warn('Poesia esterna non reperita: fallback d’archivio di emergenza per non lasciare la sezione vuota.');
    return applyVerified(data, poem, {
      status: 'verified',
      text: archiveEmergency.text,
      author: archiveEmergency.author,
      source: archiveEmergency.source,
      sourceUrl: null,
      reason: 'verified_archive_emergency_fallback',
    }, archiveEmergency.note);
  }

  console.warn('Nessuna poesia autenticata né poesia verificata in archivio: contenuto poesia lasciato vuoto senza bloccare la giornata.');
  return { ...data, poesia: emptyPoem() } as T & { poesia: GeneratedPoem & { testo: string } };
}
