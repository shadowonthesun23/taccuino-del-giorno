import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import * as React from 'react';
import ts from 'typescript';
import postcss from 'postcss';
import { getEditorialPoemMedia, getRenderableImageUrl } from '../lib/editorial-media.ts';
import type { ReadingMedia } from '../lib/types.ts';

// Execute the actual Home JSX/URL expressions without booting the unrelated
// notebook, APIs or a browser. The error handler and DOM hierarchy stay real.
const source = readFileSync(new URL('../app/components/NotebookHome.tsx', import.meta.url), 'utf8');
const ast = ts.createSourceFile('NotebookHome.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const expressions = new Map<string, string>();
let jsx = '';
function visit(node: ts.Node) {
  if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer
    && ['poemImageUrl', 'hasPoemImage'].includes(node.name.text)) expressions.set(node.name.text, node.initializer.getText(ast));
  if (ts.isJsxElement(node) && node.openingElement.getText(ast).includes('reading-card-layout ${hasPoemImage')) jsx = node.getText(ast);
  ts.forEachChild(node, visit);
}
visit(ast);
assert.ok(jsx && expressions.size === 2);
const body = ts.transpileModule(`
  const { readingMedia, dataExLibris, failedPoemImage, data, isDark, lingua, themeClasses, caveat,
    lazyImageProps, dailyAnnotations, annotated, setFailedPoemImage, setReadingMedia,
    getInitials, formatExLibrisDate, getReadingMediaCreditLabel, t, DecorativeInitialText } = input;
  ${[...expressions].map(([name, value]) => `const ${name} = ${value};`).join('\n')}
  return ${jsx};`, { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ESNext } }).outputText;
const render = new Function('React', 'getRenderableImageUrl', 'input', body).bind(null, React, getRenderableImageUrl) as
  (input: ReturnType<typeof context>) => React.ReactElement<Record<string, unknown>>;
type Node = React.ReactElement<Record<string, unknown>>;
const nodes = (tree: unknown): Node[] => Array.isArray(tree) ? tree.flatMap(nodes)
  : React.isValidElement<Record<string, unknown>>(tree) ? [tree, ...nodes(tree.props.children)] : [];

const automatic: ReadingMedia = { imageUrl: 'https://upload.wikimedia.org/poet.jpg', source: 'wikimedia',
  title: '', author: '', sourceUrl: '', license: '', licenseUrl: '' };
function context(media: ReadingMedia | null, note = 'Una nota editoriale.', isDark = false) {
  const input = {
    readingMedia: { poesia: media, bibbia: null }, dataExLibris: '2026-10-08',
    failedPoemImage: null as { date: string; url: string } | null,
    data: { poesia: { testo: 'Un verso intero\ne un altro verso.', autore: 'Rainer Maria Rilke', fonte: 'Opera', nota: note } },
    isDark, lingua: 'IT', themeClasses: { textMuted: 'muted' }, caveat: { className: 'caption' },
    lazyImageProps: { loading: 'lazy' }, dailyAnnotations: [], DecorativeInitialText: 'verses',
    annotated: (_target: string, text: string) => React.createElement('span', null, text),
    setFailedPoemImage: (failure: { date: string; url: string }) => { input.failedPoemImage = failure; },
    setReadingMedia: () => { assert.fail('A Home load error must not discard the editorial media.'); },
    getInitials: () => 'RMR', formatExLibrisDate: (date: string) => date,
    getReadingMediaCreditLabel: () => 'Archivio personale', t: () => 'Poesia',
  };
  return input;
}

test('Home renders uploaded JPG/PNG/WebP directly, proxies remote photos and restores automatic media after removal', () => {
  for (const format of ['jpeg', 'png', 'webp']) {
    const url = `data:image/${format};base64,AAAA`;
    const overrides = { poesia: url, poesia_artwork_source: 'Archivio personale' };
    const media = getEditorialPoemMedia(overrides, automatic)!;
    assert.equal(media.imageUrl, url);
    const tree = render(context(media));
    assert.equal(nodes(tree).find(node => node.type === 'img')!.props.src, url);
    assert.equal(nodes(tree).find(node => node.type === 'verses')!.props.text, 'Un verso intero\ne un altro verso.');
    assert.equal(getEditorialPoemMedia({ ...overrides, poesia: '' }, automatic), automatic);
  }
  const remote = render(context(automatic));
  assert.equal(nodes(remote).find(node => node.type === 'img')!.props.src,
    `/api/image-proxy?url=${encodeURIComponent(automatic.imageUrl)}`);
  for (const imageUrl of ['/images/poet.jpg', 'blob:poet', '/api/image-proxy?url=existing']) {
    assert.equal(nodes(render(context({ ...automatic, imageUrl }))).find(node => node.type === 'img')!.props.src, imageUrl);
  }
});

