import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { load } from 'cheerio';
import postcss from 'postcss';
import { transform, type Gradient } from 'lightningcss';
import ts from 'typescript';
import * as camera from '../lib/museum-camera.ts';
import * as observations from '../lib/museum-guided-observation.ts';
import * as seasonal from '../lib/seasonal-artwork.ts';
import * as rooms from '../lib/museum-rooms.ts';
import * as translation from '../lib/translation.ts';
import type { LanguageCode } from '../lib/types.ts';
import type * as Presentation from '../components/ui/MuseumGuidedObservation.tsx';
import type ParallaxBackground from '../components/ui/ParallaxBackground.tsx';

// Execute the actual TSX with real React SSR. Font loading and the observation
// hook are supplied separately; this is a DOM/CSS contract test, not browser QA.
const compile = (path: string) => ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;
const dependencies: Record<string, unknown> = {
  react: React, 'react/jsx-runtime': jsxRuntime,
  '@/lib/fonts': { garamond: { variable: 'test-museum-font' } },
  '@/lib/translation': translation,
  '@/lib/museum-camera': camera,
  '@/lib/museum-guided-observation': observations,
  '@/lib/museum-rooms': rooms,
  '@/lib/seasonal-artwork': seasonal,
  '@/lib/public-urls': { getCanonicalSiteLabel: () => 'Day Atlas' },
  '@/components/scene/SceneRenderer': { default: () => null },
  '@/app/components/AudioProvider': { useAudio: () => ({ setAmbience: () => undefined }) },
  'lucide-react': { FileDown: () => null },
  './MuseumRoom.css': {},
};
function execute(code: string, extra: Record<string, unknown> = {}) {
  const api = {};
  runInNewContext(code, { exports: api, require: (name: string) => {
    const value = extra[name] ?? dependencies[name];
    assert.notEqual(value, undefined, `Unexpected presentation dependency: ${name}`);
    return value;
  } });
  return api;
}
const presentation = execute(compile('../components/ui/MuseumGuidedObservation.tsx')) as typeof Presentation;
const roomCode = compile('../components/ui/ParallaxBackground.tsx');
function renderRoom(language: LanguageCode, active: boolean) {
  const api = execute(roomCode, {
    './MuseumGuidedObservation': presentation,
    './useMuseumGuidedObservation': { useMuseumGuidedObservation: () => ({
      available: true, active, transitioning: active,
      triggerRef: { current: null }, panelRef: { current: null }, headingRef: { current: null },
      begin: () => undefined, close: () => undefined, reset: () => undefined,
    }) },
  }) as { default: typeof ParallaxBackground };
  return load(renderToStaticMarkup(React.createElement(api.default, {
    season: 'autumn', dataIso: '2026-10-08', language, museumPreview: true,
  } as React.ComponentProps<typeof ParallaxBackground>, null)));
}
const sheet = postcss.parse(readFileSync(new URL('../components/ui/MuseumRoom.css', import.meta.url), 'utf8'));
function declarations(selector: string) {
  const result: Record<string, string> = {};
  sheet.walkRules(rule => {
    // Narrow/mobile overrides do not apply to the desktop contract here.
    if (rule.parent !== sheet || !rule.selectors.includes(selector)) return;
    rule.walkDecls(declaration => { result[declaration.prop] = declaration.value; });
  });
  return result;
}
const irisStyle = declarations('.museum-observation-iris');
type RadialGradient = Extract<Gradient, { type: 'radial' }>;
function parseIris(detail: observations.MuseumGuidedObservation, strength = irisStyle['--museum-iris-strength']) {
  const $ = load(renderToStaticMarkup(React.createElement(presentation.MuseumObservationIris, { detail, active: true })));
  const inline = postcss.parse(`.iris {${$('.museum-observation-iris').attr('style')}}`);
  const variables: Record<string, string> = { ...irisStyle, '--museum-iris-strength': strength };
  inline.walkDecls(declaration => { variables[declaration.prop] = declaration.value; });
  const resolved = irisStyle.background.replace(/var\((--[\w-]+)\)/g, (_, key: string) => {
    assert.ok(variables[key], `Missing iris custom property ${key}`);
    return variables[key];
  });
  let gradient: RadialGradient | undefined;
  transform({ filename: 'resolved-iris.css', code: Buffer.from(`.iris {background: ${resolved}}`), errorRecovery: false,
    visitor: { Declaration(declaration) {
      if (declaration.property !== 'background') return;
      const image = declaration.value[0].image;
      if (image.type === 'gradient' && image.value.type === 'radial') gradient = image.value;
    } },
  });
  assert.ok(gradient, 'resolved custom properties must produce a parsed radial gradient');
  return gradient;
}
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 0.005, `${actual} ≈ ${expected}`);

