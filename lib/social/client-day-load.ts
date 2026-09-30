import { isValidIsoDate } from '../manual-day.ts';
import type { InstagramDay } from './instagram';

export const SOCIAL_OPEN_ERROR = 'Non riesco ad aprire la giornata.';
type LoadStage = 'effect_entered' | 'initial_date_ready' | 'fetch_start' | 'response_received' | 'parsing_succeeded' | 'state_updated' | 'load_failed';
export type SocialLoadEvent = { stage: LoadStage; code?: string; status?: number };
export function socialClientLog(event: SocialLoadEvent | { stage: 'mounted' | 'render_failed' }) {
  if (process.env.NODE_ENV === 'development') console.info('[social/client]', event);
}

export function initializeSocialDate(value: string) {
  // The server already resolved Europe/Rome: no browser Intl, storage or local timezone needed here.
  if (!isValidIsoDate(value)) throw new Error('initial_date_invalid');
  return value;
}

export type SocialLoadOptions = {
  fetcher?: typeof fetch;
  createController?: () => AbortController | undefined;
  timeoutMs?: number;
  onEvent?: (event: SocialLoadEvent) => void;
  onController?: (controller: AbortController | undefined) => void;
};

/** A rejection deadline covers fetch AND JSON parsing, even when abort is absent or ineffective. */
export async function loadSocialClientDay(date: string, options: SocialLoadOptions = {}) {
  let controller: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const emit = options.onEvent || (() => {});
  const abort = () => { try { controller?.abort(); } catch { /* Deadline still settles the load. */ } };
  try {
    emit({ stage: 'effect_entered' });
    initializeSocialDate(date);
    emit({ stage: 'initial_date_ready' });
    const createController = options.createController || (() => typeof AbortController === 'function' ? new AbortController() : undefined);
    controller = createController();
    options.onController?.(controller);
    const fetcher = options.fetcher || (typeof fetch === 'function' ? fetch : undefined);
    if (!fetcher) throw new Error('fetch_unavailable');
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => { abort(); reject(new Error('load_timeout')); }, options.timeoutMs ?? 25_000);
    });
    const operation = (async () => {
      emit({ stage: 'fetch_start' });
      const response = await fetcher(`/api/social/instagram/day?data=${encodeURIComponent(date)}`, {
        cache: 'no-store', credentials: 'same-origin', ...(controller ? { signal: controller.signal } : {}),
      });
      emit({ stage: 'response_received', status: response.status });
      if (response.status === 401 || response.status === 403) return null;
      if (!response.ok) throw new Error('response_error');
      const payload: unknown = await response.json();
      if (!payload || typeof payload !== 'object' || !('date' in payload) || payload.date !== date
        || !('data' in payload) || !payload.data || typeof payload.data !== 'object'
        || !('authorMetadata' in payload) || !payload.authorMetadata || typeof payload.authorMetadata !== 'object') throw new Error('response_invalid');
      emit({ stage: 'parsing_succeeded' });
      return payload as InstagramDay;
    })();
    return await Promise.race([operation, deadline]);
  } catch (cause) {
    const knownCodes = ['initial_date_invalid', 'fetch_unavailable', 'load_timeout', 'response_error', 'response_invalid'];
    const code = cause instanceof Error && knownCodes.includes(cause.message) ? cause.message : 'client_load_error';
    emit({ stage: 'load_failed', code });
    throw new Error(SOCIAL_OPEN_ERROR);
  } finally { clearTimeout(timer); abort(); }
}

export function startSocialClientLoad(date: string, callbacks: {
  onDay: (day: InstagramDay | null) => void; onError: (message: string) => void;
  onFinished: () => void; onUnauthorized: () => void;
}, options: SocialLoadOptions = {}) {
  let active = true;
  let controller: AbortController | undefined;
  const emit = options.onEvent || socialClientLog;
  void loadSocialClientDay(date, { ...options, onController: value => { controller = value; }, onEvent: event => { if (active) emit(event); } })
    .then(day => {
      if (!active) return;
      if (!day) { callbacks.onUnauthorized(); return; }
      callbacks.onDay(day);
      emit({ stage: 'state_updated' });
    }).catch(() => { if (active) callbacks.onError(SOCIAL_OPEN_ERROR); })
    .finally(() => { if (active) callbacks.onFinished(); });
  return () => { active = false; try { controller?.abort(); } catch { /* No stale state updates. */ } };
}
