import { verifyPoemWithWikisource } from './content-verifier/wikisource.ts';
import type { PoemVerificationInput, VerificationResult, VerifierOptions } from './content-verifier/types.ts';

type GeneratedPoem = { testo?: unknown; autore?: unknown; fonte?: unknown; nota?: unknown };
type GeneratedWithPoem = Record<string, unknown> & { poesia?: GeneratedPoem };

function emptyPoem(): { testo: string; autore: string; fonte: string; nota: string } {
  return { testo: '', autore: '', fonte: '', nota: '' };
}

export class PoemFinalizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PoemFinalizationError';
  }
}

type Options = VerifierOptions & {
  verifyPoem?: (input: PoemVerificationInput, options?: VerifierOptions) => Promise<VerificationResult>;
  repairPoem?: (rejectedPoem: GeneratedPoem) => Promise<GeneratedPoem>;
};

function inputFrom(data: GeneratedWithPoem): PoemVerificationInput {
  return {
    text: typeof data.poesia?.testo === 'string' ? data.poesia.testo : '',
    author: typeof data.poesia?.autore === 'string' ? data.poesia.autore : '',
    source: typeof data.poesia?.fonte === 'string' ? data.poesia.fonte : '',
  };
}

export async function finalizeGeneratedPoem<T extends GeneratedWithPoem>(data: T, options: Options = {}): Promise<T & { poesia: GeneratedPoem & { testo: string } }> {
  const verify = options.verifyPoem ?? verifyPoemWithWikisource;
  const result = await verify(inputFrom(data), options);
  if (result.status === 'verified' && result.matchedText) {
    return { ...data, poesia: { ...data.poesia, testo: result.matchedText } } as T & { poesia: GeneratedPoem & { testo: string } };
  }
  if (result.status === 'error') {
    console.warn('Wikisource non disponibile per la poesia; contenuto poesia lasciato vuoto e generazione prosegue.');
    return { ...data, poesia: emptyPoem() } as T & { poesia: GeneratedPoem & { testo: string } };
  }
  if (!options.repairPoem) {
    console.warn('Poesia non verificabile su Wikisource dopo il repair; contenuto poesia lasciato vuoto e generazione prosegue.');
    return { ...data, poesia: emptyPoem() } as T & { poesia: GeneratedPoem & { testo: string } };
  }

  let repaired: GeneratedPoem;
  try {
    repaired = await options.repairPoem(data.poesia ?? {});
  } catch (error) {
    console.warn(`Repair poesia non disponibile; contenuto poesia lasciato vuoto e generazione prosegue: ${error instanceof Error ? error.message : 'errore sconosciuto'}`);
    return { ...data, poesia: emptyPoem() } as T & { poesia: GeneratedPoem & { testo: string } };
  }
  const repairedData = { ...data, poesia: repaired } as T;
  const second = await verify(inputFrom(repairedData), options);
  if (second.status === 'error') {
    console.warn('Wikisource non disponibile per la poesia; contenuto poesia lasciato vuoto e generazione prosegue.');
    return { ...data, poesia: emptyPoem() } as T & { poesia: GeneratedPoem & { testo: string } };
  }
  if (!second.matchedText) {
    console.warn('Poesia non verificabile su Wikisource dopo il repair; contenuto poesia lasciato vuoto e generazione prosegue.');
    return { ...data, poesia: emptyPoem() } as T & { poesia: GeneratedPoem & { testo: string } };
  }
  return { ...repairedData, poesia: { ...repaired, testo: second.matchedText } } as T & { poesia: GeneratedPoem & { testo: string } };
}
