import assert from 'node:assert/strict';
import test from 'node:test';
import { getEditorialPoemMedia, normalizeEditorialMediaValue, sanitizeEditorialMediaOverrides } from '../lib/editorial-media.ts';
import { POET_IMAGE_TYPES, readEditorialImageFile } from '../lib/editorial-image-upload.ts';
import { createPoemSharePayload } from '../lib/share/poem.ts';
import type { ReadingMedia } from '../lib/types.ts';

const automatic: ReadingMedia = { imageUrl: 'https://example.test/automatic.jpg', source: 'wikimedia', sourceUrl: 'https://example.test/source',
  author: 'Autore automatico', title: 'Titolo automatico', license: 'CC BY', licenseUrl: 'https://example.test/license' };

test('Poet URL/credit overrides are independent from the day figure and removal restores the exact automatic media', () => {
  const overrides = sanitizeEditorialMediaOverrides({ autore: 'https://example.test/figure.jpg', poesia: 'https://example.test/poet.webp',
    poesia_artwork_author: 'Fotografo', poesia_artwork_title: ' Ritratto\n del poeta ', poesia_artwork_source: 'Archivio personale' });
  const media = getEditorialPoemMedia(overrides, automatic)!;
  assert.equal(media.imageUrl, overrides.poesia); assert.equal(media.source, 'editorial');
  assert.equal(media.credit, 'Fotografo · Ritratto del poeta · Archivio personale');
  assert.equal(media.license, ''); assert.equal(media.sourceUrl, '');
  assert.equal(overrides.autore, 'https://example.test/figure.jpg');
  const payload = createPoemSharePayload({ poesia: { autore: 'Poeta', testo: 'Verso intero', fonte: 'Opera', nota: '' } }, {
    date: '2026-10-08', poemMedia: { overrides, artwork: automatic, crop: { x: 25, y: 65, zoom: 1.2 } },
    shareStyles: { classic: false, material: false, defaultStyle: 'base' },
  });
  assert.equal(payload.artwork?.imageUrl, overrides.poesia);
  assert.equal(payload.artwork?.credit, media.credit);
  assert.deepEqual(payload.artwork?.crop, { x: 25, y: 65, zoom: 1.2 });
  assert.equal(getEditorialPoemMedia({ ...overrides, poesia: '' }, automatic), automatic);
  assert.equal(getEditorialPoemMedia({ ...overrides, poesia: 'http://invalid.test/photo' }, null), null);
  assert.equal(normalizeEditorialMediaValue('http://invalid.test/photo'), '');
});

test('Poet JPG/PNG/WebP upload reuses Media dimensions, JPEG compression and encoded size limit; invalid inputs fail', async () => {
  const descriptors = new Map(['FileReader', 'Image', 'document'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  let dataUrl = 'data:image/jpeg;base64,/9j/AAAA', broken = false, mime = '', quality = 0;
  const canvas = { width: 0, height: 0, getContext: () => ({ fillStyle: '', fillRect() {}, drawImage() {} }),
    toDataURL(type: string, value: number) { mime = type; quality = value; return dataUrl; } };
  Object.defineProperty(globalThis, 'FileReader', { configurable: true, value: class {
    result = 'data:image/png;base64,AAAA'; onload?: () => void;
    readAsDataURL() { this.onload?.(); }
  } });
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: class {
    naturalWidth = 2800; naturalHeight = 1400; onload?: () => void; onerror?: () => void;
    set src(_value: string) { if (broken) this.onerror?.(); else this.onload?.(); }
  } });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => canvas } });
  try {
    for (const type of POET_IMAGE_TYPES) assert.equal(await readEditorialImageFile({ type } as File, POET_IMAGE_TYPES), dataUrl);
    assert.equal(mime, 'image/jpeg'); assert.equal(quality, 0.78);
    assert.equal(canvas.width, 1400); assert.equal(canvas.height, 700);
    for (const type of ['image/gif', 'image/svg+xml', 'text/plain']) await assert.rejects(readEditorialImageFile({ type } as File, POET_IMAGE_TYPES), /JPG, PNG o WebP/u);
    dataUrl = 'data:image/jpeg;base64,' + 'A'.repeat(700_000);
    await assert.rejects(readEditorialImageFile({ type: 'image/png' } as File, POET_IMAGE_TYPES), /troppo grande/u);
    broken = true;
    await assert.rejects(readEditorialImageFile({ type: 'image/jpeg' } as File, POET_IMAGE_TYPES), /anteprima/u);
  } finally {
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key);
    }
  }
});
