import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { getArchiveRenderGroups, groupByMonth } from '../lib/archive-utils.ts';
import { archivePortraitHash, archivePortraitVersion, createArchivePortraitVariant, readArchivePortraitVariant, ARCHIVE_PORTRAIT_KEY } from '../lib/archive-portrait-image.ts';
import { getEditorialAuthorImage, sanitizeEditorialMediaOverrides } from '../lib/editorial-media.ts';

const days = Array.from({ length: 168 }, (_, index) => ({
  data: new Date(Date.UTC(2026, 9, 3 - index)).toISOString().slice(0, 10),
  autore_giorno: index === 140 ? 'Autore lontano' : `Autore ${index}`,
}));

test('batches preserve order, complete month counts and all eventual days', () => {
  const groups = groupByMonth(days, 'IT');
  for (const limit of [0, 45, 90, 135, 180]) {
    const rendered = getArchiveRenderGroups(groups, limit);
    assert.deepEqual(rendered.flatMap((group) => group.items), days.slice(0, limit));
    for (const group of rendered) assert.equal(group.count, groups[group.month].length);
  }
  const results = days.filter((day) => day.autore_giorno.includes('lontano'));
  assert.deepEqual(getArchiveRenderGroups(groupByMonth(results, 'IT'), Infinity).flatMap((group) => group.items), [days[140]]);
});

test('saved WebP is small, retains the complete source ratio and does not alter the Home source', async () => {
  const original = await sharp({ create: { width: 1180, height: 1400, channels: 3, background: '#80715b' } }).png().toBuffer();
  const source = `data:image/png;base64,${original.toString('base64')}`;
  const variant = await createArchivePortraitVariant(source);
  const bytes = Buffer.from(variant.dataUrl.split(',')[1], 'base64');
  const metadata = await sharp(bytes).metadata();
  assert.deepEqual([metadata.width, metadata.height, metadata.format], [320, 380, 'webp']);
  assert.equal(variant.version, 2);
  assert.ok(bytes.length < 10_000);
  assert.equal(variant.sourceHash, archivePortraitHash(source));
  assert.equal(readArchivePortraitVariant(variant)?.dataUrl, variant.dataUrl);
  const overrides = sanitizeEditorialMediaOverrides({ autore: source, [ARCHIVE_PORTRAIT_KEY]: variant });
  assert.deepEqual(overrides, { autore: source });
  assert.equal(getEditorialAuthorImage(overrides, null), source);
  assert.notEqual(archivePortraitVersion('Autore', 'before'), archivePortraitVersion('Autore', 'after'));
});

test('rejects invalid metadata and untrusted sources before network access', async () => {
  assert.equal(readArchivePortraitVariant({ version: 1, sourceHash: 'invalid', dataUrl: 'data:image/webp;base64,AA==' }), null);
  assert.equal(readArchivePortraitVariant({ version: 1, sourceHash: archivePortraitHash('x'), dataUrl: 'data:image/png;base64,AA==' }), null);
  await assert.rejects(createArchivePortraitVariant('http://127.0.0.1/secret'), /Unsupported portrait source/);
  await assert.rejects(createArchivePortraitVariant('https://example.com/portrait.jpg'), /Unsupported portrait source/);
  await assert.rejects(createArchivePortraitVariant('data:image/png;base64,AA=='));
});
