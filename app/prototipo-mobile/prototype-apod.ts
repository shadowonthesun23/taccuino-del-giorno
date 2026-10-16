import { isValidApodData } from '../../lib/apod.ts';
import type { ApodData, LanguageCode } from '../../lib/types.ts';

const cache = new Map<string, ApodData>();
const pending = new Map<string, Promise<ApodData | null>>();

// The public Home's endpoint and validator, shared by the summary and reader.
// No independent NASA lookup or translation request in the prototype.
export function loadPrototypeApod(date: string): Promise<ApodData | null> {
  const cached = cache.get(date);
  if (cached) return Promise.resolve(cached);
  const current = pending.get(date);
  if (current) return current;
  const request = (async () => {
    const read = async (refresh = false) => {
      try {
        const response = await fetch(`/api/apod?data=${encodeURIComponent(date)}${refresh ? '&refresh=1' : ''}`, { cache: 'no-store' });
        if (!response.ok || response.status === 204) return null;
        const payload: unknown = await response.json();
        return isValidApodData(payload) && payload.date === date ? payload : null;
      } catch { return null; }
    };
    const apod = await read() ?? await read(true);
    if (apod) {
      cache.set(date, apod);
      if (cache.size > 8) cache.delete(cache.keys().next().value!);
    }
    return apod;
  })();
  pending.set(date, request);
  void request.finally(() => { if (pending.get(date) === request) pending.delete(date); });
  return request;
}

export function getPrototypeApodContent(apod: ApodData | null, language: LanguageCode, override?: string) {
  const title = apod?.title_en || apod?.title_it || '';
  const translatedTitle = language === 'IT' && apod?.title_it !== title ? apod?.title_it || '' : '';
  return {
    title, translatedTitle,
    image: override || (apod?.media_type === 'video' ? apod.thumbnail_url : apod?.thumbnail_url || apod?.url) || '',
    explanation: (language === 'IT' ? apod?.explanation_it : apod?.explanation_en) || apod?.explanation_en || '',
  };
}
