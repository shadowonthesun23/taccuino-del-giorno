import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import sharp from 'sharp';
import { createSaintSharePayload } from '../lib/share/saint.ts';
import { normalizeShareReveal } from '../lib/share/reveal.ts';
import { handleShareImageRequest } from '../lib/share/service.server.ts';
import { SHARE_FORMATS } from '../lib/share/tokens.ts';
import type { ShareImageRequest } from '../lib/share/home.ts';
import type { SaintSharePayload, ShareCardStyle, SharePayload } from '../lib/share/types.ts';
import { createPoemSharePayload } from '../lib/share/poem.ts';
import { DEV_QUOTE } from '../lib/share/dev-quote-fixture.ts';
import { QUOTE_PORTRAIT_BLEND_MODES, QUOTE_PORTRAIT_DARK_PRESETS } from '../lib/share/quote-portrait.ts';

const require = createRequire(import.meta.url), ts = require('typescript') as typeof import('typescript');
const { registerHooks } = require('node:module') as { registerHooks: (hooks: Record<string, unknown>) => void };
const root = new URL('..', import.meta.url), moduleUrl = (source: string) => `data:text/javascript,${encodeURIComponent(source)}`;
type Slot = { value?: unknown; deps?: unknown[]; effect?: () => unknown; cleanup?: () => void };
class Hooks {
  slots: Slot[] = []; index = 0; effects: Slot[] = [];
  state(initial: unknown) {
    const slot = this.slots[this.index++] ||= { value: typeof initial === 'function' ? initial() : initial };
    return [slot.value, (update: unknown) => { slot.value = typeof update === 'function' ? update(slot.value) : update; }];
  }
  ref(initial: unknown) { const slot = this.slots[this.index++] ||= { value: { current: initial } }; return slot.value; }
  effect(effect: () => unknown, deps: unknown[]) {
    const slot = this.slots[this.index++] ||= {};
    if (!slot.deps || deps.some((dep, index) => !Object.is(dep, slot.deps![index]))) {
      slot.effect = effect; slot.deps = deps; this.effects.push(slot);
    }
  }
  commit(strict = false) {
    for (const slot of this.effects.splice(0)) {
      slot.cleanup?.();
      const setup = () => { const cleanup = slot.effect!(); slot.cleanup = typeof cleanup === 'function' ? cleanup as () => void : undefined; };
      setup(); if (strict) { slot.cleanup?.(); setup(); }
    }
  }
  unmount() { for (const slot of this.slots) slot.cleanup?.(); }
}
let hooks = new Hooks();
Object.assign(globalThis, { sharePreviewHooks: () => hooks });
registerHooks({
  resolve(specifier: string, context: { parentURL?: string }, next: (specifier: string, context: unknown) => unknown) {
    if (specifier === 'react' && context.parentURL?.endsWith('/ShareRevealPreview.tsx')) return next(moduleUrl(
      'export const useState=(...a)=>globalThis.sharePreviewHooks().state(...a);export const useRef=(...a)=>globalThis.sharePreviewHooks().ref(...a);export const useEffect=(...a)=>globalThis.sharePreviewHooks().effect(...a);'
    ), context);
    if (specifier.endsWith('.module.css')) return next(moduleUrl('export default new Proxy({}, {get:(_,key)=>key});'), context);
    if (specifier.startsWith('@/')) return next(new URL(`${specifier.slice(2)}.ts`, root).href, context);
    if (specifier.startsWith('.') && context.parentURL?.startsWith(root.href)) {
      const candidate = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(candidate)) return next(candidate.href, context);
    }
    return next(specifier, context);
  },
  load(url: string, context: unknown, next: (url: string, context: unknown) => unknown) {
    if (!url.endsWith('/ShareRevealPreview.tsx')) return next(url, context);
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
    }).outputText };
  },
});
const { ShareRevealPreview } = await import('../app/editor/components/ShareRevealPreview.tsx');
type Node = { type?: string; props: Record<string, unknown> };
function nodes(tree: unknown): Node[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const node = tree as Node; return [node, ...nodes(node.props.children)];
}
const label = (value: unknown): string => Array.isArray(value) ? value.map(label).join('') : typeof value === 'string' ? value : '';
const image = (tree: unknown) => nodes(tree).find(node => node.type === 'img');
const stage = (tree: unknown) => nodes(tree).find(node => node.props.className === 'previewStage')!;
const flush = async () => { for (let i = 0; i < 3; i++) await new Promise<void>(resolve => setImmediate(resolve)); };
const png = await sharp({ create: { width: 24, height: 36, channels: 3, background: '#40352d' } }).png().toBuffer();
const jpeg = await sharp(png).jpeg({ quality: 95, chromaSubsampling: '4:4:4', progressive: true }).toBuffer();
const payload = createSaintSharePayload({ santi: [{ nome: 'San Bruno', ruolo: 'Sacerdote', anni: '1030–1101', biografia: 'Biografia completa del santo.' }] }, {
  date: '2026-10-07', shareReveal: normalizeShareReveal({ mode: 'manual', variant: 'vertical-full', imageOffsetX: 16, imageOffsetY: -8, imageScale: 1.4 }),
  saintMedia: { overrides: { santi: `data:image/png;base64,${png.toString('base64')}` }, crop: { x: 44, y: 21, zoom: 1.2 } },
});
type Pending = { url: string; body: ShareImageRequest; signal: AbortSignal; resolve: (response: Response) => void; reject: (error: Error) => void };
function response(request: ShareImageRequest) {
  const imageFormat = request.options.imageFormat ?? 'jpeg';
  const mimeType = imageFormat === 'png' ? 'image/png' : 'image/jpeg';
  const extension = imageFormat === 'png' ? 'png' : 'jpg';
  const image = imageFormat === 'png' ? png : jpeg;
  const form = new FormData();
  form.set('manifest', JSON.stringify({ type: 'saint', ...request.options, ...SHARE_FORMATS[request.options.format],
    imageFormat, text: '', url: request.payload.url, pages: [{ index: 1, field: 'page-1', filename: `preview.${extension}` }] }));
  form.set('page-1', new Blob([new Uint8Array(image)], { type: mimeType }), `preview.${extension}`);
  return new Response(form);
}

