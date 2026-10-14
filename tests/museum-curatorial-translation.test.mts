import assert from 'node:assert/strict';
import test from 'node:test';
import { getMuseumTranslationBatches, localizeMuseumCuratorialObservation } from '../lib/museum-curatorial-translation.ts';
import { MUSEUM_GUIDED_OBSERVATIONS, type MuseumGuidedObservation } from '../lib/museum-guided-observation.ts';
import type { CachedMuseumObservation } from '../lib/museum-curatorial-prefetch.ts';

const base = MUSEUM_GUIDED_OBSERVATIONS['chase-gathering-autumn-flowers']!;

test('Italian content stays original and does not call DeepL', async () => {
  const payload: CachedMuseumObservation = { detail: base };
  const result = await localizeMuseumCuratorialObservation(payload, 'IT', (() => {
    throw new Error('The original must not be translated');
  }) as typeof fetch);
  assert.equal(result, payload);
  assert.deepEqual(getMuseumTranslationBatches(payload, 'IT'), []);
});

test('English translation covers every journey step, deduplicates primary and preserves provenance', async () => {
  const original: MuseumGuidedObservation = { ...base, id: 'primary', translations: { EN: { title: 'Beside the parasol' } } };
  const second: MuseumGuidedObservation = { ...base, id: 'second', title: 'Un altro particolare', note: 'Nota aggiuntiva', sources: [{ label: 'NGA', url: 'https://example.org/art' }] };
  const payload: CachedMuseumObservation = { detail: original, details: [original, second] };
  const requests: Array<{ testi: string[]; targetLang: string }> = [];
  const fetcher = (async (_url: unknown, init?: RequestInit) => {
    assert.equal(_url, '/api/traduci');
    assert.equal(init?.method, 'POST');
    const request = JSON.parse(String(init?.body)) as { testi: string[]; targetLang: string };
    requests.push(request);
    return new Response(JSON.stringify({ traduzioni: request.testi.map(text => 'Translated: ' + text) }), { status: 200 });
  }) as typeof fetch;
  const localized = await localizeMuseumCuratorialObservation(payload, 'EN', fetcher);
  assert.equal(requests.length, 1);
  assert.equal(requests[0]?.targetLang, 'EN');
  assert.deepEqual(requests[0]?.testi, [original.note, second.title, second.note]);
  assert.equal(localized.detail?.translations?.EN?.title, 'Beside the parasol', 'curator text takes precedence');
  assert.equal(localized.detail?.translations?.EN?.note, 'Translated: ' + original.note);
  assert.equal(localized.details?.[0]?.translations?.EN?.note, localized.detail?.translations?.EN?.note);
  assert.equal(localized.details?.[1]?.translations?.EN?.title, 'Translated: ' + second.title);
  assert.equal(localized.details?.[1]?.translations?.EN?.note, 'Translated: ' + second.note);
  assert.equal(localized.details?.[1]?.sources, second.sources, 'links and attribution stay untouched');
  assert.equal(original.translations?.EN?.note, undefined, 'original curator records must not be mutated');
  assert.equal(localized.details?.[1]?.focus, second.focus, 'camera geometry stays untouched');
});

test('different languages request only their missing fields', async () => {
  const original = { ...base, translations: { FR: { note: 'La note approuvée' } } };
  const payload: CachedMuseumObservation = { detail: original };
  const batches = getMuseumTranslationBatches(payload, 'FR');
  assert.deepEqual(batches.flatMap(batch => batch.map(item => item.field)), ['title']);
  const fetcher = (async () => new Response(JSON.stringify({ traduzioni: ['Près du parasol'] }), { status: 200 })) as typeof fetch;
  const result = await localizeMuseumCuratorialObservation(payload, 'FR', fetcher);
  assert.equal(result.detail?.translations?.FR?.note, 'La note approuvée');
  assert.equal(result.detail?.translations?.FR?.title, 'Près du parasol');
});

test('request batches stay within DeepL endpoint text count and character limits', () => {
  const many = Array.from({ length: 25 }, (_, index) => ({
    ...base, id: String(index), title: 'Titolo ' + index, note: 'a'.repeat(6000),
  }));
  const batches = getMuseumTranslationBatches({ detail: many[0], details: many }, 'ES');
  assert.equal(batches.reduce((sum, batch) => sum + batch.length, 0), 50);
  for (const batch of batches) {
    assert.ok(batch.length <= 41);
    assert.ok(batch.reduce((chars, job) => chars + job.text.length, 0) <= 30_000);
  }
  const short = many.map(detail => ({ ...detail, note: 'Piccola nota' }));
  const shortBatches = getMuseumTranslationBatches({ details: short }, 'DE');
  assert.equal(shortBatches[0]?.length, 41);
  assert.equal(shortBatches[1]?.length, 9);
});

test('invalid or unavailable DeepL responses do not mutate the Italian source', async () => {
  const payload: CachedMuseumObservation = { detail: base };
  for (const response of [
    new Response('Service unavailable', { status: 503 }),
    new Response(JSON.stringify({ traduzioni: ['Too few'] }), { status: 200 }),
  ]) {
    await assert.rejects(() => localizeMuseumCuratorialObservation(payload, 'EN',
      (async () => response) as typeof fetch));
    assert.equal(payload.detail, base);
    assert.equal(payload.detail?.translations, undefined);
  }
});
