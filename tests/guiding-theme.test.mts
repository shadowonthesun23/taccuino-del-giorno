import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { createElement } from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { normalizeGuidingTheme, MAX_GUIDING_THEME_LENGTH } from '../lib/guiding-theme.ts';
import { sanitizeManualDayContent, buildManualDayUpdate } from '../lib/manual-day.ts';
import { sanitizeEditorialContentOverrides, applyEditorialContentOverrides } from '../lib/editorial-content.ts';
import { extractTranslatableText, rebuildTranslatedData } from '../lib/daily-translation.ts';
import { isValidGeneratedSaintPayload } from '../lib/editorial-saint-guards.ts';
import type { DatiTaccuino } from '../lib/types';

const themes = ["Le radici e l'universale", "L'arte di inventare il vero"];
const day = (theme?: string | null): DatiTaccuino => ({
  data: '2026-10-09', data_odierna: '9 ottobre', ...sanitizeManualDayContent({
    autore_giorno: 'Léopold Sédar Senghor', tema_guida: theme,
    breve_descrizione: 'Figura', citazione: { testo: 'Citazione', autore: 'Autore', fonte: 'Fonte' },
    parola_giorno: { parola: 'Parola', definizione: 'Definizione', etimologia: 'Etimologia', esempio: 'Esempio', nota: 'Nota parola' },
    santi: [{ nome: 'Santo', ruolo: 'Ruolo', anni: 'Anni', biografia: 'Biografia' }],
    bibbia: { testo: 'Bibbia', fonte: 'Riferimento', nota: 'Nota Bibbia' },
    poesia: { testo: 'Poesia', autore: 'Poeta', fonte: 'Titolo', nota: 'Nota poesia' },
    musica: { brano: 'Brano', autore: 'Musicista', genere: 'Genere', motivo: 'Motivo', chiave_ricerca: 'Ricerca' },
    avvenimenti: ['Evento uno', 'Evento due'],
  }),
});

test('normalizes spaces and balanced quotes without losing apostrophes or inventing a title', () => {
  assert.equal(normalizeGuidingTheme(' «“Le radici\n e   l’universale”» '), 'Le radici e l’universale');
  for (const theme of themes) assert.equal(normalizeGuidingTheme(theme), theme);
  for (const unusable of [null, undefined, '', '   ', 42, {}, '“”', '...', 'null', 'undefined', 'x'.repeat(MAX_GUIDING_THEME_LENGTH + 1)]) {
    assert.equal(normalizeGuidingTheme(unusable), null);
  }
  assert.equal(normalizeGuidingTheme('Una formulazione più lunga delle sette parole suggerite resta valida'),
    'Una formulazione più lunga delle sette parole suggerite resta valida');
});

test('manual update preserves theme after serialization and leaves protected media outside the payload', () => {
  for (const [index, theme] of themes.entries()) {
    const date = index ? '2026-10-10' : '2026-10-09';
    const update = buildManualDayUpdate(date, { ...day(theme), foto_autore_url: 'keep', music_tracks: ['keep'],
      author_works_collection: 'keep', editorial_media: 'keep', editorial_share_styles: 'keep' });
    assert.equal(sanitizeManualDayContent(JSON.parse(JSON.stringify(update))).tema_guida, theme);
    for (const key of ['foto_autore_url', 'music_tracks', 'author_works_collection', 'editorial_media', 'editorial_share_styles']) {
      assert.equal(Object.hasOwn(update, key), false);
    }
  }
  assert.equal(buildManualDayUpdate('2026-10-09', day()).tema_guida, null);
});

test('automatic overrides persist a title or explicit empty, and reset recovers the generated title', () => {
  const original = day(themes[0]);
  const overrides = sanitizeEditorialContentOverrides({ tema_guida: ` “${themes[1]}” ` });
  assert.deepEqual(overrides, { tema_guida: themes[1] });
  const effective = applyEditorialContentOverrides(original, JSON.parse(JSON.stringify(overrides)));
  assert.equal(effective.tema_guida, themes[1]);
  assert.deepEqual({ ...effective, tema_guida: original.tema_guida }, original);
  const hidden = sanitizeEditorialContentOverrides({ tema_guida: '  ' });
  assert.deepEqual(hidden, { tema_guida: '' });
  assert.equal(applyEditorialContentOverrides(original, hidden).tema_guida, null);
  assert.equal(applyEditorialContentOverrides(original, {}).tema_guida, themes[0]);
  assert.equal(original.tema_guida, themes[0]);
});

