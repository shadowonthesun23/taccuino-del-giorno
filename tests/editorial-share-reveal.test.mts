import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createHomeSharePayload } from '../lib/share/home.ts';
import { getEditorialMediaDocument, saveEditorialMediaDocument, saveEditorialMediaOverrides } from '../lib/editorial-media.ts';
import { DEFAULT_SHARE_REVEAL, normalizeShareReveal, resolveShareReveal, type ShareRevealConfig } from '../lib/share/reveal.ts';
import { createSaintSharePayload } from '../lib/share/saint.ts';
import { getAvailableShareCardStyles, getDefaultShareCardStyle, type ShareCardStyleConfig } from '../lib/share/card-style.ts';
import type { QuotePortraitConfig } from '../lib/share/quote-portrait.ts';
import { parseShareImageRequest } from '../lib/share/request.ts';
import { createQuoteSharePayload } from '../lib/share/quote.ts';

const require = createRequire(import.meta.url), ts = require('typescript') as typeof import('typescript');
const { registerHooks } = require('node:module') as { registerHooks: (hooks: Record<string, unknown>) => void };
const root = new URL('..', import.meta.url), moduleUrl = (source: string) => `data:text/javascript,${encodeURIComponent(source)}`;
const rows = new Map<string, Record<string, unknown>>();
const state = { allowed: true, reads: 0, writes: [] as { table: string; document: Record<string, unknown> | null }[],
  portraitFormat: 'post',
  signatureUploadError: false, signatureUploads: [] as unknown[], uploadRef: { current: 0 }, uploadCleanup: () => {},
  day: { data: '2026-10-07', autore_giorno: 'Figura', breve_descrizione: 'Presentazione salvata.',
    foto_autore_url: 'https://example.test/automatic.png', citazione: { autore: 'Figura', testo: 'Citazione salvata.', fonte: 'Opera' },
    poesia: { autore: 'Poeta', fonte: 'Opera', testo: 'Primo verso\nSecondo verso', nota: '' },
    santi: [{ nome: 'Santo', ruolo: 'Ruolo', anni: '', biografia: 'Biografia salvata.' }] } };
