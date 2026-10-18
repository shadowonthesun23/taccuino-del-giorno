import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DEFAULT_ARCHIVE_PORTRAIT_POSITION, dragArchivePortraitPosition, getArchivePortraitImageStyle, resolveArchivePortraitPosition, sanitizeArchivePortraitPosition } from '../lib/archive-portrait-position.ts';
import { getEditorialMediaDocument, sanitizeEditorialMediaCrops, saveEditorialMediaDocument, getEditorialMediaCropImageStyle } from '../lib/editorial-media.ts';

test('legacy conversion preserves source centre when reachable, clamps otherwise, never increases zoom', () => {
  for (const image of [{ width: 320, height: 640 }, { width: 800, height: 200 }, { width: 400, height: 400 }]) {
    for (const scale of [1, 1.3, 1.8]) for (const x of [0, 30, 50, 100]) for (const y of [0, 38, 50, 100]) {
      const old = { x, y, scale };
      const result = resolveArchivePortraitPosition(old, image);
      const next = result.position;
      assert.equal(next.scale, scale);
      assert.equal(next.version, 2);
      assert.deepEqual(next.legacy, old);
      assert.deepEqual(resolveArchivePortraitPosition(next, image).position, next);
      assert.deepEqual(sanitizeEditorialMediaCrops({ autore_archivio: next }).autore_archivio, next);
      const a = Math.max(160 / image.width, 72 / image.height) * scale;
      const b = Math.max(68 / image.width, 92 / image.height) * scale;
      for (const [size, before, after, p, q] of [[image.width, 160, 68, x, next.x], [image.height, 72, 92, y, next.y]]) {
        const focal = (before / 2 + (size * a - before) * p / 100) / a;
        const offset = (size * b - after) * q / 100;
        assert.ok(offset >= -1e-8 && offset <= size * b - after + 1e-8);
        if (!result.limited) assert.ok(Math.abs((after / 2 + offset) / b - focal) < 1e-8);
      }
    }
  }
});

test('missing dimensions do not invent a migration; absent crop stays centred', () => {
  const old = { x: 23, y: 14, scale: 1.2 };
  assert.deepEqual(resolveArchivePortraitPosition(old, { width: 0, height: 0 }).position, old);
  assert.equal(resolveArchivePortraitPosition(old, { width: 320, height: 640 }).limited, true);
  assert.deepEqual(resolveArchivePortraitPosition(undefined, { width: 320, height: 640 }).position, DEFAULT_ARCHIVE_PORTRAIT_POSITION);
});

test('vertical drag preserves version and recoverable coordinates at the current ratio', () => {
  const start = { x: 50, y: 50, scale: 1, version: 2 as const, legacy: { x: 12, y: 25, scale: 1 } };
  const moved = dragArchivePortraitPosition(start, { x: 5, y: 0 }, { width: 68, height: 92 }, { width: 800, height: 200 });
  assert.ok(moved.x < 50);
  assert.equal(moved.y, 50);
  assert.equal(moved.version, 2);
  assert.deepEqual(moved.legacy, start.legacy);
});

test('missing, null and invalid positions use center; valid coordinates are clamped', () => {
  for (const value of [undefined, null, {}, { x: NaN, y: Infinity }]) {
    assert.deepEqual(sanitizeArchivePortraitPosition(value), { x: 50, y: 50, scale: 1 });
  }
  assert.deepEqual(sanitizeArchivePortraitPosition({ x: -8, y: 150, scale: 3 }), { x: 0, y: 100, scale: 1.8 });
  assert.deepEqual(sanitizeArchivePortraitPosition({ x: 25, y: 38, scale: 0.7 }), { x: 25, y: 38, scale: 1 });
  assert.deepEqual(sanitizeArchivePortraitPosition({ x: 25, y: 38, zoom: 1 }), { x: 25, y: 38, scale: 1 });
  assert.deepEqual(sanitizeEditorialMediaCrops({ autore_archivio: null }), {});
});

test('drag follows the photograph in either overflowing axis and clamps edges', () => {
  const frame = { width: 160, height: 72 };
  const portrait = { width: 320, height: 640 };
  assert.deepEqual(dragArchivePortraitPosition({ x: 50, y: 50, scale: 1 }, { x: 20, y: 24.8 }, frame, portrait), { x: 50, y: 40, scale: 1 });
  assert.deepEqual(dragArchivePortraitPosition({ x: 50, y: 50, scale: 1 }, { x: 0, y: -1000 }, frame, portrait), { x: 50, y: 100, scale: 1 });
  const landscape = { width: 800, height: 200 };
  assert.deepEqual(dragArchivePortraitPosition({ x: 50, y: 50, scale: 1 }, { x: 12.8, y: 20 }, frame, landscape), { x: 40, y: 50, scale: 1 });
  assert.deepEqual(dragArchivePortraitPosition({ x: 50, y: 50, scale: 1 }, { x: 0, y: 0 }, frame, portrait), DEFAULT_ARCHIVE_PORTRAIT_POSITION);
});

