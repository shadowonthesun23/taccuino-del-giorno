import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getSeasonalArtwork,
  getSeasonalArtworkCollection,
  getSeasonalArtworkPostcardPosition,
  sanitizeSeasonalArtworkConfig,
} from '../lib/seasonal-artwork.ts';

process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://test.supabase.co';

test('seasonal collections expose the existing autumn catalogue as dated periods', () => {
  const collection = getSeasonalArtworkCollection('autumn');

  assert.deepEqual(
    collection.periods.map((period) => [period.id, period.start, period.end, period.artworks.length, period.activeCount]),
    [
      ['early-autumn', '09-23', '10-15', 15, 15],
      ['full-autumn', '10-16', '11-15', 15, 15],
      ['late-autumn', null, null, 0, 0],
    ],
  );
  const assignedIds = new Set(collection.periods.flatMap((period) => period.artworkIds));
  assert.deepEqual(
    collection.artworks.filter((artwork) => !assignedIds.has(artwork.id)).map((artwork) => artwork.id),
    [],
  );
  assert.equal(collection.periods[0]?.artworkIds.filter((id) => id === 'chase-gathering-autumn-flowers').length, 1);
  assert.equal(collection.periods.flatMap((period) => period.artworkIds).filter((id) => id === 'chase-gathering-autumn-flowers').length, 1);
  assert.match(collection.periods[0]?.artworks[0]?.imageUrl ?? '', /\.webp$/u);
});

test('seasonal rotation remains deterministic and respects active artwork overrides', () => {
  const config = sanitizeSeasonalArtworkConfig({
    artworks: {
      'halle-vendanges-automne': { active: false },
    },
  });

  const firstConfiguredDay = getSeasonalArtwork('autumn', '2026-09-23', config);
  const sameConfiguredDay = getSeasonalArtwork('autumn', '2026-09-23', config);

  assert.equal(firstConfiguredDay?.id, 'goya-vendimia-otono');
  assert.equal(sameConfiguredDay?.id, firstConfiguredDay?.id);
  assert.equal(getSeasonalArtwork('autumn', '2026-09-22', config), undefined);
  assert.equal(getSeasonalArtwork('autumn', '2026-10-16', config)?.id, 'millais-autumn-leaves');
});

test('rotation test covers each public season window independently of the selected tab', () => {
  const cases = [
    ['spring', '2026-04-15'],
    ['summer', '2026-07-15'],
    ['autumn', '2026-09-23'],
    ['winter', '2026-01-15'],
  ] as const;
  const config = sanitizeSeasonalArtworkConfig({});

  for (const [expectedSeason, date] of cases) {
    const artwork = getSeasonalArtwork(expectedSeason, date, config);
    if (expectedSeason === 'winter') {
      assert.equal(artwork, undefined);
    } else {
      assert.ok(artwork);
    }
  }

  const autumnArtwork = getSeasonalArtwork('autumn', '2026-09-23', config);
  assert.equal(autumnArtwork?.title, 'Les Vendanges ou l’Automne');
  assert.equal(autumnArtwork?.artist, 'Noël Hallé');
});

test('seasonal rotation follows the persisted pool order within each configured period', () => {
  const config = sanitizeSeasonalArtworkConfig({
    periods: {
      autumn: [{
        id: 'early-autumn',
        artworkIds: ['goya-vendimia-otono', 'halle-vendanges-automne', 'poussin-automne'],
      }],
    },
  });

  assert.equal(getSeasonalArtwork('autumn', '2026-09-23', config)?.id, 'goya-vendimia-otono');
  assert.equal(getSeasonalArtwork('autumn', '2026-09-24', config)?.id, 'halle-vendanges-automne');
  assert.equal(getSeasonalArtwork('autumn', '2026-09-25', config)?.id, 'poussin-automne');
});

