import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { getMuseumGuidedObservation, MUSEUM_GUIDED_OBSERVATIONS } from '../lib/museum-guided-observation.ts';
import { getSeasonalArtwork } from '../lib/seasonal-artwork.ts';

test('the three demo dates reuse the existing autumn assignments and measured files', () => {
  for (const [date, id] of [
    ['2026-10-03', 'arcimboldo-lautomne-autumn'],
    ['2026-10-07', 'millet-haystacks-autumn'],
    ['2026-10-08', 'chase-gathering-autumn-flowers'],
  ]) {
    const artwork = getSeasonalArtwork('autumn', date);
    assert.equal(artwork?.id, id);
    assert.equal(getMuseumGuidedObservation(artwork?.id, artwork?.imageUrl)?.artworkId, id);
  }
});

test('normalized coordinates are bound to the exact inspected WebP masters', async () => {
  for (const detail of Object.values(MUSEUM_GUIDED_OBSERVATIONS)) {
    const bytes = readFileSync(new URL(`../public${detail.referenceImage.src}`, import.meta.url));
    const metadata = await sharp(bytes).metadata();
    assert.equal(metadata.width, detail.referenceImage.width);
    assert.equal(metadata.height, detail.referenceImage.height);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), detail.referenceImage.sha256);
    const { focusX, focusY, radiusX, radiusY } = detail.focus;
    assert.ok(focusX - radiusX >= 0 && focusX + radiusX <= 1);
    assert.ok(focusY - radiusY >= 0 && focusY + radiusY <= 1);
    const words = detail.note.split(/\s+/u).length;
    assert.ok(words >= 40 && words <= 70, `${detail.artworkId}: ${words} words`);
    assert.equal(new URL(detail.sourceUrl).protocol, 'https:');
  }
});

test('works without notes and editor replacement images have no guided action', () => {
  assert.equal(getMuseumGuidedObservation('courbet-forest-in-autumn', '/images/seasonal/courbet-forest-in-autumn.webp'), undefined);
  assert.equal(getMuseumGuidedObservation('arcimboldo-lautomne-autumn', '/replacement-crop.webp'), undefined);
  assert.equal(getMuseumGuidedObservation(), undefined);
  assert.equal(getMuseumGuidedObservation('toString', '/replacement-crop.webp'), undefined);
  assert.equal(MUSEUM_GUIDED_OBSERVATIONS['arcimboldo-lautomne-autumn'].evidence, 'visual');
  assert.equal(MUSEUM_GUIDED_OBSERVATIONS['millet-haystacks-autumn'].evidence, 'documented');
});
