import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import sharp from 'sharp';
import {
  GOLD_NEOCLASSICAL_FRAME, MUSEUM_FRAME_PRESETS, getMuseumFrameCssVariables, resolveMuseumFrame,
  type MuseumFrameId, type ReadyMuseumFrame,
} from '../lib/museum-frames.ts';
import { getMuseumRoomPreset, MUSEUM_ROOM_PRESETS } from '../lib/museum-rooms.ts';

test('the five rooms retain their order and request their own distinct frame', () => {
  assert.deepEqual(MUSEUM_ROOM_PRESETS.map(({ id, frameId }) => [id, frameId]), [
    ['sage', 'sage-contemplativa'], ['ivory', 'ivory-nobile'], ['blue', 'blue-aristocratica'],
    ['terra', 'terra-pittorica'], ['mineral', 'mineral-rarefatta'],
  ]);
  assert.equal(new Set(MUSEUM_ROOM_PRESETS.map(room => room.frameId)).size, 5);
  for (const room of MUSEUM_ROOM_PRESETS) assert.ok(MUSEUM_FRAME_PRESETS[room.frameId]);
});

test('the existing date/artwork mapping and inactive-room fallback remain unchanged', () => {
  for (const [date, artwork, expected] of [
    ['2026-10-03', 'arcimboldo-lautomne-autumn', 'terra'],
    ['2026-10-07', 'millet-haystacks-autumn', 'sage'],
    ['2026-10-08', 'chase-gathering-autumn-flowers', 'terra'],
    ['2026-10-01', 'fixture', 'mineral'], ['2026-10-03', 'fixture', 'blue'],
    ['2026-10-04', 'fixture', 'ivory'], ['', '', 'ivory'],
  ]) assert.equal(getMuseumRoomPreset(date, artwork).id, expected);
  assert.equal(getMuseumRoomPreset('2026-10-08', 'fixture', []).id, 'sage');
});

test('all five rooms resolve to the original gold while every individual variant is inactive', () => {
  assert.deepEqual(Object.keys(MUSEUM_FRAME_PRESETS).filter(id => MUSEUM_FRAME_PRESETS[id as MuseumFrameId].asset === null),
    ['ivory-nobile', 'blue-aristocratica', 'terra-pittorica', 'mineral-rarefatta']);
  for (const id of Object.keys(MUSEUM_FRAME_PRESETS)) {
    assert.equal(MUSEUM_FRAME_PRESETS[id as MuseumFrameId].active, false);
    assert.equal(resolveMuseumFrame(id as MuseumFrameId), GOLD_NEOCLASSICAL_FRAME);
  }
  for (const room of MUSEUM_ROOM_PRESETS) {
    assert.deepEqual(getMuseumFrameCssVariables(resolveMuseumFrame(room.frameId)), getMuseumFrameCssVariables(GOLD_NEOCLASSICAL_FRAME));
  }
});

test('the inactive Sage retains its original 2048px master, geometry and all eight parts', async () => {
  const definition = MUSEUM_FRAME_PRESETS['sage-contemplativa'];
  assert.equal(definition.active, false);
  assert.ok(definition.asset);
  const frame = { ...definition, asset: definition.asset };
  const { asset } = frame;
  const { geometry } = asset;
  const file = (url: string) => new URL(`../public${url}`, import.meta.url).pathname;
  assert.equal(asset.imageUrl, '/images/museum-frame-sage-contemplativa.webp');
  const master = await sharp(file(asset.imageUrl)).metadata();
  assert.equal(master.width, 2048);
  assert.equal(master.height, 2048);
  const thickness = { top: geometry.aperture.top, right: geometry.width - geometry.aperture.right,
    bottom: geometry.height - geometry.aperture.bottom, left: geometry.aperture.left };
  for (const pixels of Object.values(thickness)) assert.ok(pixels / 2048 >= 0.075 && pixels / 2048 <= 0.09);
  for (const part of ['top-left', 'top-right', 'bottom-right', 'bottom-left', 'top', 'right', 'bottom', 'left']) {
    const metadata = await sharp(file(`${asset.partsBaseUrl}/${part}.webp`)).metadata();
    assert.equal(metadata.format, 'webp');
    if (part.includes('-')) {
      assert.equal(metadata.width, geometry.cornerSize);
      assert.equal(metadata.height, geometry.cornerSize);
      assert.equal(metadata.hasAlpha, true);
    } else {
      const rail = part as keyof typeof geometry.rails;
      const horizontal = rail === 'top' || rail === 'bottom';
      assert.equal(horizontal ? metadata.width : metadata.height, geometry.rails[rail].end - geometry.rails[rail].start);
      assert.equal(horizontal ? metadata.height : metadata.width, thickness[rail]);
      assert.ok(geometry.rails[rail].start >= geometry.cornerSize);
      assert.ok(geometry.rails[rail].end <= 2048 - geometry.cornerSize);
    }
  }
  const variables = getMuseumFrameCssVariables(frame);
  assert.equal(Number(variables['--museum-frame-corner-ratio']), geometry.cornerSize / thickness.left);
  assert.ok(Object.values(variables).every(value => !value.includes('museum-frame-gold')));
});

