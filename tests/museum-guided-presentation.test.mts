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
import * as frames from '../lib/museum-frames.ts';
import * as translation from '../lib/translation.ts';
import * as publicUrls from '../lib/public-urls.ts';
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
  '@/lib/museum-guided-camera': { MUSEUM_OBSERVATION_DURATION_MS: 1000 },
  '@/lib/museum-guided-observation': observations,
  '@/lib/museum-curatorial-archive': curatorialArchive,
  '@/lib/museum-curatorial-translation': { localizeMuseumCuratorialObservation: async (detail: unknown) => detail },
  '@/lib/museum-curatorial-prefetch': {
    createMuseumCuratorialRequestCache: () => ({ get: () => undefined, acquire: () => ({ promise: Promise.resolve({}), release: () => undefined }) }),
    getMuseumCuratorialObservationCacheKey: (artworkId: string, imageUrl: string) => `${artworkId}\u0000${imageUrl}`,
    resolveMuseumCuratorialObservationPayload: () => ({}),
  },
  '@/lib/museum-rooms': rooms,
  '@/lib/museum-frames': frames,
  '@/lib/seasonal-artwork': seasonal,
  '@/lib/public-urls': { ...publicUrls, getCanonicalSiteLabel: () => 'Day Atlas' },
  '@/components/scene/SceneRenderer': { default: () => null },
  '@/app/components/AudioProvider': { useAudio: () => ({ setAmbience: () => undefined }) },
  './MuseumMobileGuidedObservation': { MuseumMobileGuidedObservation: () => null },
  'lucide-react': { FileDown: () => null, Share2: () => null },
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
dependencies['./useMuseumObservationIris'] = execute(compile('../components/ui/useMuseumObservationIris.ts'));
dependencies['./useMuseumArtworkTooltip'] = execute(compile('../components/ui/useMuseumArtworkTooltip.ts'));
const presentation = execute(compile('../components/ui/MuseumGuidedObservation.tsx')) as typeof Presentation;
const roomCode = compile('../components/ui/ParallaxBackground.tsx');
const roomSource = readFileSync(new URL('../components/ui/ParallaxBackground.tsx', import.meta.url), 'utf8');

