import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as camera from '../lib/museum-camera.ts';
import * as guidedCamera from '../lib/museum-guided-camera.ts';
import * as pageLayout from '../lib/museum-observation-layout.ts';
import * as observation from '../lib/museum-guided-observation.ts';
import { isMuseumObservationReferenceImageReady, MUSEUM_GUIDED_OBSERVATIONS } from '../lib/museum-guided-observation.ts';
import type { useMuseumGuidedObservation } from '../components/ui/useMuseumGuidedObservation.ts';

const detail = MUSEUM_GUIDED_OBSERVATIONS['chase-gathering-autumn-flowers'];
const source = readFileSync(new URL('../components/ui/useMuseumGuidedObservation.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
type Effect = { deps: unknown[]; cleanup?: () => void };

/** Execute real handlers/effect cleanups with controllable geometry and time.
 * This checks state and focus, and makes no browser or aesthetic assertions. */
function harness(details?: readonly typeof detail[]) {
  const initialDetail = details?.[0] ?? detail;
  const isSquareArtwork = initialDetail.referenceImage.width === initialDetail.referenceImage.height;
  let cursor = 0, nextId = 0;
  const slots = new Map<number, unknown>();
  const effects = new Map<number, Effect>();
  const frames = new Map<number, () => void>();
  const timers = new Map<number, { callback: () => void; duration: number }>();
  const observers = new Set<{ callback: () => void }>();
  const placementObservers = new Set<{ callback: () => void }>();
  const fontListeners = new Set<() => void>();
  const mediaListeners = new Set<() => void>();
  const imageListeners = new Map<string, Set<() => void>>();
  const focus: string[] = [];
  const state = {
    width: 1440, height: 900, desktop: true, reduced: false, roomOpen: true, panelInset: 0,
    imageSrc: initialDetail.referenceImage.src,
    naturalWidth: initialDetail.referenceImage.width, naturalHeight: initialDetail.referenceImage.height,
    rendered: { scale: 1, x: 0, y: 0 }, pose: { scale: 1, x: 0, y: 0 }, mode: 'room', resets: 0, paperHeight: 460,
    image: isSquareArtwork ? { x: 466, y: 134, width: 508, height: 508 } : { x: 270, y: 140, width: 900, height: 490 }, stageHeight: 532,
    labels: isSquareArtwork
      ? [{ x: 80, y: 240, width: 160, height: 90 }, { x: 80, y: 340, width: 160, height: 50 }]
      : [{ x: 1150, y: 240, width: 160, height: 90 }, { x: 1150, y: 340, width: 160, height: 50 }],
  };
  const same = (left: unknown[], right: unknown[]) => left.length === right.length && right.every((value, i) => Object.is(value, left[i]));
  const react = {
    useState(initial: unknown) {
      const index = cursor++;
      if (!slots.has(index)) {
        const cell = { value: initial, set: (next: unknown) => { cell.value = typeof next === 'function' ? next(cell.value) : next; } };
        slots.set(index, cell);
      }
      const cell = slots.get(index) as { value: unknown; set: (next: unknown) => void };
      return [cell.value, cell.set];
    },
    useRef(initial: unknown) {
      const index = cursor++;
      if (!slots.has(index)) slots.set(index, { current: initial });
      return slots.get(index);
    },
    useCallback(callback: unknown, deps: unknown[]) {
      const index = cursor++;
      const previous = slots.get(index) as { callback: unknown; deps: unknown[] } | undefined;
      if (!previous || !same(previous.deps, deps)) slots.set(index, { callback, deps });
      return (slots.get(index) as { callback: unknown }).callback;
    },
    useEffect(setup: () => void | (() => void), deps: unknown[]) {
      const index = cursor++;
      const previous = effects.get(index);
      if (previous && same(previous.deps, deps)) return;
      previous?.cleanup?.();
      const cleanup = setup();
      effects.set(index, { deps, cleanup: typeof cleanup === 'function' ? cleanup : undefined });
    },
  };
  const api = {} as { useMuseumGuidedObservation: typeof useMuseumGuidedObservation };
  runInNewContext(code, {
    exports: api,
    process: { env: { NODE_ENV: 'test' } },
    document: {
      body: { classList: { contains: (className: string) => className === 'museum-room-open' } },
      fonts: { addEventListener: (_: string, callback: () => void) => fontListeners.add(callback), removeEventListener: (_: string, callback: () => void) => fontListeners.delete(callback) },
    },
    require: (name: string) => {
      if (name === 'react') return react;
      if (name === '@/lib/museum-camera') return camera;
      if (name === '@/lib/museum-guided-camera') return guidedCamera;
      if (name === '@/lib/museum-guided-observation') return observation;
      if (name === '@/lib/museum-observation-layout') return pageLayout;
      throw new Error(`Unexpected observation dependency: ${name}`);
    },
    requestAnimationFrame: (callback: () => void) => { frames.set(++nextId, callback); return nextId; },
    cancelAnimationFrame: (id: number) => frames.delete(id),
    setTimeout: (callback: () => void, duration: number) => { timers.set(++nextId, { callback, duration }); return nextId; },
    clearTimeout: (id: number) => timers.delete(id),
    window: { matchMedia: (query: string) => ({
      get matches() { return query.includes('prefers-reduced-motion') ? state.reduced : state.desktop && state.width >= 1100 && state.height >= 600; },
      addEventListener: (_: string, callback: () => void) => mediaListeners.add(callback),
      removeEventListener: (_: string, callback: () => void) => mediaListeners.delete(callback),
    }), getComputedStyle: () => ({ marginBottom: '10px', getPropertyValue: () => `${state.panelInset}px` }) },
    ResizeObserver: class {
      entry: { callback: () => void };
      constructor(callback: () => void) { this.entry = { callback }; observers.add(this.entry); }
      observe() { /* Geometry is supplied explicitly below. */ }
      disconnect() { observers.delete(this.entry); }
    },
    MutationObserver: class {
      entry: { callback: () => void };
      constructor(callback: () => void) { this.entry = { callback }; placementObservers.add(this.entry); }
      observe() { /* The real exhibit's style/data-label-placement mutation. */ }
      disconnect() { placementObservers.delete(this.entry); }
    },
  });
  const focusNode = (name: string) => ({ focus: () => { focus.push(name); } });
  const panelStyles = new Map<string, string>();
  const panelAttributes = new Map<string, string>();
  const panel = {
    style: { setProperty: (key: string, value: string) => panelStyles.set(key, value) },
    setAttribute: (key: string, value: string) => panelAttributes.set(key, value),
    removeAttribute: (key: string) => panelAttributes.delete(key),
    querySelector: (selector: string) => selector === '.museum-observation-navigation'
      ? (details && details.length > 1 ? { offsetHeight: 44 } : null)
      : ({ scrollHeight: state.paperHeight - 2, offsetHeight: state.paperHeight, clientHeight: state.paperHeight - 2, querySelector: () => ({ scrollHeight: state.paperHeight - 2 }) }),
    getBoundingClientRect: () => ({ left: state.width - 368, top: Number.parseFloat(panelStyles.get('--museum-observation-page-center-y') ?? '450') - 230, width: 368, height: 460 }),
  };
  const labelRect = (index: number) => {
    const rect = state.labels[index];
    return { left: rect.x * state.rendered.scale + state.rendered.x, top: rect.y * state.rendered.scale + state.rendered.y, width: rect.width * state.rendered.scale, height: rect.height * state.rendered.scale };
  };
  const primaryLabel = { getBoundingClientRect: () => labelRect(0) };
  const exhibit = { querySelector: () => primaryLabel };
  const painting = {
    get naturalWidth() { return state.naturalWidth; }, get naturalHeight() { return state.naturalHeight; },
    getAttribute: () => state.imageSrc,
    getBoundingClientRect: () => ({ left: state.image.x * state.rendered.scale + state.rendered.x, top: state.image.y * state.rendered.scale + state.rendered.y, width: state.image.width * state.rendered.scale, height: state.image.height * state.rendered.scale }),
    closest: (selector: string) => selector === '.museum-main-exhibit' ? exhibit : focusNode('frame'),
    addEventListener: (name: string, callback: () => void) => { if (!imageListeners.has(name)) imageListeners.set(name, new Set()); imageListeners.get(name)!.add(callback); },
    removeEventListener: (name: string, callback: () => void) => imageListeners.get(name)?.delete(callback),
  };
  const props = {
    detail: initialDetail, details, roomOpen: true,
    roomRef: { current: { get clientWidth() { return state.width; }, get clientHeight() { return state.height; }, getBoundingClientRect: () => ({ left: 0, top: 0, width: state.width, height: state.height }) } },
    cameraRef: { current: { get offsetWidth() { return state.width; }, getBoundingClientRect: () => ({ left: state.rendered.x, top: state.rendered.y, width: state.width * state.rendered.scale, height: state.height * state.rendered.scale }) } },
    imageRef: { current: painting }, exitRef: { current: focusNode('exit') },
    setCameraPose: (next: camera.MuseumCameraPose | ((previous: camera.MuseumCameraPose) => camera.MuseumCameraPose)) => { state.pose = typeof next === 'function' ? next(state.pose) : next; },
    setMode: (next: string) => { state.mode = next; },
    resetInteraction: () => { state.resets += 1; },
  };
  const render = () => {
    cursor = 0;
    props.roomOpen = state.roomOpen;
    const result = api.useMuseumGuidedObservation(props as unknown as Parameters<typeof useMuseumGuidedObservation>[0]);
    result.triggerRef.current = { ...focusNode('trigger'), getBoundingClientRect: () => labelRect(1) } as unknown as HTMLButtonElement;
    result.headingRef.current = focusNode('heading') as unknown as HTMLHeadingElement;
    result.panelRef.current = panel as unknown as HTMLElement;
    result.mobileTriggerRef.current = focusNode('mobile-trigger') as unknown as HTMLButtonElement;
    result.mobileHeadingRef.current = focusNode('mobile-heading') as unknown as HTMLHeadingElement;
    result.mobilePanelRef.current = panel as unknown as HTMLElement;
    result.mobileStageRef.current = { getBoundingClientRect: () => ({ left: 0, top: 0, width: state.width, height: state.stageHeight }) } as unknown as HTMLDivElement;
    return result;
  };
  const flushFrames = () => { const batch = [...frames.values()]; frames.clear(); batch.forEach(callback => callback()); };
  render(); flushFrames();
  return {
    state, props, focus, timers, frames, observers, placementObservers, fontListeners, mediaListeners, imageListeners, panelStyles, panelAttributes, render, flushFrames,
    resize: () => observers.forEach(observer => observer.callback()),
    runTimer: (duration: number) => {
      const match = [...timers.entries()].find(([, timer]) => timer.duration === duration);
      assert.ok(match, `expected a pending ${duration}ms timer`);
      timers.delete(match[0]);
      match[1].callback();
    },
    finishReturn: () => { const batch = [...timers.values()]; timers.clear(); batch.forEach(timer => timer.callback()); },
    unmount: () => effects.forEach(effect => effect.cleanup?.()),
  };
}

test('late image load and position-only plaque updates recover availability without a resize', () => {
  const h = harness();
  h.state.naturalWidth = 0;
  h.resize(); h.flushFrames();
  assert.equal(h.render().available, false);
  h.state.naturalWidth = detail.referenceImage.width;
  h.imageListeners.get('load')?.forEach(callback => callback()); h.flushFrames();
  assert.equal(h.render().available, true);
  const labels = structuredClone(h.state.labels);
  h.state.labels[0].width = 0;
  h.placementObservers.forEach(observer => observer.callback()); h.flushFrames();
  assert.equal(h.render().available, false);
  h.state.labels = labels;
  h.placementObservers.forEach(observer => observer.callback()); h.flushFrames();
  assert.equal(h.render().available, true);
  h.fontListeners.forEach(callback => callback()); h.flushFrames();
  assert.equal(h.render().available, true);
  h.unmount();
  assert.equal(h.placementObservers.size, 0);
  assert.equal(h.fontListeners.size, 0);
});

test('a real broad Courbet focus becomes available and opens after the minimum-approach fallback', () => {
  const courbet = { ...detail, artworkId: 'courbet-la-mer-en-automne-autumn-sea',
    referenceImage: { src: '/images/seasonal/courbet-la-mer-en-automne-autumn-sea.webp', width: 2400, height: 1753 },
    focus: { focusX: .47, focusY: .79, radiusX: .31, radiusY: .165 } };
  const h = harness([courbet, { ...courbet, id: 'second' }]);
  h.state.width = 1512; h.state.height = 982;
  h.state.image = { x: 362.734375, y: 131.5, width: 787.53125, height: 575.234375 };
  h.state.labels = [{ x: 1205.265625, y: 375.6796875, width: 164, height: 91.859375 },
    { x: 1205.265625, y: 477.609375, width: 164, height: 57.6875 }];
  h.state.reduced = true;
  h.resize(); h.flushFrames();
  assert.equal(h.render().available, true);
  h.render().begin(); h.render(); h.flushFrames();
  assert.equal(h.render().active, true);
  assert.equal(h.state.pose.scale, 1.2);
  h.render().navigate(1); h.render(); h.flushFrames();
  assert.equal(h.render().index, 1);
  assert.equal(h.render().available, true);
  h.state.image.width = 0; h.resize(); h.flushFrames();
  assert.equal(h.render().available, false, 'an actually invalid image never becomes available');
  h.unmount();
});

test('mobile availability shares reference validation, allowing compatible exports and rejecting changed crops', () => {
  const klimt = { ...detail, artworkId: 'klimt-beech-grove',
    referenceImage: { src: '/images/seasonal/klimt-beech-grove.webp', width: 2400, height: 2400 } };
  const h = harness([klimt]);
  h.state.width = 390; h.state.height = 844; h.state.desktop = false;
  h.state.image = { x: 38, y: 240, width: 314, height: 312 };
  h.state.naturalHeight = 2382;
  h.resize(); h.flushFrames();
  assert.equal(h.render().mobileAvailable, true);
  h.render().beginMobile();
  assert.equal(h.render().mobileActive, true);
  h.state.reduced = true; h.render().close(); h.render();
  h.state.naturalHeight = 2300;
  h.imageListeners.get('load')?.forEach(callback => callback()); h.flushFrames();
  assert.equal(h.render().mobileAvailable, false);
  h.state.naturalHeight = 2400; h.state.imageSrc = '/different-source.webp';
  h.imageListeners.get('load')?.forEach(callback => callback()); h.flushFrames();
  assert.equal(h.render().mobileAvailable, false);
  h.unmount();
});

test('all three published Bruegel focuses open on the verified asset despite its historical metadata error', () => {
  const focuses = [
    { focusX: .27, focusY: .78, radiusX: .23, radiusY: .18 },
    { focusX: .40250856304028704, focusY: .2681096470800342, radiusX: .23, radiusY: .22 },
    { focusX: .76, focusY: .49, radiusX: .2, radiusY: .15 },
  ];
  const details = focuses.map((focus, index) => ({ ...detail, id: `bruegel-${index}`, artworkId: 'bruegel-return-herd', focus,
    referenceImage: { src: '/images/seasonal/bruegel-return-herd.webp', width: 2400, height: 1766 } }));
  const h = harness(details);
  h.state.width = 1920; h.state.height = 844;
  h.state.naturalHeight = 1737;
  h.state.image = { x: 640.78125, y: 133.5, width: 638.4375, height: 462.078125 };
  h.state.labels = [{ x: 1335.21875, y: 319.1015625, width: 164, height: 91.859375 },
    { x: 1335.21875, y: 421.03125, width: 164, height: 57.6875 }];
  h.state.reduced = true;
  h.resize(); h.flushFrames();
  assert.equal(h.render().available, true);
  h.render().begin(); h.render(); h.flushFrames();
  for (let index = 0; index < details.length; index += 1) {
    assert.equal(h.render().index, index);
    assert.equal(h.render().available, true);
    assert.equal(h.render().active, true);
    if (index < details.length - 1) { h.render().navigate(1); h.render(); h.flushFrames(); }
  }
  h.unmount();
});

test('activation from a manually moved camera coordinates guided mode, pose and focus', () => {
  const h = harness();
  h.state.rendered = { scale: 2.4, x: -700, y: -230 };
  h.state.mode = 'manual';
  assert.equal(h.render().available, true);
  h.render().begin();
  assert.equal(h.state.mode, 'guided');
  assert.equal(h.render().active, true);
  const expected = guidedCamera.getMuseumGuidedObservationPose({ width: 1440, height: 900, image: { x: 270, y: 140, width: 900, height: 490 }, focus: detail.focus, panel: { x: 1072, y: 220, width: 368, height: 460 } });
  assert.deepEqual(h.state.pose, expected);
  assert.ok(h.panelStyles.has('--museum-observation-page-center-y'));
  h.flushFrames();
  assert.equal(h.focus.at(-1), 'heading');
  assert.equal(h.frames.size, 0, 'no animation update loop');
  h.unmount();
});

test('multi-step navigation fades before changing sides and content, then preserves direct camera travel', () => {
  const secondary = { ...detail, id: 'second', title: 'Second note', note: 'Second text', focus: { ...detail.focus, focusX: 0.25, focusY: 0.32 } };
  const third = { ...detail, id: 'third', focus: { ...detail.focus, focusX: 0.5, focusY: 0.45 } };
  const h = harness([detail, secondary, third]);
  h.render().begin(); h.render(); h.flushFrames();
  const firstPose = h.state.pose;
  h.state.rendered = firstPose;
  const firstNavigation = h.render();
  firstNavigation.navigate(1);
  firstNavigation.navigate(1);
  assert.equal(h.render().pageTransition, 'out');
  assert.equal(h.render().index, 0, 'content stays on the old detail while it fades out');
  assert.equal(h.panelAttributes.get('data-observation-side'), 'right');
  h.runTimer(120);
  const rightCandidate = guidedCamera.getMuseumGuidedObservationPose({ width: 1440, height: 900,
    image: { x: 270, y: 140, width: 900, height: 490 }, focus: secondary.focus,
    panel: { x: 1072, y: 220, width: 368, height: 460 } });
  assert.ok(rightCandidate);
  h.state.labels[0] = {
    x: (1070 - rightCandidate.x) / rightCandidate.scale,
    y: (64 - rightCandidate.y) / rightCandidate.scale,
    width: 380 / rightCandidate.scale,
    height: 772 / rightCandidate.scale,
  };
  h.render(); h.flushFrames();
  assert.equal(h.render().detail, secondary);
  assert.equal(h.render().index, 1);
  assert.equal(h.render().pageTransition, 'out', 'new content stays hidden until geometry is measured');
  assert.equal(h.panelAttributes.get('data-observation-side'), 'left');
  h.flushFrames();
  assert.equal(h.render().pageTransition, 'in');
  const secondPose = h.state.pose;
  assert.notDeepEqual(secondPose, firstPose);
  assert.notDeepEqual(secondPose, camera.RESTING_MUSEUM_CAMERA);
  assert.ok(Object.values(secondPose).every(Number.isFinite));
  assert.equal(h.state.mode, 'guided');
  h.render().navigate(1);
  assert.equal(h.render().index, 1, 'clicks during either half of the transition are ignored');
  h.runTimer(165); h.render();
  h.render().navigate(1);
  assert.equal(h.render().pageTransition, 'out');
  h.runTimer(120); h.render(); h.flushFrames(); h.flushFrames();
  assert.equal(h.render().index, 2);
  h.runTimer(165); h.render();
  assert.equal(h.render().detail, third);
  assert.equal(h.render().index, 2, 'the final step cannot move beyond the end');
  assert.equal(h.state.mode, 'guided');
  assert.equal(h.render().active, true);
  h.unmount();
});

test('both Klimt details remain available while Previous and Next move between their focuses', () => {
  const referenceImage = { src: '/images/seasonal/klimt-beech-grove.webp', width: 2400, height: 2400 };
  const klimtDetails = [
    { ...detail, id: 'klimt-trunks', artworkId: 'klimt-beech-grove', referenceImage,
      focus: { focusX: 0.47, focusY: 0.45, radiusX: 0.23, radiusY: 0.32 } },
    { ...detail, id: 'klimt-colour', artworkId: 'klimt-beech-grove', referenceImage,
      focus: { focusX: 0.58, focusY: 0.83, radiusX: 0.21, radiusY: 0.15 } },
  ];
  const h = harness(klimtDetails);
  // The published reference is square; the exact local WebP is 2400×2382.
  h.state.naturalHeight = 2382;
  h.state.reduced = true;
  assert.equal(h.render().available, true);
  h.render().begin(); h.render(); h.flushFrames();
  assert.equal(h.render().detail, klimtDetails[0]);
  const firstPose = { ...h.state.pose };

  h.render().navigate(1);
  h.render(); h.flushFrames();
  assert.equal(h.render().index, 1);
  assert.equal(h.render().detail, klimtDetails[1]);
  assert.ok(h.state.pose.scale >= 1.2);
  assert.notDeepEqual(h.state.pose, firstPose);

  h.render().navigate(-1);
  h.render(); h.flushFrames();
  assert.equal(h.render().index, 0);
  assert.equal(h.render().detail, klimtDetails[0]);
  assert.deepEqual(h.state.pose, firstPose);
  h.render().navigate(-1);
  assert.equal(h.render().index, 0, 'Previous stays on the first detail');
  h.render().navigate(1);
  h.render(); h.flushFrames();
  assert.equal(h.render().index, 1);
  h.render().navigate(1);
  assert.equal(h.render().index, 1, 'Next stays on the last detail');
  h.unmount();
});

test('reference matching accepts the Klimt export dimensions but rejects a different crop or source', () => {
  const reference = { src: '/images/seasonal/klimt-beech-grove.webp', width: 2400, height: 2400 };
  assert.equal(isMuseumObservationReferenceImageReady(reference, { src: reference.src, naturalWidth: 2400, naturalHeight: 2382 }), true);
  assert.equal(isMuseumObservationReferenceImageReady(reference, { src: reference.src, naturalWidth: 2400, naturalHeight: 2370 }), false);
  assert.equal(isMuseumObservationReferenceImageReady(reference, { src: '/images/replacement.webp', naturalWidth: 2400, naturalHeight: 2400 }), false);
  assert.equal(isMuseumObservationReferenceImageReady(reference, { src: reference.src, naturalWidth: 0, naturalHeight: 0 }), false);
});

test('closing during fade-out or fade-in cancels the page transition and stale navigation timers', () => {
  const secondary = { ...detail, id: 'second', focus: { ...detail.focus, focusX: 0.25 } };
  for (const closeDuring of ['out', 'in'] as const) {
    const h = harness([detail, secondary]);
    h.render().begin(); h.flushFrames();
    h.render().navigate(1);
    if (closeDuring === 'in') {
      h.runTimer(120); h.render(); h.flushFrames(); h.flushFrames();
      assert.equal(h.render().pageTransition, 'in');
    } else assert.equal(h.render().pageTransition, 'out');
    h.render().close();
    assert.equal(h.render().pageTransition, 'idle');
    assert.equal(h.panelAttributes.has('data-observation-transition'), false);
    assert.equal([...h.timers.values()].some(timer => timer.duration === 120 || timer.duration === 165), false);
    assert.equal(h.state.mode, 'room');
    assert.deepEqual(h.state.pose, camera.RESTING_MUSEUM_CAMERA);
    h.finishReturn();
    h.unmount();
  }
});

test('reduced motion switches detail immediately without scheduling page fades', () => {
  const secondary = { ...detail, id: 'second', focus: { ...detail.focus, focusX: 0.25 } };
  const h = harness([detail, secondary]);
  h.state.reduced = true;
  h.render().begin(); h.flushFrames();
  h.render().navigate(1);
  assert.equal(h.render().index, 1);
  assert.equal(h.render().detail, secondary);
  assert.equal(h.render().pageTransition, 'idle');
  assert.equal([...h.timers.values()].some(timer => timer.duration === 120 || timer.duration === 165), false);
  h.unmount();
});

test('close mid-journey restores the room and reopening begins at the primary, including reduced motion', () => {
  for (const reduced of [false, true]) {
    const h = harness([detail, { ...detail, focus: { ...detail.focus, focusX: 0.25 } }]);
    h.state.reduced = reduced;
    h.render().begin(); h.render().navigate(1);
    if (!reduced) {
      h.runTimer(120); h.render(); h.flushFrames(); h.flushFrames(); h.runTimer(165);
    }
    h.render(); h.flushFrames();
    h.render().close();
    h.render().navigate(-1);
    h.render(); h.flushFrames();
    assert.equal(h.state.mode, 'room');
    assert.deepEqual(h.state.pose, camera.RESTING_MUSEUM_CAMERA);
    assert.equal(h.render().active, false);
    if (!reduced) h.finishReturn();
    h.render().begin(); h.render(); h.flushFrames();
    assert.equal(h.render().index, 0);
    assert.equal(h.render().detail, detail);
    h.unmount();
  }
});

test('new content height is measured after navigation and an unusable target preserves the last valid stage', () => {
  const secondary = { ...detail, focus: { ...detail.focus, focusX: 0.25 } };
  const unusable = { ...detail, focus: { ...detail.focus, radiusX: NaN } };
  const h = harness([detail, secondary, unusable]);
  h.render().begin(); h.render(); h.flushFrames();
  const originalHeight = h.panelStyles.get('--museum-observation-page-max-height');
  h.render().navigate(1);
  h.runTimer(120);
  h.state.paperHeight = 660;
  h.render(); h.flushFrames();
  h.flushFrames(); h.runTimer(165); h.render();
  assert.notEqual(h.panelStyles.get('--museum-observation-page-max-height'), originalHeight);
  const validPose = h.state.pose;
  h.render().navigate(1); h.runTimer(120); h.render(); h.flushFrames();
  h.render(); h.flushFrames(); h.flushFrames(); h.runTimer(165); h.render();
  assert.equal(h.render().index, 1);
  assert.equal(h.render().detail, secondary);
  assert.equal(h.state.mode, 'guided');
  assert.deepEqual(h.state.pose, validPose);
  h.unmount();
});

test('long journey notes reserve measured navigation space even at the shortest supported desktop height', () => {
  const h = harness([detail, { ...detail, title: 'Second' }]);
  h.state.height = 600;
  h.state.image = { x: 300, y: 100, width: 660, height: 660 * 1307 / 2400 };
  h.state.paperHeight = 1400;
  h.render(); h.flushFrames(); h.render().begin(); h.render(); h.flushFrames();
  assert.equal(h.render().active, true);
  const pageHeight = Number.parseFloat(h.panelStyles.get('--museum-observation-page-max-height')!);
  const center = Number.parseFloat(h.panelStyles.get('--museum-observation-page-center-y')!);
  const totalHeight = pageHeight + 54;
  assert.ok(pageHeight >= 320);
  assert.ok(center - totalHeight / 2 >= 64 - 0.001);
  assert.ok(center + totalHeight / 2 <= h.state.height - 64 + 0.001);
  h.unmount();
});

test('the floating panel inset is read from CSS and included in the measured composition', () => {
  const h = harness([detail, { ...detail, title: 'Second' }]);
  h.state.panelInset = 18;
  h.render().begin(); h.render(); h.flushFrames();
  const expected = pageLayout.getMuseumGuidedObservationLayout({ width: 1440, height: 900, image: h.state.image,
    focus: detail.focus, panel: { x: 1440 - 368 - 18, y: 220, width: 368, height: 460 },
    labels: h.state.labels, navigationHeight: 54 });
  assert.ok(expected);
  assert.equal(h.render().active, true);
  assert.deepEqual(h.state.pose, expected.pose);
  assert.equal(h.panelStyles.get('--museum-observation-page-center-y'), `${expected.panelCenterY}px`);
  h.unmount();
});

test('closing the museum or changing artwork cancels an active journey and pending geometry work', () => {
  for (const change of ['close', 'artwork']) {
    const h = harness([detail, { ...detail, focus: { ...detail.focus, focusX: 0.25 } }]);
    h.render().begin(); h.render().navigate(1); h.render();
    if (change === 'close') h.state.roomOpen = false;
    else {
      const replacement = { ...detail, artworkId: 'replacement-artwork' };
      h.props.detail = replacement;
      h.props.details = [replacement];
    }
    h.render(); h.flushFrames(); h.render(); h.flushFrames();
    assert.equal(h.render().active, false);
    assert.equal(h.state.mode, 'room');
    assert.deepEqual(h.state.pose, camera.RESTING_MUSEUM_CAMERA);
    assert.equal(h.render().index, 0);
    h.unmount();
    assert.equal(h.frames.size, 0);
  }
});

test('a blocked right page column moves the curator page to the free side', () => {
  const h = harness();
  h.render().begin(); h.flushFrames();
  const pose = h.state.pose;
  h.state.labels[0] = { x: (1050 - pose.x) / pose.scale, y: (350 - pose.y) / pose.scale, width: 164 / pose.scale, height: 200 / pose.scale };
  h.state.rendered = pose;
  h.resize(); h.flushFrames(); h.render(); h.flushFrames();
  assert.equal(h.render().available, true);
  assert.equal(h.render().active, true);
  assert.equal(h.state.roomOpen, true);
  assert.equal(h.panelAttributes.get('data-observation-side'), 'left');
  assert.notDeepEqual(h.state.pose, pose);
  h.unmount();
});

test('return restores the exact room pose, fades the observation and gives focus back', () => {
  const h = harness();
  h.render().begin(); h.render(); h.flushFrames();
  h.render().close();
  assert.equal(h.state.mode, 'room');
  assert.deepEqual(h.state.pose, camera.RESTING_MUSEUM_CAMERA);
  assert.equal(h.render().active, false);
  assert.equal(h.render().phase, 'returning');
  assert.equal([...h.timers.values()][0].duration, 1000);
  h.flushFrames();
  assert.equal(h.focus.at(-1), 'trigger');
  h.finishReturn();
  assert.equal(h.render().transitioning, false);
  h.unmount();
});

test('mobile observation moves the shared room camera directly between details and returns to the room', () => {
  const secondary = { ...detail, id: 'second-mobile', title: 'Second mobile note', focus: { ...detail.focus, focusX: 0.25, focusY: 0.32 } };
  const h = harness([detail, secondary]);
  h.state.width = 390;
  h.state.height = 844;
  h.state.desktop = false;
  h.state.image = { x: 38, y: 260, width: 314, height: 171 };
  h.state.mode = 'manual';
  h.state.pose = { scale: 2.1, x: -340, y: -170 };
  h.state.rendered = { ...h.state.pose };
  h.resize(); h.flushFrames();
  assert.equal(h.render().available, false, 'the wide desktop solver is not offered on a phone');
  assert.equal(h.render().mobileAvailable, true, 'the matching measured artwork enables the mobile entry');

  h.render().beginMobile();
  assert.equal(h.render().presentation, 'mobile');
  assert.equal(h.render().mobileActive, true);
  assert.equal(h.state.mode, 'guided');
  const firstPose = { ...h.state.pose };
  assert.ok(firstPose.scale > 1.25);
  assert.equal(h.state.resets, 1);
  h.flushFrames();
  assert.equal(h.focus.at(-1), 'mobile-heading');
  // Recover wall coordinates from an interrupted camera move, not its target.
  h.state.rendered = { scale: 1.8, x: -130, y: -420 };

  h.render().navigate(1);
  assert.equal(h.render().pageTransition, 'out');
  h.runTimer(120); h.render(); h.flushFrames(); h.flushFrames();
  assert.equal(h.render().detail, secondary);
  assert.equal(h.render().pageTransition, 'in');
  assert.notDeepEqual(h.state.pose, firstPose);
  assert.ok(h.state.pose.scale > 1.25, 'navigation approaches the new focus without a return to rest');
  assert.equal(h.state.mode, 'guided');
  h.runTimer(165); h.render();

  const secondPose = { ...h.state.pose };
  h.state.rendered = secondPose;
  h.state.stageHeight = 220;
  h.resize(); h.flushFrames();
  assert.notDeepEqual(h.state.pose, secondPose, 'expanded card changes the camera composition');
  const centerY = (h.state.image.y + secondary.focus.focusY * h.state.image.height) * h.state.pose.scale + h.state.pose.y;
  assert.ok(centerY > 0 && centerY < 220);
  h.state.stageHeight = 532;
  h.resize(); h.flushFrames();
  assert.ok(Math.abs(h.state.pose.y - secondPose.y) < 0.001, 'collapse restores the detail composition');

  h.render().close();
  assert.equal(h.render().phase, 'returning');
  assert.equal([...h.timers.values()].some(timer => timer.duration === guidedCamera.MUSEUM_MOBILE_OBSERVATION_DURATION_MS), true);
  assert.equal(h.state.mode, 'room');
  assert.deepEqual(h.state.pose, camera.RESTING_MUSEUM_CAMERA);
  h.flushFrames();
  h.runTimer(guidedCamera.MUSEUM_MOBILE_OBSERVATION_DURATION_MS);
  h.render(); h.flushFrames();
  assert.equal(h.focus.at(-1), 'mobile-trigger');
  assert.equal(h.render().mobileActive, false);
  assert.equal(h.render().presentation, 'desktop');
  assert.deepEqual(h.state.pose, camera.RESTING_MUSEUM_CAMERA);
  h.unmount();
});

test('mobile reduced motion updates the shared camera and returns immediately without pending animations', () => {
  const secondary = { ...detail, id: 'reduced-mobile', focus: { ...detail.focus, focusX: 0.25 } };
  const h = harness([detail, secondary]);
  h.state.width = 390; h.state.height = 844; h.state.desktop = false; h.state.reduced = true;
  h.state.mode = 'manual'; h.state.pose = { scale: 2, x: -300, y: -100 };
  h.state.image = { x: 38, y: 260, width: 314, height: 171 };
  h.resize(); h.flushFrames();
  h.render().beginMobile(); h.render().navigate(1);
  assert.equal(h.render().index, 1);
  assert.equal(h.render().detail, secondary);
  assert.equal(h.render().pageTransition, 'idle');
  h.render().close();
  assert.equal(h.render().phase, 'idle');
  assert.equal(h.render().presentation, 'desktop');
  assert.equal(h.timers.size, 0);
  assert.equal(h.state.mode, 'room');
  assert.deepEqual(h.state.pose, camera.RESTING_MUSEUM_CAMERA);
  h.unmount();
});

test('reopening waits for the camera return without duplicating observers', () => {
  const h = harness();
  h.render().begin(); h.render().close();
  assert.equal(h.timers.size, 1);
  h.render().begin(); h.flushFrames();
  assert.equal(h.timers.size, 1);
  assert.equal(h.render().active, false);
  h.finishReturn();
  h.render().begin(); h.flushFrames();
  assert.equal(h.timers.size, 0);
  assert.equal(h.render().active, true);
  assert.equal(h.observers.size, 1);
  assert.equal(h.mediaListeners.size, 1);
  assert.equal(h.focus.at(-1), 'heading');
  h.unmount();
});

test('reduced motion returns immediately with no pending return animation', () => {
  const h = harness();
  h.state.reduced = true;
  h.render().begin(); h.render().close();
  assert.equal(h.render().phase, 'idle');
  assert.equal(h.state.mode, 'room');
  assert.deepEqual(h.state.pose, camera.RESTING_MUSEUM_CAMERA);
  assert.equal(h.timers.size, 0);
  h.flushFrames();
  assert.equal(h.focus.at(-1), 'trigger');
  h.unmount();
});

test('a narrow resize dismisses the observation while keeping the museum open', () => {
  const h = harness();
  h.render().begin(); h.flushFrames();
  h.state.width = 1000;
  h.resize(); h.flushFrames(); h.render(); h.flushFrames();
  assert.equal(h.render().available, false);
  assert.equal(h.render().active, false);
  assert.equal(h.state.roomOpen, true);
  assert.equal(h.state.mode, 'room');
  assert.equal(h.focus.at(-1), 'exit');
  h.unmount();
});

test('a replaced or undecoded image cannot activate coordinates from a different master', () => {
  const h = harness();
  h.state.imageSrc = '/replacement.webp';
  h.render().begin();
  assert.equal(h.render().available, false);
  assert.equal(h.state.mode, 'room');
  h.state.imageSrc = detail.referenceImage.src;
  h.state.naturalWidth = 0;
  h.render().begin();
  assert.equal(h.render().active, false);
  h.unmount();
});

test('unmount cleans pending focus, timers, image events and geometry subscriptions', () => {
  const h = harness();
  h.render().begin(); h.render().close();
  h.unmount();
  assert.equal(h.timers.size, 0);
  assert.equal(h.frames.size, 0);
  assert.equal(h.observers.size, 0);
  assert.equal(h.mediaListeners.size, 0);
  for (const listeners of h.imageListeners.values()) assert.equal(listeners.size, 0);
});
