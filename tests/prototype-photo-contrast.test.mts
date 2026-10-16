import assert from 'node:assert/strict';
import test from 'node:test';
import { getPhotoDrawRect, getPhotoInk } from '../app/prototipo-mobile/photo-contrast.ts';

test('light photographs use dark ink and dark photographs use light ink', () => {
  assert.equal(getPhotoInk([248, 239, 220, 255, 225, 224, 210, 255]), 'dark');
  assert.equal(getPhotoInk([20, 22, 40, 255, 55, 39, 30, 255]), 'light');
  // The top and bottom are independent, even within the same photograph.
  assert.notEqual(getPhotoInk([245, 245, 245, 255]), getPhotoInk([30, 30, 30, 255]));
});

test('transparent pixels cannot turn a dark image into a light sample', () => {
  assert.equal(getPhotoInk([255, 255, 255, 0, 15, 15, 15, 255]), 'light');
  assert.equal(getPhotoInk([]), 'light');
  assert.equal(getPhotoInk([255, 255, 255, 0]), 'light');
});

test('grey photographs keep light ink, even when their average passed the former threshold', () => {
  for (const grey of [130, 150, 175, 190, 200]) {
    assert.equal(getPhotoInk([grey, grey, grey, 255]), 'light');
  }
});

test('a uniform pale label can keep dark ink while a grey lower caption stays light', () => {
  const grey = [185, 185, 185, 255];
  assert.equal(getPhotoInk(grey, 'top'), 'dark');
  assert.equal(getPhotoInk(grey, 'bottom'), 'light');
  assert.equal(getPhotoInk([80, 80, 80, 255], 'top'), 'light');
});

test('a white beard or bright sky cannot outweigh dark details behind the text', () => {
  const mixed = [...Array.from({ length: 7 }, () => [245, 245, 245, 255]),
    ...Array.from({ length: 3 }, () => [65, 65, 65, 255])].flat();
  assert.equal(getPhotoInk(mixed), 'light');
  // Dark ink remains available on genuinely pale, largely uniform paper/sky.
  assert.equal(getPhotoInk(Array.from({ length: 10 }, () => [230, 225, 218, 255]).flat()), 'dark');
});

test('portrait/landscape crops sample the visible image rather than its uncropped centre', () => {
  assert.deepEqual(getPhotoDrawRect({ x: 26, y: 100, width: 162, height: 360 },
    { width: 600, height: 600 }, '50% 50%'), { x: -73, y: 100, width: 360, height: 360 });
  assert.deepEqual(getPhotoDrawRect({ x: 26, y: 100, width: 338, height: 420 },
    { width: 600, height: 1200 }, '50% 25%'), { x: 26, y: 36, width: 338, height: 676 });
});

test('editorial zoom and focal position are reflected in the sampled rectangle', () => {
  assert.deepEqual(getPhotoDrawRect({ x: -100, y: -200, width: 600, height: 800 },
    { width: 1200, height: 800 }, 'right top'), { x: -700, y: -200, width: 1200, height: 800 });
});