test('journey controls are absent for one detail and expose bounded localized navigation with updated content', () => {
  const primary = observations.MUSEUM_GUIDED_OBSERVATIONS['chase-gathering-autumn-flowers'];
  const detail = { ...primary, id: 'secondary', title: 'Secondo punto', note: 'Testo della seconda tappa.', sources: [{ label: 'Fonte seconda', url: 'https://museum.example/second' }] };
  for (const language of ['IT', 'EN', 'FR', 'DE', 'ES', 'PT'] as const) {
    for (const index of [0, 1, 2]) {
      const $ = load(renderToStaticMarkup(React.createElement(presentation.MuseumObservationPanel, {
        detail, language, active: true, panelId: 'journey', panelRef: React.createRef<HTMLElement>(), headingRef: React.createRef<HTMLHeadingElement>(),
        onClose: () => undefined, index, count: 3, onPrevious: () => undefined, onNext: () => undefined,
      })));
      assert.equal($('.museum-observation-navigation button').first().is('[disabled]'), index === 0);
      assert.equal($('.museum-observation-navigation button').last().is('[disabled]'), index === 2);
      assert.equal($('.museum-observation-navigation button').first().attr('aria-label'), translation.t('museumObservationPrevious', language));
      assert.equal($('.museum-observation-navigation button').last().attr('aria-label'), translation.t('museumObservationNext', language));
      assert.equal($('.museum-observation-panel > .museum-observation-navigation').length, 1);
      assert.equal($('.museum-observation-page .museum-observation-navigation').length, 0);
      assert.equal($('.museum-observation-reading .museum-observation-navigation').length, 0);
      assert.equal($('.museum-observation-navigation').next().hasClass('museum-observation-page'), true);
      assert.equal($('.museum-observation-navigation > span').text(), translation.t('museumObservationStep', language).replace('{current}', String(index + 1)).replace('{total}', '3'));
      assert.equal($('.museum-observation-note').text(), detail.note);
      assert.equal($('.museum-observation-source').attr('href'), detail.sources[0].url);
      assert.equal($('.museum-observation-page h3').text(), detail.title);
      assert.equal($('.museum-observation-return').length, 1);
      assert.equal($('.museum-observation-content > .museum-observation-return').length, 1);
    }
  }
  const temporarilyLocked = load(renderToStaticMarkup(React.createElement(presentation.MuseumObservationPanel, {
    detail, language: 'IT', active: true, panelId: 'journey-locked', panelRef: React.createRef<HTMLElement>(), headingRef: React.createRef<HTMLHeadingElement>(),
    onClose: () => undefined, index: 1, count: 3, navigationDisabled: true, onPrevious: () => undefined, onNext: () => undefined,
  })));
  const lockedButtons = temporarilyLocked('.museum-observation-navigation button');
  assert.equal(lockedButtons.length, 2);
  lockedButtons.each((_index, element) => {
    assert.equal(temporarilyLocked(element).attr('aria-disabled'), 'true');
    assert.equal(temporarilyLocked(element).attr('disabled'), undefined, 'keep focus while a page transition temporarily locks navigation');
  });
  const $ = load(renderToStaticMarkup(React.createElement(presentation.MuseumObservationPanel, {
    detail: primary, language: 'IT', active: true, panelId: 'single', panelRef: React.createRef<HTMLElement>(), headingRef: React.createRef<HTMLHeadingElement>(), onClose: () => undefined,
  })));
  assert.equal($('.museum-observation-navigation').length, 0);
  const capsule = declarations('.museum-observation-navigation');
  assert.equal(capsule.width, 'fit-content');
  assert.equal(capsule['max-width'], 'calc(100% - 36px)');
  assert.equal(capsule.height, '44px', 'retain the measured navigation footprint');
  assert.equal(capsule.margin, '0 auto 10px', 'centre within either rail and retain the reserved vertical gap');
  const button = declarations('.museum-observation-navigation button');
  assert.ok(Number.parseFloat(button['min-width']) >= 40 && Number.parseFloat(button['min-height']) >= 40);
  assert.ok(declarations('.museum-observation-navigation button:focus-visible').outline);
});
function renderRoom(language: LanguageCode, active: boolean, available = true, pose = camera.RESTING_MUSEUM_CAMERA, manual = false, museumPreview = true, preset?: rooms.MuseumRoomPreset) {
  const api = execute(roomCode, {
    ...(preset ? { '@/lib/museum-rooms': { ...rooms, getMuseumRoomPreset: () => preset } } : {}),
    react: { ...React, useState: (initial: unknown) => React.useState(initial === camera.RESTING_MUSEUM_CAMERA ? pose : initial === 'room' ? (active ? 'guided' : manual ? 'manual' : 'room') : initial) },
    './MuseumGuidedObservation': presentation,
    './useMuseumGuidedObservation': { useMuseumGuidedObservation: ({ detail }: { detail: observations.MuseumGuidedObservation }) => ({
      detail, index: 0, count: 1, navigate: () => undefined,
      available, active, transitioning: active, presentation: 'desktop', mobileAvailable: false, mobileActive: false, mobileTransitioning: false,
      triggerRef: { current: null }, panelRef: { current: null }, headingRef: { current: null },
      mobileTriggerRef: { current: null }, mobilePanelRef: { current: null }, mobileHeadingRef: { current: null },
      begin: () => undefined, beginMobile: () => undefined, close: () => undefined, reset: () => undefined,
    }) },
  }) as { default: typeof ParallaxBackground };
  return load(renderToStaticMarkup(React.createElement(api.default, {
    season: 'autumn', dataIso: '2026-10-08', language, museumPreview,
  } as React.ComponentProps<typeof ParallaxBackground>, null)));
}

