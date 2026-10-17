import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareSoftImage } from '../app/prototipo-mobile/useSoftImage.ts';

let sourceId = 0;
function harness({ cached = false, reduced = false, source = `/image-${++sourceId}.jpg` } = {}) {
  let finishDecode!: () => void, rejectDecode!: () => void;
  let cancellations = 0, decodes = 0;
  const decoded = new Promise<void>((resolve, reject) => { finishDecode = resolve; rejectDecode = reject; });
  const listeners = new Map<string, () => void>();
  const attributes = new Set(['data-soft-image-pending']);
  const animations: { frames: unknown; options: unknown }[] = [];
  const image = {
    src: source, currentSrc: source,
    complete: cached, naturalWidth: cached ? 800 : 0,
    style: { opacity: '' },
    ownerDocument: { defaultView: {
      getComputedStyle: () => ({ opacity: '0.9' }),
      matchMedia: () => ({ matches: reduced }),
    } },
    decode: () => { decodes++; return decoded; },
    animate: (frames: unknown, options: unknown) => {
      animations.push({ frames, options });
      return { cancel: () => { cancellations++; } };
    },
    removeAttribute: (name: string) => attributes.delete(name),
    addEventListener: (name: string, fn: () => void) => listeners.set(name, fn),
    removeEventListener: (name: string) => listeners.delete(name),
  };
  const cleanup = prepareSoftImage(image as unknown as HTMLImageElement);
  const load = () => { image.complete = true; image.naturalWidth = 800; listeners.get('load')?.(); };
  return { image, cleanup, load, listeners, attributes, animations, finishDecode, rejectDecode,
    get cancellations() { return cancellations; }, get decodes() { return decodes; } };
}

test('a cold image stays in its layout but reveals only after decode, preserving its authored opacity', async () => {
  const h = harness();
  assert.equal(h.image.style.opacity, '0');
  h.load(); h.load();
  assert.equal(h.decodes, 1, 'duplicate load events do not restart decoding');
  assert.equal(h.animations.length, 0);
  assert.ok(h.attributes.has('data-soft-image-pending'));
  h.finishDecode(); await Promise.resolve();
  assert.equal(h.image.style.opacity, '');
  assert.equal(h.attributes.size, 0);
  assert.deepEqual(h.animations[0].frames, [{ opacity: 0 }, { opacity: '0.9' }]);
  h.cleanup();
  assert.equal(h.cancellations, 1);
  assert.equal(h.listeners.size, 0);
});

test('already displayed cached images remain visible without replaying or decoding them again', async () => {
  const first = harness();
  first.load(); first.finishDecode(); await Promise.resolve(); first.cleanup();
  const h = harness({ cached: true, source: first.image.src });
  assert.equal(h.image.style.opacity, '');
  assert.equal(h.attributes.size, 0);
  assert.equal(h.animations.length, 0);
  assert.equal(h.decodes, 0);
  h.cleanup();
});

test('a first image downloaded before hydration still gets its soft reveal', async () => {
  const h = harness({ cached: true });
  assert.equal(h.image.style.opacity, '0');
  h.finishDecode(); await Promise.resolve();
  assert.equal(h.animations.length, 1);
  assert.equal(h.attributes.size, 0);
  h.cleanup();
});

test('changing source or unmounting during decode cannot reveal stale pixels', async () => {
  const h = harness();
  h.load(); h.cleanup();
  h.finishDecode(); await Promise.resolve();
  assert.equal(h.animations.length, 0);
  assert.equal(h.listeners.size, 0);
  assert.equal(h.image.style.opacity, '');
});

test('reduced motion still waits for a whole image, then displays it without animation', async () => {
  const h = harness({ reduced: true });
  h.load();
  assert.equal(h.image.style.opacity, '0');
  h.finishDecode(); await Promise.resolve();
  assert.equal(h.image.style.opacity, '');
  assert.equal(h.animations.length, 0);
  assert.equal(h.attributes.size, 0);
  h.cleanup();
});

test('a decode rejection after successful loading does not leave a valid image hidden', async () => {
  const h = harness();
  h.load(); h.rejectDecode(); await Promise.resolve();
  assert.equal(h.image.style.opacity, '');
  assert.equal(h.animations.length, 1);
  h.cleanup();
});

test('network errors keep the original error/fallback handling free to remove the image', () => {
  const h = harness();
  h.listeners.get('error')?.();
  assert.equal(h.image.style.opacity, '');
  assert.equal(h.attributes.size, 0);
  assert.equal(h.animations.length, 0);
  h.cleanup();
});
