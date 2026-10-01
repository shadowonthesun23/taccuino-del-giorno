import assert from 'node:assert/strict';
import test, { after, beforeEach } from 'node:test';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { registerHooks } = require('node:module') as { registerHooks: (hooks: { resolve: (specifier: string, context: { parentURL?: string }, next: (specifier: string, context: unknown) => unknown) => unknown }) => void };
const root = new URL('..', import.meta.url);
const state = { renders: 0, encodes: 0, fail: false, nullBlob: false, options: [] as Record<string, unknown>[], frames: [] as NodeStub[], canvases: [] as CanvasStub[], snapshots: [] as Array<{ mask: boolean; styles: Record<string, string>[] }> };
Object.assign(globalThis, { storyExportTest: state });
const codeUrl = (source: string) => `data:text/javascript,${encodeURIComponent(source)}`;
registerHooks({ resolve(specifier, context, next) {
  if (specifier === '@/lib/fonts') return next(codeUrl('export const garamond={className:"editorial"};'), context);
  if (specifier === 'html-to-image') return next(codeUrl(`export async function toCanvas(frame,options) {
    const s=globalThis.storyExportTest;s.renders++;s.frames.push(frame);s.options.push(options);
    if(s.fail)throw new Error('Raster error');
    const clone=frame.children[0];const mask=clone.children[0].style.visibility==='hidden';
    s.snapshots.push({mask,styles:[clone,...clone.querySelectorAll('*')].map(node=>({...node.style}))});
    // Simulate the iOS failure: the foreignObject paints NO artwork image.
    return {width:options.width,height:options.height,kind:mask?'opaque-text-mask':'text-and-shade-only'};
  }`), context);
  if (specifier.startsWith('@/')) return next(new URL(`${specifier.slice(2)}.ts`, root).href, context);
  if (specifier.startsWith('.') && context.parentURL?.startsWith(root.href)) {
    const candidate = new URL(`${specifier}.ts`, context.parentURL);
    if (existsSync(candidate)) return next(candidate.href, context);
  }
  return next(specifier, context);
} });
const { renderInstagramStoryBlob, shareInstagramStoryFile, saveInstagramStoryFile } = await import('../app/social/instagramStoryExport.ts');
const { canShareFiles } = await import('../app/components/socialStoryExport.ts');

class ImageStub {
  complete = true;
  naturalWidth = 3200;
  naturalHeight = 2000;
  src = 'data:image/jpeg;base64,abc';
  style: Record<string, string> = { left: '-996px', top: '0px', width: '3072px', height: '1920px' };
  get currentSrc() { return this.src; }
  decode = async () => {};
  getAttribute() { return this.src; }
  removeAttribute() {}
  removeEventListener() {}
}
class NodeStub {
  offsetWidth = 1080;
  offsetHeight = 1920;
  style: Record<string, string> = { transform: 'scale(0.25)' };
  images: ImageStub[] = [new ImageStub()];
  children: NodeStub[] = [];
  removed = false;
  download = '';
  clicked = false;
  href = '';
  rel = '';
  role: string;
  constructor(role = 'story') {
    this.role = role;
    if (role === 'story') {
      const shade = new NodeStub('shade'); shade.style = { backgroundImage: 'approved-gradient', visibility: '' };
      const top = new NodeStub('top'); const bottom = new NodeStub('bottom');
      top.style = { top: '218px', left: '96px', textShadow: '0 2px 4px rgb(0 0 0 / 0.5)' };
      bottom.style = { bottom: '220px', left: '96px', textShadow: '0 2px 4px rgb(0 0 0 / 0.5)' };
      top.children = [new NodeStub('p'), new NodeStub('p')];
      bottom.children = [new NodeStub('p'), new NodeStub('p'), new NodeStub('p'), new NodeStub('p')];
      bottom.children[2].style = { fontFamily: 'JaneAust', fontSize: '86px', lineHeight: '1.25', color: '' };
      this.children = [shade, top, bottom];
    }
  }
  descendants(): NodeStub[] { return this.children.flatMap(child => [child, ...child.descendants()]); }
  querySelectorAll(selector: string) { return selector === 'img' ? this.images : selector === '*' ? this.descendants() : []; }
  querySelector(selector: string) { return selector === 'img' ? this.images[0] || null : selector === 'p' ? this.descendants().find(node => node.role === 'p') || null : null; }
  removeAttribute() {}
  setAttribute() {}
  cloneNode(): NodeStub {
    const clone = new NodeStub(this.role); clone.style = { ...this.style };
    clone.children = this.children.map(child => child.cloneNode());
    clone.images = this.images.map(image => {
      const copied = Object.assign(new ImageStub(), image); copied.style = { ...image.style }; return copied;
    });
    return clone;
  }
  appendChild(node: NodeStub) { this.children.push(node); }
  remove() { this.removed = true; }
  click() { this.clicked = true; }
}
class CanvasStub {
  width = 0;
  height = 0;
  draws: Array<{ image: unknown; rect: number[]; shadow?: Record<string, unknown> }> = [];
  fills: number[][] = [];
  getContext() { const shadow: Record<string, unknown> = {}; let savedShadow: Record<string, unknown> = {}; return Object.assign(shadow, {
    save: () => { savedShadow = { ...shadow }; },
    restore: () => { for (const key of ['shadowColor', 'shadowBlur', 'shadowOffsetX', 'shadowOffsetY']) { if (key in savedShadow) shadow[key] = savedShadow[key]; else delete shadow[key]; } },
    drawImage: (image: unknown, ...rect: number[]) => { this.draws.push({ image, rect, ...(shadow.shadowColor ? { shadow: { color: shadow.shadowColor, blur: shadow.shadowBlur, x: shadow.shadowOffsetX, y: shadow.shadowOffsetY } } : {}) }); },
    fillRect: (...rect: number[]) => { this.fills.push(rect); },
  }); }
  toDataURL() { return 'data:image/jpeg;base64,embedded'; }
  toBlob(callback: (blob: Blob | null) => void, type: string, quality: number) {
    state.encodes++; Object.assign(state, { quality, mime: type });
    callback(state.nullBlob ? null : new Blob(['jpeg'], { type }));
  }
}
const saved = new Map(['document', 'window', 'navigator', 'fetch'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
const elements: NodeStub[] = [];
const timers: number[] = [];
function install(mobile = false) {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: mobile ? 'iPhone' : 'Desktop', maxTouchPoints: 0 } });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { setTimeout: (_fn: () => void, ms: number) => { timers.push(ms); return 1; }, clearTimeout() {}, requestAnimationFrame(fn: () => void) { fn(); } } });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    fonts: { ready: Promise.resolve() }, body: { appendChild() {} },
    createElement(tag: string) {
      if (tag === 'canvas') { const canvas = new CanvasStub(); state.canvases.push(canvas); return canvas; }
      const node = new NodeStub('frame'); elements.push(node); return node;
    },
  } });
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: async () => { throw new Error('Offline'); } });
}
beforeEach(() => {
  state.renders = 0; state.encodes = 0; state.fail = false; state.nullBlob = false; state.options = []; state.frames = []; state.canvases = []; state.snapshots = [];
  elements.length = 0; timers.length = 0; install();
});
after(() => { for (const [key, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); } });
const sourceNode = () => new NodeStub() as unknown as HTMLElement;

