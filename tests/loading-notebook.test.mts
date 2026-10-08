import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { getLoadingDateLabel } from '../lib/loading-date.ts';
import { getHomeDayEntry, isValidIsoDay } from '../lib/public-urls.ts';
import { getRomeDateIso } from '../lib/date-utils.ts';
import { t } from '../lib/translation.ts';

const now = new Date('2026-10-08T12:00:00Z');

test('all six locales format the requested calendar day with its year', () => {
  const expected = {
    IT: '5 ottobre 2026', EN: '5 October 2026', FR: '5 octobre 2026',
    DE: '5. Oktober 2026', ES: '5 de octubre de 2026', PT: '5 de outubro de 2026',
  } as const;
  for (const language of Object.keys(expected) as (keyof typeof expected)[]) {
    assert.equal(getLoadingDateLabel('2026-10-05', language, now), expected[language]);
  }
});

test('public, shared section and legacy query URLs supply the same historical day', () => {
  for (const path of ['/5-ottobre-2026', '/5-ottobre-2026/poesia', '/?data=2026-10-05#citazione']) {
    const entry = getHomeDayEntry(`https://dayatlas.it${path}`);
    assert.equal(getLoadingDateLabel(entry.date, 'IT', now), '5 ottobre 2026');
  }
  assert.equal(getHomeDayEntry('https://dayatlas.it/', { date: '2026-10-05' }).date, '2026-10-05');
});

test('missing and invalid days safely fall back to Rome today', () => {
  for (const date of [null, undefined, '', '2026-02-29', '2026-04-31', '2026-13-05', '2026-10-05T00:00:00Z']) {
    assert.equal(getLoadingDateLabel(date, 'IT', now), '8 ottobre 2026');
  }
  assert.equal(getHomeDayEntry('https://dayatlas.it/?data=2026-02-29').date, null);
});

test('Rome midnight in summer and winter advances today, never the explicit day', () => {
  for (const [before, after, first, second] of [
    ['2026-10-07T21:59:59Z', '2026-10-07T22:00:00Z', '7 ottobre 2026', '8 ottobre 2026'],
    ['2026-12-31T22:59:59Z', '2026-12-31T23:00:00Z', '31 dicembre 2026', '1 gennaio 2027'],
  ]) {
    assert.equal(getLoadingDateLabel(null, 'IT', new Date(before)), first);
    assert.equal(getLoadingDateLabel(null, 'IT', new Date(after)), second);
    assert.equal(getLoadingDateLabel('2026-10-05', 'IT', new Date(after)), '5 ottobre 2026');
  }
});

test('ISO dates do not shift across DST, leap days or early Gregorian years', () => {
  for (const iso of ['2024-02-29', '2026-03-29', '2026-10-25', '0001-01-01', '0099-12-31']) {
    const parts = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));
    assert.equal(getLoadingDateLabel(iso, 'EN', now), parts);
  }
});

// Exercise the actual component's SSR output; only framework fonts and background
// are stubbed. No browser, screenshot or network is needed.
const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../app/components/LoadingNotebook.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
}).outputText;
const module = { exports: {} as { default: React.ComponentType<{ isDark: boolean; lingua?: 'IT'; requestedDate: string | null | undefined }> } };
runInNewContext(compiled, {
  exports: module.exports,
  require: (name: string) => {
    if (name === '@/lib/fonts') return { garamond: { className: 'im-fell' }, janeAust: { className: 'jane-austen' } };
    if (name === '@/lib/translation') return { t };
    if (name === '@/lib/date-utils') return { getRomeDateIso };
    if (name === '@/lib/public-urls') return { isValidIsoDay };
    if (name === '@/lib/loading-date') return { getLoadingDateLabel };
    if (name === '@/components/ui/ParallaxBackground') return { default: ({ children }: { children: React.ReactNode }) => children };
    return require(name);
  },
});

