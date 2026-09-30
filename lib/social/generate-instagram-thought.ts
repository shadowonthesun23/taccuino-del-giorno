import 'server-only';

import { GoogleGenerativeAI, SchemaType } from '@google/generative-ai';
import type { InstagramDay, InstagramStyle } from './instagram';
import { instagramThoughtPrompt, validateInstagramThought } from './instagram-thought';

export type ThoughtErrorCode = 'ai_not_configured' | 'provider_unavailable' | 'provider_error'
  | 'provider_quota' | 'empty_response' | 'invalid_response' | 'timeout' | 'day_unavailable';
const ERRORS: Record<ThoughtErrorCode, { status: number; message: string }> = {
  ai_not_configured: { status: 503, message: 'Generazione non configurata: manca la chiave AI sul server.' },
  provider_unavailable: { status: 503, message: 'Il servizio AI non è disponibile. Riprova più tardi.' },
  provider_error: { status: 502, message: 'Il servizio AI ha rifiutato la richiesta. Verifica la configurazione server.' },
  provider_quota: { status: 429, message: 'Quota del servizio AI esaurita o limite di richieste raggiunto. Riprova più tardi.' },
  empty_response: { status: 502, message: 'Il servizio AI non ha restituito un pensiero. Riprova.' },
  invalid_response: { status: 422, message: 'La risposta AI non contiene un pensiero valido per lo stile scelto. Riprova.' },
  timeout: { status: 504, message: 'La generazione ha superato il tempo disponibile. Riprova.' },
  day_unavailable: { status: 503, message: 'Impossibile leggere i materiali della giornata. Riprova.' },
};

export class InstagramThoughtError extends Error {
  readonly status: number;
  readonly code: ThoughtErrorCode;
  readonly providerStatus?: number;
  constructor(code: ThoughtErrorCode, providerStatus?: number) {
    super(`${ERRORS[code].message} La caption resta disponibile.`);
    this.code = code;
    this.providerStatus = providerStatus;
    this.status = ERRORS[code].status;
  }
}

export function classifyThoughtProviderError(error: unknown): InstagramThoughtError {
  if (error instanceof InstagramThoughtError) return error;
  const detail = error && typeof error === 'object' ? error as { status?: unknown; name?: unknown; message?: unknown } : {};
  const status = typeof detail.status === 'number' ? detail.status : undefined;
  if (status === 408 || status === 504 || detail.name === 'AbortError' || detail.name === 'TimeoutError'
    || (typeof detail.message === 'string' && /abort|timed?\s*out|timeout/iu.test(detail.message))) return new InstagramThoughtError('timeout', status);
  if (status === 429) return new InstagramThoughtError('provider_quota', status);
  if (status !== undefined) return new InstagramThoughtError(status >= 500 ? 'provider_unavailable' : 'provider_error', status);
  if (typeof detail.message === 'string' && /fetch|network|econn|enotfound|socket/iu.test(detail.message)) return new InstagramThoughtError('provider_unavailable');
  return new InstagramThoughtError('provider_error', status);
}

export function parseInstagramThoughtResponse(raw: string, day: InstagramDay, style: InstagramStyle) {
  if (!raw.trim()) throw new InstagramThoughtError('empty_response');
  // Accept a JSON fence without accepting arbitrary prose or attempting to repair invented facts.
  const json = raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/iu, '$1');
  let parsed: unknown;
  try { parsed = JSON.parse(json); } catch { throw new InstagramThoughtError('invalid_response'); }
  const value = parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'thought' in parsed ? parsed.thought : undefined;
  if (typeof value === 'string' && !value.trim()) throw new InstagramThoughtError('empty_response');
  const thought = validateInstagramThought(value, day, style);
  if (!thought) throw new InstagramThoughtError('invalid_response');
  return thought;
}

export async function generateInstagramThought(day: InstagramDay, style: InstagramStyle) {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new InstagramThoughtError('ai_not_configured');
  // Same SDK, key, default and alternate model as the existing /api/generate infrastructure.
  const models = [...new Set([process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash', 'gemini-3.5-flash-lite'])];
  const ai = new GoogleGenerativeAI(key);
  const startedAt = Date.now();
  for (let index = 0; index < models.length; index++) {
    const modelName = models[index];
    const remainingMs = 35_000 - (Date.now() - startedAt);
    if (remainingMs <= 0) throw new InstagramThoughtError('timeout');
    const controller = new AbortController();
    const timeoutMs = Math.min(index === 0 && models.length > 1 ? 25_000 : 35_000, remainingMs);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const model = ai.getGenerativeModel({
        model: modelName,
        generationConfig: {
          responseMimeType: 'application/json', temperature: 0.85, maxOutputTokens: 4096,
          responseSchema: { type: SchemaType.OBJECT, properties: { thought: { type: SchemaType.STRING } }, required: ['thought'] },
        },
      });
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new InstagramThoughtError('timeout')); }, timeoutMs);
      });
      const result = await Promise.race([
        model.generateContent(instagramThoughtPrompt(day, style), { timeout: timeoutMs, signal: controller.signal }), deadline,
      ]);
      // response.text() can throw for blocked candidates: treat it as an invalid response, not a network failure.
      let raw: string;
      try { raw = result.response.text(); } catch { throw new InstagramThoughtError('invalid_response'); }
      const thought = parseInstagramThoughtResponse(raw, day, style);
      console.info('[social/thought]', { success: true, model: modelName, attempt: index + 1 });
      return thought;
    } catch (error) {
      const failure = classifyThoughtProviderError(error);
      // Never log raw SDK errors: they can include URLs, credentials or generated content.
      console.warn('[social/thought]', { success: false, code: failure.code, providerStatus: failure.providerStatus, model: modelName, attempt: index + 1 });
      const retryable = ['provider_unavailable', 'provider_quota', 'timeout'].includes(failure.code);
      if (!retryable || index === models.length - 1) throw failure;
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  }
  throw new InstagramThoughtError('provider_unavailable');
}