async function fixture(run: (api: {
  render: () => unknown; update: (payload?: SharePayload) => unknown; click: (label: string) => unknown;
  chooseStyle: (style: ShareCardStyle) => unknown;
  tick: (ms: number) => void; requests: Pending[]; blobs: Map<string, Blob>; revoked: string[]; unmount: () => void;
}) => Promise<void>, initial: SharePayload | undefined = payload, initialStyle?: ShareCardStyle) {
  const originals = new Map(['window', 'fetch'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const createUrl = URL.createObjectURL, revokeUrl = URL.revokeObjectURL;
  hooks = new Hooks();
  const timers = new Map<number, { at: number; callback: () => void }>(); let now = 0, timerId = 0, blobId = 0;
  const requests: Pending[] = [], blobs = new Map<string, Blob>(), revoked: string[] = [];
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    setTimeout: (callback: () => void, delay: number) => { timers.set(++timerId, { at: now + delay, callback }); return timerId; },
    clearTimeout: (id: number) => timers.delete(id),
  } });
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: (url: string, init: RequestInit) => new Promise<Response>((resolve, reject) => {
    assert.equal(url, '/api/share', 'Preview must not call a persistence or alternate rendering endpoint.');
    assert.equal(init.method, 'POST');
    requests.push({ url, body: JSON.parse(String(init.body)), signal: init.signal as AbortSignal, resolve, reject });
  }) });
  URL.createObjectURL = blob => { assert.ok(blob instanceof Blob); const url = `blob:preview-${++blobId}`; blobs.set(url, blob); return url; };
  URL.revokeObjectURL = url => { revoked.push(url); };
  let current: SharePayload | undefined = initial, currentStyle = initialStyle;
  const render = (strict = false) => { hooks.index = 0; const tree = ShareRevealPreview({ payload: current, cardStyle: currentStyle,
    contentType: current?.type === 'quote' ? 'quote' : current?.type === 'poem' ? 'poem' : 'saint' }); hooks.commit(strict); return tree; };
  const tick = (ms: number) => {
    now += ms;
    for (const [id, timer] of [...timers]) if (timer.at <= now) { timers.delete(id); timer.callback(); }
  };
  try {
    render(true);
    await run({ render, tick, requests, blobs, revoked, unmount: () => hooks.unmount(),
      update: value => { current = value; return render(); },
      chooseStyle: value => { currentStyle = value; return render(); },
      click: text => { const button = nodes(render()).find(node => node.type === 'button' && label(node.props.children) === text)!;
        assert.ok(button, `Missing ${text}`); (button.props.onClick as () => void)(); return render(); },
    });
  } finally {
    hooks.unmount(); URL.createObjectURL = createUrl; URL.revokeObjectURL = revokeUrl;
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key);
    }
  }
}