test('native artwork survives an image-less foreignObject, preserving crop before overlay and single JPEG encoding', async () => {
  const source = sourceNode();
  const blob = await renderInstagramStoryBlob(source);
  assert.equal(blob.type, 'image/jpeg');
  assert.equal(state.renders, 2); assert.equal(state.encodes, 1);
  assert.equal(source.style.transform, 'scale(0.25)');
  const clone = state.frames[0].children[0];
  assert.equal(clone.style.transform, 'none');
  assert.equal(clone.style.fontFamily, undefined);
  assert.equal(clone.style.backgroundColor, 'transparent');
  assert.equal(clone.images[0].style.visibility, 'hidden');
  const final = state.canvases[0];
  assert.equal(final.width, 1080); assert.equal(final.height, 1920);
  assert.deepEqual(final.fills, [[0, 0, 1080, 1920]]);
  assert.strictEqual(final.draws[0].image, clone.images[0]);
  assert.deepEqual(final.draws[0].rect, [-996, 0, 3072, 1920]);
  assert.deepEqual(final.draws[1], { image: { width: 1080, height: 1920, kind: 'opaque-text-mask' }, rect: [-2160, 0], shadow: { color: 'rgba(0,0,0,0.5)', blur: 4, x: 2160, y: 2 } });
  assert.deepEqual(final.draws[2], { image: { width: 1080, height: 1920, kind: 'text-and-shade-only' }, rect: [0, 0] });
  assert.equal(state.frames[0].removed, true);
  assert.deepEqual(state.options[0], {
    width: 1080, height: 1920, pixelRatio: 1,
    cacheBust: false, includeQueryParams: true, style: { opacity: '1' },
  });
  assert.equal((state as typeof state & { quality: number }).quality, 0.96);
});

test('mobile retains image-raster fallback and warm-up, with only one encoded/delivered file', async () => {
  install(true);
  const source = new NodeStub(); source.images[0].src = 'https://images.test/painting?quality=full';
  await renderInstagramStoryBlob(source as unknown as HTMLElement);
  assert.equal(state.canvases.length, 2);
  assert.equal(state.canvases[0].width, 1600);
  assert.equal(state.canvases[0].height, 1000);
  assert.equal(state.canvases[1].draws.length, 3);
  assert.match(state.frames[0].children[0].images[0].src, /^data:image/);
  assert.equal(state.renders, 4); assert.equal(state.encodes, 1);
  assert.deepEqual(state.snapshots.map(snapshot => snapshot.mask), [true, true, false, false]);
  assert.equal(state.frames[0].removed, true);
});

