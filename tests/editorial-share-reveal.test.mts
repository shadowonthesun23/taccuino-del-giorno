import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createHomeSharePayload } from '../lib/share/home.ts';
import { getEditorialMediaDocument, saveEditorialMediaDocument, saveEditorialMediaOverrides } from '../lib/editorial-media.ts';
import { DEFAULT_SHARE_REVEAL, normalizeShareReveal, resolveShareReveal, type ShareRevealConfig } from '../lib/share/reveal.ts';
import { createSaintSharePayload } from '../lib/share/saint.ts';

const require = createRequire(import.meta.url), ts = require('typescript') as typeof import('typescript');
const { registerHooks } = require('node:module') as { registerHooks: (hooks: Record<string, unknown>) => void };
const root = new URL('..', import.meta.url), moduleUrl = (source: string) => `data:text/javascript,${encodeURIComponent(source)}`;
const rows = new Map<string, Record<string, unknown>>();
const state = { allowed: true, reads: 0, writes: [] as { table: string; document: Record<string, unknown> | null }[],
  day: { data: '2026-10-07', autore_giorno: 'Figura', santi: [{ nome: 'Santo', ruolo: 'Ruolo', anni: '', biografia: 'Biografia salvata.' }] } };
const client = { from(table: string) {
  let date = '', action = 'read', document: Record<string, unknown> | null = null;
  const query = {
    select: () => query, eq: (_key: string, value: string) => { date = value; return query; },
    abortSignal: () => query, retry: () => query,
    maybeSingle: async () => { state.reads++; return { data: table === 'editorial_media_overrides' ? rows.get(date) ?? null
      : table === 'contenuti_giornalieri' ? state.day : null, error: null }; },
    single: async () => ({ data: state.day, error: null }),
    upsert: (value: Record<string, unknown>) => { action = 'upsert'; document = value; return query; },
    delete: () => { action = 'delete'; return query; },
    then(resolve: (result: { error: null }) => void) {
      if (action !== 'read') {
        state.writes.push({ table, document });
        if (table === 'editorial_media_overrides') {
          if (action === 'delete') rows.delete(date);
          else rows.set(String(document!.data), structuredClone(document!));
        }
      }
      return Promise.resolve({ error: null }).then(resolve);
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
    };
    if (Object.hasOwn(mocks, specifier)) return next(moduleUrl(mocks[specifier]), context);
    if (specifier === 'react' && context.parentURL?.endsWith('/ShareRevealEditor.tsx')) return next(moduleUrl('export const useId=()=>"reveal-editor";'), context);
    if (specifier.endsWith('.module.css')) return next(moduleUrl('export default {};'), context);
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
    if (!/\/ShareReveal(?:Editor|Preview)\.tsx$/u.test(url)) return next(url, context);
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
    }).outputText };
  },
});
const { POST } = await import('../app/api/editorial-media/route.ts');
const { GET } = await import('../app/api/oggi/route.ts');
const { POST: restore } = await import('../app/api/editor/restore/route.ts');
const { ShareRevealEditor } = await import('../app/editor/components/ShareRevealEditor.tsx');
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
  assert.equal(cleared.status, 200); assert.equal(rows.has(date), false);
});

test('Reveal writes retain Editor authorization; restore excludes share metadata from daily content', async () => {
  const writes = state.writes.length, reads = state.reads;
  state.allowed = false;
  try { assert.equal((await POST(request({ data: date, shareReveals: { saint: config } }))).status, 403); }
  finally { state.allowed = true; }
  assert.equal(state.writes.length, writes); assert.equal(state.reads, reads);
  const response = await restore(request({ data: date, contenuto: { ...state.day, editorial_share_reveals: { saint: config } } }));
  assert.equal(response.status, 200);
  assert.equal('editorial_share_reveals' in state.writes.at(-1)!.document!, false);
});

test('Local date documents retain reusable reveal settings, even without images, and other Media edits preserve them', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'window'), storage = new Map<string, string>();
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: {
    getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value),
  } } });
  try {
    assert.ok(saveEditorialMediaDocument(date, { overrides: {}, crops: {}, shareReveals: { saint: config } }));
    assert.deepEqual(getEditorialMediaDocument(date).shareReveals, { saint: config });
    assert.ok(saveEditorialMediaOverrides(date, { opera: 'https://example.test/work.jpg' }));
    assert.deepEqual(getEditorialMediaDocument(date).shareReveals, { saint: config });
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
test('Editor controls display the dated automatic variant, respect manual selection and keep all image controls independent', () => {
  const changes: ShareRevealConfig[] = [], props = { date, title: 'Condividi · Santo', hasImage: true,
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
      previewPayload, value, onChange: () => {}, onReset: () => {} });
    return nodes(tree).find(node => node.props.payload)?.props.payload as typeof previewPayload;
  };
  assert.deepEqual(preview(current).shareReveal, current);
  assert.deepEqual(preview().shareReveal, DEFAULT_SHARE_REVEAL);
  assert.deepEqual(previewPayload.shareReveal, config, 'Preview does not mutate the saved configuration.');
});