test('Preview sends unsaved payload to the real Share API and displays exactly its Sharp/Satori PNG without saving', async () => {
  await fixture(async ({ requests, tick, render, blobs }) => {
    tick(299); assert.equal(requests.length, 0);
    tick(1); assert.equal(requests.length, 1);
    assert.deepEqual(requests[0].body.payload, payload);
    const rendered = await handleShareImageRequest(new Request('http://localhost/api/share', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(requests[0].body),
    }));
    assert.equal(rendered.status, 200);
    const form = await rendered.clone().formData(), expected = Buffer.from(await (form.get('page-1') as Blob).arrayBuffer());
    requests[0].resolve(rendered); await flush();
    const tree = render(), shown = blobs.get(String(image(tree)!.props.src))!;
    assert.deepEqual(Buffer.from(await shown.arrayBuffer()), expected);
    assert.equal(stage(tree).props['aria-busy'], false);
    assert.equal((await sharp(expected).metadata()).height, 1350);
    assert.equal((await sharp(expected).metadata()).format, 'png');
    assert.deepEqual(payload.artwork?.crop, { x: 44, y: 21, zoom: 1.2 });
  });
});

test('Quote Editor previews the exact second PNG for Light blends and dedicated Dark presets, Post/Story, and handles missing portraits', async () => {
  const quote = { ...DEV_QUOTE, portraitImageUrl: `data:image/png;base64,${png.toString('base64')}`,
    portraitConfig: { blendMode: 'darken' as const, post: { imageOffsetX: 18, imageOffsetY: -7, imageScale: 1.25 }, story: { imageOffsetX: -12, imageOffsetY: 6, imageScale: 1.65 },
      signature: { mode: 'uploaded' as const, imageUrl: `data:image/png;base64,${png.toString('base64')}`,
        positions: { post: { imageOffsetX: 10, imageOffsetY: -4, imageScale: 1.2 }, story: { imageOffsetX: -8, imageOffsetY: 16, imageScale: 1.4 } } } } };
  await fixture(async ({ requests, tick, click, render, blobs, update }) => {
    for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) {
      const treatments = theme === 'light'
        ? QUOTE_PORTRAIT_BLEND_MODES.map(blendMode => ({ blendMode, darkPreset: 'normal' as const }))
        : QUOTE_PORTRAIT_DARK_PRESETS.map(darkPreset => ({ blendMode: 'darken' as const, darkPreset }));
      for (const treatment of treatments) {
        const configured = { ...quote, portraitConfig: { ...quote.portraitConfig, ...treatment } };
        update(configured); click(format === 'post' ? 'Post' : 'Story'); click(theme === 'light' ? 'Light' : 'Dark');
        tick(300);
        const pending = requests.at(-1)!;
        assert.deepEqual(pending.body.options, { format, theme, imageFormat: 'png', composition: 'editorial', quoteVariant: 'portrait' });
        assert.deepEqual(pending.body.payload, configured);
        const response = await handleShareImageRequest(new Request('http://localhost/api/share', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pending.body),
        }));
        assert.equal(response.status, 200);
        const form = await response.clone().formData(), expected = Buffer.from(await (form.get('page-2') as Blob).arrayBuffer());
        pending.resolve(response); await flush();
        const shown = blobs.get(String(image(render())!.props.src))!;
        assert.deepEqual(Buffer.from(await shown.arrayBuffer()), expected);
        assert.match(String(image(render())!.props.alt), /seconda slide/u);
      }
    }
    update({ ...quote, portraitImageUrl: undefined }); tick(300);
    const pending = requests.at(-1)!;
    const response = await handleShareImageRequest(new Request('http://localhost/api/share', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pending.body),
    }));
    pending.resolve(response); await flush();
    assert.match(String(image(render())!.props.alt), /senza ritratto/u);
    assert.ok(nodes(render()).some(node => node.props.role === 'status' && /sola citazione/u.test(label(node.props.children))));
  }, quote);
});