test('every room renders all eight original gold layers while retaining its assigned future variant', () => {
  for (const preset of rooms.MUSEUM_ROOM_PRESETS) {
    const $ = renderRoom('IT', false, true, camera.RESTING_MUSEUM_CAMERA, false, true, preset);
    const room = $('.museum-gallery-room');
    assert.equal(room.attr('data-museum-room'), preset.id);
    assert.equal(room.attr('data-museum-frame-requested'), preset.frameId);
    assert.equal(room.attr('data-museum-frame'), 'gold-neoclassical');
    for (const part of ['top-left', 'top-right', 'bottom-right', 'bottom-left', 'top', 'right', 'bottom', 'left']) {
      assert.ok(room.attr('style')?.includes(`--museum-frame-image-${part}:url("/images/museum-frame-gold/${part}.webp")`));
    }
    assert.ok(!room.attr('style')?.includes('/museum-frame-sage-contemplativa/'));
  }
});

test('public room exposes an accessible share action beside download while Editor preview keeps both actions absent', () => {
  const $ = renderRoom('IT', false, true, camera.RESTING_MUSEUM_CAMERA, false, false);
  assert.equal($('.museum-room-actions .museum-room-download-trigger span').text(), 'Download');
  assert.equal($('.museum-room-actions .museum-room-share span').text(), 'Condividi');
  assert.equal($('.museum-room-share-status').attr('role'), 'status');
  assert.equal($('.museum-room-share-status').attr('aria-live'), 'polite');
  assert.ok(Number.parseFloat(declarations('.museum-room-share')['min-height']) >= 44);
  const preview = renderRoom('IT', false);
  assert.equal(preview('.museum-room-actions').length, 0, 'Editor preview remains free of public room controls');
  assert.match(roomSource, /initialMuseum\s*=\s*false/);
  assert.match(roomSource, /window\.addEventListener\('popstate', syncFromHistory\)/);
  assert.match(roomSource, /window\.history\.pushState\([\s\S]*dayAtlasMuseumEntry:\s*true/);
  assert.match(roomSource, /navigator\.share\(\{ title:/);
  assert.match(roomSource, /navigator\.clipboard\?\.writeText/);
  assert.match(roomSource, /getCanonicalMuseumUrl\(dataIso\)/);
  assert.match(roomSource, /\{hasSeasonalReveal && seasonalArtwork && \(/);
  assert.match(roomSource, /currentIsMuseum && !hasSeasonalReveal/);
});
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
function exactRule(selector: string) {
  let found: postcss.Rule | undefined;
  sheet.walkRules(rule => { if (!found && rule.selector === selector) found = rule; });
  return found;
}
function ruleValue(rule: postcss.Rule | undefined, property: string) {
  let value: string | undefined;
  rule?.walkDecls(property, declaration => { value = declaration.value; });
  return value;
}

test('mobile observation shares curator content while providing a scrollable, touch-sized card', () => {
  const detail = observations.MUSEUM_GUIDED_OBSERVATIONS['chase-gathering-autumn-flowers'];
  const $ = load(renderToStaticMarkup(React.createElement(presentation.MuseumObservationPanel, {
    detail, language: 'IT', active: true, panelId: 'mobile-guide', panelRef: React.createRef<HTMLElement>(), headingRef: React.createRef<HTMLHeadingElement>(),
    onClose: () => undefined, index: 0, count: 2, onPrevious: () => undefined, onNext: () => undefined,
    presentation: 'mobile', cardExpanded: false, onToggleCard: () => undefined,
  })));
  const panel = $('.museum-observation-panel--mobile');
  assert.equal(panel.length, 1);
  assert.equal(panel[0].tagName, 'aside');
  assert.equal(panel.find('h3').text(), detail.title);
  assert.equal(panel.find('.museum-observation-note').text(), detail.note);
  assert.equal(panel.find('.museum-observation-source').attr('href'), detail.sourceUrl);
  assert.equal(panel.find('.museum-observation-navigation > span').text(), '1 di 2');
  assert.equal(panel.find('.museum-observation-return').text().trim(), '← Torna all’opera');
  assert.equal(panel.find('.museum-observation-card-handle').attr('aria-label'), translation.t('museumObservationExpandCard', 'IT'));
  assert.equal(panel.find('.museum-observation-card-handle').attr('aria-expanded'), 'false');

  const card = exactRule('.museum-mobile-observation .museum-observation-panel--mobile');
  const reading = exactRule('.museum-mobile-observation .museum-observation-panel--mobile .museum-observation-reading');
  assert.equal(ruleValue(card, 'background'), 'rgb(66 58 49 / 0.91)');
  assert.equal(ruleValue(card, 'backdrop-filter'), 'blur(14px)');
  assert.equal(ruleValue(reading, 'overflow-y'), 'auto');
  assert.equal(ruleValue(reading, 'touch-action'), 'pan-y');
  assert.equal(ruleValue(reading, 'overscroll-behavior'), 'contain');
  assert.equal(ruleValue(exactRule('.museum-gallery-room.is-mobile-guided-observation'), 'overflow'), 'clip',
    'camera overscan must not turn the room into a focus-scrollable container');
  const mobileCameraSource = readFileSync(new URL('../components/ui/MuseumMobileGuidedObservation.tsx', import.meta.url), 'utf8');
  assert.match(roomSource, /stageRef=\{mobileObservationStageRef\}/u);
  assert.match(mobileCameraSource, /onViewportChange\(\)/u);
  assert.doesNotMatch(mobileCameraSource, /artwork\.style|paintingSurfaceRef|artworkRef/u);
  assert.doesNotMatch(mobileCameraSource, /<Image\b|museum-mobile-observation-artwork/u, 'mobile viewing must not draw an unframed duplicate');
  sheet.walkRules(rule => {
    if (!rule.selector.includes('is-mobile-guided-observation')) return;
    assert.doesNotMatch(rule.selector, /museum-frame-container|museum-frame-inner|museum-frame-image|museum-painting-surface|museum-camera/u,
      'mobile observation must preserve physical exhibit geometry and the shared camera transform');
  });
  assert.match(roomSource, /is-mobile-guided-observation/u);
  assert.match(roomSource, /allowMobile:\s*!museumPreview/u);
  assert.match(roomSource, /!museumPreview\s*&&\s*observationDetail\s*&&\s*canObserveMobileDetail/u);
  assert.match(roomSource, /beginMobileGuidedObservation\(\)/u);
  assert.match(roomSource, /data-export-ignore[\s\S]*?museum-mobile-observation/u);
});

const irisStyle = declarations('.museum-observation-iris');
test('touch guided viewing renders the original iris through approach and return without changing its desktop treatment', () => {
  const mobileQuery = '(max-width: 1099px), (max-height: 599px), (hover: none), (pointer: coarse)';
  const override = exactRule('.museum-gallery-room.is-open:not(.is-export-clone) .museum-observation-iris');
  assert.ok(override);
  assert.equal((override.parent as postcss.AtRule).params, mobileQuery);
  const display = override.nodes.find(node => node.type === 'decl' && node.prop === 'display') as postcss.Declaration;
  assert.equal(display.value, 'block');
  assert.equal(display.important, true, 'the legacy touch rule uses !important');
  assert.doesNotMatch(override.selector, /is-mobile-guided-observation|is-active/u,
    'render the transparent SVG before guided activation so opening can fade in');
  assert.deepEqual(override.nodes.filter(node => node.type === 'decl').map(node => node.prop), ['display'],
    'reuse the desktop intensity, mask, opacity transition and painting geometry');
  assert.equal(irisStyle.transition, 'opacity 1000ms cubic-bezier(0.4, 0, 0.2, 1)');
  assert.equal(irisStyle.opacity, '0', 'closing fades the iris completely');
  assert.equal(irisStyle['--museum-iris-strength'], '0.44');
  assert.equal(irisStyle['--museum-iris-neutral-strength'], '0.04');
  assert.equal(declarations('.museum-camera.is-guided-transition:not(.is-dragging)').transition,
    'transform 1000ms cubic-bezier(0.4, 0, 0.2, 1)', 'iris and approved shared camera use the same timing');
  const reduced = exactRule('.museum-gallery-room *, .museum-gallery-room *::before, .museum-gallery-room *::after');
  assert.equal((reduced?.parent as postcss.AtRule).params, '(prefers-reduced-motion: reduce)');
  assert.equal(ruleValue(reduced, 'transition'), 'none');
});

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

test('the floating page retains stationary measured bounds and mirrored inset while sliding completely offscreen', () => {
  const panel = declarations('.museum-observation-panel');
  const page = declarations('.museum-observation-page');
  assert.equal(panel.right, 'var(--museum-observation-panel-inset)');
  assert.equal(panel['--museum-observation-panel-inset'], '18px');
  assert.equal(declarations(".museum-observation-panel[data-observation-side='left']").left, panel.right);
  assert.equal(panel.width, 'clamp(300px, 25.5vw, 380px)');
  assert.equal(panel.transform, 'translateY(-50%)');
  assert.equal(page.transform, 'translateX(calc(100% + 48px))');
  assert.equal(page['border-radius'], '14px');
  assert.equal(page.overflow, 'hidden');
  assert.equal(declarations('.museum-observation-reading')['overflow-y'], 'auto');
  assert.equal(page.background, 'rgb(66 58 49 / 0.91)');
  assert.equal(page['backdrop-filter'], 'blur(14px)');
  assert.equal(page['-webkit-backdrop-filter'], 'blur(14px)');
  assert.ok(Number(panel['z-index']) > Number(declarations('.museum-gallery-room .museum-wall-label')['z-index'] ?? 20));
  assert.equal(declarations('.museum-observation-panel.is-active .museum-observation-page').transform, 'translateX(0)');
  // A transform on the panel itself would corrupt its measurements while hidden.
  assert.equal(declarations('.museum-observation-panel.is-active').transform, undefined);
});

test('ivory text retains readable contrast on the warm panel and translucent capsule', () => {
  const channels = (hex: string) => [1, 3, 5].map(offset => Number.parseInt(hex.slice(offset, offset + 2), 16));
  const luminance = (rgb: number[]) => rgb.map(value => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }).reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
  const contrast = (text: number[], background: number[]) => {
    const a = luminance(text), b = luminance(background);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };
  const [, pr, pg, pb, pa] = declarations('.museum-observation-page').background.match(/rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/)!;
  const page = [pr, pg, pb].map(value => Number(value) * Number(pa) + 255 * (1 - Number(pa)));
  for (const selector of ['.museum-observation-page', '.museum-observation-page h3', '.museum-observation-page .museum-observation-note',
    '.museum-observation-page .museum-observation-eyebrow', '.museum-observation-page .museum-observation-evidence',
    '.museum-observation-page .museum-observation-translation', '.museum-observation-source', '.museum-observation-return']) {
    const color = declarations(selector).color;
    assert.notEqual(color.toLowerCase(), '#ffffff');
    assert.ok(contrast(channels(color), page) >= 4.5, `${selector} meets normal-text contrast`);
  }
  const capsule = declarations('.museum-observation-navigation');
  const [, r, g, b, alpha] = capsule.background.match(/rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/)!;
  const opacity = Number(alpha);
  assert.ok(opacity > 0 && opacity < 1);
  const brightestBackdrop = [r, g, b].map(value => Number(value) * opacity + 255 * (1 - opacity));
  assert.ok(contrast(channels(capsule.color), brightestBackdrop) >= 4.5, 'capsule remains legible even over a white backdrop without blur support');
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

test('multi-detail transition only fades the page and capsule while their geometry is replaced', () => {
  for (const selector of [
    ".museum-observation-panel[data-observation-transition='out'] .museum-observation-page",
    ".museum-observation-panel[data-observation-transition='out'] .museum-observation-navigation",
  ]) {
    const style = declarations(selector);
    assert.equal(style.opacity, '0');
    assert.equal(style.transition, 'opacity 120ms ease-out');
  }
  for (const selector of [
    ".museum-observation-panel[data-observation-transition='in'] .museum-observation-page",
    ".museum-observation-panel[data-observation-transition='in'] .museum-observation-navigation",
  ]) {
    const style = declarations(selector);
    assert.equal(style.opacity, '1');
    assert.equal(style.transition, 'opacity 165ms ease-out');
  }
});
