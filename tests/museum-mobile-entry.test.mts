import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import * as urls from '../lib/public-urls.ts';
import * as audioConfig from '../lib/audio-config.ts';
import * as musicTracks from '../lib/music-tracks.ts';
import * as musicPlayback from '../lib/music-playback.ts';

function loadModule(path: string, dependencies: Record<string, unknown>) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  const module = { exports: {} as Record<string, (props: any) => any> };
  runInNewContext(compiled, { exports: module.exports, window: dependencies.window, require: (name: string) => {
    if (name === 'react/jsx-runtime') return { jsx: React.createElement, jsxs: React.createElement };
    assert.ok(name in dependencies, `missing dependency ${name}`);
    return dependencies[name];
  } });
  return module.exports;
}

function load(path: string, dependencies: Record<string, unknown>) {
  return loadModule(path, dependencies).default;
}

test('mobile arrivals soften Museum and same-day return, preserve ordinary Home and respect reduced motion', () => {
  let reduced = false, cursor = 0, cancelled = 0;
  let slots: { current: unknown }[] = [];
  let effect: (() => void | (() => void)) | undefined;
  const animations: unknown[] = [];
  const element = { querySelector: () => null, animate: (...args: unknown[]) => {
    animations.push(args);
    return { cancel: () => { cancelled++; } };
  } };
  const Arrival = load('../app/components/MobileMuseumArrival.tsx', {
    react: {
      useRef: (initial: unknown) => slots[cursor++] ??= { current: initial },
      useLayoutEffect: (fn: typeof effect) => { effect = fn; },
    },
    window: { matchMedia: () => ({ matches: reduced }) },
  });
  function mount(museum: boolean, date = '2026-10-05', retained?: typeof slots) {
    slots = retained ?? []; cursor = 0;
    const view = Arrival({ date, museum, children: null });
    view.props.ref.current = element;
    return effect!();
  }
  mount(false);
  const homeSlots = slots;
  assert.equal(animations.length, 0, 'ordinary Home opens unchanged');
  mount(true)?.();
  assert.equal(animations.length, 1);
  assert.equal(cancelled, 1, 'leaving cancels unfinished animation');
  mount(false, '2026-10-05', homeSlots);
  assert.equal(animations.length, 2, 'Back to the same Home fades in');
  effect!();
  assert.equal(animations.length, 3, 'Strict Mode can replay the arrival');
  mount(false);
  assert.equal(animations.length, 3, 'subsequent ordinary Home mounts do not fade');
  reduced = true;
  mount(true); mount(false);
  assert.equal(animations.length, 3, 'reduced motion skips both directions');
  reduced = false;
  mount(true); mount(false, '2026-10-06');
  assert.equal(animations.length, 4, 'another day does not inherit the return fade');
});

test('phone Museum routes mount the room directly; ordinary Home keeps its existing entry', async () => {
  for (const phone of [true, false]) {
    const calls: string[] = [];
    const Home = () => null, MobileHome = () => null, Museum = () => null;
    const Arrival = () => null;
    const Page = load('../app/components/NotebookHomePage.tsx', {
      './NotebookHome': { default: Home, __esModule: true },
      './MaintenanceScreen': { default: () => null, __esModule: true },
      '@/lib/maintenance-server': { getMaintenanceEnabled: async () => false },
      '@/lib/scene-published-server': { getPublishedHomeScene: async () => ({ id: 'published' }) },
      '@/lib/seasonal-artwork-server': { getSeasonalArtworkConfig: async () => ({}) },
      'next/headers': { headers: async () => ({ get: () => phone ? 'iPhone' : 'Macintosh' }) },
      'next/navigation': { redirect: (path: string) => { throw new Error(path); } },
      '@/lib/date-utils': { getRomeDateIso: () => '2026-10-17', getSeason: () => 'autumn' },
      '@/lib/public-urls': urls,
      './MobileDayExperience': { __esModule: true, default: MobileHome,
        loadMobileDay: async (date: string) => { calls.push(date); return { date }; } },
      './MobileMuseumExperience': { __esModule: true, default: Museum },
      './MobileMuseumArrival': { __esModule: true, default: Arrival },
      '@/lib/seasonal-artwork': { getSeasonalArtwork: () => ({ id: 'art', imageUrl: '/art.jpg' }) },
    });
    const roomEntry = await Page({ day: { date: '2026-10-05', section: 'museo' } });
    if (phone) assert.equal(roomEntry.type, Arrival);
    const room = phone ? roomEntry.props.children : roomEntry;
    assert.equal(room.type, phone ? Museum : Home);
    assert.equal(calls.length, 0, 'room does not wait for daily Home content');
    if (phone) assert.equal(room.props.date, '2026-10-05');
    const homeEntry = await Page({ day: { date: '2026-10-05' } });
    const home = phone ? homeEntry.props.children : homeEntry;
    assert.equal(home.type, phone ? MobileHome : Home);
    if (phone) assert.deepEqual(calls, ['2026-10-05']);
  }
});