const client = { from(table: string) {
  let date = '', action = 'read', document: Record<string, unknown> | null = null, version: string | null = null;
  const execute = () => {
    if (action !== 'read') {
      if (table === 'editorial_media_overrides' && action === 'update' && (rows.get(date)?.updated_at ?? null) !== version) return { data: null, error: null };
      if (table === 'editorial_media_overrides' && action === 'insert' && rows.has(String(document!.data))) return { data: null, error: { code: '23505' } };
      state.writes.push({ table, document });
      if (table === 'editorial_media_overrides') {
        if (action === 'delete') rows.delete(date);
        else rows.set(String(document!.data ?? date), structuredClone({ ...rows.get(date), ...document }));
      }
      return { data: { data: date }, error: null };
    }
    state.reads++;
    return { data: table === 'editorial_media_overrides' ? rows.has(date) ? structuredClone({ updated_at: null, ...rows.get(date) }) : null
      : table === 'contenuti_giornalieri' ? state.day : null, error: null };
  };
  const query = {
    select: () => query, eq: (key: string, value: string) => { if (key === 'data') date = value; else if (key === 'updated_at') version = value; return query; },
    is: (_key: string, value: null) => { version = value; return query; },
    abortSignal: () => query, retry: () => query,
    maybeSingle: async () => execute(),
    single: async () => ({ data: state.day, error: null }),
    upsert: (value: Record<string, unknown>) => { action = 'upsert'; document = value; return query; },
    insert: (value: Record<string, unknown>) => { action = 'insert'; document = value; return query; },
    update: (value: Record<string, unknown>) => { action = 'update'; document = value; return query; },
    delete: () => { action = 'delete'; return query; },
    then(resolve: (result: ReturnType<typeof execute>) => void) {
      return Promise.resolve(execute()).then(resolve);
    },
  };
  return query;
} };
Object.assign(globalThis, { shareRevealEditorTest: { state, client } });
registerHooks({
  resolve(specifier: string, context: { parentURL?: string }, next: (specifier: string, context: unknown) => unknown) {
    const mocks: Record<string, string> = {
      'next/server': 'export const NextResponse={json:(body,init)=>Response.json(body,init)};',
      '@supabase/supabase-js': 'export const createClient=()=>globalThis.shareRevealEditorTest.client;',
      '@/lib/editor-auth': 'export const getEditorAuthorization=async()=>globalThis.shareRevealEditorTest.state.allowed?{ok:true,userId:"test"}:{ok:false,status:403,message:"Accesso negato"};',
      '@/lib/archive-portrait-server': 'export const prepareEditorialArchivePortrait=async(_date,_author,_client,overrides)=>overrides;',
      '@/lib/author-metadata': 'export const getAuthorMetadata=async()=>({imageUrl:null,birthDate:null,deathDate:null,gender:null});',
      '@/lib/editorial-image-upload': 'export const POET_IMAGE_TYPES=["image/png","image/jpeg","image/webp"];export const readEditorialImageFile=async(file,types,options)=>{const s=globalThis.shareRevealEditorTest.state;s.signatureUploads.push({file,types,options});if(s.signatureUploadError)throw new Error("Firma non valida");return "data:image/png;base64,AA==";};',
    };
    if (Object.hasOwn(mocks, specifier)) return next(moduleUrl(mocks[specifier]), context);
    if (specifier === 'react' && context.parentURL?.endsWith('/ShareRevealEditor.tsx')) return next(moduleUrl('export const useId=()=>"reveal-editor";export const useState=()=>[undefined,()=>{}];'), context);
    if (specifier === 'react' && context.parentURL?.endsWith('/QuotePortraitEditor.tsx')) return next(moduleUrl('export const useId=()=>"portrait-editor";export const useState=(initial)=>initial==="post"?[globalThis.shareRevealEditorTest.state.portraitFormat,(value)=>{globalThis.shareRevealEditorTest.state.portraitFormat=value;}]:[initial,()=>{}];export const useRef=()=>globalThis.shareRevealEditorTest.state.uploadRef;export const useEffect=(setup)=>{globalThis.shareRevealEditorTest.state.uploadCleanup=setup();};'), context);
    if (specifier.endsWith('.module.css')) return next(moduleUrl('export default {signatureFile:"signatureFile"};'), context);
    if (specifier.startsWith('@/')) return next(new URL(`${specifier.slice(2)}.ts`, root).href, context);
    if (specifier.startsWith('.') && context.parentURL?.startsWith(root.href)) {
      for (const extension of ['.ts', '.tsx']) {
        const candidate = new URL(`${specifier}${extension}`, context.parentURL);
        if (existsSync(candidate)) return next(candidate.href, context);
      }
    }
    return next(specifier, context);
  },
  load(url: string, context: unknown, next: (url: string, context: unknown) => unknown) {
    if (!/\/(?:ShareReveal(?:Editor|Preview)|QuotePortraitEditor)\.tsx$/u.test(url)) return next(url, context);
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
    }).outputText };
  },
});
const { POST } = await import('../app/api/editorial-media/route.ts');
const { GET } = await import('../app/api/oggi/route.ts');
const { POST: restore } = await import('../app/api/editor/restore/route.ts');
const { ShareRevealEditor } = await import('../app/editor/components/ShareRevealEditor.tsx');
const { QuotePortraitEditor } = await import('../app/editor/components/QuotePortraitEditor.tsx');
const envNames = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'] as const;
const savedEnv = envNames.map(name => process.env[name]);
envNames.forEach((name, index) => { process.env[name] = index ? 'test-key' : 'https://example.test'; });
test.after(() => { envNames.forEach((name, index) => {
  if (savedEnv[index] === undefined) delete process.env[name]; else process.env[name] = savedEnv[index];
}); });
const date = '2026-10-07', config = normalizeShareReveal({ mode: 'manual', variant: 'vertical-full', imageOffsetX: 18, imageOffsetY: -12, imageScale: 1.3 });
const request = (body: unknown) => new Request('http://localhost/api/editorial-media', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

test('Real Media POST and Home GET round-trip the reveal and focal crop through existing JSON, then into the Saint share', async () => {
  const crops = { tavola_santi: { x: 41, y: 63, zoom: 1.4 } }, overrides = { santi: 'https://example.test/portrait.png' };
  const response = await POST(request({ data: date, overrides, crops, shareReveals: { saint: config } }));
  assert.equal(response.status, 200);
  const saved = await response.json();
  assert.deepEqual(saved.shareReveals, { saint: config }); assert.deepEqual(saved.crops, crops);
  assert.deepEqual(rows.get(date)?.crops, { ...crops, share_reveals: { saint: config } });
  assert.equal('shareReveals' in rows.get(date)!, false, 'No new database column is needed.');
  const home = await GET(new Request(`http://localhost/api/oggi?data=${date}`));
  assert.equal(home.status, 200);
  const day = await home.json();
  assert.deepEqual(day.editorial_share_reveals, { saint: config }); assert.deepEqual(day.editorial_media_crops, crops);
  const share = createHomeSharePayload('saint', day, { date, saintMedia: { overrides: day.editorial_media, crop: day.editorial_media_crops.tavola_santi } });
  assert.equal(share.type, 'saint');
  if (share.type === 'saint') { assert.deepEqual(share.shareReveal, config); assert.deepEqual(share.artwork?.crop, crops.tavola_santi); }
});

test('Legacy Media saves preserve the new namespace; settings alone persist; an explicit clear removes them', async () => {
  rows.set(date, { data: date, overrides: {}, crops: { share_reveals: { saint: config, poem: { ...config, variant: 'wide-reveal' } } } });
  const legacy = await POST(request({ data: date, overrides: {}, crops: { tavola_santi: { x: 12, y: 34, zoom: 1.5 } } }));
  assert.equal(legacy.status, 200);
  const restored = await legacy.json();
  assert.deepEqual(restored.shareReveals.saint, config); assert.equal(restored.shareReveals.poem.variant, 'wide-reveal');
  const settingsOnly = await POST(request({ data: date, overrides: {}, crops: {}, shareReveals: { saint: config } }));
  assert.equal(settingsOnly.status, 200); assert.ok(rows.has(date));
  assert.deepEqual(rows.get(date)?.crops, { share_reveals: { saint: config } });
  const cleared = await POST(request({ data: date, overrides: {}, crops: {}, shareReveals: {} }));
  assert.equal(cleared.status, 200); assert.deepEqual(rows.get(date)?.crops, {});
});

test('Explicit independent Saint/Poem styles and the poet override round-trip through the existing JSON and public payloads', async () => {
  const styles = { saint: { classic: false, material: true, defaultStyle: 'material' },
    poem: { classic: true, material: false, defaultStyle: 'classic' } };
  const overrides = { autore: 'https://example.test/figure.png', poesia: 'https://example.test/poet.webp',
    poesia_artwork_author: 'Fotografo', poesia_artwork_title: 'Ritratto del poeta', poesia_artwork_source: 'Archivio' };
  const crops = { tavola_poesia: { x: 30, y: 60, zoom: 1.2 } };
  const response = await POST(request({ data: date, overrides, crops, shareStyles: styles, shareReveals: { poem: config } }));
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).shareStyles, styles);
  assert.deepEqual((rows.get(date)?.crops as Record<string, unknown>).share_styles, styles);
  const home = await GET(new Request(`http://localhost/api/oggi?data=${date}`)), day = await home.json();
  assert.deepEqual(day.editorial_share_styles, styles);
  assert.equal(day.editorial_media.autore, overrides.autore);
  const payload = createHomeSharePayload('poem', day, { date, poemMedia: { overrides: day.editorial_media, crop: crops.tavola_poesia } });
  assert.equal(payload.type, 'poem');
  if (payload.type === 'poem') {
    assert.equal(payload.artwork?.imageUrl, overrides.poesia);
    assert.equal(payload.artwork?.credit, 'Fotografo · Ritratto del poeta · Archivio');
    assert.deepEqual(payload.artwork?.crop, crops.tavola_poesia);
    assert.deepEqual(payload.shareReveal, config);
    assert.deepEqual(getAvailableShareCardStyles(payload), ['base', 'classic']);
    assert.equal(getDefaultShareCardStyle(payload), 'classic');
  }
  const legacy = await POST(request({ data: date, overrides, crops }));
  assert.deepEqual((await legacy.json()).shareStyles, styles, 'Omitted policy cannot erase a published explicit selection.');
  assert.equal((await POST(request({ data: date, overrides: {}, crops: {}, shareReveals: {}, shareStyles: {} }))).status, 200);
  assert.deepEqual(rows.get(date)?.crops, {});
  const baseOnly = { poem: { classic: false, material: false, defaultStyle: 'base' } };
  await POST(request({ data: date, overrides: {}, crops: {}, shareStyles: baseOnly }));
  assert.deepEqual((rows.get(date)?.crops as Record<string, unknown>).share_styles, baseOnly, 'Explicit Base alone must persist without an image.');
});