test('SSR and initial client state reserve a blank date for today/unresolved URLs', () => {
  for (const date of [undefined, null, 'invalid']) {
    const html = renderToStaticMarkup(React.createElement(module.exports.default, { isDark: false, requestedDate: date }));
    assert.match(html, /class="loading-date-line" aria-hidden="true"> <\/p>/);
    assert.doesNotMatch(html, /ottobre|2026/);
  }
});

test('live-day effect follows midnight and tab resumption, and cleans up its timer', () => {
  let clock = new Date('2026-10-07T21:59:59Z');
  const effects: (() => void | (() => void))[] = [];
  const states: unknown[] = [];
  let hook = 0;
  let tick: (() => void) | undefined;
  let resume: (() => void) | undefined;
  let cleared = false;
  const effectModule = { exports: {} as typeof module.exports };
  runInNewContext(compiled, {
    exports: effectModule.exports,
    window: {
      setInterval: (fn: () => void, delay: number) => { assert.equal(delay, 1000); tick = fn; return 42; },
      clearInterval: (id: number) => { assert.equal(id, 42); cleared = true; },
    },
    document: {
      addEventListener: (event: string, fn: () => void) => { assert.equal(event, 'visibilitychange'); resume = fn; },
      removeEventListener: (event: string, fn: () => void) => { assert.equal(event, 'visibilitychange'); assert.equal(fn, resume); resume = undefined; },
    },
    require: (name: string) => {
      if (name === 'react') return {
        useState: (initial: unknown) => { const index = hook++; states[index] = initial; return [initial, (value: unknown) => { states[index] = value; }]; },
        useEffect: (effect: () => void | (() => void)) => { effects.push(effect); },
      };
      if (name === '@/lib/date-utils') return { getRomeDateIso: () => getRomeDateIso(clock) };
      if (name === '@/lib/fonts') return { garamond: { className: '' }, janeAust: { className: '' } };
      if (name === '@/lib/translation') return { t };
      if (name === '@/lib/public-urls') return { isValidIsoDay };
      if (name === '@/lib/loading-date') return { getLoadingDateLabel };
      if (name === '@/components/ui/ParallaxBackground') return { default: () => null };
      return require(name);
    },
  });
  const component = effectModule.exports.default as (props: { isDark: boolean; requestedDate: string | null | undefined }) => unknown;
  component({ isDark: false, requestedDate: null });
  const cleanup = effects[0]();
  assert.equal(states[2], '2026-10-07');
  clock = new Date('2026-10-07T22:00:00Z');
  tick!();
  assert.equal(states[2], '2026-10-08');
  clock = new Date('2026-10-08T22:00:00Z');
  resume!();
  assert.equal(states[2], '2026-10-09');
  assert.equal(typeof cleanup, 'function');
  (cleanup as () => void)();
  assert.equal(cleared, true);
  assert.equal(resume, undefined);
  for (const requestedDate of ['2026-10-05', undefined]) {
    effects.length = 0; hook = 0; tick = undefined;
    component({ isDark: false, requestedDate });
    assert.equal(effects[0](), undefined);
    assert.equal(tick, undefined);
  }
});

test('explicit historical SSR keeps the editorial header, centered title and lower group', () => {
  const html = renderToStaticMarkup(React.createElement(module.exports.default, { isDark: true, requestedDate: '2026-10-05' }));
  assert.match(html, /5 ottobre 2026/);
  assert.match(html, /src="\/brand\/day-atlas-lockup-writers-blood.svg"/);
  assert.equal((html.match(/loading-pen-line line-/g) ?? []).length, 4);
  const elements = ['loading-notebook-header', 'loading-date-line', 'loading-brand-logo', 'loading-notebook-title', '<h1', 'loading-notebook-footer', 'loading-composition-mark', 'loading-writing-stack', 'loading-step-text'];
  for (let i = 1; i < elements.length; i++) assert.ok(html.indexOf(elements[i - 1]) < html.indexOf(elements[i]));
});
