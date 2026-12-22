import {
  fetchCei2008Passage,
  type Cei2008PassageResult,
  type FetchCei2008Options,
} from './cei2008.ts';

export interface GeneratedBibleContent extends Record<string, unknown> {
  testo?: unknown;
  fonte?: unknown;
  nota?: unknown;
}

export interface GeneratedContentWithBible extends Record<string, unknown> {
  bibbia?: GeneratedBibleContent;
}

type FetchPassage = (
  reference: string,
  options?: FetchCei2008Options,
) => Promise<Cei2008PassageResult>;

export interface FinalizeGeneratedBibleOptions extends FetchCei2008Options {
  fetchPassage?: FetchPassage;
  /** Total attempts for transient (http_error) failures. Default 2. */
  maxAttempts?: number;
  /** Pause between attempts. Default 500 ms. */
  retryDelayMs?: number;
  /**
   * Called when CEI retrieval ultimately fails and the generated bible
   * content is kept as-is, so callers can record a warning (e.g. in the
   * generation log) without aborting the whole generation.
   */
  onWarning?: (warning: string) => void;
}

// Kept for backwards compatibility with existing imports/tests. Finalization
// no longer throws this: a BibbiaEdu outage must not kill a whole day's
// generation (22 Dec 2026 night run died here on a fetch timeout).
export class Cei2008FinalizationError extends Error {
  readonly code: Extract<Cei2008PassageResult, { ok: false }>['error']['code'];
  readonly reference: string | null;

  constructor(
    code: Cei2008FinalizationError['code'],
    reference: string | null,
    detail: string,
  ) {
    super(`Finalizzazione CEI 2008 fallita (${code}): ${detail}`);
    this.name = 'Cei2008FinalizationError';
    this.code = code;
    this.reference = reference;
  }
}

const DEFAULT_TIMEOUT_MS = 4_000;
const DEFAULT_MAX_ATTEMPTS = 2;
const DEFAULT_RETRY_DELAY_MS = 500;

function wait(ms: number): Promise<void> {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

/**
 * Replace the generated bible text with the authentic CEI 2008 passage.
 *
 * Failure-safe by design: transient HTTP failures (including timeouts) are
 * retried once with a short per-attempt timeout; if retrieval still fails —
 * or the reference/structure is unusable — the generated bible content is
 * returned unchanged (in the generation pipeline its `testo` is empty and
 * `fonte` is the bare reference, so the day simply saves without the CEI
 * text) and a warning is logged/reported via `onWarning`. This step must
 * never abort the whole generation.
 */
export async function finalizeGeneratedBible<T extends GeneratedContentWithBible>(
  generatedData: T,
  options: FinalizeGeneratedBibleOptions = {},
): Promise<T & { bibbia: GeneratedBibleContent & { testo: string; fonte: string } }> {
  const generatedReference = typeof generatedData.bibbia?.fonte === 'string'
    ? generatedData.bibbia.fonte.trim()
    : '';
  const {
    fetchPassage = fetchCei2008Passage,
    maxAttempts = DEFAULT_MAX_ATTEMPTS,
    retryDelayMs = DEFAULT_RETRY_DELAY_MS,
    onWarning,
    ...fetchOptions
  } = options;
  const attempts = Math.max(1, Math.floor(maxAttempts) || 1);
  const timeoutMs = fetchOptions.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  let lastFailure: Extract<Cei2008PassageResult, { ok: false }> | null = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    let passage: Cei2008PassageResult;
    try {
      passage = await fetchPassage(generatedReference, { ...fetchOptions, timeoutMs });
    } catch (error) {
      // fetchCei2008Passage already converts failures into a result; this
      // guards against any unexpected throw from an injected fetcher.
      passage = {
        ok: false,
        reference: generatedReference || null,
        text: null,
        verses: [],
        sourceUrl: null,
        sourceName: 'BibbiaEdu — CEI 2008',
        error: {
          code: 'http_error',
          message: error instanceof Error ? error.message : 'Richiesta BibbiaEdu non riuscita.',
        },
      };
    }

    if (passage.ok) {
      return {
        ...generatedData,
        bibbia: {
          ...generatedData.bibbia,
          testo: passage.text,
          fonte: `${passage.reference} — CEI 2008`,
        },
      };
    }

    lastFailure = passage;
    // Only transient transport failures are worth a retry; an invalid
    // reference or a changed source structure will not heal in 500 ms.
    if (passage.error.code !== 'http_error' || attempt >= attempts) break;
    await wait(retryDelayMs);
  }

  const warning = `Finalizzazione CEI 2008 non riuscita (${lastFailure?.error.code ?? 'http_error'}): `
    + `${lastFailure?.error.message ?? 'errore sconosciuto'} — `
    + 'giornata salvata con il contenuto biblico generato, senza testo CEI verificato.';
  console.warn(warning);
  try {
    onWarning?.(warning);
  } catch {
    // Warning reporting must never break generation either.
  }

  return {
    ...generatedData,
    bibbia: {
      ...generatedData.bibbia,
      testo: typeof generatedData.bibbia?.testo === 'string' ? generatedData.bibbia.testo : '',
      fonte: generatedReference,
    },
  };
}