test('seasonal configuration sanitizes unknown records without creating a parallel catalogue', () => {
  const config = sanitizeSeasonalArtworkConfig({
    artworks: {
      'unknown-work': { active: false, title: 'Invented' },
      'goya-vendimia-otono': {
        title: '  Vendemmia curata  ',
        museumUrl: 'https://www.museodelprado.es/curated',
        imageSourceUrl: 'http://insecure.example/image.webp',
      },
    },
    periods: {
      autumn: [
        { id: 'early-autumn', start: '09-24', end: '10-14' },
        { id: 'unknown-period', start: '01-01', end: '01-02' },
      ],
    },
  });

  assert.deepEqual(Object.keys(config.artworks), ['goya-vendimia-otono']);
  assert.deepEqual(config.artworks['goya-vendimia-otono'], {
    title: 'Vendemmia curata',
    museumUrl: 'https://www.museodelprado.es/curated',
  });
  assert.deepEqual(config.periods.autumn, [{ id: 'early-autumn', start: '09-24', end: '10-14' }]);
});

test('uploaded artwork entries join the existing catalogue and stay out of rotation until assigned', () => {
  const artworkId = 'seasonal-0123456789abcdef0123';
  const uploadedArtwork = {
    title: 'Opera caricata',
    artist: 'Autore di prova',
    year: '1890',
    collection: 'Museo di prova',
    medium: 'Olio su tela',
    imageSourceUrl: 'https://example.com/source',
    season: 'autumn',
    storagePath: `seasonal/${artworkId}/version-1.webp`,
    active: true,
    storageWidth: 1600,
    storageHeight: 1200,
    storageByteSize: 120000,
  };
  const unassignedConfig = sanitizeSeasonalArtworkConfig({ artworks: { [artworkId]: uploadedArtwork } });
  const unassignedCollection = getSeasonalArtworkCollection('autumn', unassignedConfig);

  assert.equal(unassignedCollection.artworks.some((artwork) => artwork.id === artworkId), true);
  assert.equal(getSeasonalArtwork('autumn', '2026-09-23', unassignedConfig)?.id === artworkId, false);

  const assignedConfig = sanitizeSeasonalArtworkConfig({
    artworks: { [artworkId]: uploadedArtwork },
    periods: { autumn: [{ id: 'early-autumn', artworkIds: [artworkId] }] },
  });
  const assignedCollection = getSeasonalArtworkCollection('autumn', assignedConfig);
  assert.equal(assignedCollection.periods[0]?.artworks[0]?.id, artworkId);
  assert.equal(assignedCollection.periods[0]?.artworks[0]?.imageUrl.includes('/storage/v1/object/public/seasonal-artwork/'), true);
  assert.equal(getSeasonalArtwork('autumn', '2026-09-23', assignedConfig)?.id, artworkId);
});

test('postcard framing is independent and falls back to the table framing for legacy artwork', () => {
  const config = sanitizeSeasonalArtworkConfig({
    artworks: {
      'goya-vendimia-otono': {
        revealPosition: '70% 20%',
        postcardPosition: '25% 75%',
      },
    },
  });
  const artwork = getSeasonalArtworkByIdForTest('goya-vendimia-otono', config);

  assert.equal(artwork?.revealPosition, '70% 20%');
  assert.equal(artwork?.postcardPosition, '25% 75%');
  assert.equal(getSeasonalArtworkPostcardPosition(artwork!), '25% 75%');

  const legacyArtwork = getSeasonalArtworkByIdForTest('goya-vendimia-otono', sanitizeSeasonalArtworkConfig({
    artworks: { 'goya-vendimia-otono': { revealPosition: '32% 55%' } },
  }));
  assert.equal(getSeasonalArtworkPostcardPosition(legacyArtwork!), '32% 55%');
});

function getSeasonalArtworkByIdForTest(id: string, config: Parameters<typeof getSeasonalArtwork>[2]) {
  return getSeasonalArtworkCollection('autumn', config).artworks.find((artwork) => artwork.id === id);
}
