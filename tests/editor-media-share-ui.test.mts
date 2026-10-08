import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
import * as media from '../lib/editorial-media.ts';
import { editorialDraftSignature, confirmEditorDateChange } from '../lib/editorial-editor-state.ts';
import { EDITORIAL_MEDIA_FIELDS } from '../lib/editorial-order.ts';
import * as music from '../lib/music-tracks.ts';

const require = createRequire(import.meta.url);
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
type Node = { type?: unknown; props: Record<string, unknown> };
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object' || !('props' in value)) return [];
  const node = value as Node;
  return [node, ...nodes(node.props.children)];
}
const noop = () => {};
const stubs = { QuotePortraitEditor: () => {}, ShareRevealEditor: () => {}, EditorPublicationActions: () => {}, EditorPanelHeader: () => {} };

/** Render real JSX and invoke its handlers without a browser or preview requests. */
function component(path: string, extra: Record<string, unknown> = {}) {
  const slots: unknown[] = [], deps: unknown[][] = [];
  let cursor = 0, effectCursor = 0;
  const effects: (() => void)[] = [];
  const react = {
    Fragment: Symbol.for('react.fragment'),
    useState(initial: unknown) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [slots[index], (value: unknown) => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
    },
    useRef: (value: unknown) => ({ current: value }),
    useEffect(setup: () => void, next: unknown[]) {
      const index = effectCursor++;
      if (!deps[index] || next.some((value, i) => value !== deps[index][i])) effects.push(setup);
      deps[index] = next;
    },
  };
  const exports: Record<string, (props: unknown) => unknown> = {};
  const code = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  runInNewContext(code, { exports, ...extra, document: { getElementById: () => ({ focus: noop }) },
    require: (name: string) => {
      if (name === 'react') return react;
      if (name === 'react/jsx-runtime') return require(name);
      if (name === 'lucide-react') return new Proxy({}, { get: () => noop });
      if (name.endsWith('.module.css')) return { default: {} };
      if (name === '@/lib/editorial-media') return media;
      if (name === '@/lib/editorial-order') return { EDITORIAL_MEDIA_FIELDS };
      if (name === '@/lib/music-tracks') return music;
      return { ...stubs, default: noop };
    },
  });
  return { render: (props: unknown) => { cursor = 0; effectCursor = 0;
    const tree = (exports.default ?? Object.values(exports)[0])(props);
    effects.splice(0).forEach(effect => effect()); return nodes(tree);
  } };
}

test('Condivisioni shows Citazione first, switches all three real panels and retains visited panels and draft handlers', () => {
  const ui = component('app/editor/components/EditorSharePanel.tsx');
  let reveals = {}, styles = {}, portrait = {};
  const props = { date: '2026-10-08', shareReveals: reveals, quotePortrait: portrait,
    saintStyleConfig: { classic: true }, poemStyleConfig: { classic: true }, busy: false, unsaved: false,
    onStylesChange: (update: (value: unknown) => unknown) => { styles = update(styles) as object; },
    onRevealsChange: (update: (value: unknown) => unknown) => { reveals = update(reveals) as object; },
    onPortraitChange: (value: object) => { portrait = value; }, onEdited: noop, onSave: noop, onReset: noop,
  };
  let tree = ui.render(props);
  assert.deepEqual(tree.filter(node => node.props.role === 'tab').map(node => node.props.children), ['Citazione', 'Poesia', 'Santo']);
  assert.equal(tree.find(node => node.props.role === 'tabpanel')?.props.id, 'editor-share-quote');
  const select = (id: string) => (tree.find(node => node.props.id === `editor-share-tab-${id}`)!.props.onClick as () => void)();
  const quote = tree.find(node => node.type === stubs.QuotePortraitEditor)!;
  (quote.props.onChange as (value: object) => void)({ darkPreset: 'slide' });
  select('poem'); tree = ui.render({ ...props, quotePortrait: portrait });
  assert.equal(tree.find(node => node.props.id === 'editor-share-quote')?.props.hidden, true);
  assert.equal(tree.find(node => node.props.id === 'editor-share-poem')?.props.hidden, false);
  const poem = tree.find(node => node.type === stubs.ShareRevealEditor)!;
  (poem.props.onChange as (value: object) => void)({ mode: 'manual', variant: 'wide-reveal' });
  select('saint'); tree = ui.render({ ...props, shareReveals: reveals, quotePortrait: portrait });
  assert.equal(tree.filter(node => node.props.role === 'tabpanel').length, 3);
  assert.equal(tree.filter(node => node.props.role === 'tabpanel' && !node.props.hidden).length, 1);
  const saint = tree.find(node => node.props.title === 'Condividi · Santo')!;
  (saint.props.onReset as () => void)();
  select('quote'); tree = ui.render({ ...props, shareReveals: reveals, quotePortrait: portrait });
  assert.equal(tree.find(node => node.type === stubs.QuotePortraitEditor)?.props.value, portrait);
  assert.deepEqual(JSON.parse(JSON.stringify(reveals)), { poem: { mode: 'manual', variant: 'wide-reveal' } });
});