test('Portrait Post/Story settings round-trip authenticated Media JSON, Home and the public Quote request independently of crop/reveal/style', async () => {
  rows.clear();
  const quotePortrait: QuotePortraitConfig = { blendMode: 'darken', darkPreset: 'slide', post: { imageOffsetX: 12, imageOffsetY: -7, imageScale: 1.4 },
    story: { imageOffsetX: -21, imageOffsetY: 16, imageScale: 1.8 }, signature: { mode: 'uploaded', imageUrl: 'data:image/png;base64,AA==',
      positions: { post: { imageOffsetX: 5, imageOffsetY: -8, imageScale: 1.2 }, story: { imageOffsetX: -12, imageOffsetY: 14, imageScale: 1.6 } } } };
  const crops = { tavola_autore: { x: 19, y: 70, zoom: 1.6 } };
  const shareStyles = { poem: { classic: true, material: false, defaultStyle: 'classic' } };
  const response = await POST(request({ data: date, overrides: {}, crops, quotePortrait,
    shareStyles, shareReveals: { saint: config } }));
  assert.equal(response.status, 200); assert.deepEqual((await response.json()).quotePortrait, quotePortrait);
  assert.deepEqual(rows.get(date)?.crops, { ...crops, share_reveals: { saint: config }, share_styles: shareStyles, quote_portrait: quotePortrait });
  const day = await (await GET(new Request(`http://localhost/api/oggi?data=${date}`))).json();
  assert.deepEqual(day.editorial_quote_portrait, quotePortrait);
  const payload = createHomeSharePayload('quote', { ...day, foto_autore_url: state.day.foto_autore_url }, { date });
  assert.equal(payload.type, 'quote');
  if (payload.type !== 'quote') throw new Error('Expected Quote');
  assert.equal(payload.portraitImageUrl, state.day.foto_autore_url);
  assert.deepEqual(payload.portraitConfig, quotePortrait);
  for (const format of ['post', 'story'] as const) {
    const parsed = parseShareImageRequest({ payload, options: { format, theme: 'light', composition: 'editorial', quoteVariant: 'portrait' } });
    assert.equal(parsed.payload.type, 'quote');
    if (parsed.payload.type === 'quote') assert.deepEqual(parsed.payload.portraitConfig, quotePortrait);
    assert.equal(parsed.options.portraitPosition, undefined, 'Public sharing uses saved settings, without a placement override.');
  }
  const legacy = await POST(request({ data: date, overrides: {}, crops }));
  assert.deepEqual((await legacy.json()).quotePortrait, quotePortrait, 'Omitting portrait configuration preserves the published composition.');
  const otherDate = '2026-10-08';
  await POST(request({ data: otherDate, overrides: {}, crops: {}, quotePortrait: { post: quotePortrait.story } }));
  assert.deepEqual((rows.get(date)?.crops as Record<string, unknown>).quote_portrait, quotePortrait);
  await POST(request({ data: date, overrides: {}, crops, quotePortrait: {} }));
  const stored = rows.get(date)?.crops as Record<string, unknown>;
  assert.equal('quote_portrait' in stored, false); assert.deepEqual(stored.share_reveals, { saint: config });
  assert.deepEqual(stored.share_styles, shareStyles);
  assert.deepEqual((rows.get(otherDate)?.crops as Record<string, unknown>).quote_portrait, { post: quotePortrait.story });
});