test('mask preserves text geometry, restores colors and gradient, and disables CSS shadows only in the clone', async () => {
  const source = new NodeStub(); const before = JSON.stringify(source);
  await renderInstagramStoryBlob(source as unknown as HTMLElement);
  assert.equal(JSON.stringify(source), before);
  const [mask, overlay] = state.snapshots;
  assert.equal(mask.mask, true); assert.equal(overlay.mask, false);
  assert.ok(mask.styles.every(style => style.color === '#000' && style.textShadow === 'none'));
  assert.ok(overlay.styles.every(style => style.color !== '#000' && style.textShadow === 'none'));
  assert.equal(overlay.styles[1].backgroundImage, 'approved-gradient');
  for (let index = 0; index < mask.styles.length; index++) {
    for (const property of ['top', 'bottom', 'left', 'fontFamily', 'fontSize', 'lineHeight', 'letterSpacing']) {
      assert.equal(mask.styles[index][property], overlay.styles[index][property]);
    }
  }
  const shadowDraw = state.canvases[0].draws[1];
  assert.equal(shadowDraw.rect[0] + 1080 < 0, true, 'opaque mask lies entirely outside final JPEG');
  assert.equal(shadowDraw.rect[0] + Number(shadowDraw.shadow!.x), 0, 'effective shadow X is zero');
  assert.equal(state.canvases[0].draws[2].shadow, undefined, 'final overlay has no second Canvas shadow');
});

test('fractional X/Y/zoom/drag geometry is copied verbatim and the live image remains untouched', async () => {
  const source = new NodeStub();
  const geometry = { left: '-1387.25px', top: '-240.5px', width: '3686.4px', height: '2304px' };
  source.images[0].style = { ...geometry };
  await renderInstagramStoryBlob(source as unknown as HTMLElement);
  assert.deepEqual(state.canvases[0].draws[0].rect, [-1387.25, -240.5, 3686.4, 2304]);
  assert.deepEqual(source.images[0].style, geometry);
  assert.equal(source.style.transform, 'scale(0.25)');
});

test('non-finite or missing artwork geometry fails instead of silently inventing a crop', async () => {
  const source = new NodeStub(); source.images[0].style.width = '';
  await assert.rejects(renderInstagramStoryBlob(source as unknown as HTMLElement), /geometria/);
  assert.equal(state.encodes, 0);
  assert.equal(elements.at(-1)?.removed, true);
});

test('invalid geometry, missing images, failed embedding/raster and null blob fail without leaking the frame', async () => {
  const wrong = new NodeStub(); wrong.offsetHeight = 1350;
  await assert.rejects(renderInstagramStoryBlob(wrong as unknown as HTMLElement), /dimensioni/);
  const missing = new NodeStub(); missing.images[0].naturalWidth = 0;
  await assert.rejects(renderInstagramStoryBlob(missing as unknown as HTMLElement), /non è pronto/);
  const notEmbedded = new NodeStub(); notEmbedded.images[0].src = 'https://images.test/painting';
  await assert.rejects(renderInstagramStoryBlob(notEmbedded as unknown as HTMLElement), /incorporare/);
  assert.equal(elements.at(-1)?.removed, true);
  state.fail = true;
  await assert.rejects(renderInstagramStoryBlob(sourceNode()), /Raster error/);
  assert.equal(state.frames.at(-1)?.removed, true);
  state.fail = false; state.nullBlob = true;
  await assert.rejects(renderInstagramStoryBlob(sourceNode()), /JPEG/);
  assert.equal(state.frames.at(-1)?.removed, true);
});

test('native share uses canShare, keeps desktop support optional and preserves legacy mobile-only default', async () => {
  const file = new File(['jpeg'], 'instagram-story-2026-09-30.jpg', { type: 'image/jpeg' });
  let sent: ShareData | undefined;
  Object.assign(navigator, { canShare: ({ files }: ShareData) => files?.[0] === file, share: async (data: ShareData) => { sent = data; } });
  assert.equal(canShareFiles([file]), false);
  assert.equal(canShareFiles([file], false), true);
  assert.equal(await shareInstagramStoryFile(file), 'shared');
  assert.deepEqual(sent?.files, [file]);
  for (const [name, outcome] of [['AbortError', 'cancelled'], ['NotAllowedError', 'retry'], ['OtherError', 'unavailable']]) {
    Object.assign(navigator, { share: async () => { throw { name }; } });
    assert.equal(await shareInstagramStoryFile(file), outcome);
  }
  Object.assign(navigator, { canShare: () => { throw new Error('Unavailable'); } });
  assert.equal(await shareInstagramStoryFile(file), 'unavailable');
});

test('download fallback uses one object URL with exact file name and delayed revocation', () => {
  const file = new File(['jpeg'], 'instagram-story-2026-09-30.jpg', { type: 'image/jpeg' });
  saveInstagramStoryFile(file);
  assert.equal(elements.length, 1);
  assert.equal(elements[0].download, file.name);
  assert.match(elements[0].href, /^blob:/);
  assert.equal(elements[0].clicked, true);
  assert.equal(elements[0].removed, true);
  assert.equal(timers.at(-1), 60_000);
  URL.revokeObjectURL(elements[0].href);
});