test('Media groups keep images, credit and their framing together and closing a group preserves the draft', () => {
  const ui = component('app/editor/components/EditorMediaPanel.tsx');
  let overrides = { autore_source: 'https://example.org/source.jpg', poesia: 'https://example.org/poet.jpg' };
  const props = { date: '2026-10-08', author: '', previewData: { foto_autore_url: 'https://example.org/figure.jpg' },
    previewLoading: false, mediaOverrides: overrides, mediaCrops: {}, saintImageSource: 'https://example.org/saint.jpg', poetImageSource: overrides.poesia,
    busy: false, artworkLoading: false, unsaved: false, message: null,
    updateMediaOverride: (id: string, value: string) => { overrides = { ...overrides, [id === 'autore' ? 'autore_source' : id]: value }; },
    updateSaintArtworkAttribution: noop, updateMediaCrop: noop, updateArchivePosition: noop, resetMediaCrop: noop,
    handleMediaFileChange: noop, handleActivateAuthorArtwork: noop, handleRestoreOriginalAuthor: noop, onSave: noop, onReset: noop,
  };
  let tree = ui.render(props);
  assert.equal(tree.filter(node => 'aria-expanded' in node.props).length, 3);
  assert.equal(tree.find(node => node.props.id === 'editor-media-figure')?.props.hidden, false);
  const field = tree.find(node => node.props.value === overrides.autore_source)!;
  (field.props.onChange as (event: unknown) => void)({ target: { value: 'https://example.org/changed.jpg' } });
  const toggle = (id: string) => (tree.find(node => node.props['aria-controls'] === `editor-media-${id}`)!.props.onClick as () => void)();
  toggle('reading'); tree = ui.render({ ...props, mediaOverrides: overrides });
  assert.equal(tree.find(node => node.props.id === 'editor-media-figure')?.props.hidden, true);
  assert.equal(tree.find(node => node.props.id === 'editor-media-reading')?.props.hidden, false);
  toggle('figure'); tree = ui.render({ ...props, mediaOverrides: overrides });
  assert.ok(tree.find(node => node.props.value === 'https://example.org/changed.jpg'));
  assert.equal(tree.some(node => node.type === stubs.ShareRevealEditor || node.type === stubs.QuotePortraitEditor), false);
  const source = read('app/editor/components/EditorMediaPanel.tsx');
  for (const crop of ['autore_archivio', 'tavola_autore', 'tavola_santi', 'tavola_poesia']) assert.ok(source.includes(crop));
});

test('draft signatures compare current values with saved values independently of success messages and object key order', () => {
  const saved = { overrides: { opera: 'https://example.org/a.jpg' }, crops: {}, quotePortrait: { darkPreset: 'slide' as const } };
  const draft = { ...saved, overrides: { opera: 'https://example.org/b.jpg' } };
  assert.notEqual(editorialDraftSignature(draft, 'media'), editorialDraftSignature(saved, 'media'));
  assert.equal(editorialDraftSignature(draft, 'share'), editorialDraftSignature(saved, 'share'));
  assert.equal(editorialDraftSignature({ crops: {}, overrides: saved.overrides, quotePortrait: saved.quotePortrait }, 'share'), editorialDraftSignature(saved, 'share'));
  assert.equal(editorialDraftSignature({ ...saved, quotePortrait: {} }, 'media'), editorialDraftSignature(saved, 'media'));
});

test('date changes prompt only with unpublished work and cancellation prevents the date transition', () => {
  const questions: string[] = [];
  const reject = (message: string) => { questions.push(message); return false; };
  assert.equal(confirmEditorDateChange('2026-10-08', '2026-10-09', [], false, reject), true);
  assert.equal(questions.length, 0);
  assert.equal(confirmEditorDateChange('2026-10-08', '2026-10-09', ['Media', 'Condivisioni'], false, reject), false);
  assert.match(questions[0], /Media, Condivisioni/);
  assert.match(questions[0], /2026-10-08/);
  assert.equal(confirmEditorDateChange('2026-10-08', '2026-10-09', ['Media'], false, () => true), true);
  assert.equal(confirmEditorDateChange('2026-10-08', '2026-10-09', [], true, reject), false);
});