test('Legacy dark presets normalize for rendering while a Media save preserves their stored share JSON', async () => {
  rows.clear();
  const composition = { post: { imageOffsetX: 8, imageOffsetY: -9, imageScale: 1.3 }, signature: { mode: 'typographic' } };
  for (const [legacy, mapped] of ['contours', 'auto', 'chalk', 'engraving', 'soft', 'paper', 'deep'].map(value => [value, 'normal'] as const)) {
    rows.set(date, { data: date, overrides: {}, crops: { quote_portrait: { ...composition, darkPreset: legacy } } });
    const day = await (await GET(new Request(`http://localhost/api/oggi?data=${date}`))).json();
    assert.deepEqual(day.editorial_quote_portrait, { ...composition, darkPreset: mapped });
    const payload = createHomeSharePayload('quote', { ...day, foto_autore_url: state.day.foto_autore_url }, { date });
    for (const format of ['post', 'story'] as const) {
      const parsed = parseShareImageRequest({ payload, options: { format, theme: 'dark', composition: 'editorial', quoteVariant: 'portrait' } });
      assert.equal(parsed.payload.type, 'quote');
      if (parsed.payload.type === 'quote') assert.equal(parsed.payload.portraitConfig?.darkPreset, mapped);
    }
    const response = await POST(request({ data: date, overrides: {}, crops: {} }));
    assert.deepEqual((await response.json()).quotePortrait, { ...composition, darkPreset: mapped });
    assert.deepEqual((rows.get(date)?.crops as Record<string, unknown>).quote_portrait, { ...composition, darkPreset: legacy });
  }
});

