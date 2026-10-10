import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import test, { beforeEach, after } from 'node:test';
import { isConfiguredEditorUser, isProtectedEditorPath } from '../lib/editor-access.ts';
import type { InstagramDay } from '../lib/social/instagram.ts';

const require = createRequire(import.meta.url);
// Next's testing utilities install console instrumentation that expects the normal Node server baseline.
require('next/dist/server/node-environment-baseline.js');
const { registerHooks } = require('node:module') as { registerHooks: (hooks: { resolve: (specifier: string, context: { parentURL?: string }, nextResolve: (specifier: string, context: unknown) => unknown) => unknown }) => void };
const root = new URL('..', import.meta.url);
const moduleUrl = (source: string) => `data:text/javascript,${encodeURIComponent(source)}`;
const fixture = {
  date: '2026-09-30', data: { autore_giorno: 'Autore salvato', citazione: { testo: 'Una frase reale del database.', autore: 'Autore salvato', fonte: 'Fonte reale' } },
  authorMetadata: { birthDate: null, deathDate: null, imageUrl: null, gender: 'unknown' }, seasonalArtwork: null,
} as InstagramDay;
const validThought = 'Rileggere lentamente lascia spazio a un dettaglio che prima era sfuggito. A volte basta fermarsi su una parola per cambiare il modo di guardare la giornata.';
const state = {
  userId: 'editor-test', day: fixture as InstagramDay | null, loads: [] as string[], prompts: [] as string[], response: validThought,
  savedRow: { ...fixture.data, generation_mode: 'automatic' } as Record<string, unknown> | null,
  overrides: { citazione: { testo: 'Testo editoriale corretto.' } }, tables: [] as string[], readError: false,
  mediaDocument: { overrides: {} as Record<string, unknown>, crops: {} as Record<string, unknown> },
  aiErrors: [] as Array<{ status?: number; name?: string; message?: string }>, rawResponse: null as string | null,
  models: [] as string[], modelConfigs: [] as Record<string, unknown>[], dayError: false,
  hang: false, signals: [] as AbortSignal[],
};
Object.assign(globalThis, { instagramTestState: state });
const mocks: Record<string, string> = {
  'server-only': '',
  '@/lib/supabase/server': 'export const createClient = async () => ({auth:{getClaims: async () => ({data:{claims:{sub:globalThis.instagramTestState.userId}},error:null})}});',
  '@/lib/social/load-instagram-day': 'export const loadInstagramDay = async (date) => {globalThis.instagramTestState.loads.push(date);if(globalThis.instagramTestState.dayError)throw new Error("private database failure");return globalThis.instagramTestState.day;};',
  '@google/generative-ai': 'export const SchemaType={OBJECT:"object",STRING:"string"};export class GoogleGenerativeAI {getGenerativeModel(config) {const s=globalThis.instagramTestState;s.models.push(config.model);s.modelConfigs.push(config.generationConfig);return {generateContent: async (prompt,options) => {s.prompts.push(prompt);s.signals.push(options.signal);if(s.hang)await new Promise(()=>{});if(s.aiErrors.length)throw s.aiErrors.shift();return {response:{text:()=>s.rawResponse??JSON.stringify({thought:s.response})}};}};}}',
  '@supabase/ssr': 'export const createServerClient = (url,key,options) => ({auth:{getClaims:async()=>{options.cookies.setAll([{name:"session",value:"fresh",options:{}}],{"cache-control":"private, no-store"});return {data:{claims:{sub:globalThis.instagramTestState.userId}}};}}});',
  '@/lib/supabase/admin': 'export const createAdminClient = () => ({from:(table)=>{globalThis.instagramTestState.tables.push(table); const query={select:()=>query,eq:()=>query,maybeSingle:async()=>({data:table==="contenuti_giornalieri"?globalThis.instagramTestState.savedRow:table==="editorial_media_overrides"?globalThis.instagramTestState.mediaDocument:{overrides:globalThis.instagramTestState.overrides},error:globalThis.instagramTestState.readError?new Error("Database read failed"):null})};return query;}});',
  '@/lib/author-metadata': 'export const getAuthorMetadata = async () => ({birthDate:null,deathDate:null,imageUrl:null,gender:"unknown"});',
  '@/lib/seasonal-artwork-server': 'export const getSeasonalArtworkConfig = async () => ({artworks:{},periods:{}});',
};
registerHooks({ resolve(specifier, context, nextResolve) {
  if (Object.hasOwn(mocks, specifier)) return nextResolve(moduleUrl(mocks[specifier]), context);
  if (specifier === './config' && context.parentURL?.endsWith('/lib/supabase/proxy.ts')) return nextResolve(moduleUrl('export const getSupabasePublicConfig = () => ({url:"http://example.test",key:"public-test"});'), context);
  if (specifier === 'next/server') return nextResolve(new URL('node_modules/next/server.js', root).href, context);
  if (specifier.startsWith('@/')) return nextResolve(new URL(`${specifier.slice(2)}.ts`, root).href, context);
  if (specifier.startsWith('.') && context.parentURL?.startsWith(root.href)) {
    const candidate = new URL(`${specifier}.ts`, context.parentURL);
    if (existsSync(candidate)) return nextResolve(candidate.href, context);
  }
  return nextResolve(specifier, context);
} });
const { GET } = await import('../app/api/social/instagram/day/route.ts');
const { POST } = await import('../app/api/social/instagram/thought/route.ts');
const { loadInstagramDay } = await import('../lib/social/load-instagram-day.ts');
const { updateSession } = await import('../lib/supabase/proxy.ts');
const { config: proxyConfig } = await import('../proxy.ts');
const { NextRequest } = require('next/server.js') as typeof import('next/server');
// The bundled docs name this doesProxyMatch; installed 16.2.4 still exports doesMiddlewareMatch.
const { unstable_doesMiddlewareMatch } = require('next/experimental/testing/server') as { unstable_doesMiddlewareMatch: (options: { config: typeof proxyConfig; nextConfig: object; url: string }) => boolean };
const { exportInstagramSlides, shareInstagramFiles } = await import('../app/social/instagramCarouselExport.ts');
const { composeInstagramCaption } = await import('../lib/social/instagram.ts');
const { generateInstagramThought, InstagramThoughtError } = await import('../lib/social/generate-instagram-thought.ts');
const savedEditor = process.env.EDITOR_USER_ID;
const savedKey = process.env.GEMINI_API_KEY;
const savedModel = process.env.GEMINI_MODEL;
beforeEach(() => {
  process.env.EDITOR_USER_ID = 'editor-test'; process.env.GEMINI_API_KEY = 'fake-test-key';
  delete process.env.GEMINI_MODEL;
  state.userId = 'editor-test'; state.day = fixture; state.loads = []; state.prompts = []; state.response = validThought;
  state.savedRow = { ...fixture.data, generation_mode: 'automatic' }; state.tables = []; state.readError = false;
  state.mediaDocument = { overrides: {}, crops: {} };
  state.aiErrors = []; state.rawResponse = null; state.models = []; state.modelConfigs = []; state.dayError = false;
  state.hang = false; state.signals = [];
});
after(() => {
  if (savedEditor === undefined) delete process.env.EDITOR_USER_ID; else process.env.EDITOR_USER_ID = savedEditor;
  if (savedKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = savedKey;
  if (savedModel === undefined) delete process.env.GEMINI_MODEL; else process.env.GEMINI_MODEL = savedModel;
});
const post = (body: unknown, origin = 'http://localhost:3000') => new Request('http://localhost:3000/api/social/instagram/thought', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(body) });