test('Music Moments initializes per selected day and saves its own endpoint separately from textual content', async () => {
  const requests: unknown[] = [], saved: unknown[] = [], dirtiness: boolean[] = [];
  const ui = component('app/editor/components/MusicMomentsEditor.tsx', { crypto: { randomUUID: () => 'new-track' }, AbortSignal,
    fetch: async (url: string, init: { body: string }) => { requests.push({ url, ...JSON.parse(init.body) }); return Response.json({ tracks: music.serializeMusicTracks(JSON.parse(init.body).tracks) }); },
  });
  const props = { date: '2026-10-08', initialTracks: [music.LEGACY_MUSIC_TRACK], available: true,
    onSaved: (tracks: unknown) => saved.push(tracks), onDirtyChange: (dirty: boolean) => dirtiness.push(dirty), onBusyChange: noop };
  let tree = ui.render(props);
  const title = tree.find(node => node.props.id === `music-${music.LEGACY_MUSIC_TRACK.id}-title`)!;
  (title.props.onChange as (event: unknown) => void)({ target: { value: 'Titolo modificato' } });
  tree = ui.render(props); assert.equal(dirtiness.at(-1), true);
  const button = tree.find(node => node.type === 'button' && nodes(node.props.children).length > 0 && JSON.stringify(node.props.children).includes('Salva momenti musicali'))!;
  (button.props.onClick as () => void)();
  await new Promise<void>(resolve => setImmediate(resolve));
  ui.render(props);
  assert.equal(dirtiness.at(-1), false); assert.equal(saved.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(requests)), [{ url: '/api/music-tracks', data: props.date, tracks: [{ ...music.LEGACY_MUSIC_TRACK, title: 'Titolo modificato' }] }]);
  const nextDay = component('app/editor/components/MusicMomentsEditor.tsx');
  assert.equal(nextDay.render({ ...props, date: '2026-10-09', initialTracks: [] }).some(node => node.props.id === `music-${music.LEGACY_MUSIC_TRACK.id}-title`), false);
});

test('navigation order, retained panel mounting, ready-date music initialization and unload protection are wired into the real page', () => {
  const shell = read('app/editor/components/EditorShell.tsx'), page = read('app/editor/page.tsx'), content = read('app/editor/components/EditorContentPanel.tsx');
  assert.deepEqual([...shell.matchAll(/label: '([^']+)'/g)].map(match => match[1]), ['Giornata', 'Contenuti', 'Media', 'Condivisioni', 'Stagioni', 'Anteprima', 'Sistema']);
  assert.match(shell, /href="\/social" target="_blank"/);
  for (const area of ['media', 'share', 'content']) assert.ok(page.includes(`visitedAreas.includes('${area}')`) && page.includes(`hidden={activeArea !== '${area}'}`));
  assert.match(page, /onDateChange=\{handleDateChange\}/);
  assert.match(page, /if \(!hasUnsavedChanges\) return;[\s\S]*addEventListener\('beforeunload'/);
  assert.match(page, /musicMoments=\{!previewLoading && previewData\?\.data === date\.trim\(\)/);
  assert.match(content, /case 'music':[\s\S]*\{musicMoments\}/);
  assert.match(content, /open \|\| id === 'music'/);
});

test('new responsive panels use bounded columns, hidden sections and existing export previews without touching renderers', () => {
  const css = read('app/editor/editorMediaShare.module.css'), contentCss = read('app/editor/editorContentPanel.module.css');
  assert.match(css, /grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(css, /@media \(max-width: 640px\)/);
  assert.match(css, /white-space: normal/);
  assert.match(contentCss, /\.sectionBody\[hidden\] \{ display: none; \}/);
  const existingPreview = read('app/editor/components/shareRevealEditor.module.css');
  assert.match(existingPreview, /@container \(min-width: 760px\)/);
  assert.match(existingPreview, /grid-template-columns: 400px minmax\(0, 1fr\)/);
  assert.match(read('app/editor/components/QuotePortraitEditor.tsx'), /ShareRevealPreview/);
  assert.match(read('app/editor/components/ShareRevealEditor.tsx'), /ShareRevealPreview/);
});
