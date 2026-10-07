import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { DEFAULT_SHARE_REVEAL, getShareRevealImageCrop, normalizeShareReveal, resolveShareReveal,
  sanitizeEditorialShareReveals, SHARE_TEAR_VARIANTS } from '../lib/share/reveal.ts';
import { getStoredEditorialShareReveals, serializeEditorialMediaCrops } from '../lib/editorial-media.ts';
import { paperTearBoundary, paperTearLipBoundary, paperTearMacroBoundary } from '../lib/share/paper-reveal.server.ts';

test('Manual selection respects every family while retaining the deterministic date seed', () => {
  for (const date of ['2026-10-01', '2026-10-07', '2025-12-31']) for (const variant of SHARE_TEAR_VARIANTS) {
    const settings = { ...DEFAULT_SHARE_REVEAL, mode: 'manual', variant };
    assert.deepEqual(resolveShareReveal(date, settings), { variant, seed: resolveShareReveal(date).seed });
    assert.deepEqual(resolveShareReveal(date, JSON.parse(JSON.stringify(settings))), resolveShareReveal(date, settings));
  }
  assert.deepEqual(resolveShareReveal('2026-10-07', { mode: 'auto', variant: 'soft-curve' }), resolveShareReveal('2026-10-07'));
});

test('Missing manual values safely revert to auto and malformed image adjustments are bounded', () => {
  for (const settings of [undefined, null, [], { mode: 'manual' }, { mode: 'manual', variant: 'unknown' }]) {
    assert.deepEqual(normalizeShareReveal(settings), DEFAULT_SHARE_REVEAL);
  }
  assert.deepEqual(normalizeShareReveal({ mode: 'manual', variant: 'vertical-full',
    imageOffsetX: -1e20, imageOffsetY: 1e20, imageScale: 10, extra: 'discarded' }), {
    mode: 'manual', variant: 'vertical-full', imageOffsetX: -50, imageOffsetY: 50, imageScale: 2,
  });
  assert.deepEqual(normalizeShareReveal({ imageOffsetX: NaN, imageOffsetY: Infinity, imageScale: '1.5' }), DEFAULT_SHARE_REVEAL);
  assert.equal(normalizeShareReveal({ imageScale: 0 }).imageScale, 0.75);
});

test('Relative image settings extend the saved crop once, leave it untouched and never uncover empty source bounds', () => {
  const crop = { x: 42, y: 63, zoom: 1.4 }, original = { ...crop };
  assert.deepEqual(getShareRevealImageCrop(crop), crop);
  const settings = { imageOffsetX: 20, imageOffsetY: -18, imageScale: 1.25 };
  const expected = { x: 22, y: 81, zoom: 1.75 };
  assert.deepEqual(getShareRevealImageCrop(crop, settings), expected);
  assert.deepEqual(getShareRevealImageCrop(crop, JSON.parse(JSON.stringify(settings))), expected);
  assert.deepEqual(crop, original);
  for (const x of [0, 50, 100]) for (const y of [0, 50, 100]) for (const zoom of [1, 2, 3]) {
    const adjusted = getShareRevealImageCrop({ x, y, zoom }, { imageOffsetX: 500, imageOffsetY: -500, imageScale: 100 });
    assert.ok(adjusted.x >= 0 && adjusted.x <= 100 && adjusted.y >= 0 && adjusted.y <= 100 && adjusted.zoom >= 1 && adjusted.zoom <= 3);
  }
});

test('Narrow/wide genuinely change the exposed image area and vertical-full keeps it open through the bottom', () => {
  for (const height of [1350, 1920]) {
    const base = { readingRight: 647, top: height === 1350 ? 76 : 250, footerTop: height - 320, date: '2026-10-03' };
    const veil = (variant: typeof SHARE_TEAR_VARIANTS[number]) => ({ ...base, reveal: normalizeShareReveal({ mode: 'manual', variant }) });
    let narrow = 0, wide = 0, count = 0;
    for (let y = base.top; y < base.footerTop - 240; y += 5) {
      narrow += paperTearBoundary(y, 1080, height, veil('narrow-reveal'));
      wide += paperTearBoundary(y, 1080, height, veil('wide-reveal')); count++;
    }
    assert.ok((narrow - wide) / count > 180, 'Narrow and wide differ in the large silhouette, before any fibre or texture.');
    for (const y of [0, base.top, base.footerTop, height - 1]) {
      const edge = paperTearBoundary(y, 1080, height, veil('vertical-full'));
      assert.ok(edge >= 663 && edge < 700, 'The split stays near vertical, protects text and exposes a broad image all the way down.');
    }
    for (const variant of SHARE_TEAR_VARIANTS.filter(variant => variant !== 'vertical-full')) {
      assert.ok(paperTearBoundary(height - 1, 1080, height, veil(variant)) > 1080);
    }
  }
});

