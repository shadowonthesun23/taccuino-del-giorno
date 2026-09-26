import { retrievePoemFromWikisource, type PoemRetrievalInput, type PoemRetrievalOptions } from './content-verifier/wikisource.ts';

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
  if (proposedAuthor && resolvedAuthor && proposedAuthor !== resolvedAuthor) return false;

  const proposedSource = normalizePoemIdentity(poem.fonte);
  const resolvedSource = normalizePoemIdentity(source);
  if (!proposedSource || !resolvedSource) return true;
  return proposedSource === resolvedSource
    || proposedSource.includes(resolvedSource)
    || resolvedSource.includes(proposedSource);
}

export class PoemFinalizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PoemFinalizationError';
  }
}

type Options = PoemRetrievalOptions & {
  retrievePoem?: (input: PoemRetrievalInput, options?: PoemRetrievalOptions) => Promise<Awaited<ReturnType<typeof retrievePoemFromWikisource>>>;
};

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
  const { retrievePoem: _retrievePoem, ...retrievalOptions } = options;

  try {
    const result = await retrieve(retrievalInput, retrievalOptions);
    if (result.status === 'verified' && result.text && result.author && result.source) {
      return {
        ...data,
        poesia: {
          ...poem,
          testo: result.text,
          autore: result.author,
          fonte: result.source,
          nota: preservesProposedPoem(poem, result.author, result.source)
            ? poem.nota
            : '',
        },
      } as T & { poesia: GeneratedPoem & { testo: string } };
    }
    if (result.status === 'error') {
      console.warn(`Wikisource non disponibile per la poesia; contenuto poesia lasciato vuoto e generazione prosegue: ${result.reason}`);
    } else {
      console.warn('Poesia autentica non trovata su Wikisource; contenuto poesia lasciato vuoto e generazione prosegue.');
    }
  } catch (error) {
    console.warn(`Retrieval poesia non disponibile; contenuto poesia lasciato vuoto e generazione prosegue: ${error instanceof Error ? error.message : 'errore sconosciuto'}`);
  }

  return { ...data, poesia: emptyPoem() } as T & { poesia: GeneratedPoem & { testo: string } };
}