test('Reveal writes retain Editor authorization; restore excludes share metadata from daily content', async () => {
  const writes = state.writes.length, reads = state.reads;
  state.allowed = false;
  try { assert.equal((await POST(request({ data: date, shareReveals: { saint: config } }))).status, 403); }
  finally { state.allowed = true; }
  assert.equal(state.writes.length, writes); assert.equal(state.reads, reads);
  const response = await restore(request({ data: date, contenuto: { ...state.day, editorial_share_reveals: { saint: config }, editorial_share_styles: { poem: {} }, editorial_quote_portrait: { post: {} } } }));
  assert.equal(response.status, 200);
  assert.equal('editorial_share_reveals' in state.writes.at(-1)!.document!, false);
  assert.equal('editorial_share_styles' in state.writes.at(-1)!.document!, false);
  assert.equal('editorial_quote_portrait' in state.writes.at(-1)!.document!, false);
});

test('Local date documents retain reusable reveal settings, even without images, and other Media edits preserve them', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'window'), storage = new Map<string, string>();
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: {
    getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value),
  } } });
  try {
    const shareStyles = { poem: { classic: false, material: false, defaultStyle: 'base' as const } };
    assert.ok(saveEditorialMediaDocument(date, { overrides: {}, crops: {}, shareReveals: { saint: config }, shareStyles }));
    assert.deepEqual(getEditorialMediaDocument(date).shareReveals, { saint: config });
    assert.deepEqual(getEditorialMediaDocument(date).shareStyles, shareStyles);
    assert.ok(saveEditorialMediaOverrides(date, { opera: 'https://example.test/work.jpg' }));
    assert.deepEqual(getEditorialMediaDocument(date).shareReveals, { saint: config });
    assert.deepEqual(getEditorialMediaDocument(date).shareStyles, shareStyles);
    const quotePortrait: QuotePortraitConfig = { blendMode: 'normal', darkPreset: 'slide', story: { imageOffsetX: -12, imageOffsetY: 5, imageScale: 1.6 },
      signature: { mode: 'uploaded', imageUrl: 'data:image/png;base64,AA==' } };
    assert.ok(saveEditorialMediaDocument(date, { overrides: {}, crops: {}, quotePortrait }));
    assert.ok(saveEditorialMediaOverrides(date, { autore: 'https://example.test/figure.png' }));
    assert.deepEqual(getEditorialMediaDocument(date).quotePortrait, quotePortrait);
    assert.deepEqual(getEditorialMediaDocument('2026-10-06'), { overrides: {}, crops: {} });
    assert.ok(saveEditorialMediaDocument(date, { overrides: {}, crops: {} }));
    assert.deepEqual(getEditorialMediaDocument(date), { overrides: {}, crops: {} });
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'window', descriptor); else Reflect.deleteProperty(globalThis, 'window');
  }
});

