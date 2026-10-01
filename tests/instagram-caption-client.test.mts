import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import type { InstagramDay } from '../lib/social/instagram.ts';
import { instagramDraftKey } from '../lib/social/instagram-draft.ts';

const require = createRequire(import.meta.url);
const ts = require('typescript') as typeof import('typescript');
const { registerHooks } = require('node:module') as { registerHooks: (hooks: Record<string, unknown>) => void };
const root = new URL('..', import.meta.url);
const dataModule = (text: string) => `data:text/javascript,${encodeURIComponent(text)}`;
type Element = { type: string; props: Record<string, unknown> };
type Slot = { value?: unknown; deps?: unknown[]; effect?: () => unknown; cleanup?: () => void };

// Executes the real component, handlers and effects with a deterministic hook scheduler.
// Strict Mode is represented by effect setup -> cleanup -> setup on the same mounted state.
class Hooks {
  slots: Slot[] = []; index = 0; dirty = false; effects: Slot[] = [];
  state(initial: unknown) {
    const slot = this.slots[this.index] ||= { value: typeof initial === 'function' ? initial() : initial };
    this.index++;
    return [slot.value, (update: unknown) => { slot.value = typeof update === 'function' ? update(slot.value) : update; this.dirty = true; }];
  }
  ref(value: unknown) { const slot = this.slots[this.index] ||= { value: { current: value } }; this.index++; return slot.value; }
  callback(fn: unknown, deps: unknown[]) {
    const slot = this.slots[this.index] ||= {}; this.index++;
    if (!slot.deps || deps.some((dep, index) => !Object.is(dep, slot.deps![index]))) { slot.value = fn; slot.deps = deps; }
    return slot.value;
  }
  effect(effect: () => unknown, deps: unknown[]) {
    const slot = this.slots[this.index] ||= {}; this.index++;
    if (!slot.deps || deps.some((dep, index) => !Object.is(dep, slot.deps![index]))) {
      slot.effect = effect; slot.deps = deps; this.effects.push(slot);
    }
  }
  commit(strict = false) {
    for (const slot of this.effects.splice(0)) {
      slot.cleanup?.(); const cleanup = slot.effect!(); slot.cleanup = typeof cleanup === 'function' ? cleanup as () => void : undefined;
      if (strict) { slot.cleanup?.(); const replay = slot.effect!(); slot.cleanup = typeof replay === 'function' ? replay as () => void : undefined; }
    }
  }
  unmount() { for (const slot of this.slots) slot.cleanup?.(); }
}
let hooks = new Hooks();
Object.assign(globalThis, { captionTestHooks: () => hooks });
registerHooks({
  resolve(specifier: string, context: { parentURL?: string }, next: (s: string, c: unknown) => unknown) {
    if (specifier === 'react') return next(dataModule(`export const useState=(...a)=>globalThis.captionTestHooks().state(...a);export const useRef=(...a)=>globalThis.captionTestHooks().ref(...a);export const useEffect=(...a)=>globalThis.captionTestHooks().effect(...a);export const useCallback=(...a)=>globalThis.captionTestHooks().callback(...a);`), context);
    if (specifier === 'react/jsx-runtime') return next(dataModule('export const jsx=(type,props)=>({type,props});export const jsxs=jsx;'), context);
    if (specifier.endsWith('.css')) return next(dataModule('export default new Proxy({}, {get:(_,key)=>key});'), context);
    if (specifier.startsWith('@/')) return next(new URL(`${specifier.slice(2)}.ts`, root).href, context);
    if (specifier.startsWith('.') && context.parentURL?.startsWith(root.href)) {
      const candidate = new URL(`${specifier}.ts`, context.parentURL); if (existsSync(candidate)) return next(candidate.href, context);
    }
    return next(specifier, context);
  },
  load(url: string, context: unknown, next: (url: string, context: unknown) => unknown) {
    if (!url.endsWith('/InstagramCaption.tsx')) return next(url, context);
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
    }).outputText };
  },
});
const { default: Caption } = await import('../app/social/InstagramCaption.tsx');
const day = { date: '2026-10-01', data: {}, authorMetadata: { gender: 'unknown' }, seasonalArtwork: null } as InstagramDay;
const nodes = (tree: unknown): Element[] => {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const element = tree as Element; return [element, ...nodes(element.props.children)];
};
const label = (node: unknown): string => Array.isArray(node) ? node.map(label).join('') : typeof node === 'string' ? node : '';