test('Saint and Poem previews send the selected Base/Classic/Material style explicitly through the final lossless renderer', async () => {
  const poem = createPoemSharePayload({ poesia: { autore: 'Poeta', testo: 'La sera ritorna\nfra i rami del colle.', fonte: 'Notte', nota: '' } }, { date: payload.date, title: 'Notte' });
  for (const content of [payload, { ...poem, artwork: payload.artwork, shareReveal: payload.shareReveal }]) {
    const configured = { ...content, shareStyles: { classic: true, material: true, defaultStyle: 'base' as const } };
    await fixture(async ({ requests, tick, chooseStyle }) => {
      for (const [index, cardStyle] of (['base', 'classic', 'material'] as const).entries()) {
        chooseStyle(cardStyle); tick(300);
        assert.equal(requests.length, index + 1);
        assert.equal(requests[index].body.options.cardStyle, cardStyle);
        assert.deepEqual(requests[index].body.payload, JSON.parse(JSON.stringify(configured)));
        const response = await handleShareImageRequest(new Request('http://localhost/api/share', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(requests[index].body),
        }));
        assert.equal(response.status, 200);
        const form = await response.clone().formData();
        assert.equal((await sharp(Buffer.from(await (form.get('page-1') as Blob).arrayBuffer())).metadata()).format, 'png');
        requests[index].resolve(response); await flush();
      }
    }, configured, 'base');
  }
});

test('300ms debounce coalesces slider changes, including Strict Mode; unrelated rerenders do not fetch again', async () => {
  await fixture(async ({ requests, tick, update, render }) => {
    tick(200);
    for (const x of [17, 18, 25]) { update({ ...payload, shareReveal: { ...payload.shareReveal!, imageOffsetX: x } }); tick(50); }
    tick(249); assert.equal(requests.length, 0);
    tick(1); assert.equal(requests.length, 1);
    assert.equal((requests[0].body.payload as SaintSharePayload).shareReveal?.imageOffsetX, 25);
    requests[0].resolve(response(requests[0].body)); await flush();
    update({ ...payload, shareReveal: { ...payload.shareReveal!, imageOffsetX: 25 } });
    render(); tick(600); assert.equal(requests.length, 1);
  });
});