test('protected path classifier keeps Editor/Studio and adds only Social and its descendants', () => {
  for (const path of ['/editor', '/editor/nested', '/studio', '/studio/nested', '/social', '/social/nested']) assert.equal(isProtectedEditorPath(path), true);
  for (const path of ['/', '/social-preview', '/sociality', '/editorial', '/api/social']) assert.equal(isProtectedEditorPath(path), false);
  assert.equal(isConfiguredEditorUser('other'), false);
  delete process.env.EDITOR_USER_ID;
  assert.equal(isConfiguredEditorUser('editor-test'), false);
});

test('proxy redirects unauthorized Editor, Studio and Social preserving next, query, cookies and cache headers', async () => {
  state.userId = 'other';
  for (const path of ['/editor?data=2026-09-30', '/studio/nested?foo=bar', '/social?data=2026-09-30', '/social/nested?foo=bar']) {
    const response = await updateSession(new NextRequest(`http://localhost:3000${path}`));
    const location = new URL(response.headers.get('location')!);
    assert.equal(response.status, 307); assert.equal(location.pathname, '/login');
    assert.equal(location.searchParams.get('next'), path);
    assert.equal(response.cookies.get('session')?.value, 'fresh');
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
  }
});

test('proxy allows the configured Editor user on all three private routes', async () => {
  for (const path of ['/editor', '/studio', '/social']) {
    const response = await updateSession(new NextRequest(`http://localhost:3000${path}`));
    assert.equal(response.status, 200); assert.equal(response.headers.get('location'), null);
  }
});

