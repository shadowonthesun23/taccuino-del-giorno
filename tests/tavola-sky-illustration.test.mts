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
import type { LanguageCode, MoonPhaseId } from '../lib/types.ts';

const require = createRequire(import.meta.url);
const loaded = { exports: {} as { default: typeof import('../app/components/TavolaSkyIllustration').default } };
const code = ts.transpileModule(readFileSync(resolve('app/components/TavolaSkyIllustration.tsx'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;
runInNewContext(code, { module: loaded, exports: loaded.exports, require: (id: string) => {
  if (id === '@/lib/translation') return { t: (key: string, language: LanguageCode) => UI_TRANSLATIONS[key]?.[language] ?? key };
  assert.ok(['react/jsx-runtime', 'lucide-react'].includes(id), `Unexpected dependency: ${id}`);
  return require(id);
} });
const Sky = loaded.exports.default;
const phases: MoonPhaseId[] = ['new', 'waxing-crescent', 'first-quarter', 'waxing-gibbous', 'full', 'waning-gibbous', 'last-quarter', 'waning-crescent'];

for (const phase of phases) test(`desktop sky keeps ${phase} label and WebP coherent even when noon illumination differs`, () => {
  const html = renderToStaticMarkup(React.createElement(Sky, {
    phase, illumination: 46, phaseLabel: `label-${phase}`, lingua: 'IT', planets: [],
  }));
  assert.ok(html.includes(`/images/cielo/lune/moon-${phase}.webp`));
  assert.ok(html.includes(`label-${phase}`));
  assert.ok(html.includes('46%'));
  assert.equal((html.match(/<img /gu) ?? []).length, 1);
  assert.ok(!html.includes('tavola-engraved-moon'));
});

test('sky caption distinguishes pending planets, no planets and a bounded visible summary', () => {
  const props = { phase: 'waxing-crescent' as const, illumination: 38, phaseLabel: 'Luna crescente', lingua: 'IT' as const };
  const pending = renderToStaticMarkup(React.createElement(Sky, { ...props, planets: null }));
  assert.ok(!pending.includes('Nessuno ben osservabile stanotte'));
  const empty = renderToStaticMarkup(React.createElement(Sky, { ...props, planets: [] }));
  assert.ok(empty.includes('Nessuno ben osservabile stanotte'));
  const many = renderToStaticMarkup(React.createElement(Sky, { ...props, planets: ['Giove', 'Saturno', 'Marte', 'Venere'] }));
  assert.ok(many.includes('Giove · Saturno · Marte'));
  assert.ok(!many.includes('Venere'));
  assert.ok(many.includes('Esplora il cielo'));
});
