import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import type * as Scroll from '../components/ui/useMuseumObservationScroll.ts';

const code = ts.transpileModule(readFileSync(new URL('../components/ui/useMuseumObservationScroll.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
function harness() {
  const effects: (() => void | (() => void))[] = [];
  const observers: { refresh: () => void; nodes: unknown[]; disconnected: boolean }[] = [];
  const listeners = new Map<string, () => void>();
  let writes = 0;
  const dataset = new Proxy({} as Record<string, string>, { set(target, key: string, value: string) { writes++; target[key] = value; return true; } });
  const page = { dataset };
  const reading = {
    scrollTop: 0, scrollHeight: 800, clientHeight: 400, parentElement: page, firstElementChild: {},
    addEventListener(name: string, callback: () => void, options: { passive: boolean }) { assert.equal(options.passive, true); listeners.set(name, callback); },
    removeEventListener(name: string, callback: () => void) { assert.equal(listeners.get(name), callback); listeners.delete(name); },
  };
  const api = {} as typeof Scroll;
  runInNewContext(code, {
    exports: api,
    require: (name: string) => {
      assert.equal(name, 'react');
      return { useRef: () => ({ current: reading }), useEffect: (effect: () => void | (() => void)) => effects.push(effect) };
    },
    ResizeObserver: class {
      entry: typeof observers[number];
      constructor(refresh: () => void) { this.entry = { refresh, nodes: [], disconnected: false }; observers.push(this.entry); }
      observe(node: unknown) { this.entry.nodes.push(node); }
      disconnect() { this.entry.disconnected = true; }
    },
  });
  return { api, reading, dataset, listeners, observers, writes: () => writes,
    start(active = true, key = 'chase') { api.useMuseumObservationScroll(active, key, 'IT'); return effects.pop()!(); },
  };
}

test('reading positions handle overflow, fractional edges and overscroll', () => {
  const position = harness().api.getMuseumObservationScrollPosition;
  const rect = { scrollTop: 0, scrollHeight: 800, clientHeight: 400 };
  assert.equal(position(rect), 'start');
  assert.equal(position({ ...rect, scrollTop: 100 }), 'middle');
  assert.equal(position({ ...rect, scrollTop: 399 }), 'end');
  assert.equal(position({ ...rect, scrollTop: 450 }), 'end');
  assert.equal(position({ ...rect, scrollTop: -20 }), 'start');
  assert.equal(position({ ...rect, scrollHeight: 401 }), 'none');
  assert.equal(position({ ...rect, clientHeight: 0 }), 'none');
});

test('changing the detail resets the reading position and updates overflow cues for its new text', () => {
  const h = harness();
  const cleanup = h.start(true, 'primary');
  h.reading.scrollTop = 300;
  cleanup!();
  const nextCleanup = h.start(true, 'secondary');
  assert.equal(h.reading.scrollTop, 0);
  assert.equal(h.dataset.scrollPosition, 'start');
  h.reading.scrollHeight = 350;
  h.observers.at(-1)!.refresh();
  assert.equal(h.dataset.scrollPosition, 'none');
  nextCleanup!();
});

test('active reading updates start/middle/end and resize cues only when a threshold changes', () => {
  const h = harness();
  const cleanup = h.start();
  assert.equal(h.dataset.scrollPosition, 'start');
  assert.deepEqual(h.observers[0].nodes, [h.reading, h.reading.firstElementChild]);
  h.listeners.get('scroll')!();
  assert.equal(h.writes(), 1);
  h.reading.scrollTop = 50; h.listeners.get('scroll')!();
  assert.equal(h.dataset.scrollPosition, 'middle');
  h.reading.scrollTop = 400; h.listeners.get('scroll')!();
  assert.equal(h.dataset.scrollPosition, 'end');
  h.reading.clientHeight = 800; h.observers[0].refresh();
  assert.equal(h.dataset.scrollPosition, 'none');
  cleanup!();
  assert.equal(h.listeners.size, 0);
  assert.equal(h.observers[0].disconnected, true);
  assert.equal(h.dataset.scrollPosition, undefined);
});

test('hidden panels have no scroll subscriptions or indicators', () => {
  const h = harness();
  assert.equal(h.start(false), undefined);
  assert.equal(h.listeners.size, 0);
  assert.equal(h.observers.length, 0);
  assert.equal(h.dataset.scrollPosition, undefined);
});