test('proxy diagnostics report incoming cookie names before refresh and only presence/match for claims', async () => {
  const savedInfo = console.info;
  const logs: unknown[][] = [];
  console.info = (...values: unknown[]) => { logs.push(values); };
  try {
    for (const userId of ['', 'other', 'editor-test']) {
      state.userId = userId;
      await updateSession(new NextRequest('http://localhost:3000/social', {
        headers: { Cookie: 'sb-test-auth-token.0=private-cookie-value; unrelated=private-other-value' },
      }));
    }
    const entries = logs.map(values => values[1] as { cookieNames: string[]; subPresent: boolean; editorMatch: boolean });
    assert.deepEqual(entries.map(entry => entry.cookieNames), Array(3).fill(['sb-test-auth-token.0']));
    assert.deepEqual(entries.map(entry => [entry.subPresent, entry.editorMatch]), [[false, false], [true, false], [true, true]]);
    assert.doesNotMatch(JSON.stringify(logs), /private-cookie-value|private-other-value|editor-test|"other"/);
  } finally { console.info = savedInfo; }
});

test('Next.js matcher runs for the three private routes, login and auth without matching public paths', () => {
  for (const url of ['/editor', '/editor/nested', '/studio', '/studio/nested', '/social', '/social/nested', '/login?next=/social', '/auth/callback']) {
    assert.equal(unstable_doesMiddlewareMatch({ config: proxyConfig, nextConfig: {}, url }), true, url);
  }
  for (const url of ['/', '/social-preview', '/sociality', '/api/oggi']) {
    assert.equal(unstable_doesMiddlewareMatch({ config: proxyConfig, nextConfig: {}, url }), false, url);
  }
});

test('both API routes reject unauthorized or cross-origin requests before loading data or invoking AI', async () => {
  state.userId = 'other';
  assert.equal((await GET(new Request('http://localhost:3000/api/social/instagram/day?data=2026-09-30'))).status, 403);
  assert.equal((await POST(post({ date: '2026-09-30', style: 'editoriale' }))).status, 403);
  state.userId = '';
  assert.equal((await POST(post({ date: '2026-09-30', style: 'editoriale' }))).status, 401);
  state.userId = 'editor-test';
  assert.equal((await POST(post({ date: '2026-09-30', style: 'editoriale' }, 'https://other.example'))).status, 403);
  assert.deepEqual(state.loads, []); assert.deepEqual(state.prompts, []);
});

test('API validates actual calendar dates and supported styles, and does not invent missing days', async () => {
  assert.equal((await POST(post({ date: '2026-02-30', style: 'editoriale' }))).status, 400);
  assert.equal((await POST(post({ date: '2026-09-30', style: 'X' }))).status, 400);
  assert.equal((await GET(new Request('http://localhost:3000/api/social/instagram/day?data=2026-02-30'))).status, 400);
  state.day = null;
  assert.equal((await GET(new Request('http://localhost:3000/api/social/instagram/day?data=2026-09-30'))).status, 404);
  assert.equal((await POST(post({ date: '2026-09-30', style: 'editoriale' }))).status, 404);
  assert.deepEqual(state.prompts, []);
});

