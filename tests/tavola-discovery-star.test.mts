import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as observation from '../lib/star-observation.ts';
import * as sky from '../lib/visible-planets.ts';
import { UI_TRANSLATIONS } from '../lib/translation.ts';
import type { LanguageCode } from '../lib/types.ts';

const require = createRequire(import.meta.url);
const code = ts.transpileModule(readFileSync(resolve('app/components/TavolaDiscoveryStar.tsx'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;
function load(empty = false) {
  const loaded = { exports: {} as { default: typeof import('../app/components/TavolaDiscoveryStar').default } };
  runInNewContext(code, { module: loaded, exports: loaded.exports, require: (id: string) => {
    if (id === '@/lib/star-observation') return empty ? { selectDiscoveryStar: () => null } : observation;
    if (id === '@/lib/visible-planets') return sky;
    if (id === '@/lib/translation') return { t: (key: string, language: LanguageCode) => UI_TRANSLATIONS[key]?.[language] ?? key };
    if (id === '@/lib/constants') return { SKY_REGION_OPTIONS: [{ id: 'north', cityIT: 'Milano', cityEN: 'Milan' }, { id: 'center', cityIT: 'Roma', cityEN: 'Rome' }, { id: 'south', cityIT: 'Palermo', cityEN: 'Palermo' }] };
    return require(id);
  } });
  return loaded.exports.default;
}
const Star = load();
for (const lingua of ['IT', 'EN', 'FR', 'DE', 'ES', 'PT'] as const) test(`star face localizes name, constellation, observing window and note in ${lingua}`, () => {
  const html = renderToStaticMarkup(React.createElement(Star, { dateIso: '2026-10-17', region: 'center', lingua }));
  assert.ok(html.includes('star-aldebaran.webp'));
  assert.ok(html.includes(UI_TRANSLATIONS.tavolaDiscoveryStar[lingua]));
  assert.ok(html.includes('Europe/Rome'));
  assert.ok(html.includes('2026-10-18T01:30:00.000Z'));
  assert.ok(html.indexOf('tavola-sky-star-note') < html.indexOf('tavola-sky-star-observation'));
  assert.ok(html.includes(UI_TRANSLATIONS.skyStarBand_afterMidnight[lingua]));
  assert.ok(html.includes(UI_TRANSLATIONS.skyStarNightBetween[lingua].split('{start}')[0]));
  const visible = html.replace(/<[^>]*>/gu, '');
  assert.ok(!visible.includes('2026') && !visible.includes('03:30') && !visible.includes('18 ott'));
  assert.ok(!html.includes('<button') && !html.includes('raHours'));
});
test('star fallback is localized and does not display an invented image or observing time', () => {
  const Empty = load(true);
  const html = renderToStaticMarkup(React.createElement(Empty, { dateIso: '2026-10-17', region: 'center', lingua: 'IT' }));
  assert.ok(html.includes('Nessuna delle sei stelle'));
  assert.ok(!html.includes('<img') && !html.includes('<time'));
});
