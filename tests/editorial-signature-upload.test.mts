import assert from 'node:assert/strict';
import test from 'node:test';
import { readEditorialImageFile, POET_IMAGE_TYPES } from '../lib/editorial-image-upload.ts';
import { QUOTE_SIGNATURE_MAX_DATA_URL_LENGTH } from '../lib/share/quote-portrait.ts';

test('The reused Editor upload pipeline keeps a transparent PNG canvas for signatures and the existing paper/JPEG path for other images', async () => {
  const names = ['FileReader', 'Image', 'document'] as const;
  const originals = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name));
  let broken = false, huge = false;
  const calls: { fill: number; draw: number; encodings: unknown[]; width: number; height: number } = { fill: 0, draw: 0, encodings: [], width: 0, height: 0 };
  Object.defineProperty(globalThis, 'FileReader', { configurable: true, value: class {
    result = 'data:image/png;base64,AA=='; onload?: () => void;
    readAsDataURL() { this.onload?.(); }
  } });
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: class {
    naturalWidth = 2400; naturalHeight = 800; onload?: () => void; onerror?: () => void;
    set src(_value: string) { if (broken) this.onerror?.(); else this.onload?.(); }
  } });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: (name: string) => {
    assert.equal(name, 'canvas');
    return { set width(value: number) { calls.width = value; }, set height(value: number) { calls.height = value; },
      getContext: () => ({ fillRect: () => { calls.fill++; }, drawImage: () => { calls.draw++; } }),
      toDataURL: (format: string, quality?: number) => {
        calls.encodings.push({ format, quality });
        return `data:${format};base64,${huge ? 'A'.repeat(QUOTE_SIGNATURE_MAX_DATA_URL_LENGTH) : 'AA=='}`;
      },
    };
  } } });
  try {
    const file = { type: 'image/png' } as File;
    const options = { preserveTransparency: true, maxDimension: 1200, maxDataUrlLength: QUOTE_SIGNATURE_MAX_DATA_URL_LENGTH };
    for (const type of ['image/png', 'image/jpeg', 'image/webp']) {
      assert.equal(await readEditorialImageFile({ type } as File, POET_IMAGE_TYPES, options), 'data:image/png;base64,AA==');
    }
    assert.equal(calls.fill, 0, 'Signatures must never be flattened onto the old cream JPEG background.');
    assert.equal(calls.width, 1200); assert.equal(calls.height, 400);
    assert.deepEqual(calls.encodings[0], { format: 'image/png', quality: undefined });
    assert.equal(await readEditorialImageFile(file), 'data:image/jpeg;base64,AA==');
    assert.equal(calls.fill, 1); assert.equal(calls.width, 1400);
    assert.deepEqual(calls.encodings[3], { format: 'image/jpeg', quality: 0.78 });
    broken = true;
    await assert.rejects(readEditorialImageFile(file, POET_IMAGE_TYPES, options), /anteprima/u);
    broken = false; huge = true;
    await assert.rejects(readEditorialImageFile(file, POET_IMAGE_TYPES, options), /troppo grande/u);
    await assert.rejects(readEditorialImageFile({ type: 'image/svg+xml' } as File, POET_IMAGE_TYPES, options), /JPG, PNG o WebP/u);
  } finally {
    names.forEach((name, index) => {
      if (originals[index]) Object.defineProperty(globalThis, name, originals[index]!); else Reflect.deleteProperty(globalThis, name);
    });
  }
});
