import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  createMuseumCuratorialRequestCache,
  getMuseumCuratorialObservationCacheKey,
  resolveMuseumCuratorialObservationPayload,
} from '../lib/museum-curatorial-prefetch.ts';
import { getMuseumGuidedObservation, MUSEUM_GUIDED_OBSERVATIONS } from '../lib/museum-guided-observation.ts';
import { validateMuseumCuratorialImport, type MuseumCuratorialDetail } from '../lib/museum-curatorial-archive.ts';
import { EMPTY_SEASONAL_ARTWORK_CONFIG, getAllSeasonalArtworkCatalog } from '../lib/seasonal-artwork.ts';

const bundle = JSON.parse(readFileSync(new URL('../docs/examples/museum-curatorial-details.v1.json', import.meta.url), 'utf8')) as unknown;
const example = validateMuseumCuratorialImport(bundle, getAllSeasonalArtworkCatalog(EMPTY_SEASONAL_ARTWORK_CONFIG), []).details[0]!;
const artwork = MUSEUM_GUIDED_OBSERVATIONS['chase-gathering-autumn-flowers']!;

test('curatorial request identity includes artwork id and the effective image URL', () => {
  assert.equal(getMuseumCuratorialObservationCacheKey('a', '/image.webp'), 'a\u0000/image.webp');
  assert.notEqual(getMuseumCuratorialObservationCacheKey('a', '/image.webp', 'EN'), getMuseumCuratorialObservationCacheKey('a', '/image.webp', 'FR'));
  assert.equal(getMuseumCuratorialObservationCacheKey('a', '/image.webp', 'EN'), 'a\u0000/image.webp\u0000EN');
  assert.notEqual(getMuseumCuratorialObservationCacheKey('a', '/one.webp'), getMuseumCuratorialObservationCacheKey('a', '/two.webp'));
  assert.notEqual(getMuseumCuratorialObservationCacheKey('a', '/image.webp'), getMuseumCuratorialObservationCacheKey('b', '/image.webp'));
});

test('prefetch requests deduplicate, survive a transient effect cleanup, and reuse completed results', async () => {
  const cache = createMuseumCuratorialRequestCache<{ detail?: string }>();
  let calls = 0;
  let resolveRequest!: (value: { detail?: string }) => void;
  let signal: AbortSignal | undefined;
  const loader = (nextSignal: AbortSignal) => {
    calls += 1;
    signal = nextSignal;
    return new Promise<{ detail?: string }>(resolve => { resolveRequest = resolve; });
  };
  const first = cache.acquire('chase', artwork.referenceImage.src, loader);
  await Promise.resolve();
  const second = cache.acquire('chase', artwork.referenceImage.src, loader);
  first.release();
  await Promise.resolve();
  assert.equal(signal?.aborted, false, 'a second consumer keeps the in-flight request alive');
  resolveRequest({ detail: 'published' });
  assert.deepEqual(await Promise.all([first.promise, second.promise]), [{ detail: 'published' }, { detail: 'published' }]);
  second.release();

  const english = cache.acquire('chase', artwork.referenceImage.src, async () => {
    calls += 1;
    return { detail: 'English' };
  }, 'EN');
  assert.deepEqual(await english.promise, { detail: 'English' });
  assert.deepEqual(cache.get('chase', artwork.referenceImage.src, 'EN'), { detail: 'English' });
  assert.deepEqual(cache.get('chase', artwork.referenceImage.src), { detail: 'published' });

  const cached = cache.acquire('chase', artwork.referenceImage.src, async () => {
    calls += 1;
    return { detail: 'unexpected duplicate' };
  });
  assert.deepEqual(await cached.promise, { detail: 'published' });
  assert.equal(calls, 2);
});

test('an abandoned artwork request is aborted and a late obsolete result is not cached', async () => {
  const cache = createMuseumCuratorialRequestCache<{ artwork: string }>();
  let resolveRequest!: (value: { artwork: string }) => void;
  let signal: AbortSignal | undefined;
  const request = cache.acquire('old-work', '/old.webp', nextSignal => {
    signal = nextSignal;
    return new Promise(resolve => { resolveRequest = resolve; });
  });
  await Promise.resolve();
  request.release();
  await Promise.resolve();
  assert.equal(signal?.aborted, true);
  resolveRequest({ artwork: 'old-work' });
  await request.promise;
  assert.equal(cache.get('old-work', '/old.webp'), undefined);
});

test('unpublished records never produce a guided trigger; the approved legacy fallback remains available', () => {
  const draft = { ...example, status: 'draft' } as MuseumCuratorialDetail;
  const unpublished = resolveMuseumCuratorialObservationPayload({ available: true, detail: draft, details: [draft] }, draft.artworkId, draft.referenceImage.src);
  assert.equal(unpublished.detail, undefined);
  assert.equal(unpublished.details, undefined);

  const absent = resolveMuseumCuratorialObservationPayload({ available: true, detail: null, details: [] }, 'no-detail', '/none.webp');
  assert.equal(absent.detail, undefined);
  assert.equal(absent.details, undefined);

  const legacy = getMuseumGuidedObservation(artwork.artworkId, artwork.referenceImage.src)!;
  const fallback = resolveMuseumCuratorialObservationPayload({ available: false, detail: null, details: [] }, artwork.artworkId, artwork.referenceImage.src, legacy);
  assert.equal(fallback.detail, legacy);
});

test('the Home starts the request without waiting for the room and ignores results after cleanup', () => {
  const source = readFileSync(new URL('../components/ui/ParallaxBackground.tsx', import.meta.url), 'utf8');
  const effectStart = source.indexOf("if (!observationArtworkId || !observationImageUrl || !observationKey");
  const effectEnd = source.indexOf('}, [museumObservationCache, observationArtworkId, observationImageUrl, observationKey, langKey]);', effectStart);
  assert.ok(effectStart >= 0 && effectEnd > effectStart);
  const effect = source.slice(effectStart, effectEnd);
  assert.doesNotMatch(effect, /isArtworkSolo/);
  assert.match(effect, /request\.release\(\)/);
  assert.match(effect, /localizeMuseumCuratorialObservation\(observation, langKey, fetch, signal\)/);
  assert.match(effect, /if \(!cancelled\) setLoadedMuseumObservation/);
  assert.match(source, /\{observationDetail \? \(/);
});
