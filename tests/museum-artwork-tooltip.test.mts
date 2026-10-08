import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import type * as Tooltip from '../components/ui/useMuseumArtworkTooltip.ts';

const code = ts.transpileModule(readFileSync(new URL('../components/ui/useMuseumArtworkTooltip.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
function harness(enabled = true, mode = 'room') {
  const effects: (() => () => void)[] = [];
  const timers = new Map<number, () => void>();
  const listeners = new Map<string, () => void>();
  const tooltip = { dataset: {} as Record<string, string>, style: { left: '', top: '' }, offsetWidth: 160, offsetHeight: 32 };
  const media = { matches: true, addEventListener: (name: string, fn: () => void) => listeners.set(name, fn), removeEventListener: (name: string) => listeners.delete(name) };
  const api = {} as typeof Tooltip;
  let refIndex = 0;
  runInNewContext(code, {
    exports: api,
    require: () => ({ useRef: (initial: unknown) => ({ current: refIndex++ === 0 ? tooltip : initial }), useCallback: (fn: unknown) => fn, useEffect: (fn: () => () => void) => effects.push(fn) }),
    window: { matchMedia: () => media },
    setTimeout: (fn: () => void, delay: number) => { assert.equal(delay, 400); timers.set(1, fn); return 1; },
    clearTimeout: (id: number) => timers.delete(id),
  });
  const room = { clientWidth: 1200, clientHeight: 800, getBoundingClientRect: () => ({ left: 20, top: 10, width: 1200, height: 800 }) };
  const hook = api.useMuseumArtworkTooltip({ current: room } as Parameters<typeof api.useMuseumArtworkTooltip>[0], enabled, mode);
  const cleanup = effects[0]();
  const enter = (pointerType = 'mouse', clientX = 400, clientY = 200) => hook.enter({ pointerType, clientX, clientY } as Parameters<typeof hook.enter>[0]);
  return { hook, enter, tooltip, timers, media, listeners, cleanup };
}

test('mouse hint waits 400 ms, stays at its entry point and clamps inside the room', () => {
  const h = harness();
  h.enter();
  assert.equal(h.tooltip.dataset.visible, undefined);
  assert.equal(h.tooltip.style.left, '392px');
  assert.equal(h.tooltip.style.top, '208px');
  h.timers.get(1)!();
  assert.equal(h.tooltip.dataset.visible, 'true');
  h.hook.hide();
  assert.equal(h.tooltip.dataset.visible, undefined);
  h.enter('mouse', 1210, 799);
  assert.equal(h.tooltip.style.left, '1024px');
  assert.equal(h.tooltip.style.top, '752px');
  h.cleanup();
});
test('leave or press cancels pending appearance; viewport change and cleanup hide visible hints', () => {
  const h = harness();
  h.enter(); h.hook.hide();
  assert.equal(h.timers.size, 0);
  h.enter(); h.timers.get(1)!(); h.listeners.get('change')!();
  assert.equal(h.tooltip.dataset.visible, undefined);
  h.enter(); h.cleanup();
  assert.equal(h.timers.size, 0);
  assert.equal(h.listeners.size, 0);
});
test('touch, pen, narrow/coarse displays and guided or closed rooms never schedule a tooltip', () => {
  for (const mode of ['room', 'manual']) {
    const h = harness(true, mode);
    h.enter('touch'); h.enter('pen');
    assert.equal(h.timers.size, 0);
    h.media.matches = false; h.enter();
    assert.equal(h.timers.size, 0);
    h.cleanup();
  }
  for (const mode of ['room', 'guided']) {
    const h = harness(false, mode); h.enter();
    assert.equal(h.timers.size, 0); h.cleanup();
  }
});