type Node = { type?: string; props: Record<string, unknown> };
function nodes(tree: unknown): Node[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const node = tree as Node; return [node, ...nodes(node.props.children)];
}
test('Quote portrait controls belong to the Editor: each format updates/reset only its own position and previews the current draft', () => {
  const original = { post: { imageOffsetX: 10, imageOffsetY: -5, imageScale: 1.2 }, story: { imageOffsetX: -20, imageOffsetY: 7, imageScale: 1.8 } };
  let value: QuotePortraitConfig = structuredClone(original);
  const payload = createQuoteSharePayload({ ...state.day, editorial_quote_portrait: original }, { date });
  assert.equal(payload.type, 'quote'); if (payload.type !== 'quote') throw new Error('Expected Quote');
  const render = () => QuotePortraitEditor({ value, previewPayload: payload, onChange: next => { value = next; } });
  const controls = (tree: unknown) => nodes(tree).filter(node => node.type === 'input');
  const preview = (tree: unknown) => nodes(tree).find(node => node.props.contentType === 'quote')!;
  state.portraitFormat = 'post';
  assert.deepEqual(controls(render()).map(node => node.props.value), [10, -5, 1.2]);
  assert.deepEqual((preview(render()).props.payload as typeof payload).portraitConfig, value);
  (controls(render())[0].props.onChange as (event: unknown) => void)({ target: { value: '25' } });
  assert.equal(value.post?.imageOffsetX, 25); assert.deepEqual(value.story, original.story);
  (preview(render()).props.onFormatChange as (format: string) => void)('story');
  assert.deepEqual(controls(render()).map(node => node.props.value), [-20, 7, 1.8]);
  (controls(render())[2].props.onChange as (event: unknown) => void)({ target: { value: '1.35' } });
  assert.equal(value.story?.imageScale, 1.35); assert.equal(value.post?.imageOffsetX, 25);
  const blend = () => nodes(render()).find(node => node.props.id === 'portrait-editor-blend-mode')!;
  assert.equal(blend().props.value, 'multiply');
  (blend().props.onChange as (event: unknown) => void)({ target: { value: 'darken' } });
  assert.equal(value.blendMode, 'darken');
  const dark = () => nodes(render()).find(node => node.props.id === 'portrait-editor-dark-preset')!;
  assert.equal(dark().props.value, 'normal');
  const darkOptions = nodes(dark()).filter(node => node.type === 'option').map(node => node.props.value);
  assert.deepEqual(darkOptions, ['normal', 'slide']);
  const legacyEditor = QuotePortraitEditor({ value: { ...value, darkPreset: 'contours' as never }, previewPayload: payload, onChange: () => {} });
  assert.equal(nodes(legacyEditor).find(node => node.props.id === 'portrait-editor-dark-preset')!.props.value, 'normal');
  (dark().props.onChange as (event: unknown) => void)({ target: { value: 'slide' } });
  assert.equal(value.darkPreset, 'slide'); assert.equal(value.blendMode, 'darken');
  assert.deepEqual(value.story, { ...original.story, imageScale: 1.35 });
  assert.deepEqual((preview(render()).props.payload as typeof payload).portraitConfig, value);
  const reset = nodes(render()).find(node => node.type === 'button')!;
  (reset.props.onClick as () => void)(); assert.equal(value.story, undefined); assert.equal(value.post?.imageOffsetX, 25);
  assert.equal(value.blendMode, 'darken', 'Resetting one portrait position cannot reset the shared blend.');
  assert.equal(value.darkPreset, 'slide');
  assert.deepEqual(controls(render()).map(node => node.props.value), [0, 0, 1]);
  assert.deepEqual(payload.portraitConfig, original, 'Editing a preview cannot mutate the saved public payload.');
  const missing = QuotePortraitEditor({ value: {}, onChange: () => {} });
  assert.equal(nodes(missing).find(node => node.type === 'fieldset')!.props.disabled, true);
  const dialog = readFileSync(new URL('../components/share/ShareDialog.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(dialog, /portraitPosition|QuotePortraitControls|blendMode|darkPreset|signature-file|type="range"/u);
});

test('Signature upload keeps a labelled native keyboard-focusable file input with button, hover, focus and disabled styling', () => {
  const tree = QuotePortraitEditor({ value: { signature: { mode: 'uploaded' } }, onChange: () => {}, disabled: true });
  const input = nodes(tree).find(node => node.props.id === 'portrait-editor-signature-file')!;
  assert.equal(input.type, 'input'); assert.equal(input.props.type, 'file');
  assert.equal(input.props.accept, 'image/png,image/jpeg,image/webp');
  assert.equal(input.props.className, 'signatureFile');
  assert.equal(input.props.hidden, undefined); assert.equal(input.props.tabIndex, undefined);
  assert.ok(nodes(tree).some(node => node.type === 'label' && node.props.htmlFor === input.props.id));
  assert.ok(nodes(tree).some(node => node.props.id === input.props['aria-describedby']));
  const fieldset = nodes(tree).find(node => node.type === 'fieldset' && nodes(node).includes(input))!;
  assert.equal(fieldset.props.disabled, true, 'Native file input inherits the disabled fieldset.');
  const css = readFileSync(new URL('../app/editor/components/shareRevealEditor.module.css', import.meta.url), 'utf8');
  assert.match(css, /\.signatureFile::file-selector-button\s*\{[^}]*min-height:\s*44px;[^}]*background:[^}]*border:/u);
  assert.match(css, /\.signatureFile:enabled::file-selector-button:hover/u);
  assert.match(css, /\.signatureFile:focus-visible::file-selector-button/u);
  assert.match(css, /\.panel :is\(select, input, button\):focus-visible\s*\{[^}]*outline: 2px/u);
  assert.match(css, /\.signatureFile:disabled::file-selector-button/u);
});

