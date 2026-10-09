import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as camera from '../lib/museum-camera.ts';

/** Only the DOM operations used by clone preparation; no browser or raster QA. */
class Element {
  style: Record<string, string> = {};
  attributes = new Map<string, string>();
  classes = new Set<string>();
  children: Element[] = [];
  parent: Element | null = null;
  name: string;
  constructor(name: string, classes = '') { this.name = name; this.classes = new Set(classes.split(/\s+/u).filter(Boolean)); }
  classList = {
    add: (...values: string[]) => values.forEach(value => this.classes.add(value)),
    remove: (...values: string[]) => values.forEach(value => this.classes.delete(value)),
  };
  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  removeAttribute(name: string) { this.attributes.delete(name); }
  add(...nodes: Element[]) { for (const node of nodes) { node.parent = this; this.children.push(node); } return this; }
  descendants(): Element[] { return this.children.flatMap(child => [child, ...child.descendants()]); }
  matches(selector: string): boolean {
    if (selector.startsWith('.')) return this.classes.has(selector.slice(1));
    if (selector === '[role="button"]') return this.attributes.get('role') === 'button';
    return this.attributes.has(selector.slice(1, -1));
  }
  querySelectorAll(selector: string) { return this.descendants().filter(node => selector.split(',').some(part => node.matches(part.trim()))); }
  querySelector(selector: string) { return this.querySelectorAll(selector)[0] ?? null; }
  cloneNode(): Element {
    const clone = new Element(this.name);
    clone.style = { ...this.style };
    clone.attributes = new Map(this.attributes);
    clone.classes = new Set(this.classes);
    return clone.add(...this.children.map(node => node.cloneNode()));
  }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(node => node !== this); }
  snapshot(): unknown { return { name: this.name, classes: [...this.classes], attributes: [...this.attributes], style: this.style, children: this.children.map(node => node.snapshot()) }; }
}

const source = readFileSync(new URL('../components/ui/museumRoomExport.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const api = {} as {
  prepareExportClone: (source: Element, width: number, height: number) => Element;
  getMuseumRoomExportSize: (width: number, height: number) => { width: number; height: number; pixelRatio: number };
};
// Expose the private function only in this test's VM; production exports stay unchanged.
runInNewContext(`${code}\nexports.prepareExportClone = prepareExportClone;`, { exports: api, require: (name: string) => {
  if (name === '@/lib/museum-camera') return camera;
  if (name === '@/lib/browser-utils') return {};
  throw new Error(`Unexpected clone-preparation dependency: ${name}`);
} });

function room(mode: string, transform: string) {
  const root = new Element('room', 'museum-gallery-room is-close is-exiting');
  root.setAttribute('id', 'room');
  root.setAttribute('inert', '');
  root.setAttribute('data-museum-mode', mode);
  const wallCamera = new Element('camera', 'museum-camera is-guided-transition is-dragging');
  wallCamera.style.transform = transform;
  const frame = new Element('frame', 'museum-frame-inner');
  frame.setAttribute('role', 'button');
  frame.setAttribute('tabindex', '0');
  const image = new Element('painting');
  image.setAttribute('src', '/images/seasonal/chase-gathering-autumn-flowers.webp');
  const label = new Element('label', 'museum-wall-label');
  label.setAttribute('href', 'https://www.nga.gov/artworks/157922-gathering-autumn-flowers');
  const iris = new Element('iris', 'museum-observation-iris');
  const panel = new Element('page', 'museum-observation-panel');
  const trigger = new Element('trigger', 'museum-observation-trigger');
  const tooltip = new Element('tooltip', 'museum-artwork-tooltip');
  tooltip.setAttribute('data-visible', 'true');
  trigger.add(new Element('heading', 'museum-observation-heading'));
  for (const node of [iris, panel, trigger, tooltip]) node.setAttribute('data-export-ignore', '');
  frame.add(image, iris);
  wallCamera.style['--museum-guided-room-blur'] = '2.22px';
  wallCamera.add(new Element('wall-floor', 'museum-wall-backdrop'), new Element('bench', 'museum-bench-foreground'), new Element('signage', 'museum-room-signage'), frame, label, trigger);
  root.add(wallCamera, panel, tooltip);
  return root;
}

test('export during manual, guided or reversing motion always normalizes only the clone', () => {
  for (const [mode, transform] of [
    ['manual', 'translate3d(-800px, -290px, 0) scale(2.6)'],
    ['guided', 'translate3d(-580px, -200px, 0) scale(1.8)'],
    ['room', 'translate3d(-120px, -60px, 0) scale(1.15)'],
  ]) {
    const live = room(mode, transform);
    const before = structuredClone(live.snapshot());
    const clone = api.prepareExportClone(live, 1440, 900);
    const wallCamera = clone.querySelector('.museum-camera')!;
    assert.equal(wallCamera.style.transform, camera.museumCameraTransform(camera.RESTING_MUSEUM_CAMERA));
    assert.equal(wallCamera.style.transition, 'none');
    assert.equal(wallCamera.classes.has('is-guided-transition'), false);
    assert.equal(wallCamera.classes.has('is-dragging'), false);
    assert.equal(clone.attributes.has('data-museum-mode'), false);
    assert.equal(clone.classes.has('is-close'), false);
    assert.equal(clone.classes.has('is-open'), true);
    assert.equal(clone.classes.has('is-export-clone'), true);
    for (const target of ['museum-wall-backdrop', 'museum-bench-foreground', 'museum-room-signage']) {
      assert.ok(clone.querySelector(`.${target}`), 'standard environmental layer retained');
      assert.equal(clone.querySelector(`.${target}`)?.style.filter, undefined, 'guided filter is not baked into inline styles');
    }
    assert.equal(clone.querySelector('.museum-observation-panel'), null);
    assert.equal(clone.querySelector('.museum-observation-iris'), null);
    assert.equal(clone.querySelector('.museum-observation-trigger'), null);
    assert.equal(clone.querySelector('.museum-observation-heading'), null);
    assert.equal(clone.querySelector('.museum-artwork-tooltip'), null);
    assert.equal(clone.querySelector('[role="button"]'), null);
    assert.equal(clone.querySelector('.museum-wall-label')?.attributes.get('href'), 'https://www.nga.gov/artworks/157922-gathering-autumn-flowers');
    assert.equal(clone.querySelector('.museum-frame-inner')?.children[0].attributes.get('src'), '/images/seasonal/chase-gathering-autumn-flowers.webp');
    assert.deepEqual(live.snapshot(), before, 'live camera, artwork, note and plaque remain untouched');
  }
});

test('room export retains standard resolution and the 4096-pixel maximum', () => {
  const regular = api.getMuseumRoomExportSize(1440, 900);
  assert.equal(regular.width, 2880);
  assert.equal(regular.height, 1800);
  const large = api.getMuseumRoomExportSize(7680, 4320);
  assert.equal(large.width, 4096);
  assert.equal(large.height, 2304);
});

test('a missing shared camera fails explicitly instead of exporting an incomplete scene', () => {
  assert.throws(() => api.prepareExportClone(new Element('empty-room'), 1440, 900), /Camera della stanza museale non trovata/u);
});
