import assert from 'node:assert/strict';
import test from 'node:test';
import { getTavolaContentRect, getTavolaFigureInk, getTavolaPhotoInk, getTavolaToneAlpha } from '../lib/tavola-photo-contrast.ts';

test('Figure captions stay white on midtones and mixed photos, switching only on near-white backgrounds', () => {
  assert.equal(getTavolaFigureInk([180, 170, 155, 255]), 'light');
  assert.equal(getTavolaFigureInk([220, 220, 220, 255]), 'light');
  assert.equal(getTavolaFigureInk([250, 248, 240, 255]), 'dark');
  const mixed = [...Array.from({ length: 9 }, () => [250, 250, 250, 255]), [80, 70, 60, 255]].flat();
  assert.equal(getTavolaFigureInk(mixed), 'light');
  assert.equal(getTavolaFigureInk([]), 'light');
  assert.equal(getTavolaFigureInk([255, 255, 255, 0]), 'light');
});

test('desktop text chooses the stronger contrast on pale, dark and mid-grey photos', () => {
  assert.equal(getTavolaPhotoInk([248, 239, 220, 255]), 'dark');
  assert.equal(getTavolaPhotoInk([25, 30, 35, 255]), 'light');
  for (const grey of [150, 175, 190, 200]) {
    assert.equal(getTavolaPhotoInk([grey, grey, grey, 255]), 'dark');
  }
});

test('a few highlights do not outweigh the dark text region', () => {
  const pixels = [...Array.from({ length: 9 }, () => [40, 40, 40, 255]), [255, 255, 255, 255]].flat();
  assert.equal(getTavolaPhotoInk(pixels), 'light');
});

test('mixed album photography keeps stable ivory ink while uniform pale regions use dark ink', () => {
  const mixed = [25, 25, 25, 255, ...Array.from({ length: 4 }, () => [245, 245, 245, 255]).flat()];
  assert.equal(getTavolaPhotoInk(mixed, 'light'), 'light');
  assert.equal(getTavolaPhotoInk([245, 245, 245, 255], 'light'), 'dark');
});

test('transparent and empty samples retain the safe light fallback', () => {
  assert.equal(getTavolaPhotoInk([255, 255, 255, 0, 25, 25, 25, 255]), 'light');
  assert.equal(getTavolaPhotoInk([]), 'light');
});

test('preview crop finds an embedded panel while rejecting full-bleed images', () => {
  const width = 100, height = 80;
  const pixels = new Uint8ClampedArray(width * height * 4).fill(255);
  // Printed title above the panel must not be mistaken for the photograph.
  for (let y = 5; y < 8; y++) for (let x = 35; x < 65; x++) {
    pixels.set([20, 20, 20, 255], (y * width + x) * 4);
  }
  for (let y = 20; y < 70; y++) for (let x = 10; x < 90; x++) {
    pixels.set([70, 70, 70, 255], (y * width + x) * 4);
  }
  const crop = getTavolaContentRect(pixels, width, height);
  assert.ok(crop);
  assert.ok(crop.x > .1 && crop.x < .15);
  assert.ok(crop.y > .25 && crop.y < .3);
  assert.ok(crop.width > .7 && crop.height > .5);
  const dark = new Uint8ClampedArray(width * height * 4);
  assert.equal(getTavolaContentRect(dark, width, height), null);
  assert.equal(getTavolaContentRect(new Uint8ClampedArray(width * height * 4).fill(255), width, height), null);
});

test('photographic tone leaves readable pixels untouched and corrects mixed light/dark regions', () => {
  assert.equal(getTavolaToneAlpha(245, 240, 230, 'dark'), 0);
  assert.equal(getTavolaToneAlpha(25, 25, 25, 'light'), 0);
  assert.ok(getTavolaToneAlpha(25, 25, 25, 'dark') > .4);
  assert.ok(getTavolaToneAlpha(245, 240, 230, 'light') > .4);
  assert.ok(getTavolaToneAlpha(25, 25, 25, 'dark') < 1);
  assert.ok(getTavolaToneAlpha(245, 240, 230, 'light') < 1);
});