test('Editor signature selection/upload/position/removal preserve the portrait and the other format, with typographic fallback after an invalid upload', async () => {
  let value: QuotePortraitConfig = { post: { imageOffsetX: 10, imageOffsetY: -5, imageScale: 1.2 } };
  const original = structuredClone(value), payload = createQuoteSharePayload(state.day, { date });
  state.portraitFormat = 'post'; state.signatureUploadError = false; state.signatureUploads = [];
  const render = () => QuotePortraitEditor({ value, previewPayload: payload, onChange: next => { value = next; } });
  const control = (id: string) => nodes(render()).find(node => node.props.id === `portrait-editor-${id}`)!;
  (control('signature-mode').props.onChange as (event: unknown) => void)({ target: { value: 'uploaded' } });
  const event = { target: { files: [{ type: 'image/png' }], value: 'signature.png' } };
  (control('signature-file').props.onChange as (event: unknown) => void)(event);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(event.target.value, ''); assert.equal(value.signature?.imageUrl, 'data:image/png;base64,AA==');
  assert.deepEqual((state.signatureUploads[0] as { options: unknown }).options, { preserveTransparency: true, maxDimension: 1200, maxDataUrlLength: 200_000 });
  for (const [field, amount] of [['imageOffsetX', '17'], ['imageOffsetY', '12'], ['imageScale', '1.4']]) {
    (control(`signature-${field}`).props.onChange as (event: unknown) => void)({ target: { value: amount } });
  }
  assert.deepEqual(value.signature?.positions?.post, { imageOffsetX: 17, imageOffsetY: 12, imageScale: 1.4 });
  state.portraitFormat = 'story';
  (control('signature-imageOffsetX').props.onChange as (event: unknown) => void)({ target: { value: '-21' } });
  assert.equal(value.signature?.positions?.story?.imageOffsetX, -21);
  assert.equal(value.signature?.positions?.post?.imageOffsetX, 17); assert.deepEqual(value.post, original.post);
  const preview = nodes(render()).find(node => node.props.contentType === 'quote')!;
  assert.deepEqual((preview.props.payload as typeof payload).portraitConfig, value);
  const remove = nodes(render()).find(node => node.props.children === 'Rimuovi la firma caricata')!;
  (remove.props.onClick as () => void)();
  assert.equal(value.signature?.mode, 'typographic'); assert.equal(value.signature?.imageUrl, undefined);
  (control('signature-mode').props.onChange as (event: unknown) => void)({ target: { value: 'uploaded' } });
  state.signatureUploadError = true;
  (control('signature-file').props.onChange as (event: unknown) => void)(event);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(value.signature?.mode, 'typographic'); assert.equal(value.signature?.imageUrl, undefined);
  assert.deepEqual(value.post, original.post); state.signatureUploadError = false;
  (control('signature-mode').props.onChange as (event: unknown) => void)({ target: { value: 'uploaded' } });
  (control('signature-file').props.onChange as (event: unknown) => void)(event);
  state.uploadCleanup(); // A changed date unmounts this keyed Editor component.
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(value.signature?.imageUrl, undefined, 'A late upload cannot write into the newly selected date.');
});
test('Editor controls display the dated automatic variant, respect manual selection and keep all image controls independent', () => {
  const changes: ShareRevealConfig[] = [], props = { date, title: 'Condividi · Santo', hasImage: true,
    styleConfig: { classic: true, material: true, defaultStyle: 'classic' as const }, onStylesChange: () => {},
    onReset: () => {}, onChange: (value: ShareRevealConfig) => changes.push(value) };
  const control = (tree: unknown, field: string) => nodes(tree).find(node => node.props.id === `reveal-editor-${field}`)!;
  const change = (node: Node, value: string) => (node.props.onChange as (event: { target: { value: string } }) => void)({ target: { value } });
  const automatic = ShareRevealEditor(props);
  assert.equal(control(automatic, 'variant').props.value, resolveShareReveal(date).variant);
  assert.equal(control(automatic, 'variant').props.disabled, true);
  change(control(automatic, 'mode'), 'manual');
  assert.equal(changes.at(-1)?.variant, resolveShareReveal(date).variant);
  const manual = ShareRevealEditor({ ...props, value: config });
  assert.equal(control(manual, 'variant').props.disabled, false); assert.equal(control(manual, 'variant').props.value, 'vertical-full');
  change(control(manual, 'variant'), 'deep-curve'); assert.equal(changes.at(-1)?.variant, 'deep-curve');
  for (const [field, value] of [['imageOffsetX', '25'], ['imageOffsetY', '-20'], ['imageScale', '1.5']] as const) {
    change(control(manual, field), value); assert.equal(changes.at(-1)?.[field], Number(value));
    assert.equal(changes.at(-1)?.mode, 'manual'); assert.equal(changes.at(-1)?.variant, 'vertical-full');
  }
  change(control(manual, 'mode'), 'auto'); assert.deepEqual(changes.at(-1), { ...config, mode: 'auto', variant: null });
  const noImage = ShareRevealEditor({ ...props, hasImage: false });
  assert.equal(control(noImage, 'imageScale').props.disabled, true);
  assert.equal(control(noImage, 'imageOffsetX').props.value, DEFAULT_SHARE_REVEAL.imageOffsetX);
});

