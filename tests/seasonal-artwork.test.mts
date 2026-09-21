import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getSeasonalArtwork,
  getSeasonalArtworkCollection,
  sanitizeSeasonalArtworkConfig,
} from '../lib/seasonal-artwork.ts';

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