test('A failed photo removes only its Home frame, preserves the editorial selection and ignores stale date/source errors', () => {
  const media = getEditorialPoemMedia({ poesia: 'data:image/jpeg;base64,AAAA' }, automatic)!;
  const input = context(media);
  const selected = input.readingMedia;
  const image = nodes(render(input)).find(node => node.type === 'img')!;
  (image.props.onError as () => void)();
  const fallback = render(input);
  assert.equal(input.readingMedia, selected);
  assert.equal(input.readingMedia.poesia, media);
  assert.equal(nodes(fallback).some(node => node.type === 'img'), false);
  assert.doesNotMatch(String(fallback.props.className), /has-image/u);
  assert.equal(nodes(fallback).find(node => node.type === 'verses')!.props.text, input.data.poesia.testo);
  input.dataExLibris = '2026-10-09';
  assert.ok(nodes(render(input)).some(node => node.type === 'img'));
  input.dataExLibris = '2026-10-08';
  input.readingMedia.poesia = automatic;
  assert.ok(nodes(render(input)).some(node => node.type === 'img'));
  // A late onError from the previous image cannot suppress the new selection.
  (image.props.onError as () => void)();
  assert.ok(nodes(render(input)).some(node => node.type === 'img'));
});

test('Short/long Home poem notes are full-width siblings of portrait/copy, on desktop/mobile and with no available image', () => {
  for (const note of ['Breve nota.', 'Una spiegazione editoriale completa. '.repeat(80)]) {
    for (const isDark of [false, true]) for (const status of ['photo', 'absent', 'failed']) {
      const input = context(status === 'absent' ? null : automatic, note, isDark);
      let tree = render(input);
      if (status === 'failed') {
        (nodes(tree).find(node => node.type === 'img')!.props.onError as () => void)();
        tree = render(input);
      }
      const direct = React.Children.toArray(tree.props.children as React.ReactNode).filter(React.isValidElement) as Node[];
      const explanation = direct.find(node => String(node.props.className).startsWith('reading-note'))!;
      assert.ok(explanation);
      assert.ok(nodes(explanation).some(node => node.props.children === note));
      const copy = direct.find(node => node.props.className === 'reading-card-copy')!;
      assert.equal(nodes(copy).includes(explanation), false);
    }
  }
  const css = postcss.parse(readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8'));
  const prefix = '.card-section-poesia.editorial-card:not(.social-export-card)';
  const rules: postcss.Rule[] = [];
  css.walkRules(rule => { if (rule.selector.startsWith(prefix)) rules.push(rule); });
  const declarations = (selector: string) => Object.fromEntries(rules.filter(rule => rule.selector === selector)
    .flatMap(rule => rule.nodes.filter((node): node is postcss.Declaration => node.type === 'decl').map(node => [node.prop, node.value])));
  const note = declarations(`${prefix} .reading-card-layout > :is(.reading-note, .reading-card-credit)`);
  assert.equal(note['grid-column'], '1 / -1');
  assert.equal(note['box-sizing'], 'border-box');
  assert.equal(note['max-width'], '100%');
  assert.equal(note['min-width'], '0');
  assert.equal(note['overflow-wrap'], 'anywhere');
  assert.equal(note.overflow, undefined);
  assert.equal(declarations(`${prefix} .reading-card-layout`)['grid-template-columns'], 'minmax(0, 1fr)');
  for (const query of ['(min-width: 768px)', '(max-width: 767px)']) {
    assert.ok(rules.some(rule => rule.selector === `${prefix} .reading-card-layout.has-image`
      && rule.parent?.type === 'atrule' && (rule.parent as postcss.AtRule).params === query
      && rule.nodes.some(node => node.type === 'decl' && ['column-gap', 'display'].includes((node as postcss.Declaration).prop))));
  }
  for (const rule of rules.filter(rule => rule.selector.includes('.reading-note'))) {
    assert.equal(rule.nodes.some(node => node.type === 'decl' && (node as postcss.Declaration).prop === 'width'
      && (node as postcss.Declaration).value.includes('calc(100% +')), false);
  }
});
