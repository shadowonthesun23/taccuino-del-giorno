import { verifyPoemWithWikisource } from './content-verifier/wikisource.ts';
import type { PoemVerificationInput, VerificationResult, VerifierOptions } from './content-verifier/types.ts';

type GeneratedPoem = { testo?: unknown; autore?: unknown; fonte?: unknown; nota?: unknown };
type GeneratedWithPoem = Record<string, unknown> & { poesia?: GeneratedPoem };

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
  if (result.status === 'error' || !options.repairPoem) {
    throw new PoemFinalizationError(`Finalizzazione poesia fallita: ${result.reason}`);
  }

  const repaired = await options.repairPoem(data.poesia ?? {});
  const repairedData = { ...data, poesia: repaired } as T;
  const second = await verify(inputFrom(repairedData), options);
  if (second.status !== 'verified' || !second.matchedText) {
    throw new PoemFinalizationError(`Finalizzazione poesia fallita dopo il repair: ${second.reason}`);
  }
  return { ...repairedData, poesia: { ...repaired, testo: second.matchedText } } as T & { poesia: GeneratedPoem & { testo: string } };
}