test('mobile room prefetches and exits to the dated Home through the router', () => {
  const calls: string[] = [];
  const Background = () => null;
  const AudioProvider = () => null;
  const Room = load('../app/components/MobileMuseumExperience.tsx', {
    react: { useEffect: (fn: () => void) => fn(), useCallback: (fn: unknown) => fn, useRef: (current: unknown) => ({ current }),
      useTransition: () => [false, (fn: () => void) => fn()] },
    'next/navigation': { useRouter: () => ({
      prefetch: (path: string) => calls.push(`prefetch:${path}`),
      replace: (path: string) => calls.push(`replace:${path}`),
    }) },
    '@/components/ui/ParallaxBackground': { __esModule: true, default: Background },
    '@/lib/public-urls': urls,
    '@/lib/fonts': { garamond: { className: 'museum-font' } },
    './AudioProvider': { AudioProvider },
  });
  const artwork = { id: 'art', imageUrl: '/art.jpg' };
  const entry = Room({ date: '2026-10-05', season: 'autumn', artwork });
  assert.equal(entry.type, AudioProvider);
  const room = entry.props.children.props.children;
  assert.equal(room.type, Background);
  assert.equal(room.props.initialMuseum, true);
  assert.equal(room.props.seasonalArtworkOverride, artwork);
  room.props.onMuseumExit();
  assert.deepEqual(calls, ['prefetch:/5-ottobre-2026', 'replace:/5-ottobre-2026']);
});

test('room exit finishes its fade before navigation and cancels safely on browser Back', async () => {
  for (const interrupted of [false, true]) {
    let finish!: () => void, cleanup: (() => void) | undefined;
    let refs = 0, fades = 0, navigations = 0, cancellations = 0;
    const animation = { finished: new Promise<void>(resolve => { finish = resolve; }),
      cancel: () => { cancellations++; } };
    const element = { animate: () => { fades++; return animation; } };
    const Room = load('../app/components/MobileMuseumExperience.tsx', {
      react: {
        useEffect: (fn: () => void | (() => void)) => { const result = fn(); if (result) cleanup = result; },
        useCallback: (fn: unknown) => fn,
        useRef: () => ({ current: refs++ === 0 ? { querySelector: () => element } : null }),
        useTransition: () => [false, (fn: () => void) => fn()],
      },
      window: { matchMedia: () => ({ matches: false }) },
      'next/navigation': { useRouter: () => ({ prefetch() {}, replace() { navigations++; } }) },
      '@/components/ui/ParallaxBackground': { __esModule: true, default: () => null },
      '@/lib/public-urls': urls,
      '@/lib/fonts': { garamond: { className: 'museum-font' } },
      './AudioProvider': { AudioProvider: () => null },
    });
    const entry = Room({ date: '2026-10-05', season: 'autumn', artwork: {} });
    const exit = entry.props.children.props.children.props.onMuseumExit;
    exit(); exit();
    assert.equal(fades, 1, 'repeated taps do not restart the fade');
    assert.equal(navigations, 0, 'the outgoing room fades before navigating');
    if (interrupted) cleanup!();
    finish();
    await Promise.resolve();
    assert.equal(navigations, interrupted ? 0 : 1);
    assert.equal(cancellations, interrupted ? 1 : 0);
  }
});

