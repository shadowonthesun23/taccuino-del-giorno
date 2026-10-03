import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { getSeasonalArtwork, getSeasonalArtworkCollection } from '../lib/seasonal-artwork.ts';

const audit = JSON.parse(readFileSync(new URL('../docs/autumn-collection-import.json', import.meta.url), 'utf8'));
const collection = getSeasonalArtworkCollection('autumn');
const ids = collection.periods.flatMap((period) => period.artworkIds);
assert.equal(new Set(ids).size, ids.length, 'Duplicate autumn IDs');
assert.equal(collection.artworks.length, ids.length, 'Unassigned catalogue entries');
assert.ok(!ids.includes(audit.excludedId), 'Excluded Bruegel still assigned');
assert.ok(!ids.includes('tommasi-la-caduta-delle-foglie'), 'Tommasi still assigned');
assert.equal(collection.periods.find((period) => period.id === 'late-autumn').artworkIds[9], 'homer-autumn-1877');
assert.equal(collection.artworks.find((artwork) => artwork.id === 'kuindzhi-autumn-mud').year, '1872');
assert.doesNotMatch(collection.artworks.find((artwork) => artwork.id === 'munch-autumn-ploughing').sourceLicenseStatus, /Francesco Bini/u);
const expected = [23, 31, 35];
const imported = audit.items.filter((item) => item.status !== 'blocked');
for (const artwork of collection.artworks) {
  for (const key of ['id', 'title', 'ticketTitle', 'artist', 'year', 'collection', 'medium', 'imageUrl', 'sourceUrl']) {
    assert.ok(artwork[key]?.trim(), `${artwork.id}: empty ${key}`);
  }
  assert.equal(new URL(artwork.sourceUrl).protocol, 'https:', `${artwork.id}: invalid source URL`);
  const bytes = readFileSync(new URL(`../public${artwork.imageUrl}`, import.meta.url));
  assert.ok(bytes.length > 0 && bytes.length < 4_000_000, `${artwork.id}: invalid byte size`);
  const decoded = sharp(bytes, { limitInputPixels: false });
  const metadata = await decoded.metadata();
  assert.equal(metadata.format, 'webp');
  await decoded.resize(32).raw().toBuffer(); // Decode pixels, not only the file header.
  const item = imported.find((item) => item.artwork.id === artwork.id);
  if (item) {
    assert.equal(createHash('sha256').update(bytes).digest('hex'), item.image.sha256);
    assert.equal(metadata.width, item.image.width);
    assert.equal(metadata.height, item.image.height);
    assert.ok(Math.abs(metadata.width / metadata.height - item.image.originalWidth / item.image.originalHeight) < 0.003);
    assert.equal(artwork.revealPosition, '50% 50%');
    assert.equal(artwork.postcardPosition, '50% 50%');
    assert.equal(artwork.ticketAlignment, 'xMidYMid');
    assert.equal(artwork.tone, 'balanced');
    if (artwork.sourceLicenseStatus.includes('CC BY')) {
      assert.ok(metadata.exif, 'Attribution missing from the downloadable WebP');
      const embeddedCredit = metadata.exif.toString('utf8');
      const licenseName = artwork.sourceLicenseStatus.match(/CC BY(?:-SA)? 4\.0/u)?.[0];
      const licenseUrl = artwork.sourceLicenseStatus.match(/https:\/\/creativecommons\.org\/licenses\/[^\s;]+/u)?.[0];
      assert.ok(licenseName && embeddedCredit.includes(licenseName), `${artwork.id}: license lost from EXIF`);
      assert.ok(licenseUrl && embeddedCredit.includes(licenseUrl), `${artwork.id}: license URL lost from EXIF`);
      if (item.verification?.attributionRequired) {
        // libexif transliterates accented characters in ASCII copyright fields.
        const author = item.verification.credit.split(/\/|—/u)[0].trim().normalize('NFD').replace(/[\u0300-\u036f]/gu, '');
        assert.ok(embeddedCredit.includes(author), `${artwork.id}: author credit lost from EXIF`);
        assert.ok(embeddedCredit.includes('conversione WebP'), `${artwork.id}: conversion notice missing`);
      }
      assert.ok(artwork.sourceLicenseStatus.includes('https://creativecommons.org/licenses/'), `${artwork.id}: license link missing`);
      assert.equal(new URL(artwork.imageSourceUrl).protocol, 'https:');
    }
  }
}
const dates = audit.calendar.map((row) => row.date);
assert.equal(dates.length, 89);
assert.equal(new Set(dates).size, 89);
const effectiveIds = dates.map((date) => getSeasonalArtwork('autumn', date)?.id);
assert.ok(effectiveIds.every(Boolean), 'Empty autumn day');
const earlyPeriod = collection.periods.find((period) => period.id === 'early-autumn');
assert.deepEqual([...earlyPeriod.artworkIds].sort(), audit.calendar
  .filter((row) => row.period === earlyPeriod.label).map((row) => row.finalId).sort(),
  'Early autumn catalogue differs from the approved import');
for (const [index, row] of audit.calendar.entries()) {
  if (row.period === earlyPeriod.label) continue; // Published early rotation has its own date-by-date regression test.
  assert.equal(effectiveIds[index], row.finalId, `${row.date}: artwork differs from the approved calendar`);
}
assert.equal(getSeasonalArtwork('autumn', '2026-12-21'), undefined);
const counts = collection.periods.map((period) => period.activeCount);
const complete = counts.every((count, index) => count === expected[index])
  && new Set(effectiveIds).size === 89 && audit.items.every((item) => item.status !== 'blocked');
console.log(JSON.stringify({
  structuralChecks: 'passed',
  periods: collection.periods.map((period, index) => ({ id: period.id, actual: period.activeCount, expected: expected[index] })),
  effectiveUniqueArtworks: new Set(effectiveIds).size,
  expectedUniqueArtworks: 89,
  primaryImported: imported.filter((item) => item.status === 'primary').length,
  approvedFallbacks: imported.filter((item) => item.status === 'fallback').length,
  closureReplacements: imported.filter((item) => item.status === 'replacement').length,
  blockedRows: audit.items.filter((item) => item.status === 'blocked').map((item) => item.order),
  complete,
}, null, 2));
if (!complete && !process.argv.includes('--allow-incomplete')) {
  console.error('Collection is NOT complete. See docs/autumn-collection-import-report.md.');
  process.exitCode = 1;
}
