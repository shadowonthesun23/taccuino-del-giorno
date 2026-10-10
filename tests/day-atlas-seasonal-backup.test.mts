import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createDayAtlasSeasonalBackup,
  validateDayAtlasSeasonalBackup,
} from '../lib/day-atlas-seasonal-backup.ts';

const snapshot = {
  configRowFound: true,
  seasonalArtworkConfig: {
    artworks: {
      'botticelli-primavera': {
        title: 'Primavera restaurata',
        artist: 'Sandro Botticelli',
        revealPosition: '48% 52%',
        postcardPosition: '47% 51%',
        ticketAlignment: 'xMinYMid',
        tone: 'bright',
        active: false,
      },
      'seasonal-12345678-1234-4234-9234-1234567890ab': {
        title: 'Opera non assegnata',
        artist: 'Autrice',
        year: '2024',
        collection: 'Collezione privata',
        medium: 'Olio su tela',
        imageSourceUrl: 'https://source.example/work',
        season: 'winter',
        storagePath: 'seasonal/seasonal-12345678-1234-4234-9234-1234567890ab/current.webp',
      },
    },
    periods: {
      spring: [{ id: 'spring', start: '03-20', end: '06-21', artworkIds: ['botticelli-primavera', 'seasonal-removed-period-reference'] }],
      winter: [{ id: 'winter', artworkIds: [] }],
    },
  },
  curatorialRecords: ['draft', 'review', 'published', 'rejected'].map((status, index) => ({
    id: `00000000-0000-4000-8000-00000000000${index + 1}`,
    artworkId: index === 3 ? 'seasonal-removed-work' : 'botticelli-primavera',
    title: `Dettaglio ${status}`,
    note: `Nota ${status}`,
    evidenceType: 'documented',
    sources: [{ label: 'Museo', url: 'https://museum.example/artwork' }],
    focus: { focusX: 0.5, focusY: 0.5, radiusX: 0.2, radiusY: 0.2 },
    irisRadii: { radiusX: 0.1, radiusY: 0.1 },
    referenceImage: { src: 'https://images.example/painting.webp', width: 1200, height: 900, sha256: 'a'.repeat(64) },
    translations: { IT: { title: `Titolo ${status}`, note: `Nota ${status}` }, EN: { title: `Title ${status}` } },
    status,
    isPrimary: index === 2,
    origin: index === 3 ? 'legacy' : 'manual',
    contentClass: 'documented',
    createdAt: '2026-10-01T12:00:00.000Z',
    updatedAt: '2026-10-09T12:00:00.000Z',
  })),
  curatorialCount: 4,
  snapshotAt: '2026-10-10T10:00:00.000Z',
};

function makeBackup() {
  return createDayAtlasSeasonalBackup(snapshot, {
    exportedAt: '2026-10-10T10:01:00.000Z',
    appVersion: '0.1.0',
    commit: '1234567890abcdef',
  });
}

test('backup includes the four saved seasons, full rotation order, overrides, visual fields and unassigned works', () => {
  const backup = makeBackup();
  assert.deepEqual(validateDayAtlasSeasonalBackup(backup), []);
  assert.equal(backup.schemaVersion, 1);
  assert.equal(backup.type, 'day-atlas-seasonal-artwork-backup');
  assert.equal(backup.source.consistentSnapshot, true);
  const savedConfig = backup.configuration.saved.value as { artworks: Record<string, { postcardPosition?: string }> };
  assert.equal(savedConfig.artworks['botticelli-primavera']?.postcardPosition, '47% 51%');
  assert.equal(backup.configuration.resolved.artworks['botticelli-primavera'].ticketAlignment, 'xMinYMid');
  assert.deepEqual(backup.catalog.periodsBySeason.map((season) => season.season), ['spring', 'summer', 'autumn', 'winter']);
  assert.deepEqual(backup.catalog.periodsBySeason[0]?.periods[0]?.artworkIds, ['botticelli-primavera']);
  assert.ok(Array.isArray(backup.catalog.rotationOrder[2]?.periods));
  assert.deepEqual(backup.diagnostics.periodReferencesMissingFromCatalog, ['spring/spring/seasonal-removed-period-reference']);
  assert.ok(backup.catalog.unassignedArtworkIds.includes('seasonal-12345678-1234-4234-9234-1234567890ab'));
  assert.ok(backup.catalog.resolved.some((artwork) => artwork.id === 'botticelli-primavera' && artwork.active === false));
});