test('translation keeps every pre-existing position and never includes the theme as an event', () => {
  for (const saintCount of [0, 1, 4]) for (const eventCount of [0, 2, 12]) {
    const original = day(themes[0]);
    original.santi = Array.from({ length: saintCount }, (_, i) => ({ nome: `Nome ${i}`, ruolo: `Ruolo ${i}`, anni: `Anni ${i}`, biografia: `Bio ${i}` }));
    original.avvenimenti = Array.from({ length: eventCount }, (_, i) => `Evento ${i}`);
    const legacy = extractTranslatableText({ ...original, tema_guida: null });
    const texts = extractTranslatableText(original);
    assert.deepEqual(texts.slice(0, -1), legacy);
    assert.equal(texts.at(-1), themes[0]);
    const translations = texts.map(text => `EN:${text}`);
    const rebuilt = rebuildTranslatedData(original, translations);
    assert.deepEqual(extractTranslatableText(rebuilt), translations);
    assert.deepEqual(rebuilt.avvenimenti, original.avvenimenti.map(event => `EN:${event}`));
    assert.equal(rebuilt.bibbia.fonte, original.bibbia.fonte);
    assert.equal(rebuilt.musica.chiave_ricerca, original.musica.chiave_ricerca);
    assert.equal(original.tema_guida, themes[0]);
    assert.equal(rebuildTranslatedData(original, translations.slice(0, -1)).tema_guida, themes[0]);
    assert.equal(rebuildTranslatedData(original, [...translations.slice(0, -1), '']).tema_guida, themes[0]);
    assert.equal(rebuildTranslatedData({ ...original, tema_guida: null }, translations.slice(0, -1)).tema_guida, null);
  }
});

// Execute the route's actual parser and persistence statements, with no Gemini or database calls.
const routeSource = readFileSync(new URL('../app/api/generate/route.ts', import.meta.url), 'utf8');
const routeAst = ts.createSourceFile('route.ts', routeSource, ts.ScriptTarget.Latest, true);
const parserNames = new Set(['InvalidGeneratedJsonError', 'getSafeErrorMessage', 'stripJsonCodeFences',
  'extractFirstJsonObject', 'parseGeneratedJson', 'hasExactlyKeys', 'parseGeneratedEditorialContent', 'isRecord']);
const parserSource = routeAst.statements.filter(node => (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node))
  && node.name && parserNames.has(node.name.text)).map(node => node.getText(routeAst)).join('\n');
