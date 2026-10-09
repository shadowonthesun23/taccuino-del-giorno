import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  getSeasonalArtwork,
  getSeasonalArtworkCollection,
  getSeasonalArtworkDatesForYear,
  getSeasonalArtworkPostcardPosition,
  sanitizeSeasonalArtworkConfig,
  SEASONAL_ARTWORKS,
} from '../lib/seasonal-artwork.ts';

process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://test.supabase.co';

test('seasonal collections expose the verified autumn catalogue as dated periods', () => {
  const collection = getSeasonalArtworkCollection('autumn');

  assert.deepEqual(
    collection.periods.map((period) => [period.id, period.start, period.end, period.artworks.length, period.activeCount]),
    [
      ['early-autumn', '09-23', '10-15', 23, 23],
      ['full-autumn', '10-16', '11-15', 31, 31],
      ['late-autumn', '11-16', '12-20', 35, 35],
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

test('autumn assignments preserve the audited catalogue and later period order', () => {
  const audit = JSON.parse(readFileSync(new URL('../docs/autumn-collection-import.json', import.meta.url), 'utf8'));
  const collection = getSeasonalArtworkCollection('autumn');
  const assigned = collection.periods.flatMap((period) => period.artworkIds);
  assert.equal(assigned.length, new Set(assigned).size);
  assert.equal(assigned.includes('bruegel-harvesters-autumn'), false);
  assert.equal(collection.artworks.some((artwork) => artwork.id === 'bruegel-harvesters-autumn'), false);
  assert.ok(SEASONAL_ARTWORKS.summer?.some((artwork) => artwork.id === 'bruegel-harvesters'));
  assert.ok(statSync(new URL('../public/images/seasonal/bruegel-harvesters.webp', import.meta.url)).size > 0);
  for (const period of collection.periods) {
    const auditedIds = audit.calendar
      .filter((row: { period: string; finalId: string | null }) => row.period === period.label && row.finalId)
      .map((row: { finalId: string }) => row.finalId);
    if (period.id === 'early-autumn') {
      assert.deepEqual([...period.artworkIds].sort(), auditedIds.sort());
    } else {
      assert.deepEqual(period.artworkIds, auditedIds);
    }
  }
  for (const item of audit.items.filter((item: { status: string }) => item.status === 'blocked')) {
    assert.equal(assigned.includes(item.requestedId), false);
  }
  assert.equal(assigned.length, 89);
  for (const row of audit.calendar) {
    if (row.period === collection.periods[0]?.label) continue; // Historical early rotation is checked below.
    assert.equal(getSeasonalArtwork('autumn', row.date)?.id, row.finalId, row.date);
  }
});

test('early autumn freezes every published date and uses 23 unique works through October 15', () => {
  const expected = [
    ['2026-09-23', 'halle-vendanges-automne'],
    ['2026-09-24', 'goya-vendimia-otono'],
    ['2026-09-25', 'monet-autumn-argenteuil'],
    ['2026-09-26', 'levitan-golden-autumn'],
    ['2026-09-27', 'poussin-automne'],
    ['2026-09-28', 'valckenborch-autumn-september'],
    ['2026-09-29', 'cole-catskill-early-autumn'],
    ['2026-09-30', 'renoir-autumn-landscape'],
    ['2026-10-01', 'church-autumn'],
    ['2026-10-02', 'homer-autumn-tree-tops'],
    ['2026-10-03', 'arcimboldo-lautomne-autumn'],
    ['2026-10-04', 'courbet-forest-in-autumn'],
    ['2026-10-05', 'sisley-autumn-banks-of-the-seine-near-bougival'],
    ['2026-10-06', 'pissarro-big-walnut-autumn-morning-eragny'],
    ['2026-10-07', 'millet-haystacks-autumn'],
    ['2026-10-08', 'chase-gathering-autumn-flowers'],
    ['2026-10-09', 'boucher-autumn'],
    ['2026-10-10', 'inness-early-autumn-montclair'],
    ['2026-10-11', 'lacombe-autumn-the-chestnut-gatherers'],
    ['2026-10-12', 'ranson-vignes-la-vigne'],
    ['2026-10-13', 'robbins-autumn-leaves'],
    ['2026-10-14', 'polenov-golden-autumn'],
    ['2026-10-15', 'bastien-lepage-october'],
  ] as const;
  const resolved = expected.map(([date, id]) => {
    const actual = getSeasonalArtwork('autumn', date)?.id;
    assert.equal(actual, id, date);
    return actual;
  });
  assert.equal(new Set(resolved).size, 23);
  const runtimePeriods = JSON.parse(readFileSync(new URL('../docs/autumn-periods-runtime-patch.sql', import.meta.url), 'utf8')
    .match(/\$periods\$([\s\S]*?)\$periods\$/u)![1]);
  const config = sanitizeSeasonalArtworkConfig({ periods: { autumn: runtimePeriods } });
  for (const [date, id] of expected) {
    assert.equal(getSeasonalArtwork('autumn', date, config)?.id, id, `runtime: ${date}`);
  }
});

test('clean artwork masters retain the calendar slot and correct source metadata', () => {
  const collection = getSeasonalArtworkCollection('autumn');
  assert.equal(collection.artworks.some((artwork) => artwork.id === 'tommasi-la-caduta-delle-foglie'), false);
  assert.equal(collection.periods.find((period) => period.id === 'late-autumn')?.artworkIds[9], 'homer-autumn-1877');
  assert.equal(getSeasonalArtwork('autumn', '2026-11-25')?.id, 'homer-autumn-1877');
  const homer = collection.artworks.find((artwork) => artwork.id === 'homer-autumn-1877');
  assert.equal(homer?.artist, 'Winslow Homer');
  assert.equal(homer?.year, '1877');
  assert.equal(homer?.sourceUrl, 'https://www.nga.gov/artworks/66420-autumn');
  assert.equal(collection.artworks.find((artwork) => artwork.id === 'kuindzhi-autumn-mud')?.year, '1872');
  const munch = collection.artworks.find((artwork) => artwork.id === 'munch-autumn-ploughing');
  assert.ok(munch?.sourceLicenseStatus?.includes('CC BY 4.0'));
  assert.doesNotMatch(munch?.sourceLicenseStatus ?? '', /Francesco Bini/u);
});

test('imported autumn assets have verified bytes, metadata and neutral editor positions', () => {
  const audit = JSON.parse(readFileSync(new URL('../docs/autumn-collection-import.json', import.meta.url), 'utf8'));
  const collection = getSeasonalArtworkCollection('autumn');
  for (const item of audit.items.filter((item: { status: string }) => item.status !== 'blocked')) {
    const artwork = collection.artworks.find((artwork) => artwork.id === item.artwork.id);
    assert.ok(artwork, item.artwork.id);
    for (const value of [artwork.title, artwork.artist, artwork.year, artwork.collection, artwork.medium]) {
      assert.ok(value.trim());
    }
    assert.equal(new URL(artwork.sourceUrl).protocol, 'https:');
    assert.equal(artwork.revealPosition, '50% 50%');
    assert.equal(artwork.postcardPosition, '50% 50%');
    assert.equal(artwork.ticketAlignment, 'xMidYMid');
    assert.equal(artwork.tone, 'balanced');
    const bytes = readFileSync(new URL(`../public${artwork.imageUrl}`, import.meta.url));
    assert.ok(bytes.length > 0 && bytes.length < 4_000_000);
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    assert.equal(createHash('sha256').update(bytes).digest('hex'), item.image.sha256);
  }
});

test('late autumn stops on December 20 and keeps persisted editor overrides', () => {
  const config = sanitizeSeasonalArtworkConfig({
    artworks: {
      'goya-vendimia-otono': { postcardPosition: '50% 54%' },
      'halle-vendanges-automne': { title: 'Les Vendanges ou l’Automne', active: false },
      'bruegel-harvesters-autumn': { active: true },
    },
  });
  const collection = getSeasonalArtworkCollection('autumn', config);
  assert.equal(collection.artworks.find((artwork) => artwork.id === 'goya-vendimia-otono')?.postcardPosition, '50% 54%');
  assert.equal(collection.artworks.find((artwork) => artwork.id === 'halle-vendanges-automne')?.active, false);
  assert.ok(getSeasonalArtwork('autumn', '2026-11-16', config));
  assert.ok(getSeasonalArtwork('autumn', '2026-12-20', config));
  assert.equal(getSeasonalArtwork('autumn', '2026-12-21', config), undefined);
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

test('year dates use the effective rotation order, edited period bounds, and active exclusions', () => {
  const config = sanitizeSeasonalArtworkConfig({
    artworks: { 'goya-vendimia-otono': { active: false } },
    periods: {
      autumn: [{
        id: 'early-autumn',
        start: '09-24',
        end: '09-27',
        artworkIds: ['goya-vendimia-otono', 'poussin-automne', 'halle-vendanges-automne'],
      }],
    },
  });

  assert.deepEqual(
    getSeasonalArtworkDatesForYear('poussin-automne', 2026, config),
    ['2026-09-24', '2026-09-26'],
  );
  assert.deepEqual(getSeasonalArtworkDatesForYear('goya-vendimia-otono', 2026, config), []);
  assert.deepEqual(getSeasonalArtworkDatesForYear('unassigned-work', 2026, config), []);
  assert.deepEqual(getSeasonalArtworkDatesForYear('poussin-automne', 999, config), []);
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