test('backup includes every persisted curatorial state and reports persisted orphans without importing local examples', () => {
  const backup = makeBackup();
  assert.equal(backup.curatorialArchive.records.length, 4);
  assert.deepEqual(backup.counts.curatorialStatusCounts, { draft: 1, review: 1, published: 1, rejected: 1 });
  assert.deepEqual(backup.diagnostics.orphanCuratorialArtworkIds, ['seasonal-removed-work']);
  assert.equal(backup.counts.curatorialOrphanRecordCount, 1);
  assert.equal(backup.curatorialArchive.localLegacyPrototypesIncluded, false);
  assert.equal(backup.counts.localLegacyPrototypeCountIncluded, 0);
  assert.equal(backup.curatorialArchive.records[3]?.origin, 'legacy');
  const savedOrphan = backup.curatorialArchive.records[3] as { referenceImage: { sha256: string } };
  assert.equal(savedOrphan.referenceImage.sha256, 'a'.repeat(64));
});

test('formatted backup JSON can be read back and validated without losing persisted fields', () => {
  const backup = makeBackup();
  const serialized = `${JSON.stringify(backup, null, 2)}\n`;
  const reread = JSON.parse(serialized) as unknown;
  assert.deepEqual(validateDayAtlasSeasonalBackup(reread), []);
  assert.deepEqual(reread, JSON.parse(JSON.stringify(backup)));
});

test('validator rejects count drift, missing sections, image binaries, and sensitive fields', () => {
  const backup = makeBackup();
  assert.match(validateDayAtlasSeasonalBackup({ ...backup, counts: { ...backup.counts, curatorialRecordCount: 99 } }).join(' '), /conteggio dei record curatorali/u);
  assert.match(validateDayAtlasSeasonalBackup({ schemaVersion: 1 }).join(' '), /Configurazione stagionale/u);
  assert.throws(() => createDayAtlasSeasonalBackup({ ...snapshot, configRowFound: false }, { exportedAt: '2026-10-10T10:01:00.000Z' }), /configurazione stagionale salvata/u);
  assert.throws(() => createDayAtlasSeasonalBackup({ ...snapshot, curatorialCount: 3 }, { exportedAt: '2026-10-10T10:01:00.000Z' }), /lettura dell’Archivio curatoriale non è completa/u);
  assert.throws(() => createDayAtlasSeasonalBackup({
    ...snapshot,
    curatorialRecords: [{ ...snapshot.curatorialRecords[0], referenceImage: { src: 'data:image/webp;base64,AAAA', width: 1, height: 1 } }, ...snapshot.curatorialRecords.slice(1)],
  }, { exportedAt: '2026-10-10T10:01:00.000Z' }), /campo binario o sensibile/u);
  assert.throws(() => createDayAtlasSeasonalBackup({
    ...snapshot,
    seasonalArtworkConfig: { ...snapshot.seasonalArtworkConfig, sessionToken: 'private' },
  }, { exportedAt: '2026-10-10T10:01:00.000Z' }), /campo binario o sensibile/u);
  assert.throws(() => createDayAtlasSeasonalBackup({
    ...snapshot,
    seasonalArtworkConfig: { artworks: { 'seasonal-12345678-1234-4234-9234-1234567890ab': {
      title: 'Opera non assegnata', artist: 'Autrice', season: 'winter', storagePath: 'seasonal/work/current.webp',
      imageSourceUrl: 'https://source.example/work?token=private',
    } } },
  }, { exportedAt: '2026-10-10T10:01:00.000Z' }), /campo binario o sensibile/u);
});