const parseGenerated = runInNewContext(ts.transpileModule(`${parserSource}\nparseGeneratedEditorialContent;`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText, { normalizeGuidingTheme, isValidGeneratedSaintPayload }) as (text: string, available: boolean) => Record<string, unknown>;
const validGenerated = () => ({
  selected_quote_id: 'Q01', quote_original_language: 'it', quote_translation_it: '', tema_guida: themes[0],
  avvenimenti: ['Evento'], parola_giorno: { parola: 'Radice', definizione: '', etimologia: '', esempio: '', nota: '' },
  santi: [], bibbia: { testo: '', fonte: 'Proverbi 2,1-3', nota: '' },
  poesia: { testo: '', autore: 'Poeta', fonte: 'Titolo', nota: '' },
  musica: { brano: 'Brano', autore: 'Autore', genere: 'Genere', motivo: '', chiave_ricerca: '' },
  keyword_arte_en: 'roots', annotations: [],
});

test('generation accepts absent, empty, malformed and long-word-count themes without weakening other fields', () => {
  const missing: Partial<ReturnType<typeof validGenerated>> = validGenerated();
  delete missing.tema_guida;
  assert.equal(parseGenerated(JSON.stringify(missing), false).tema_guida, null);
  for (const theme of [null, '', {}, 12, 'x'.repeat(241), themes[1], 'Un filo editoriale che supera sette parole ma rimane preciso']) {
    assert.equal(parseGenerated(JSON.stringify({ ...validGenerated(), tema_guida: theme }), false).tema_guida, normalizeGuidingTheme(theme));
  }
  for (const bad of [{ selected_quote_id: 'invented' }, { quote_original_language: 42 }, { quote_translation_it: null },
    { parola_giorno: {} }, { bibbia: { testo: 'Inventato', fonte: '', nota: '' } }, { santi: [{ nome: 'Inventato' }] },
    { unrelated: 'extra field' }]) {
    assert.throws(() => parseGenerated(JSON.stringify({ ...validGenerated(), tema_guida: null, ...bad }), false));
  }
});

test('generation upsert retains the normalized title and null for a missing title', async () => {
  const payloadStart = routeSource.indexOf('    const { annotations: proposedAnnotations');
  const payloadEnd = routeSource.indexOf('    const finalGenerationMode', payloadStart);
  const saveStart = routeSource.indexOf("    const { error } = await supabase.from('contenuti_giornalieri').upsert(", payloadEnd);
  const saveEnd = routeSource.indexOf('\n\n    if (error)', saveStart);
  assert.ok(payloadStart > 0 && saveStart > payloadEnd && saveEnd > saveStart);
  const code = ts.transpileModule(`(async () => { ${routeSource.slice(payloadStart, payloadEnd)}\n${routeSource.slice(saveStart, saveEnd)} })();`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  for (const theme of [...themes, undefined, null]) {
    let writes = 0;
    await runInNewContext(code, {
      finalizedData: { ...day(theme), annotations: [] }, dataIso: '2026-10-09', dataDiOggiStr: '9 ottobre', existingAnnotations: null,
      normalizeGuidingTheme, validateAutomaticProposals: () => [], replaceAnnotationSet: () => ({ auto: [], manual: [] }),
      supabase: { from: (table: string) => ({ upsert: async (payload: DatiTaccuino, options: unknown) => {
        writes++;
        assert.equal(table, 'contenuti_giornalieri');
        assert.equal(payload.tema_guida, theme ?? null);
        assert.equal(payload.data, '2026-10-09');
        assert.equal(payload.citazione.testo, 'Citazione');
        assert.equal(JSON.stringify(options), JSON.stringify({ onConflict: 'data' }));
        return { error: null };
      } }) },
    });
    assert.equal(writes, 1);
  }
});

test('live Tavola renders the theme below the name; missing themes and social presentation add no markup', () => {
  const source = readFileSync(new URL('../app/components/DailyCorrespondences.tsx', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('card.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let expression: ts.Expression | undefined;
  function visit(node: ts.Node) {
    if (ts.isJsxExpression(node) && node.expression && ts.isConditionalExpression(node.expression)
      && node.expression.condition.getText(ast) === '!isSocialPresentation'
      && node.expression.whenTrue.getText(ast).includes('daily-correspondences-author-intro')) expression = node.expression;
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.ok(expression);
  const code = ts.transpileModule(`(function renderIntro(data, isSocialPresentation) {
    const guidingTheme = normalizeGuidingTheme(data.tema_guida);
    return (${expression.getText(ast)});
  });`, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const renderIntro = runInNewContext(code, {
    exports: {}, require: (name: string) => { assert.equal(name, 'react/jsx-runtime'); return jsxRuntime; },
    normalizeGuidingTheme, janeAust: { className: 'wordmark' }, garamond: { className: 'fell' },
    t: () => 'Figura del giorno', lingua: 'IT', authorIntroHighlighted: false, markAuthorIntroComplete: () => {},
    TypewriterText: ({ text }: { text: string }) => createElement('span', null, text),
  }) as (data: DatiTaccuino, social: boolean) => ReturnType<typeof createElement>;
  const html = renderToStaticMarkup(renderIntro(day(`“${themes[0]}”`), false));
  assert.ok(html.indexOf('daily-correspondences-guiding-theme') > html.indexOf('</h2>'));
  assert.match(html, /“Le radici e l&#x27;universale”/u);
  for (const theme of [undefined, null, '']) {
    assert.doesNotMatch(renderToStaticMarkup(renderIntro(day(theme), false)), /guiding-theme|“|”/u);
  }
  assert.equal(renderToStaticMarkup(renderIntro(day(themes[0]), true)), '');
  assert.equal(renderToStaticMarkup(renderIntro(day(), true)), '');
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  const themeRule = css.match(/\.daily-correspondences-sheet:not\(\.daily-correspondences-export\) \.daily-correspondences-guiding-theme \{([^}]+)\}/u)?.[1] ?? '';
  assert.match(themeRule, /font-style: italic/);
  assert.match(themeRule, /font-weight: 400/);
  assert.match(themeRule, /overflow-wrap: anywhere/);
  assert.doesNotMatch(themeRule, /nowrap|ellipsis|overflow: hidden|(?:^|;)\s*height:/);
  assert.match(css, /\.daily-correspondences-sheet.is-dark:not\(\.daily-correspondences-export\) \.daily-correspondences-guiding-theme/);
});
