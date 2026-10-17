import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as events from '../lib/celestial-events.ts';
import { UI_TRANSLATIONS } from '../lib/translation.ts';
import type { LanguageCode } from '../lib/types.ts';

const require = createRequire(import.meta.url);
const loaded = { exports: {} as { default: typeof import('../app/components/TavolaCelestialEvent').default } };
const code = ts.transpileModule(readFileSync(resolve('app/components/TavolaCelestialEvent.tsx'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;
runInNewContext(code, { module: loaded, exports: loaded.exports, require: (id: string) => {
  if (id === '@/lib/celestial-events') return events;
  if (id === '@/lib/translation') return { t: (key: string, language: LanguageCode) => UI_TRANSLATIONS[key]?.[language] ?? key };
  if (id === '@/lib/constants') return { SKY_REGION_OPTIONS: [{ id: 'north', cityIT: 'Milano', cityEN: 'Milan' }, { id: 'center', cityIT: 'Roma', cityEN: 'Rome' }, { id: 'south', cityIT: 'Palermo', cityEN: 'Palermo' }] };
  return require(id);
} });
const EventFace = loaded.exports.default;

for (const language of ['IT', 'EN', 'FR', 'DE', 'ES', 'PT'] as const) test(`event face has localized content and source in ${language}`, () => {
  const html = renderToStaticMarkup(React.createElement(EventFace, { dateIso: '2026-10-17', region: 'center', lingua: language }));
  assert.ok(html.includes('data-event-context="upcoming"'));
  assert.ok(html.includes(UI_TRANSLATIONS.skyEventUpcoming[language]));
  assert.ok(html.includes('sky-event-meteor-shower.webp'));
  assert.ok(html.includes('https://www.researchgate.net/publication/393092133_2026_IMO_Meteor_Shower_Calendar'));
  assert.ok(!html.includes('<button'));
});

test('event face keeps unavailable and unverified visibility explicit and has an honest empty state', () => {
  const render = (dateIso: string) => renderToStaticMarkup(React.createElement(EventFace, { dateIso, region: 'north', lingua: 'IT' }));
  assert.ok(render('2026-03-03').includes('Non osservabile'));
  assert.ok(render('2026-08-28').includes('28 agosto'));
  assert.ok(render('2026-08-28').includes('Massimo · <span>06:13</span>'));
  assert.ok(!render('2026-08-28').includes('Max.'));
  assert.ok(render('2026-03-03').includes('sky-event-lunar-eclipse.webp'));
  assert.ok(render('2026-06-09').includes('Visibilità da verificare'));
  assert.ok(render('2026-06-09').includes('sky-event-conjunction.webp'));
  assert.ok(render('2026-01-10').includes('sky-event-opposition.webp'));
  const empty = render('2027-01-01');
  assert.ok(empty.includes('Nessun appuntamento verificato'));
  assert.ok(!empty.includes('<img'));
});