async function fixture(run: (api: { render: () => Element; click: (text: string) => Promise<void>; requests: Array<{ url: string; body: unknown }>; storage: Map<string, string> }) => Promise<void>, saved?: Record<string, unknown>) {
  const originals = new Map(['window', 'fetch'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  hooks = new Hooks();
  const storage = new Map<string, string>(); if (saved) storage.set(instagramDraftKey(day.date), JSON.stringify(saved));
  const timers = new Map<number, { callback: () => void; delay: number }>(); let timerId = 0;
  const requests: Array<{ url: string; body: unknown }> = [];
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    localStorage: { getItem: (key: string) => storage.get(key) || null, setItem: (key: string, value: string) => storage.set(key, value) },
    setTimeout: (callback: () => void, delay: number) => { timers.set(++timerId, { callback, delay }); return timerId; }, clearTimeout: (id: number) => timers.delete(id),
  } });
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: async (url: string, init: RequestInit) => {
    requests.push({ url, body: JSON.parse(String(init.body)) }); return Response.json({ thought: 'Nuovo pensiero esplicito.' });
  } });
  let currentDay = day; let first = true; let tree: Element;
  const render = () => {
    hooks.index = 0; hooks.dirty = false; tree = Caption({ day: currentDay }) as Element; hooks.commit(first); first = false;
    for (const [id, timer] of [...timers]) if (timer.delay === 0) { timers.delete(id); timer.callback(); }
    return tree;
  };
  const click = async (text: string) => {
    const button = nodes(render()).find(node => node.type === 'button' && label(node.props.children) === text);
    assert.ok(button, `Missing button: ${text}`);
    await (button.props.onClick as () => unknown)(); render();
  };
  try {
    render(); render();
    await run({ render, click, requests, storage });
    const count = requests.length;
    hooks.unmount(); hooks = new Hooks(); currentDay = { ...day, date: '2026-10-02' }; first = true; render(); render();
    // Date-keyed remount and Strict Mode must not introduce another request.
    await Promise.resolve(); render(); assert.equal(requests.length, count);
  } finally {
    hooks.unmount(); for (const [key, descriptor] of originals) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); }
  }
}

test('mount, rerender, Strict Mode and date change never generate a thought', async () => {
  await fixture(async ({ requests, render }) => { render(); assert.equal(requests.length, 0); });
});
test('style selection only updates the draft; explicit Generate uses selected style exactly once', async () => {
  await fixture(async ({ requests, click }) => {
    await click('Riflessivo'); assert.equal(requests.length, 0);
    await click('Essenziale'); assert.equal(requests.length, 0);
    await click('Genera pensiero');
    assert.deepEqual(requests, [{ url: '/api/social/instagram/thought', body: { date: day.date, style: 'essenziale' } }]);
    await click('Editoriale'); assert.equal(requests.length, 1);
    await click('Rigenera pensiero'); assert.equal(requests.length, 2);
    assert.deepEqual(requests[1].body, { date: day.date, style: 'editoriale' });
  });
});
test('existing automatic and manual drafts retain their thought and caption when selecting style', async () => {
  for (const manual of [false, true]) await fixture(async ({ requests, click, render, storage }) => {
    const caption = nodes(render()).find(node => node.type === 'textarea')!.props.value;
    await click('Essenziale'); assert.equal(requests.length, 0);
    assert.equal(nodes(render()).find(node => node.type === 'textarea')!.props.value, caption);
    const restored = JSON.parse(storage.get(instagramDraftKey(day.date))!);
    assert.equal(restored.thought, 'Pensiero conservato.'); assert.equal(restored.manual, manual);
    await click('Rigenera pensiero'); assert.equal(requests.length, 1);
    if (manual) assert.equal(nodes(render()).find(node => node.type === 'textarea')!.props.value, caption);
  }, { version: 1, style: 'editoriale', thought: 'Pensiero conservato.', text: 'Caption manuale protetta.', manual });
});