test('the preparation CLI honours an explicit pending frame instead of falling back to gold', () => {
  const script = new URL('../scripts/prepare-museum-frame.mjs', import.meta.url).pathname;
  const result = spawnSync(process.execPath, [script, 'mineral-rarefatta', '--check'], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /La Rarefatta: awaiting its original asset/u);
});

test('a completed frame uses its own asset and asymmetric geometry without changing corner proportions', () => {
  const supplied: ReadyMuseumFrame = {
    id: 'blue-aristocratica', label: 'Measured test fixture', active: true,
    asset: {
      ...GOLD_NEOCLASSICAL_FRAME.asset,
      imageUrl: '/test/blue-original.webp', partsBaseUrl: '/test/blue-parts',
      geometry: {
        ...GOLD_NEOCLASSICAL_FRAME.asset.geometry,
        width: 1600, height: 1200, cornerSize: 180,
        aperture: { left: 80, top: 72, right: 1512, bottom: 1096 },
      },
    },
  };
  const registry = { ...MUSEUM_FRAME_PRESETS, 'blue-aristocratica': supplied };
  const selected = resolveMuseumFrame('blue-aristocratica', registry);
  assert.equal(selected.id, supplied.id);
  assert.equal(selected.asset, supplied.asset);
  assert.equal(resolveMuseumFrame('blue-aristocratica', { ...registry, 'blue-aristocratica': { ...supplied, active: false } }),
    GOLD_NEOCLASSICAL_FRAME, 'available assets remain parked until explicitly enabled');
  const variables = getMuseumFrameCssVariables(selected);
  assert.equal(variables['--museum-frame-corner-ratio'], '2.25');
  assert.equal(variables['--museum-frame-top-ratio'], '0.9');
  assert.equal(variables['--museum-frame-right-ratio'], '1.1');
  assert.equal(variables['--museum-frame-bottom-ratio'], '1.3');
  for (const [key, value] of Object.entries(variables).filter(([key]) => key.startsWith('--museum-frame-image-'))) {
    assert.ok(value.startsWith('url("/test/blue-parts/'), key);
    assert.ok(!value.includes('museum-frame-gold'), 'new assets replace every graphic layer');
  }
});

test('the dimensional reference retains complete native-scale crops and both original alternatives', async () => {
  const { imageUrl, partsBaseUrl, geometry } = GOLD_NEOCLASSICAL_FRAME.asset;
  const file = (url: string) => new URL(`../public${url}`, import.meta.url);
  assert.ok(existsSync(file(imageUrl)));
  assert.ok(existsSync(file('/images/museum-frame-walnut.webp')));
  for (const name of ['top-left', 'top-right', 'bottom-right', 'bottom-left']) {
    const metadata = await sharp(file(`${partsBaseUrl}/${name}.webp`).pathname).metadata();
    assert.equal(metadata.width, geometry.cornerSize);
    assert.equal(metadata.height, geometry.cornerSize);
    assert.equal(metadata.hasAlpha, true, 'the artwork aperture remains transparent');
  }
  const thicknesses = { top: geometry.aperture.top, right: geometry.width - geometry.aperture.right,
    bottom: geometry.height - geometry.aperture.bottom, left: geometry.aperture.left };
  for (const [name, crop] of Object.entries(geometry.rails)) {
    const horizontal = name === 'top' || name === 'bottom';
    const metadata = await sharp(file(`${partsBaseUrl}/${name}.webp`).pathname).metadata();
    assert.equal(horizontal ? metadata.width : metadata.height, crop.end - crop.start);
    assert.equal(horizontal ? metadata.height : metadata.width, thicknesses[name as keyof typeof thicknesses]);
    assert.ok(crop.start >= geometry.cornerSize, 'ornaments excluded from the repeating section');
    assert.ok(crop.end <= (horizontal ? geometry.width : geometry.height) - geometry.cornerSize);
  }
});