test('thought API rebuilds context on the server, ignores forged facts and returns exclusively the thought', async () => {
  const response = await POST(post({ date: '2026-09-30', style: 'editoriale', citazione: 'Invented by the browser', author: 'Fake name' }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { thought: validThought });
  assert.deepEqual(state.loads, ['2026-09-30']);
  assert.match(state.prompts[0], /Una frase reale del database/);
  assert.doesNotMatch(state.prompts[0], /Invented by the browser|Fake name/);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
});

test('invalid generated thoughts are rejected rather than replacing the caption', async () => {
  state.response = 'Inventato nel 1871.';
  assert.equal((await POST(post({ date: '2026-09-30', style: 'editoriale' }))).status, 422);
  delete process.env.GEMINI_API_KEY;
  assert.equal((await POST(post({ date: '2026-09-30', style: 'editoriale' }))).status, 503);
});

test('thought failures expose safe distinct codes and retain the deterministic factual caption', async () => {
  const caption = composeInstagramCaption(fixture);
  for (const [errors, raw, code, status] of [
    [[{ status: 503 }, { status: 503 }], null, 'provider_unavailable', 503],
    [[{ status: 429 }, { status: 429 }], null, 'provider_quota', 429],
    [[{ status: 400, message: 'Error fetching from private provider payload' }], null, 'provider_error', 502],
    [[{ name: 'AbortError' }, { name: 'AbortError' }], null, 'timeout', 504],
    [[], '', 'empty_response', 502],
    [[], '{"thought":', 'invalid_response', 422],
    [[], '{"thought":""}', 'empty_response', 502],
    [[], '{"caption":"not a thought"}', 'invalid_response', 422],
  ] as const) {
    state.aiErrors = [...errors]; state.rawResponse = raw;
    const response = await POST(post({ date: fixture.date, style: 'editoriale' }));
    assert.equal(response.status, status);
    const body = await response.json();
    assert.equal(body.code, code); assert.match(body.message, /caption resta disponibile/);
    assert.doesNotMatch(JSON.stringify(body), /private provider payload|fake-test-key/);
    assert.equal(composeInstagramCaption(fixture), caption);
  }
  delete process.env.GEMINI_API_KEY;
  const missing = await POST(post({ date: fixture.date, style: 'editoriale' }));
  assert.equal((await missing.json()).code, 'ai_not_configured');
});

test('provider quota or unavailability gets one bounded alternate-model attempt, not fake content', async () => {
  state.aiErrors = [{ status: 429 }];
  const response = await POST(post({ date: fixture.date, style: 'editoriale' }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { thought: validThought });
  assert.equal(state.models.length, 2);
  assert.equal(state.models[1], 'gemini-3.5-flash-lite');
  assert.deepEqual(state.modelConfigs[0].responseSchema, { type: 'object', properties: { thought: { type: 'string' } }, required: ['thought'] });
});

test('bad API credentials or an invalid model do not trigger a pointless alternate request', async () => {
  for (const status of [400, 401, 403, 404]) {
    state.models = []; state.aiErrors = [{ status, message: 'Error fetching from secret-provider-url' }];
    const response = await POST(post({ date: fixture.date, style: 'editoriale' }));
    assert.equal((await response.json()).code, 'provider_error');
    assert.equal(state.models.length, 1);
  }
});

test('JSON fence parsing accepts valid thought and server context errors are separate from AI errors', async () => {
  state.rawResponse = '```json\n' + JSON.stringify({ thought: validThought }) + '\n```';
  assert.equal((await POST(post({ date: fixture.date, style: 'editoriale' }))).status, 200);
  state.dayError = true;
  const response = await POST(post({ date: fixture.date, style: 'editoriale' }));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'day_unavailable');
});

test('a hanging provider is aborted and both attempts fit the shared 35-second deadline', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  state.hang = true;
  const generated = generateInstagramThought(fixture, 'editoriale');
  const rejected = assert.rejects(generated, (error) => error instanceof InstagramThoughtError && error.code === 'timeout');
  context.mock.timers.tick(25_000);
  for (let index = 0; index < 6; index++) await Promise.resolve();
  assert.equal(state.models.length, 2);
  context.mock.timers.tick(10_000);
  await rejected;
  assert.equal(Date.now(), 35_000);
  assert.ok(state.signals.every(signal => signal.aborted));
});

test('thought API authorizes the actual browser host on localhost and arbitrary LAN behind a wildcard bind URL', async () => {
  for (const host of ['localhost:3000', '127.0.0.1:3000', '192.168.1.42:3000', '10.0.0.12:3000']) {
    const request = new Request('http://0.0.0.0:3000/api/social/instagram/thought', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: `http://${host}`, Host: host, 'X-Forwarded-Host': host, 'X-Forwarded-Proto': 'http' },
      body: JSON.stringify({ date: '2026-09-30', style: 'editoriale' }),
    });
    assert.equal((await POST(request)).status, 200, host);
  }
  const denied = await POST(new Request('http://0.0.0.0:3000/api/social/instagram/thought', {
    method: 'POST', headers: { Origin: 'http://attacker.example', Host: '192.168.1.42:3000', 'X-Forwarded-Proto': 'http' },
    body: JSON.stringify({ date: '2026-09-30', style: 'editoriale' }),
  }));
  assert.equal(denied.status, 403);
  assert.equal(state.prompts.length, 4);
});