test('zoom creates horizontal room for portraits and vertical room for landscapes', () => {
  const frame = { width: 160, height: 72 };
  const result = dragArchivePortraitPosition({ x: 50, y: 50, scale: 1.3 },
    { x: 4.8, y: 34.4 }, frame, { width: 320, height: 640 });
  assert.ok(Math.abs(result.x - 40) < 0.0001);
  assert.ok(Math.abs(result.y - 40) < 0.0001);
  assert.equal(result.scale, 1.3);
  const landscape = dragArchivePortraitPosition({ x: 50, y: 50, scale: 1.3 },
    { x: 0, y: 2.16 }, frame, { width: 800, height: 200 });
  assert.ok(Math.abs(landscape.y - 40) < 0.0001);
});

test('shared image transform anchors the focal point while zooming, without uncovered viewport edges', () => {
  for (const scale of [1, 1.3, 1.8]) {
    for (const x of [0, 35, 50, 100]) {
      const style = getArchivePortraitImageStyle({ x, y: 38, scale });
      assert.equal(style.transform, `scale(${scale})`);
      assert.equal(style.objectPosition, `${x}% 38%`);
      assert.equal(style.transformOrigin, style.objectPosition);
      for (const [dimension, frame, position] of [[160, 160, x / 100], [320, 72, 0.38]]) {
        const offset = -(scale * dimension - frame) * position;
        assert.ok(offset <= 0 && offset + scale * dimension >= frame);
        assert.ok(Math.abs(offset + scale * dimension * position - frame * position) < 0.0001);
      }
    }
  }
});

test('normal Media save/read round-trip restores Archive position independently of Home crops', () => {
  const store = new Map<string, string>();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  } } });
  try {
    const home = { x: 32, y: 70, zoom: 1.3 };
    const document = { overrides: { autore_source: 'https://example.com/source.jpg' },
      crops: { autore: home, autore_archivio: { x: 63, y: 38, scale: 1.3 } } };
    assert.equal(saveEditorialMediaDocument('2026-10-03', document), true);
    assert.deepEqual(getEditorialMediaDocument('2026-10-03'), document);
    const homeStyle = getEditorialMediaCropImageStyle(home);
    saveEditorialMediaDocument('2026-10-03', { ...document, crops: { ...document.crops,
      autore_archivio: { ...DEFAULT_ARCHIVE_PORTRAIT_POSITION } } });
    assert.deepEqual(getEditorialMediaDocument('2026-10-03').crops.autore_archivio, { x: 50, y: 50, scale: 1 });
    assert.deepEqual(getEditorialMediaCropImageStyle(home), homeStyle);
    assert.deepEqual(sanitizeEditorialMediaCrops({ autore_archivio: { x: 10, y: 20 } }).autore_archivio, { x: 10, y: 20, scale: 1 });
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('Archive receives the saved position; source replacement leaves it intact', () => {
  const api = readFileSync(new URL('../app/api/archivio/route.ts', import.meta.url), 'utf8');
  const portrait = readFileSync(new URL('../app/components/ArchivePortrait.tsx', import.meta.url), 'utf8');
  const editor = readFileSync(new URL('../app/editor/page.tsx', import.meta.url), 'utf8');
  assert.match(api, /archive_position:crops->autore_archivio/);
  assert.match(portrait, /resolveArchivePortraitPosition\(position, size\)/);
  assert.doesNotMatch(portrait, /fetch\(|new Image\(|ResizeObserver|setDimensions/);
  assert.match(portrait, /loading=\{eager \? 'eager' : 'lazy'\}/);
  const replace = editor.slice(editor.indexOf('function updateMediaOverride'), editor.indexOf('function updateMediaCrop'));
  assert.doesNotMatch(replace, /delete next\.autore_archivio/);
});

test('Archive crop preview fills its editor stage without changing public thumbnail geometry', () => {
  const editorStyles = readFileSync(new URL('../app/editor/components/archivePortraitPosition.module.css', import.meta.url), 'utf8');
  const globalStyles = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  const editorPortrait = editorStyles.match(/\.stage :global\(\.archive-entry-portrait\)\s*\{([^}]+)\}/u)?.[1] ?? '';
  const publicPortrait = globalStyles.match(/\.archive-entry-portrait\s*\{([^}]+)\}/u)?.[1] ?? '';

  assert.match(editorPortrait, /width:\s*100%/u);
  assert.match(editorPortrait, /height:\s*100%/u);
  assert.match(publicPortrait, /height:\s*92px/u);
  assert.match(globalStyles, /\.archive-entry-portrait img\s*\{[\s\S]*?object-fit:\s*cover/u);
});