test('mobile Museum supplies the real audio context required by the room', () => {
  const audio = loadModule('../app/components/AudioProvider.tsx', {
    react: React,
    '@/lib/audio-config': audioConfig,
    '@/lib/music-tracks': musicTracks,
    '@/lib/music-playback': musicPlayback,
  });
  function RoomAudioConsumer() {
    const { activeAmbience } = audio.useAudio({});
    return React.createElement('span', null, `audio:${activeAmbience}`);
  }
  const Room = load('../app/components/MobileMuseumExperience.tsx', {
    react: React,
    'next/navigation': { useRouter: () => ({ prefetch() {}, replace() {} }) },
    '@/components/ui/ParallaxBackground': { __esModule: true, default: RoomAudioConsumer },
    '@/lib/public-urls': urls,
    '@/lib/fonts': { garamond: { className: 'museum-font' } },
    './AudioProvider': audio,
  });
  assert.throws(() => renderToStaticMarkup(React.createElement(RoomAudioConsumer)), /useAudio must be used within AudioProvider/);
  assert.match(renderToStaticMarkup(React.createElement(Room, {
    date: '2026-10-05', season: 'autumn', artwork: { id: 'art', imageUrl: '/art.jpg' },
  })), /audio:home/);
});

test('artwork reading and Museum entry remain distinct, same-tab controls', () => {
  const source = readFileSync(new URL('../app/prototipo-mobile/MobileAtlasPrototype.tsx', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('mobile.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const preview = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'Preview')!;
  const compiled = ts.transpileModule(preview.getText(ast), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const Link = () => null;
  const context = { exports: {}, useState: () => [null, () => undefined], usePhotoContrast: () => null, useSoftImage: () => null,
    usePrototypeLanguage: () => ({ p: (text: string) => text }), styles: {}, Link,
    require: () => ({ jsx: React.createElement, jsxs: React.createElement }) };
  const Preview = runInNewContext(`${compiled}; Preview;`, context);
  let reads = 0;
  const article = Preview({ label: 'Opera del giorno', href: '#opera',
    onOpen: () => { reads++; }, secondaryLink: { href: '/5-ottobre-2026/museo', label: 'Entra nella sala museo' } });
  const [reading, museum] = article.props.children;
  assert.equal(reading.props.href, '#opera');
  reading.props.onClick({ preventDefault() {}, currentTarget: {} });
  assert.equal(reads, 1);
  assert.equal(museum.type, Link);
  assert.equal(museum.props.href, '/5-ottobre-2026/museo');
  assert.equal(museum.props.prefetch, true);
  assert.equal(museum.props.target, undefined);
  assert.equal(museum.props.onClick, undefined, 'Museum does not invoke the reading handler');
});

test('route-owned room delegates exit and Back/Forward without hiding the room early', () => {
  const source = readFileSync(new URL('../components/ui/ParallaxBackground.tsx', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('room.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let close: ts.ArrowFunction | undefined, history: ts.ArrowFunction | undefined;
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'closeMuseumRoom') {
      close = (node.initializer as ts.CallExpression).arguments[0] as ts.ArrowFunction;
    }
    if (ts.isCallExpression(node) && node.expression.getText(ast) === 'useEffect'
      && node.arguments[0]?.getText(ast).includes("addEventListener('popstate'")) {
      history = node.arguments[0] as ts.ArrowFunction;
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.ok(close); assert.ok(history);
  let exits = 0;
  const context = { onMuseumExit: () => { exits++; }, museumPreview: false, dataIso: '2026-10-05' };
  for (const callback of [close, history]) {
    const code = ts.transpileModule(`(${callback.getText(ast)})`, {
      compilerOptions: { target: ts.ScriptTarget.ES2022 },
    }).outputText;
    // No window or state setters: the route-owned branch must not touch them.
    runInNewContext(code, context)();
  }
  assert.equal(exits, 1);
});
