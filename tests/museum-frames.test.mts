import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { makePeriodicRail } from '../scripts/lib/museum-frame-texture.mjs';
import {
  GOLD_NEOCLASSICAL_FRAME, ORIGINAL_SAGE_FRAME_ASSET, MUSEUM_FRAME_PRESETS, getMuseumFrameCssVariables, resolveMuseumFrame,
  type MuseumFrameId, type ReadyMuseumFrame,
} from '../lib/museum-frames.ts';
import { getMuseumRoomPreset, MUSEUM_ROOM_PRESETS } from '../lib/museum-rooms.ts';

test('the five rooms retain their order and request their own distinct frame', () => {
  assert.deepEqual(MUSEUM_ROOM_PRESETS.map(({ id, frameId }) => [id, frameId]), [
    ['sage', 'sage-contemplativa'], ['ivory', 'ivory-nobile'], ['blue', 'mineral-rarefatta'],
    ['terra', 'terra-pittorica'], ['mineral', 'blue-aristocratica'],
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

test('five approved assignments select their frames without fallback while Ivory retains the original gold', () => {
  for (const room of MUSEUM_ROOM_PRESETS) {
    assert.equal(MUSEUM_FRAME_PRESETS[room.frameId].active, true);
    assert.equal(resolveMuseumFrame(room.frameId).id, room.frameId);
  }
  assert.equal(resolveMuseumFrame('ivory-nobile').asset, GOLD_NEOCLASSICAL_FRAME.asset);
  assert.deepEqual(getMuseumFrameCssVariables(resolveMuseumFrame('ivory-nobile')), getMuseumFrameCssVariables(GOLD_NEOCLASSICAL_FRAME));
  assert.equal(new Set(MUSEUM_ROOM_PRESETS.map(room => resolveMuseumFrame(room.frameId).asset.imageUrl)).size, 5);
});

test('the previous Sage retains its original 2048px master, geometry and all eight parts', async () => {
  const frame = { id: 'sage-original', label: 'Previous Sage', active: false, asset: ORIGINAL_SAGE_FRAME_ASSET };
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

test('the preparation CLI checks an explicitly selected frame without preparing or falling back to gold', () => {
  const script = new URL('../scripts/prepare-museum-frame.mjs', import.meta.url).pathname;
  const result = spawnSync(process.execPath, [script, 'mineral-rarefatta', '--lossless', '--check'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /mineral-rarefatta: source and crop geometry verified; no files written/u);
});

test('inactive or missing frames still fall back to the intact gold reference', () => {
  for (const room of MUSEUM_ROOM_PRESETS) {
    const frame = MUSEUM_FRAME_PRESETS[room.frameId];
    assert.equal(resolveMuseumFrame(room.frameId, { ...MUSEUM_FRAME_PRESETS, [room.frameId]: { ...frame, active: false } }), GOLD_NEOCLASSICAL_FRAME);
    assert.equal(resolveMuseumFrame(room.frameId, { ...MUSEUM_FRAME_PRESETS, [room.frameId]: { ...frame, asset: null } }), GOLD_NEOCLASSICAL_FRAME);
  }
});

test('all four new frames retain native profiles, lossless prepared rails and transparent artwork openings', async () => {
  const file = (url: string) => new URL(`../public${url}`, import.meta.url).pathname;
  for (const id of ['sage-contemplativa', 'blue-aristocratica', 'terra-pittorica', 'mineral-rarefatta'] as MuseumFrameId[]) {
    const { asset } = resolveMuseumFrame(id);
    const { geometry } = asset;
    const { aperture: a, cornerSize: c } = geometry;
    const master = await sharp(file(asset.imageUrl)).metadata();
    assert.equal(master.width, geometry.width);
    assert.equal(master.height, geometry.height);
    for (const [part, left, top, x, y] of [
      ['top-left', 0, 0, a.left + 1, a.top + 1],
      ['top-right', geometry.width - c, 0, a.right - 1, a.top + 1],
      ['bottom-right', geometry.width - c, geometry.height - c, a.right - 1, a.bottom - 1],
      ['bottom-left', 0, geometry.height - c, a.left + 1, a.bottom - 1],
    ] as const) {
      const { data, info } = await sharp(file(`${asset.partsBaseUrl}/${part}.webp`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      assert.equal(info.width, c);
      assert.equal(info.height, c);
      assert.equal(data[((y - top) * c + x - left) * 4 + 3], 0, `${id}/${part}: no opaque source center covers the artwork`);
    }
    for (const [side, horizontal, offset, thickness] of [
      ['top', true, 0, a.top], ['right', false, a.right, geometry.width - a.right],
      ['bottom', true, a.bottom, geometry.height - a.bottom], ['left', false, 0, a.left],
    ] as const) {
      const { start, end, seamBlendSize } = geometry.rails[side];
      const region = horizontal ? { left: start, top: offset, width: end - start, height: thickness }
        : { left: offset, top: start, width: thickness, height: end - start };
      const source = await sharp(file(asset.imageUrl)).extract(region).removeAlpha().raw().toBuffer();
      const expected = seamBlendSize === undefined ? source : Buffer.from(makePeriodicRail({ data: source,
        width: region.width, height: region.height, channels: 3, horizontal, blendSize: seamBlendSize }).data);
      const actual = await sharp(file(`${asset.partsBaseUrl}/${side}.webp`)).removeAlpha().raw().toBuffer();
      assert.deepEqual(actual, expected, `${id}/${side}: native profile, optional photographic overlap, no resize or lossy conversion`);
      assert.ok(start >= c && end <= (horizontal ? geometry.width : geometry.height) - c);
    }
  }
});

test('the three repaired frames preserve every previously prepared corner unchanged', async () => {
  const file = (url: string) => new URL(`../public${url}`, import.meta.url).pathname;
  for (const id of ['blue-aristocratica', 'terra-pittorica', 'mineral-rarefatta'] as MuseumFrameId[]) {
    const { asset } = resolveMuseumFrame(id);
    assert.ok(asset.partsBaseUrl.endsWith('-continuous'));
    for (const corner of ['top-left', 'top-right', 'bottom-right', 'bottom-left']) {
      const current = await readFile(file(`${asset.partsBaseUrl}/${corner}.webp`));
      const previous = await readFile(file(`${asset.partsBaseUrl.replace(/-continuous$/u, '')}/${corner}.webp`));
      assert.deepEqual(current, previous, `${id}/${corner}: original ornament and alpha retained byte-for-byte`);
    }
  }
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