test('Obsolete requests abort immediately; late results are ignored and all replaced/unmounted blob URLs are released', async () => {
  await fixture(async ({ requests, tick, update, render, revoked, unmount }) => {
    tick(300);
    update({ ...payload, shareReveal: { ...payload.shareReveal!, imageOffsetY: 12 } });
    assert.equal(requests[0].signal.aborted, true);
    tick(300);
    requests[1].resolve(response(requests[1].body)); await flush();
    const newest = String(image(render())!.props.src);
    requests[0].resolve(response(requests[0].body)); await flush();
    assert.equal(image(render())!.props.src, newest); assert.equal(revoked.length, 1);
    assert.ok(!revoked.includes(newest));
    const pending = update({ ...payload, shareReveal: { ...payload.shareReveal!, imageScale: 1.65 } });
    assert.equal(image(pending)!.props.src, newest, 'Keep the last good preview visible during an update.');
    assert.equal(stage(pending).props['aria-busy'], true);
    tick(300); requests[2].resolve(response(requests[2].body)); await flush();
    const replacement = String(image(render())!.props.src);
    assert.notEqual(replacement, newest); assert.ok(revoked.includes(newest));
    unmount(); assert.ok(revoked.includes(replacement));
  });
});

test('Post/Story and Light/Dark use the four real options and exact aspect ratios, keeping the same unsaved reveal', async () => {
  await fixture(async ({ requests, tick, click, render }) => {
    const choices = [{ format: 'post', theme: 'light' }, { format: 'post', theme: 'dark', button: 'Dark' },
      { format: 'story', theme: 'dark', button: 'Story' }, { format: 'story', theme: 'light', button: 'Light' }] as const;
    for (const [index, choice] of choices.entries()) {
      if ('button' in choice) click(choice.button);
      tick(300); assert.equal(requests.length, index + 1);
      assert.deepEqual(requests[index].body.options, { format: choice.format, theme: choice.theme, imageFormat: 'png' });
      assert.deepEqual((requests[index].body.payload as SaintSharePayload).shareReveal, payload.shareReveal);
      requests[index].resolve(response(requests[index].body)); await flush();
      const tree = render(), expected = SHARE_FORMATS[choice.format];
      assert.equal((stage(tree).props.style as { aspectRatio: string }).aspectRatio, `${expected.width} / ${expected.height}`);
      assert.equal(image(tree)!.props.width, expected.width); assert.equal(image(tree)!.props.height, expected.height);
      assert.equal(nodes(tree).find(node => label(node.props.children) === (choice.theme === 'light' ? 'Light' : 'Dark'))!.props['aria-pressed'], true);
    }
  });
});

test('Missing/current-date content gates preview; changing date hides the previous card and aborted errors do not replace the current result', async () => {
  await fixture(async ({ requests, tick, update, render }) => {
    tick(300); requests[0].resolve(response(requests[0].body)); await flush(); assert.ok(image(render()));
    const empty = update(undefined); assert.equal(image(empty), undefined); tick(600); assert.equal(requests.length, 1);
    update({ ...payload, date: '2026-10-08' }); tick(300);
    update({ ...payload, date: '2026-10-09' }); assert.equal(requests[1].signal.aborted, true);
    requests[1].reject(new Error('Old date failed')); await flush();
    assert.equal(nodes(render()).find(node => node.props.role === 'alert'), undefined);
    assert.equal(image(render()), undefined);
    tick(300); requests[2].resolve(response(requests[2].body)); await flush();
    assert.ok(image(render())); assert.equal(requests[2].body.payload.date, '2026-10-09');
  });
});

test('Current failure offers a retry with unchanged local settings and leaves saving to the publish action', async () => {
  await fixture(async ({ requests, tick, click, render }) => {
    tick(300); requests[0].reject(new Error('Renderer unavailable')); await flush();
    assert.ok(nodes(render()).some(node => node.props.role === 'alert'));
    assert.equal(stage(render()).props['aria-busy'], false);
    click('Riprova'); tick(300); assert.equal(requests.length, 2);
    assert.deepEqual(requests[1].body, requests[0].body);
    requests[1].resolve(response(requests[1].body)); await flush();
    assert.equal(nodes(render()).find(node => node.props.role === 'alert'), undefined); assert.ok(image(render()));
  });
});