test('day loader reuses editorial overrides for automatic days and preserves exact manual content', async () => {
  state.mediaDocument = { overrides: { autore: 'https://example.test/figure.webp', poesia: 'https://example.test/poem.webp',
    santi: 'https://example.test/saint.webp', poesia_artwork_author: 'Fotografo' },
  crops: { tavola_poesia: { x: 31, y: 60, zoom: 1.2 }, tavola_santi: { x: 42, y: 18, zoom: 1.3 },
    share_styles: { poem: { classic: true, material: true, defaultStyle: 'material' } },
    quote_portrait: { blendMode: 'darken' } } };
  const automatic = await loadInstagramDay('2026-09-30');
  assert.equal(automatic?.data.citazione.testo, 'Testo editoriale corretto.');
  assert.equal(automatic?.data.foto_autore_url, 'https://example.test/figure.webp');
  assert.equal(automatic?.editorialMedia?.poesia, 'https://example.test/poem.webp');
  assert.equal(automatic?.editorialMedia?.santi, 'https://example.test/saint.webp');
  assert.deepEqual(automatic?.editorialMediaCrops?.tavola_poesia, { x: 31, y: 60, zoom: 1.2 });
  assert.equal(automatic?.data.editorial_share_styles?.poem?.defaultStyle, 'material');
  assert.equal(automatic?.data.editorial_quote_portrait?.blendMode, 'darken');
  assert.deepEqual(state.tables, ['contenuti_giornalieri', 'editorial_content_overrides', 'editorial_media_overrides']);
  assert.ok(automatic?.seasonalArtwork?.imageUrl);
  const artwork = automatic!.seasonalArtwork!;
  assert.ok(composeInstagramCaption(automatic!).includes(`Opera del giorno: ${artwork.title}, ${artwork.artist} (${artwork.year}).`));
  state.savedRow = { ...fixture.data, generation_mode: 'manual' }; state.tables = [];
  const manual = await loadInstagramDay('2026-09-30');
  assert.equal(manual?.data.citazione.testo, fixture.data.citazione.testo);
  assert.deepEqual(state.tables, ['contenuti_giornalieri', 'editorial_media_overrides']);
});

test('day loader returns no day for missing records and fails explicitly on database errors', async () => {
  state.savedRow = null;
  assert.equal(await loadInstagramDay('2026-09-30'), null);
  assert.deepEqual(state.tables, ['contenuti_giornalieri']);
  state.readError = true;
  await assert.rejects(loadInstagramDay('2026-09-30'), /Database read failed/);
});

test('export snapshots both exact source crops of the same raster before asynchronous JPEG encoding', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const master = { width: 2160, height: 1350 } as HTMLCanvasElement;
  const draws: unknown[][] = [];
  const pending: Array<(value: Blob | null) => void> = [];
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: (tag: string) => {
    assert.equal(tag, 'canvas');
    return { width: 0, height: 0, getContext: () => ({ drawImage: (...args: unknown[]) => draws.push(args) }), toBlob: (callback: (value: Blob | null) => void, type: string, quality: number) => { assert.equal(type, 'image/jpeg'); assert.equal(quality, 0.96); pending.push(callback); } };
  } } });
  try {
    const exporting = exportInstagramSlides(master, '2026-09-30');
    assert.deepEqual(draws, [[master, 0, 0, 1080, 1350, 0, 0, 1080, 1350], [master, 1080, 0, 1080, 1350, 0, 0, 1080, 1350]]);
    pending.forEach((callback) => callback(new Blob(['jpeg'], { type: 'image/jpeg' })));
    const files = await exporting;
    assert.deepEqual(files.map((file) => file.name), ['instagram-2026-09-30-01.jpg', 'instagram-2026-09-30-02.jpg']);
    assert.ok(files.every((file) => file.type === 'image/jpeg'));
    await assert.rejects(exportInstagramSlides({ width: 100, height: 100 } as HTMLCanvasElement, '2026-09-30'));
  } finally { if (original) Object.defineProperty(globalThis, 'document', original); else Reflect.deleteProperty(globalThis, 'document'); }
});

test('share checks canShare with both files and treats AbortError as a silent cancellation', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const files = [new File(['a'], '01.jpg'), new File(['b'], '02.jpg')];
  let supported = true;
  let cancel = false;
  let shared = 0;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    canShare: (data: ShareData) => { assert.equal(data.files, files); return supported; },
    share: async (data: ShareData) => { assert.equal(data.files, files); shared++; if (cancel) throw new DOMException('Cancelled', 'AbortError'); },
  } });
  try {
    assert.equal(await shareInstagramFiles(files), 'shared');
    cancel = true; assert.equal(await shareInstagramFiles(files), 'cancelled');
    supported = false; assert.equal(await shareInstagramFiles(files), 'unavailable');
    assert.equal(shared, 2);
  } finally { if (original) Object.defineProperty(globalThis, 'navigator', original); else Reflect.deleteProperty(globalThis, 'navigator'); }
});
