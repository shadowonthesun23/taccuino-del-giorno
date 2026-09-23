import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getEditorialAuthorImage,
  getEditorialAuthorManualSource,
  getEditorialAuthorSource,
  hasEditorialAuthorArtwork,
  replaceEditorialAuthorSource,
  sanitizeEditorialMediaOverrides,
} from '../lib/editorial-media.ts';

const automatic = 'https://example.com/automatic.jpg';
const manual = 'https://example.com/manual.jpg';
const drawing = 'data:image/webp;base64,UklGRg==';

test('manual author source is sanitized and preferred over the automatic photo', () => {
  assert.equal(getEditorialAuthorImage({}, automatic), automatic);

  const overrides = sanitizeEditorialMediaOverrides({
    autore_source: manual,
    ignored: 'https://example.com/ignored.jpg',
  });

  assert.equal(overrides.autore_source, manual);
  assert.equal(getEditorialAuthorSource(overrides, automatic), manual);
  assert.equal(getEditorialAuthorImage(overrides, automatic), manual);
  assert.equal('ignored' in overrides, false);
});

test('generated drawing stays distinct from its selected source', () => {
  const overrides = { autore: drawing, autore_source: manual };

  assert.equal(getEditorialAuthorSource(overrides, automatic), manual);
  assert.equal(getEditorialAuthorImage(overrides, automatic), drawing);
});

test('changing or removing the selected source invalidates an old drawing', () => {
  const changed = replaceEditorialAuthorSource({ autore: drawing, autore_source: manual, opera: automatic }, automatic);
  assert.equal(changed.autore, undefined);
  assert.equal(changed.autore_source, automatic);
  assert.equal(changed.opera, automatic);

  const removed = replaceEditorialAuthorSource(changed, '');
  assert.equal(removed.autore, undefined);
  assert.equal(removed.autore_source, undefined);
  assert.equal(getEditorialAuthorSource(removed, automatic), automatic);
  assert.equal(getEditorialAuthorImage(removed, automatic), automatic);
});

test('uploaded image data URLs remain valid author sources', () => {
  const uploaded = 'data:image/jpeg;base64,AA==';
  const overrides = sanitizeEditorialMediaOverrides({ autore_source: uploaded });

  assert.equal(getEditorialAuthorSource(overrides, automatic), uploaded);
});

test('legacy manual photos remain sources while legacy generated WebPs do not', () => {
  const legacyManual = { autore: manual };
  const legacyDrawing = { autore: drawing };

  assert.equal(getEditorialAuthorManualSource(legacyManual), manual);
  assert.equal(getEditorialAuthorSource(legacyManual, automatic), manual);
  assert.equal(hasEditorialAuthorArtwork(legacyManual), false);
  assert.equal(getEditorialAuthorManualSource(legacyDrawing), '');
  assert.equal(getEditorialAuthorSource(legacyDrawing, automatic), automatic);
  assert.equal(hasEditorialAuthorArtwork(legacyDrawing), true);
});
