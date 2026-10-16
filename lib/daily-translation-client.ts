import type { DatiTaccuino, LanguageCode } from './types.ts';
import { extractTranslatableText, rebuildTranslatedData } from './daily-translation.ts';

// Shared by the public Home and the prototype. Cache the provider's text slots,
// not a stale copy of artwork, library or other untranslated editorial data.
const cache = new Map<string, string[]>();
const pending = new Map<string, Promise<string[]>>();

export async function loadDailyTranslation(original: DatiTaccuino, language: LanguageCode): Promise<DatiTaccuino> {
  if (language === 'IT') return original;
  const testi = extractTranslatableText(original);
  const key = JSON.stringify([language, original.data, testi]);
  let result = cache.get(key);
  if (!result) {
    let request = pending.get(key);
    if (!request) {
      request = (async () => {
        const response = await fetch('/api/traduci', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ testi, targetLang: language }) });
        if (!response.ok) throw new Error('Traduzione non disponibile.');
        const { traduzioni } = await response.json() as { traduzioni?: unknown };
        if (!Array.isArray(traduzioni) || traduzioni.length !== testi.length || !traduzioni.every(value => typeof value === 'string')) throw new Error('Traduzione non disponibile.');
        cache.set(key, traduzioni);
        if (cache.size > 32) cache.delete(cache.keys().next().value!);
        return traduzioni as string[];
      })();
      pending.set(key, request);
    }
    try { result = await request; } finally { if (pending.get(key) === request) pending.delete(key); }
  }
  return rebuildTranslatedData(original, result);
}