test('Editor preview receives current unsaved settings instead of the saved payload and resetting restores auto', () => {
  const previewPayload = createSaintSharePayload(state.day, { date });
  previewPayload.shareReveal = config;
  const current = { ...config, variant: 'wide-reveal' as const, imageOffsetX: -24, imageOffsetY: 17, imageScale: 1.55 };
  const preview = (value?: ShareRevealConfig) => {
    const tree = ShareRevealEditor({ date, title: 'Condividi · Santo', hasImage: true,
      styleConfig: { classic: true, material: true, defaultStyle: 'classic' },
      previewPayload, value, onStylesChange: () => {}, onChange: () => {}, onReset: () => {} });
    return nodes(tree).find(node => node.props.payload)?.props.payload as typeof previewPayload;
  };
  assert.deepEqual(preview(current).shareReveal, current);
  assert.deepEqual(preview().shareReveal, DEFAULT_SHARE_REVEAL);
  assert.deepEqual(previewPayload.shareReveal, config, 'Preview does not mutate the saved configuration.');
});

test('Editor style controls are independent from tear selection, gate Material controls and preview the selected default', () => {
  const changes: ShareCardStyleConfig[] = [], reveals: ShareRevealConfig[] = [];
  const props = { date, title: 'Condividi · Poesia', contentType: 'poem' as const, hasImage: true, value: config,
    onStylesChange: (value: ShareCardStyleConfig) => changes.push(value), onChange: (value: ShareRevealConfig) => reveals.push(value), onReset: () => {} };
  const control = (tree: unknown, field: string) => nodes(tree).find(node => node.props.id === `reveal-editor-${field}`);
  const baseOnly = ShareRevealEditor({ ...props, styleConfig: { classic: false, material: false, defaultStyle: 'base' } });
  assert.equal(control(baseOnly, 'mode'), undefined); assert.equal(control(baseOnly, 'variant'), undefined);
  assert.equal(control(baseOnly, 'imageScale'), undefined);
  const classic = ShareRevealEditor({ ...props, styleConfig: { classic: true, material: false, defaultStyle: 'classic' } });
  assert.equal(control(classic, 'mode'), undefined); assert.equal(control(classic, 'variant'), undefined);
  assert.ok(control(classic, 'imageScale'));
  (control(classic, 'material')!.props.onChange as (event: unknown) => void)({ target: { checked: true } });
  assert.deepEqual(changes.at(-1), { classic: true, material: true, defaultStyle: 'classic' });
  const both = ShareRevealEditor({ ...props, styleConfig: changes.at(-1)! });
  (control(both, 'variant')!.props.onChange as (event: unknown) => void)({ target: { value: 'wide-reveal' } });
  assert.equal(changes.length, 1, 'A tear edit cannot change the style/default or publish it.');
  assert.equal(reveals.at(-1)?.variant, 'wide-reveal');
  (control(both, 'default')!.props.onChange as (event: unknown) => void)({ target: { value: 'material' } });
  const material = ShareRevealEditor({ ...props, styleConfig: changes.at(-1)! });
  assert.equal(nodes(material).find(node => node.props.contentType === 'poem')!.props.cardStyle, 'material');
});