test('all three real iris renderings resolve to valid, correctly centred neutral gradients', () => {
  for (const detail of Object.values(observations.MUSEUM_GUIDED_OBSERVATIONS)) {
    const gradient = parseIris(detail);
    assert.equal(gradient.shape.type, 'ellipse');
    if (gradient.shape.type !== 'ellipse' || gradient.shape.value.type !== 'size') assert.fail('explicit ellipse radii required');
    const { x, y } = gradient.shape.value;
    assert.equal(x.type, 'percentage'); assert.equal(y.type, 'percentage');
    if (x.type !== 'percentage' || y.type !== 'percentage') assert.fail('image-relative radii required');
    near(x.value, detail.focus.radiusX); near(y.value, detail.focus.radiusY);
    for (const [axis, expected] of [['x', detail.focus.focusX], ['y', detail.focus.focusY]] as const) {
      const coordinate = gradient.position[axis];
      assert.equal(coordinate.type, 'length');
      if (coordinate.type !== 'length' || coordinate.value.type !== 'percentage') assert.fail('image-relative centre required');
      near(coordinate.value.value, expected);
    }
    let previous = -1;
    for (const stop of gradient.items) {
      if (stop.type !== 'color-stop' || typeof stop.color !== 'object' || stop.color.type !== 'rgb') assert.fail('neutral RGBA stops required');
      assert.deepEqual([stop.color.r, stop.color.g, stop.color.b], [0, 0, 0]);
      assert.ok(stop.color.alpha >= previous && stop.color.alpha <= 0.25);
      previous = stop.color.alpha;
    }
    const centre = gradient.items[0];
    if (centre.type !== 'color-stop' || typeof centre.color !== 'object' || centre.color.type !== 'rgb') assert.fail('transparent centre required');
    assert.equal(centre.color.alpha, 0);
    near(previous, 0.24);
    const tuned = parseIris(detail, '0.20').items.at(-1)!;
    if (tuned.type !== 'color-stop' || typeof tuned.color !== 'object' || tuned.color.type !== 'rgb') assert.fail('tunable external attenuation required');
    near(tuned.color.alpha, 0.20);
  }
});

test('iris and page share the active state, stay attached to their own coordinate spaces and are excluded from export', () => {
  for (const active of [false, true]) {
    const $ = renderRoom('IT', active);
    const iris = $('.museum-observation-iris');
    const panel = $('.museum-observation-panel');
    assert.equal(iris.length, 1);
    assert.equal(iris.hasClass('is-active'), active);
    assert.equal(panel.hasClass('is-active'), active);
    assert.equal(iris.siblings('img.museum-frame-image').length, 1);
    assert.equal(iris.closest('.museum-camera').length, 1);
    assert.equal(panel.closest('.museum-camera').length, 0);
    assert.equal(iris.attr('aria-hidden'), 'true');
    assert.equal(panel.attr('aria-hidden'), String(!active));
    assert.equal(panel.is('[inert]'), !active);
    assert.equal($('[data-export-ignore].museum-observation-iris, [data-export-ignore].museum-observation-panel, [data-export-ignore].museum-observation-trigger').length, 3);
  }
  assert.equal(irisStyle.position, 'absolute');
  assert.equal(irisStyle.inset, '0');
  assert.equal(irisStyle['pointer-events'], 'none');
  assert.equal(declarations('.museum-observation-iris.is-active').opacity, '1');
  assert.equal(irisStyle.animation, undefined, 'focus persists beyond camera animation');
});

test('the separate plate and page use all six UI languages without altering the curator text or source', () => {
  const detail = observations.MUSEUM_GUIDED_OBSERVATIONS['chase-gathering-autumn-flowers'];
  for (const language of ['IT', 'EN', 'FR', 'DE', 'ES', 'PT'] as const) {
    const $ = renderRoom(language, true);
    const trigger = $('.museum-observation-trigger');
    assert.equal(trigger.find('.museum-observation-arrow').text(), '←');
    assert.equal(trigger.find('.museum-observation-action').text(), translation.t('museumObserveDetail', language));
    assert.equal(trigger.find('.museum-label-mount').length, 2);
    assert.equal(trigger.closest('a').length, 0);
    assert.equal(trigger.parent().find('> .museum-wall-label').attr('href'), detail.sourceUrl);
    assert.equal($('.museum-observation-eyebrow').text(), translation.t('museumObservationEyebrow', language));
    assert.equal($('.museum-observation-evidence').text().trim(), translation.t('museumObservationDocumented', language));
    assert.equal($('.museum-observation-return').text().trim(), `← ${translation.t('museumReturnToArtwork', language)}`);
    assert.equal($('.museum-observation-note').text(), detail.note);
    assert.equal($('.museum-observation-page h3').text(), detail.title);
    assert.equal($('.museum-observation-source').attr('href'), detail.sourceUrl);
    assert.equal($('.museum-observation-panel').attr('lang'), language.toLowerCase());
    assert.equal($('.museum-observation-note').attr('lang'), 'it');
  }
  const label = declarations('.museum-gallery-room .museum-wall-label');
  const trigger = declarations('.museum-gallery-room .museum-observation-trigger');
  for (const property of ['width', 'background', 'box-shadow', 'border', 'border-radius', 'padding']) {
    assert.equal(trigger[property], label[property], `shared museum plate ${property}`);
  }
  assert.equal(trigger['white-space'], 'normal');
  assert.equal(trigger['text-overflow'], undefined);
});

test('the page has stable edge-aligned bounds while the paper slides completely offscreen', () => {
  const panel = declarations('.museum-observation-panel');
  const page = declarations('.museum-observation-page');
  assert.equal(panel.right, '0');
  assert.equal(panel.width, 'clamp(340px, 25.5vw, 380px)');
  assert.equal(panel.transform, 'translateY(-50%)');
  assert.equal(page.transform, 'translateX(calc(100% + 48px))');
  assert.equal(page['border-radius'], '3px 0 0 3px');
  assert.equal(page['overflow-y'], 'auto');
  assert.equal(page.background.toLowerCase(), '#f3ede3');
  assert.ok(Number(panel['z-index']) > Number(declarations('.museum-gallery-room .museum-wall-label')['z-index'] ?? 20));
  assert.equal(declarations('.museum-observation-panel.is-active .museum-observation-page').transform, 'translateX(0)');
  // A transform on the panel itself would corrupt its measurements while hidden.
  assert.equal(declarations('.museum-observation-panel.is-active').transform, undefined);
});
