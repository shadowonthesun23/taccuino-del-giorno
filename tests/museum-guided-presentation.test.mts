import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { load } from 'cheerio';
import postcss from 'postcss';
import { transform } from 'lightningcss';
import sharp from 'sharp';
import ts from 'typescript';
import * as camera from '../lib/museum-camera.ts';
import * as observations from '../lib/museum-guided-observation.ts';
import * as curatorialArchive from '../lib/museum-curatorial-archive.ts';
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
  '@/lib/museum-curatorial-archive': curatorialArchive,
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
dependencies['./useMuseumObservationScroll'] = execute(compile('../components/ui/useMuseumObservationScroll.ts'));
dependencies['./useMuseumArtworkTooltip'] = execute(compile('../components/ui/useMuseumArtworkTooltip.ts'));
const presentation = execute(compile('../components/ui/MuseumGuidedObservation.tsx')) as typeof Presentation;
const roomCode = compile('../components/ui/ParallaxBackground.tsx');
function renderRoom(language: LanguageCode, active: boolean, available = true, pose = camera.RESTING_MUSEUM_CAMERA, manual = false) {
  const api = execute(roomCode, {
    react: { ...React, useState: (initial: unknown) => React.useState(initial === camera.RESTING_MUSEUM_CAMERA ? pose : initial === 'room' ? (active ? 'guided' : manual ? 'manual' : 'room') : initial) },
    './MuseumGuidedObservation': presentation,
    './useMuseumGuidedObservation': { useMuseumGuidedObservation: () => ({
      available, active, transitioning: active,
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
test('guided plaque hierarchy and the independent manual zoom hint are localized and excluded from export', () => {
  for (const language of ['IT', 'EN', 'FR', 'DE', 'ES', 'PT'] as LanguageCode[]) {
    for (const manual of [false, true]) {
      const $ = renderRoom(language, false, true, camera.RESTING_MUSEUM_CAMERA, manual);
      const plaque = $('.museum-observation-trigger');
      assert.equal(plaque.find('.museum-observation-heading').text(), translation.t('museumGuidedObservation', language));
      assert.equal(plaque.find('.museum-observation-action').text(), translation.t('museumObserveDetail', language));
      assert.equal(plaque.is('[data-export-ignore]'), true);
      const tooltip = $('.museum-artwork-tooltip');
      assert.equal(tooltip.text(), translation.t(manual ? 'museumReduceArtworkZoom' : 'museumEnlargeArtwork', language));
      assert.equal(tooltip.is('[data-export-ignore][aria-hidden="true"]'), true);
      assert.equal(tooltip.closest('.museum-camera').length, 0);
      assert.equal($('.museum-frame-inner').attr('role'), 'button');
      assert.equal($('.museum-frame-inner').attr('tabindex'), '0');
      assert.ok($('.museum-frame-inner').attr('aria-label'));
    }
  }
  const heading = declarations('.museum-observation-heading');
  assert.equal(heading['grid-column'], '1 / -1');
  assert.equal(heading['text-transform'], 'uppercase');
  assert.equal(heading['text-wrap'], 'balance');
  const plaque = declarations('.museum-gallery-room .museum-observation-trigger');
  assert.equal(plaque['white-space'], 'normal');
  assert.equal(plaque.transition, 'background-color 220ms ease, color 220ms ease');
  const tooltipStyle = declarations('.museum-artwork-tooltip');
  assert.equal(tooltipStyle.position, 'fixed');
  assert.equal(tooltipStyle['pointer-events'], 'none');
  assert.equal(tooltipStyle['border-radius'], '999px');
  assert.equal(tooltipStyle.background, 'rgb(250 246 235 / 0.78)');
  assert.equal(tooltipStyle['text-align'], 'center');
  assert.match(tooltipStyle.transition, /left 90ms ease-out, top 90ms ease-out/);
  let visibleRule: postcss.Rule | undefined;
  sheet.walkRules(rule => { if (rule.selector.includes('.museum-artwork-tooltip[data-visible')) visibleRule = rule; });
  assert.ok(visibleRule?.selector.includes(":not([data-museum-mode='guided']):not(.is-export-clone)"));
  assert.equal((visibleRule?.parent as postcss.AtRule).params, '(min-width: 1100px) and (min-height: 600px) and (hover: hover) and (pointer: fine)');
});
test('guided room focus filters only the environmental layers, with a compensated blur and desktop/export guards', () => {
  const targets = ['museum-wall-backdrop', 'museum-bench-foreground', 'museum-room-signage'];
  const rules: postcss.Rule[] = [];
  sheet.walkRules(rule => {
    if (rule.nodes.some(node => node.type === 'decl' && node.prop === 'filter') && rule.selector.includes("data-museum-mode='guided'")) rules.push(rule);
  });
  assert.equal(rules.length, 1);
  const rule = rules[0];
  assert.equal(rule.parent?.type, 'atrule');
  assert.equal((rule.parent as postcss.AtRule).params, '(min-width: 1100px) and (min-height: 600px) and (hover: hover) and (pointer: fine)');
  assert.deepEqual(rule.selectors, targets.map(target => `.museum-gallery-room[data-museum-mode='guided']:not(.is-export-clone) .${target}`));
  const filter = (rule.nodes.find(node => node.type === 'decl' && node.prop === 'filter') as postcss.Declaration).value;
  assert.match(filter, /brightness\(0\.38\)/);
  assert.match(filter, /saturate\(0\.72\)/);
  for (const scale of [1.2, 2.5, 3.2]) {
    const $ = renderRoom('IT', true, true, { scale, x: -200, y: -100 });
    const style = postcss.parse(`.camera { ${$('.museum-camera').attr('style')} }`);
    let blur = '';
    style.walkDecls('--museum-guided-room-blur', declaration => { blur = declaration.value; });
    assert.ok(Math.abs(Number.parseFloat(blur) * scale - 4) < 0.001);
    transform({ filename: 'room-focus.css', code: Buffer.from(`.room { filter: ${filter.replace('var(--museum-guided-room-blur, 4px)', blur)}; }`), errorRecovery: false });
    for (const target of targets) {
      assert.equal($(`.${target}`).length, 1);
      assert.equal($(`.${target}`).closest('.museum-camera').length, 1);
      assert.equal($(`.${target}`).find('.museum-frame-image, .museum-wall-label, .museum-observation-trigger, .museum-observation-panel').length, 0);
    }
    assert.equal($('.museum-observation-panel').closest('.museum-camera').length, 0);
    assert.equal($('.museum-observation-trigger').length, 1);
    assert.equal($('.museum-observation-iris.is-active').length, 1, 'existing painting focus preserved');
  }
  for (const selector of rule.selectors) {
    assert.equal(renderRoom('IT', false)(selector).length, 0, 'normal room receives no guided filter');
  }
});

test('the focal vignette preserves central colours and gently reduces exterior brightness, chroma and contrast', async () => {
  for (const detail of Object.values(observations.MUSEUM_GUIDED_OBSERVATIONS)) {
    const markup = renderToStaticMarkup(React.createElement(presentation.MuseumObservationIris, { detail, active: true }));
    const $ = load(markup, { xml: true });
    const radii = detail.irisRadii ?? detail.focus;
    assert.equal($('svg').attr('preserveAspectRatio'), 'none');
    assert.equal($('radialGradient').attr('gradientTransform'), `translate(${detail.focus.focusX} ${detail.focus.focusY}) scale(${radii.radiusX} ${radii.radiusY})`);
    const width = 1024, height = Math.round(width * detail.referenceImage.height / detail.referenceImage.width);
    for (const tuning of [irisStyle['--museum-iris-strength'], '0.35', '0.45', 'native']) {
      const strength = tuning === 'native' ? $('.museum-observation-iris-shade').attr('fill-opacity')! : tuning;
      const neutralStrength = tuning === 'native' ? $('.museum-observation-iris-neutral').attr('fill-opacity')! : irisStyle['--museum-iris-neutral-strength'];
      const alpha = declarations('.museum-observation-iris-shade')['fill-opacity'].replace('var(--museum-iris-strength)', strength);
      const neutralAlpha = declarations('.museum-observation-iris-neutral')['fill-opacity'].replace('var(--museum-iris-neutral-strength)', neutralStrength);
      // Resolve the CSS variable for the native SVG rasterizer, which is not a
      // browser. Render only the mask: no source artwork is read or modified.
      transform({ filename: 'iris-strength.css', code: Buffer.from(`.shade { fill-opacity: ${alpha}; } .neutral { fill-opacity: ${neutralAlpha}; }`), errorRecovery: false });
      let svg = markup.replace('<svg ', `<svg width="${width}" height="${height}" `);
      if (tuning !== 'native') svg = svg.replace('</defs>', `</defs><style>.museum-observation-iris-shade {fill-opacity: ${alpha};}.museum-observation-iris-neutral {fill-opacity: ${neutralAlpha};}</style>`);
      const { data, info } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const pixel = (x: number, y: number) => [...data.subarray((Math.round(y) * info.width + Math.round(x)) * 4, (Math.round(y) * info.width + Math.round(x)) * 4 + 4)];
      const { focusX, focusY } = detail.focus;
      const { radiusX, radiusY } = radii;
      assert.equal(pixel(focusX * width, focusY * height)[3], 0, 'original central colours remain untouched');
      assert.equal(pixel((focusX + radiusX * 0.5) * width, focusY * height)[3], 0);
      const outer = pixel(0, 0);
      const retained = (1 - Number(neutralStrength)) * (1 - Number(strength));
      assert.ok(Math.abs(outer[3] / 255 - (1 - retained)) < 0.01, 'effective combined external attenuation');
      assert.equal(outer[0], outer[1]); assert.equal(outer[1], outer[2], 'neutral mixture, no colour cast');
      const background = { r: 200, g: 80, b: 40 };
      const painted = await sharp(Buffer.from(svg)).flatten({ background }).ensureAlpha().raw().toBuffer();
      const paintedPixel = (x: number, y: number) => [...painted.subarray((Math.round(y) * width + Math.round(x)) * 4, (Math.round(y) * width + Math.round(x)) * 4 + 3)];
      assert.deepEqual(paintedPixel(focusX * width, focusY * height), Object.values(background), 'central colour remains original');
      const exterior = paintedPixel(0, 0);
      const lift = 96 * Number(neutralStrength) * (1 - Number(strength));
      // Allow two levels for 8-bit premultiplication and flattening rounding.
      Object.values(background).forEach((value, index) => assert.ok(Math.abs(exterior[index] - (value * retained + lift)) <= 2,
        `${detail.artworkId} ${strength}: ${exterior.join(', ')}; expected channel ${index}: ${value * retained + lift}`));
      const saturation = (exterior[0] - exterior[2]) / exterior[0];
      assert.ok(saturation < 0.8 && saturation > 0.75, 'very slight exterior desaturation');
      assert.ok((exterior[0] - exterior[2]) / 160 < 1 - Number(strength), 'small contrast reduction in addition to shade');
      const feather = [0.65, 0.74, 0.82, 0.90, 1.05, 1.5, 2].map(radius => pixel((focusX + radiusX * radius) * width, focusY * height)[3]);
      assert.ok(feather.every((value, index) => index === 0 || value > feather[index - 1]), 'wide, progressive radial edge');
      // Interpolate pixel centres to avoid testing a different radial distance
      // on each side of the ellipse due to rounding to whole raster pixels.
      const alphaAt = (x: number, y: number) => {
        const left = Math.floor(x - 0.5), top = Math.floor(y - 0.5);
        const dx = x - 0.5 - left, dy = y - 0.5 - top;
        return pixel(left, top)[3] * (1 - dx) * (1 - dy) + pixel(left + 1, top)[3] * dx * (1 - dy)
          + pixel(left, top + 1)[3] * (1 - dx) * dy + pixel(left + 1, top + 1)[3] * dx * dy;
      };
      const contour = Array.from({ length: 12 }, (_, index) => {
        const angle = index * Math.PI / 6;
        return alphaAt((focusX + radiusX * 0.81 * Math.cos(angle)) * width, (focusY + radiusY * 0.81 * Math.sin(angle)) * height);
      });
      assert.ok(Math.max(...contour) - Math.min(...contour) <= 2, `uniform elliptical contour ${detail.artworkId} ${strength}: ${contour.join(', ')}`);
    }
  }
});

test('the visual ellipse is slightly horizontal for Chase and leaves the camera focus bounds unchanged', () => {
  const chase = observations.MUSEUM_GUIDED_OBSERVATIONS['chase-gathering-autumn-flowers'];
  assert.deepEqual(chase.focus, { focusX: 1540 / 2400, focusY: 990 / 1307, radiusX: 400 / 2400, radiusY: 290 / 1307 });
  const radii = chase.irisRadii!;
  const ratio = radii.radiusX * chase.referenceImage.width / (radii.radiusY * chase.referenceImage.height);
  assert.ok(ratio > 1.1 && ratio < 1.2);
  for (const detail of Object.values(observations.MUSEUM_GUIDED_OBSERVATIONS)) {
    const iris = detail.irisRadii ?? detail.focus;
    assert.ok(iris.radiusX <= detail.focus.radiusX && iris.radiusY <= detail.focus.radiusY);
  }
});

test('multiple iris instances have independent mask references and a native intensity fallback', () => {
  const detail = observations.MUSEUM_GUIDED_OBSERVATIONS['chase-gathering-autumn-flowers'];
  const $ = load(renderToStaticMarkup(React.createElement(React.Fragment, null,
    React.createElement(presentation.MuseumObservationIris, { detail, active: true }),
    React.createElement(presentation.MuseumObservationIris, { detail, active: false }))));
  const ids = $('[id]').map((_, node) => $(node).attr('id')).get();
  assert.equal(new Set(ids).size, ids.length);
  $('svg').each((_, node) => {
    const shade = $(node).find('.museum-observation-iris-shade');
    assert.equal(shade.attr('mask'), `url(#${$(node).find('mask').attr('id')})`);
    assert.ok(Number(shade.attr('fill-opacity')) >= 0.35 && Number(shade.attr('fill-opacity')) <= 0.45);
    const neutral = $(node).find('.museum-observation-iris-neutral');
    assert.equal(neutral.attr('mask'), shade.attr('mask'));
    assert.equal(neutral.attr('fill'), '#606060');
    assert.ok(Number(neutral.attr('fill-opacity')) > 0 && Number(neutral.attr('fill-opacity')) <= 0.05);
  });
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
    assert.equal(iris.parent().hasClass('museum-painting-surface'), true);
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

test('the physical action plate stays in the room DOM while guided or geometrically unavailable, without a hiding rule', () => {
  for (const [active, available] of [[false, true], [true, true], [false, false], [true, false]]) {
    const $ = renderRoom('IT', active, available);
    const trigger = $('.museum-observation-trigger');
    assert.equal(trigger.length, 1);
    assert.equal(trigger.closest('.museum-camera').length, 1);
    assert.equal(trigger.parent().find('> .museum-wall-label').length, 1);
    assert.equal(trigger.attr('aria-disabled'), String(active || !available));
    assert.equal(trigger.attr('tabindex'), !active && available ? '0' : '-1');
    assert.equal(trigger.find('.museum-label-mount').length, 2);
    assert.equal($('.museum-gallery-room').attr('data-museum-mode'), active ? 'guided' : 'room');
  }
  sheet.walkRules(rule => {
    if (rule.parent !== sheet || !rule.selectors.some(selector => selector.includes('museum-observation-trigger')
      && !selector.includes('::') && !selector.includes(' > '))) return;
    rule.walkDecls(declaration => {
      assert.notEqual(`${declaration.prop}:${declaration.value}`, 'visibility:hidden');
      assert.notEqual(`${declaration.prop}:${declaration.value}`, 'display:none');
      if (declaration.prop === 'opacity') assert.equal(Number(declaration.value), 1);
    });
  });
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
    assert.equal($('.museum-observation-translation').text(), language === 'IT' ? '' : translation.t('museumObservationTranslationMissing', language));
  }
  const translatedDetail = {
    ...detail,
    translations: { EN: { title: 'Beside the parasol', note: 'An authored English translation.' } },
    sources: [
      { label: detail.sourceLabel, url: detail.sourceUrl },
      { label: 'Second museum record', url: 'https://museum.example/second-source' },
    ],
  };
  const renderPanel = (language: LanguageCode) => load(renderToStaticMarkup(React.createElement(presentation.MuseumObservationPanel, {
    detail: translatedDetail, language, active: true, panelId: 'translated-observation',
    panelRef: React.createRef<HTMLElement>(), headingRef: React.createRef<HTMLHeadingElement>(), onClose: () => undefined,
  })));
  const translatedPanel = renderPanel('EN');
  assert.equal(translatedPanel('.museum-observation-page h3').text(), 'Beside the parasol');
  assert.equal(translatedPanel('.museum-observation-page h3').attr('lang'), 'en');
  assert.equal(translatedPanel('.museum-observation-note').text(), 'An authored English translation.');
  assert.equal(translatedPanel('.museum-observation-note').attr('lang'), 'en');
  assert.equal(translatedPanel('.museum-observation-translation').length, 0);
  assert.deepEqual(translatedPanel('.museum-observation-source').map((_, link) => link.attribs.href).get(), [detail.sourceUrl, 'https://museum.example/second-source']);
  const untranslatedPanel = renderPanel('FR');
  assert.equal(untranslatedPanel('.museum-observation-page h3').text(), detail.title);
  assert.equal(untranslatedPanel('.museum-observation-page h3').attr('lang'), 'it');
  assert.equal(untranslatedPanel('.museum-observation-translation').text(), translation.t('museumObservationTranslationMissing', 'FR'));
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
  assert.equal(page.overflow, 'hidden');
  assert.equal(declarations('.museum-observation-reading')['overflow-y'], 'auto');
  assert.equal(page.background.toLowerCase(), '#f3ede3');
  assert.ok(Number(panel['z-index']) > Number(declarations('.museum-gallery-room .museum-wall-label')['z-index'] ?? 20));
  assert.equal(declarations('.museum-observation-panel.is-active .museum-observation-page').transform, 'translateX(0)');
  // A transform on the panel itself would corrupt its measurements while hidden.
  assert.equal(declarations('.museum-observation-panel.is-active').transform, undefined);
});

test('scroll fades stay inside the exported-away paper and the chevron occupies the reading gutter', () => {
  const $ = renderRoom('IT', true);
  const page = $('.museum-observation-page');
  assert.equal(page.find('> .museum-observation-scroll-fade').length, 2);
  assert.equal(page.find('> .museum-observation-scroll-hint').length, 1);
  assert.equal(page.find('.museum-observation-content .museum-observation-scroll-hint').length, 0);
  assert.equal(page.find('.museum-observation-note').closest('.museum-observation-reading').length, 1);
  page.find('.museum-observation-scroll-fade, .museum-observation-scroll-hint').each((_, node) => {
    assert.equal($(node).attr('aria-hidden'), 'true');
    assert.equal($(node).closest('[data-export-ignore]').hasClass('museum-observation-panel'), true);
  });
  assert.equal(declarations('.museum-observation-page[data-scroll-position=\'start\'] .museum-observation-scroll-fade.is-bottom').opacity, '1');
  assert.equal(declarations('.museum-observation-page[data-scroll-position=\'middle\'] .museum-observation-scroll-fade').opacity, '1');
  assert.equal(declarations('.museum-observation-page[data-scroll-position=\'end\'] .museum-observation-scroll-fade.is-top').opacity, '1');
  const hint = declarations('.museum-observation-scroll-hint');
  assert.equal(hint['pointer-events'], 'none');
  assert.ok(Number.parseFloat(hint.right) + Number(page.find('.museum-observation-scroll-hint').attr('width')) < 27, 'indicator is outside the text column');
});
