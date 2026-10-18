import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { UI_TRANSLATIONS } from '../lib/translation.ts';
import { moonLabels } from '../lib/moon-phase-labels.ts';
import type { LanguageCode, MoonPhaseId } from '../lib/types.ts';
import type { VisiblePlanet } from '../lib/visible-planets.ts';
import { Body } from 'astronomy-engine';

const require = createRequire(import.meta.url);
const loaded = { exports: {} as { default: typeof import('../app/components/TavolaSkyIllustration').default } };
const code = ts.transpileModule(readFileSync(resolve('app/components/TavolaSkyIllustration.tsx'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;
runInNewContext(code, { module: loaded, exports: loaded.exports, require: (id: string) => {
  if (id === './TavolaSkyIllustration.css') return {};
  if (id === '@/lib/translation') return { t: (key: string, language: LanguageCode) => UI_TRANSLATIONS[key]?.[language] ?? key };
  if (id === '@/lib/constants') return { SKY_REGION_OPTIONS: [{ id: 'north', cityIT: 'Milano', cityEN: 'Milan' }, { id: 'center', cityIT: 'Roma', cityEN: 'Rome' }, { id: 'south', cityIT: 'Palermo', cityEN: 'Palermo' }] };
  if (id === './TavolaCelestialEvent') return { default: () => null, __esModule: true };
  if (id === './TavolaDiscoveryStar') return { default: () => null, __esModule: true };
  assert.ok(['react', 'react/jsx-runtime', 'lucide-react'].includes(id), `Unexpected dependency: ${id}`);
  return require(id);
} });
const Sky = loaded.exports.default;
const phases: MoonPhaseId[] = ['new', 'waxing-crescent', 'first-quarter', 'waxing-gibbous', 'full', 'waning-gibbous', 'last-quarter', 'waning-crescent'];

for (const phase of phases) test(`desktop sky keeps ${phase} label and WebP coherent even when noon illumination differs`, () => {
  const html = renderToStaticMarkup(React.createElement(Sky, {
    dateIso: '2026-12-31', phase, illumination: 46, phaseLabel: `label-${phase}`, lingua: 'IT', planets: [], region: 'center',
  }));
  assert.ok(html.includes(`/images/cielo/lune/moon-${phase}.webp`));
  assert.ok(html.includes(`label-${phase}`));
  assert.ok(html.includes('46%'));
  assert.equal((html.match(/<img /gu) ?? []).length, 1);
  assert.ok(!html.includes('tavola-engraved-moon'));
});

test('sky starts on the Moon and uses native sibling navigation buttons without the ticket link', () => {
  const html = renderToStaticMarkup(React.createElement(Sky, { dateIso: '2026-12-31', phase: 'first-quarter', illumination: 46, phaseLabel: 'Primo quarto', lingua: 'IT', planets: [], region: 'center' }));
  assert.ok(html.includes('data-sky-face="moon"'));
  assert.ok(html.includes('Scopri i pianeti'));
  assert.ok(!html.includes('Esplora il cielo'));
  assert.equal((html.match(/<button /gu) ?? []).length, 2);
  assert.ok(html.includes('aria-hidden="true" inert=""'));
  assert.ok(html.includes('Luna del giorno · 1/4'));
  assert.ok(html.includes('Facciata precedente: Stella da scoprire'));
});

test('sky caption distinguishes pending planets and a genuine empty result', () => {
  const props = { dateIso: '2026-12-31', phase: 'waxing-crescent' as const, illumination: 38, phaseLabel: 'Luna crescente', lingua: 'IT' as const, region: 'center' as const };
  const pending = renderToStaticMarkup(React.createElement(Sky, { ...props, planets: null }));
  assert.ok(!pending.includes('Nessuno ben osservabile stanotte'));
  assert.ok(pending.includes('Consulto il cielo'));
  const empty = renderToStaticMarkup(React.createElement(Sky, { ...props, planets: [] }));
  assert.ok(empty.includes('Nessuno ben osservabile stanotte'));
  assert.ok(empty.includes('Nessun pianeta facilmente osservabile'));
});

const planets: VisiblePlanet[] = [Body.Jupiter, Body.Saturn, Body.Mars, Body.Venus].map((body, index) => ({
  body, name: ['Giove', 'Saturno', 'Marte', 'Venere'][index], direction: 'Sud-est', bestTime: '06:45', altitude: 40, magnitude: 1, viewingAid: index === 1 ? 'binoculars-recommended' : 'naked-eye',
}));
for (const count of [1, 2, 3, 4]) test(`sky displays an orbit with ${Math.min(count, 3)} planets and only one accessible detail panel`, () => {
  const html = renderToStaticMarkup(React.createElement(Sky, { dateIso: '2026-12-31', phase: 'first-quarter', illumination: 46, phaseLabel: 'Primo quarto', lingua: 'IT', planets: planets.slice(0, count), region: 'south' }));
  assert.equal((html.match(/data-planet="/gu) ?? []).length, Math.min(count, 3));
  assert.ok(html.includes('sky-planet-jupiter.webp'));
  assert.ok(html.includes('Sud-est'));
  assert.ok(html.includes('06:45'));
  assert.ok(html.includes('Palermo'));
  if (count > 1) assert.ok(html.includes('sky-planet-saturn.webp'));
  assert.ok(!html.includes('sky-planet-venus.webp'));
  assert.equal((html.match(/class="tavola-sky-orbit-copy" data-active="true" aria-hidden="false"/gu) ?? []).length, 1);
  assert.equal((html.match(/aria-pressed="true"/gu) ?? []).length, count === 1 ? 0 : 1);
  assert.equal((html.match(/<button /gu) ?? []).length, count === 1 ? 2 : Math.min(count, 3) + 2);
});

test('orbit preserves an available selection and falls back after the available planets change', () => {
  const states: unknown[] = [];
  let cursor = 0;
  let changed = false;
  const interactive = { exports: {} as { default: typeof Sky } };
  runInNewContext(code, { module: interactive, exports: interactive.exports, require: (id: string) => {
    if (id === './TavolaSkyIllustration.css') return {};
    if (id === 'react') return { ...React, useId: () => 'orbit-test', useState: (initial: unknown) => {
      const slot = cursor++;
      if (!(slot in states)) states[slot] = initial;
      return [states[slot], (next: unknown) => { states[slot] = typeof next === 'function' ? next(states[slot]) : next; changed = true; }];
    } };
    if (id === '@/lib/translation') return { t: (key: string) => key };
    if (id === '@/lib/constants') return { SKY_REGION_OPTIONS: [] };
    if (id === './TavolaCelestialEvent') return { default: () => null, __esModule: true };
    if (id === './TavolaDiscoveryStar') return { default: () => null, __esModule: true };
    return require(id);
  } });
  type Node = React.ReactElement<Record<string, unknown>>;
  const flatten = (node: React.ReactNode): Node[] => {
    if (!React.isValidElement<Record<string, unknown>>(node)) return [];
    return [node, ...React.Children.toArray(node.props.children as React.ReactNode).flatMap(flatten)];
  };
  const render = (available: VisiblePlanet[] | null) => {
    let tree: React.ReactNode;
    do {
      cursor = 0; changed = false;
      tree = interactive.exports.default({ dateIso: '2026-12-31', phase: 'first-quarter', illumination: 46, phaseLabel: 'Primo quarto', lingua: 'IT', planets: available, region: 'center' });
    } while (changed);
    return flatten(tree);
  };
  let tree = render(planets.slice(0, 3));
  const saturn = tree.find(node => node.props['data-planet'] === Body.Saturn)!;
  (saturn.props.onClick as () => void)();
  tree = render(planets.slice(0, 3));
  assert.equal(tree.find(node => node.props['data-active-planet'])?.props['data-active-planet'], Body.Saturn);
  render(null); // Region recalculation must not discard a still available selection.
  tree = render([planets[2], planets[1]]);
  assert.equal(tree.find(node => node.props['data-active-planet'])?.props['data-active-planet'], Body.Saturn);
  tree = render([planets[2]]);
  assert.equal(tree.find(node => node.props['data-active-planet'])?.props['data-active-planet'], Body.Mars);
  tree = render(planets.slice(0, 3));
  assert.equal(tree.find(node => node.props['data-active-planet'])?.props['data-active-planet'], Body.Mars);
  render([]);
  tree = render(planets.slice(0, 3));
  assert.equal(tree.find(node => node.props['data-active-planet'])?.props['data-active-planet'], Body.Jupiter);
});

test('the shared lunar names localize the same eight illustrated phases for phone and desktop', () => {
  assert.equal(Object.keys(moonLabels).length, 8);
  for (const phase of Object.keys(moonLabels) as MoonPhaseId[]) for (const lingua of ['IT', 'EN', 'FR', 'DE', 'ES', 'PT'] as const) {
    const html = renderToStaticMarkup(React.createElement(Sky, { dateIso: '2026-10-17', phase, illumination: 38, phaseLabel: 'fallback', phaseLabels: moonLabels, lingua, planets: [], region: 'center' }));
    assert.ok(moonLabels[phase][lingua]);
    assert.ok(html.includes(moonLabels[phase][lingua]));
    assert.ok(html.includes(`/images/cielo/lune/moon-${phase}.webp`));
    assert.ok(!html.includes('fallback'));
  }
});