test('Five base silhouettes remain distinct without seeded teeth, fibres or shadows in Post and Story', () => {
  for (const height of [1350, 1920]) {
    const base = { readingRight: 647, top: height === 1350 ? 76 : 250, footerTop: height - 320, date: '2026-10-03' };
    const macro = (variant: typeof SHARE_TEAR_VARIANTS[number], y: number) => paperTearMacroBoundary(y, 1080, height,
      { ...base, reveal: normalizeShareReveal({ mode: 'manual', variant }) });
    const profiles = SHARE_TEAR_VARIANTS.map(variant => Array.from({ length: 200 }, (_, index) =>
      macro(variant, base.top + (base.footerTop - base.top) * index / 199)));
    for (let a = 0; a < profiles.length; a++) for (let b = a + 1; b < profiles.length; b++) {
      const difference = profiles[a].reduce((sum, x, i) => sum + Math.abs(x - profiles[b][i]), 0) / profiles[a].length;
      assert.ok(difference > 35, `${SHARE_TEAR_VARIANTS[a]} and ${SHARE_TEAR_VARIANTS[b]} have distinct macro silhouettes (${difference}px).`);
    }
    const deepAt = (phase: number) => macro('deep-curve', base.top + (base.footerTop - 118.8 - base.top) * phase);
    assert.ok(deepAt(0.28) - deepAt(0.72) > 110, 'Deep has one large inward bay, beyond small boundary oscillations.');
    assert.ok(deepAt(1) - deepAt(0.72) > 110, 'The bay returns towards the photo before its shorter lower curve.');
    assert.ok(macro('narrow-reveal', base.footerTop - 70) < 900, 'Narrow stays nearly vertical until a short final opening.');
    assert.ok(macro('soft-curve', base.footerTop - 100) > 900, 'Soft retains its generous progressive lower diagonal.');
    assert.ok(macro('wide-reveal', base.footerTop - 100) < macro('soft-curve', base.footerTop - 100) - 35,
      'Wide has a longer, differently curved opening rather than the soft diagonal copied to a new edge.');
    const upper = base.top + (base.footerTop - base.top) * 0.4;
    assert.ok(macro('soft-curve', upper) - macro('wide-reveal', upper) > 30, 'Wide already exposes more photo in the upper half.');
  }
});

test('The approved vertical-full boundary and underside remain byte-for-byte stable at export and preview scales', () => {
  const expected = [
    'b12960adfb00907a43fcfbeecfdc5db2a2a634b9e2e388e5a563eb38fe55d74a',
    '0bacaf1f1522fd8a4b8b63e1825e1cc185dcc282caff2c7284daa7ed415c177b',
    '09134960fbbf5da48847548e95e10d090193b5e018488b3b61e614bd06a5dcc9',
    'e4c5378ce51b99a1af0299409ce7ed4c5f5be272af59b7517a7d62bfe06ac530',
    '45db1509149f18b9b9fd462062afd4b1b77b81506ddb2450f3edb673bfdbda04',
    'bd6e6550ceea49e42f78f879154e2256e28f14a86a1796fbee06fa664fa3f6af',
    '4a68ce79c9f721cb86dfeda0afb3b49b61b08bca7209ab7ebe5284f688fc27c6',
    '75be042f0d43d663d437b93d8a6f8659da8003ea60d15d32fb00472cfaa7c3af',
  ];
  let index = 0;
  for (const width of [360, 1080]) for (const exportHeight of [1350, 1920]) for (const date of ['2026-10-03', '2026-10-07']) {
    const scale = width / 1080, height = exportHeight * scale;
    const veil = { readingRight: 647 * scale, top: (exportHeight === 1350 ? 76 : 250) * scale,
      footerTop: height - 320 * scale, date, reveal: normalizeShareReveal({ mode: 'manual', variant: 'vertical-full' }) };
    const rows = Array.from({ length: height }, (_, y) => [paperTearBoundary(y + 0.5, width, height, veil),
      paperTearLipBoundary(y + 0.5, width, height, veil)]);
    assert.equal(createHash('sha256').update(JSON.stringify(rows)).digest('hex'), expected[index++]);
  }
});

test('Namespaced storage separates focal crops from reusable Saint/Poem reveal settings', () => {
  const crops = { tavola_santi: { x: 34, y: 66, zoom: 1.15 } };
  const reveals = sanitizeEditorialShareReveals({ saint: { mode: 'manual', variant: 'vertical-full', imageOffsetX: 12 },
    poem: { mode: 'manual', variant: 'wide-reveal' }, ignored: { mode: 'manual', variant: 'deep-curve' } });
  const encoded = serializeEditorialMediaCrops(crops, reveals);
  assert.deepEqual(getStoredEditorialShareReveals(JSON.parse(JSON.stringify(encoded))), reveals);
  assert.deepEqual(encoded.tavola_santi, crops.tavola_santi);
  assert.deepEqual(Object.keys(reveals), ['saint', 'poem']);
  assert.deepEqual(serializeEditorialMediaCrops(crops, undefined), crops, 'Legacy crop documents retain their exact shape.');
});
