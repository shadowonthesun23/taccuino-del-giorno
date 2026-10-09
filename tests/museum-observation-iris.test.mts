import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { MUSEUM_GUIDED_OBSERVATIONS } from '../lib/museum-guided-observation.ts';
import { getMuseumObservationDemo } from '../lib/museum-observation-demo.ts';
import { getMuseumGuidedObservationLayout } from '../lib/museum-observation-layout.ts';
import type * as Iris from '../components/ui/useMuseumObservationIris.ts';

const code = ts.transpileModule(readFileSync(new URL('../components/ui/useMuseumObservationIris.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
function harness() {
  let cursor = 0, now = 0, id = 0;
  let reduced = false;
  const refs: Array<{ current: unknown }> = [];
  const frames = new Map<number, (time: number) => void>();
  let effect: (() => void | (() => void)) | undefined;
  let cleanup: (() => void) | undefined;
  const listeners = new Set<() => void>();
  let transform = '';
  const api = {} as typeof Iris;
  runInNewContext(code, {
    exports: api,
    require: (name: string) => name === 'react' ? {
      useRef: (initial: unknown) => { const index = cursor++; refs[index] ??= { current: initial }; return refs[index]; },
      useState: (initial: () => unknown) => { const index = cursor++; refs[index] ??= { current: initial() }; return [refs[index].current]; },
      useEffect: (setup: typeof effect) => { effect = setup; },
    } : { MUSEUM_OBSERVATION_DURATION_MS: 1000 },
    performance: { now: () => now },
    requestAnimationFrame: (callback: (time: number) => void) => { frames.set(++id, callback); return id; },
    cancelAnimationFrame: (id: number) => frames.delete(id),
    window: { matchMedia: () => ({ get matches() { return reduced; },
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    }) },
  });
  return { api, frames, listeners,
    get transform() { return transform; },
    render(detail: typeof MUSEUM_GUIDED_OBSERVATIONS[string], active = true) {
      cleanup?.(); cursor = 0;
      const result = api.useMuseumObservationIris(detail, active);
      result.gradientRef.current = { setAttribute: (_: string, value: string) => { transform = value; } } as unknown as SVGRadialGradientElement;
      cleanup = effect!() ?? undefined;
      return result;
    },
    tick(time: number) { now = time; const batch = [...frames.values()]; frames.clear(); batch.forEach(callback => callback(time)); },
    reduce() { reduced = true; listeners.forEach(listener => listener()); },
    unmount() { cleanup?.(); },
  };
}

test('iris follows the shared timing directly and restarts interrupted movement at its displayed geometry', () => {
  const h = harness();
  const first = MUSEUM_GUIDED_OBSERVATIONS['chase-gathering-autumn-flowers'];
  const second = { ...first, focus: { ...first.focus, focusX: 0.2, focusY: 0.3 } };
  h.render(first);
  h.render(second);
  assert.equal(h.frames.size, 1);
  h.tick(350);
  const current = h.transform;
  assert.notEqual(current, h.api.museumIrisTransform({ ...second.focus, ...second.irisRadii }));
  h.render(first);
  assert.equal(h.transform, current, 'retargeting must not jump to either endpoint');
  assert.equal(h.frames.size, 1, 'old animation was cancelled');
  h.tick(1350);
  assert.equal(h.transform, h.api.museumIrisTransform({ ...first.focus, ...first.irisRadii }));
  assert.equal(h.frames.size, 0);
  h.unmount();
  assert.equal(h.listeners.size, 0);
});

test('reduced motion finishes immediately and closing or unmounting cancels an in-flight iris', () => {
  const h = harness();
  const first = MUSEUM_GUIDED_OBSERVATIONS['chase-gathering-autumn-flowers'];
  const second = { ...first, irisRadii: undefined, focus: { ...first.focus, focusX: 0.2 } };
  h.render(first); h.render(second); h.tick(200); h.reduce();
  assert.equal(h.frames.size, 0);
  assert.equal(h.transform, h.api.museumIrisTransform(second.focus));
  h.render(first);
  assert.equal(h.frames.size, 0);
  h.render(second, false);
  assert.equal(h.frames.size, 0);
  h.unmount();
  assert.equal(h.listeners.size, 0);
  const animated = harness();
  animated.render(first); animated.render(second); animated.unmount();
  assert.equal(animated.frames.size, 0);
});

test('local fixtures provide three portrait stages and two distant landscape stages without mutating approved notes', () => {
  const before = JSON.stringify(MUSEUM_GUIDED_OBSERVATIONS);
  for (const [id, count] of [['arcimboldo-lautomne-autumn', 3], ['chase-gathering-autumn-flowers', 2]] as const) {
    const base = MUSEUM_GUIDED_OBSERVATIONS[id];
    const demo = getMuseumObservationDemo(id, base.referenceImage.src);
    assert.equal(demo.length, count);
    assert.equal(demo[0].isPrimary, true);
    assert.ok(demo.slice(1).every(detail => !detail.isPrimary));
    assert.ok(demo.every(detail => detail.title.startsWith('Esempio locale')));
    assert.deepEqual(getMuseumObservationDemo(id, '/replacement.webp'), []);
  }
  assert.equal(JSON.stringify(MUSEUM_GUIDED_OBSERVATIONS), before);
});

test('all demo stages can use the existing layout solver at supported desktop sizes', () => {
  for (const [width, height] of [[1100, 600], [1280, 720], [1440, 900]]) {
    for (const id of ['arcimboldo-lautomne-autumn', 'chase-gathering-autumn-flowers']) {
      const reference = MUSEUM_GUIDED_OBSERVATIONS[id].referenceImage;
      const ratio = reference.width / reference.height;
      const rail = Math.min(36, Math.max(20, width * 0.026));
      const imageHeight = Math.min(height * 0.82 - 230, (width * 0.68 - rail * 2) / ratio);
      const imageWidth = imageHeight * ratio;
      const image = { x: (width - imageWidth) / 2, y: height * 0.41 + 19 - imageHeight / 2, width: imageWidth, height: imageHeight };
      const panelWidth = Math.min(380, Math.max(300, width * 0.255));
      const panelHeight = Math.min(560, height - 128);
      const labelX = image.x + image.width + rail + Math.min(37, Math.max(21, width * 0.0264));
      const labels = [{ x: labelX, y: image.y + image.height / 2 - 50, width: 164, height: 100 },
        { x: labelX, y: image.y + image.height / 2 + 60, width: 164, height: 57 }];
      for (const detail of getMuseumObservationDemo(id, reference.src)) {
        const layout = getMuseumGuidedObservationLayout({ width, height, image, focus: detail.focus,
          panel: { x: width - panelWidth, y: (height - panelHeight) / 2, width: panelWidth, height: panelHeight }, labels });
        assert.ok(layout, `${id} ${detail.title} at ${width}×${height}`);
      }
    }
  }
});
