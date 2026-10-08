import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { getAuthorSocialCardLayout } from '../app/lib/authorCardDesign.ts';
import { getAuthorShortPresentation } from '../lib/author-presentation.ts';
import { diderotAuthor } from './fixtures/diderot-author.ts';

const require = createRequire(import.meta.url);
const ts = require('typescript') as typeof import('typescript');
const { registerHooks } = require('node:module') as { registerHooks: (hooks: Record<string, unknown>) => void };
const root = new URL('..', import.meta.url);
const moduleUrl = (source: string) => `data:text/javascript,${encodeURIComponent(source)}`;
const state = { tables: [] as string[], metadataCalls: [] as string[],
  row: { data: diderotAuthor.date, autore_giorno: diderotAuthor.name, breve_descrizione: diderotAuthor.description, citazione: diderotAuthor.citation } };
Object.assign(globalThis, { authorExportDataTest: state });
// Execute the real component as a plain React tree. No DOM, browser or rasterization.
registerHooks({
  resolve(specifier: string, context: { parentURL?: string }, next: (s: string, c: unknown) => unknown) {
    const mocks: Record<string, string> = {
      react: 'export const useRef=()=>({current:null});export const useState=()=>[false,()=>{}];',
      'react/jsx-runtime': 'export const jsx=(type,props)=>({type,props});export const jsxs=jsx;',
      'lucide-react': 'export const Download="Download",EyeOff="EyeOff",Feather="Feather",Loader2="Loader2";',
      '@/lib/fonts': 'export const garamond={className:"garamond"},janeAust={className:"jane-aust"};',
      '@/lib/constants': 'export const SITE_WATERMARK="dayatlas.vercel.app";',
      '@/lib/public-urls': 'export const getCanonicalSiteLabel=()=>"dayatlas.vercel.app";',
      'next/server': 'export const NextResponse={json:(body,init)=>Response.json(body,init)};',
      '@supabase/supabase-js': 'export const createClient=()=>({from:(table)=>{const s=globalThis.authorExportDataTest;s.tables.push(table);const result={data:table==="contenuti_giornalieri"?s.row:null,error:null};const query={select:()=>query,eq:()=>query,single:async()=>result,maybeSingle:async()=>result};return query;}});',
      '@/lib/author-metadata': 'export const getAuthorMetadata=async(name)=>{globalThis.authorExportDataTest.metadataCalls.push(name);return {imageUrl:null,birthDate:"1713-10-05",deathDate:"1784-07-31",gender:"male"};};',
    };
    if (Object.hasOwn(mocks, specifier)) return next(moduleUrl(mocks[specifier]), context);
    if (specifier.startsWith('@/')) return next(new URL(`${specifier.slice(2)}.ts`, root).href, context);
    if (specifier.startsWith('.') && context.parentURL?.startsWith(root.href)) {
      const candidate = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(candidate)) return next(candidate.href, context);
    }
    return next(specifier, context);
  },
  load(url: string, context: unknown, next: (url: string, context: unknown) => unknown) {
    if (!url.endsWith('/AuthorExportCard.tsx')) return next(url, context);
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
    }).outputText };
  },
});
const { default: AuthorExportCard } = await import('../app/components/AuthorExportCard.tsx');
const { GET } = await import('../app/api/oggi/route.ts');
type Element = { props: { className?: string; children?: unknown; style?: Record<string, unknown>; [key: string]: unknown } };
function nodes(tree: unknown): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const element = tree as Element;
  return [element, ...nodes(element.props.children)];
}
function text(tree: unknown): string {
  if (typeof tree === 'string') return tree;
  if (Array.isArray(tree)) return tree.map(text).join('');
  return tree && typeof tree === 'object' && 'props' in tree ? text((tree as Element).props.children) : '';
}

for (const isDark of [false, true]) test(`real author export uses short text for content and geometry (${isDark ? 'dark' : 'light'})`, () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('Rendering must not fetch'); };
  try {
    const all = nodes(AuthorExportCard({
      autoreGiorno: diderotAuthor.name, breveDescrizione: diderotAuthor.description,
      authorMetadata: diderotAuthor.metadata, citazione: diderotAuthor.citation,
      dataIso: diderotAuthor.date, dataOdierna: '5 · X · 2026', isDark,
    }));
    const find = (className: string) => all.find(node => node.props.className?.split(' ').includes(className))!;
    const presentation = getAuthorShortPresentation(diderotAuthor.description, { authorName: diderotAuthor.name, date: diderotAuthor.date, metadata: diderotAuthor.metadata });
    const layout = getAuthorSocialCardLayout(diderotAuthor.citation.testo, presentation, diderotAuthor.name, false, '5 · X · 2026');
    assert.equal(text(find('author-social-description')), presentation);
    assert.equal(find('author-social-quote').props.style?.top, `${layout.quoteTop}px`);
    assert.equal(find('author-social-description').props.style?.WebkitLineClamp, undefined);
    assert.equal(find('author-social-description').props.style?.maxHeight, undefined);
    assert.equal(text(find('author-social-quote-copy')), diderotAuthor.citation.testo);
    assert.equal(text(find('author-social-quote-source')), diderotAuthor.citation.fonte);
  } finally { globalThis.fetch = originalFetch; }
});

test('real author export renders Jennifer Egan qualification before her anniversary', () => {
  const biography = 'Nata in questo giorno nel 1962, Jennifer Egan è una scrittrice statunitense nota per la sua prosa incisiva e la sperimentazione formale.';
  const presentation = 'Scrittrice statunitense nota per la sua prosa incisiva e la sperimentazione formale. Nata in questo giorno nel 1962.';
  const all = nodes(AuthorExportCard({
    autoreGiorno: 'Jennifer Egan', breveDescrizione: biography,
    citazione: diderotAuthor.citation, dataIso: '2026-10-05', dataOdierna: '5 · X · 2026', isDark: false,
  }));
  const find = (className: string) => all.find(node => node.props.className?.split(' ').includes(className))!;
  const layout = getAuthorSocialCardLayout(diderotAuthor.citation.testo, presentation, 'Jennifer Egan', false, '5 · X · 2026');
  assert.equal(text(find('author-social-description')), presentation);
  assert.equal(find('author-social-quote').props.style?.top, `${layout.quoteTop}px`);
  assert.equal(find('author-social-description').props.style?.WebkitLineClamp, undefined);
  assert.equal(find('author-social-description').props.style?.maxHeight, undefined);
});

test('Home response forwards already resolved metadata without extra lookups or rewriting the saved biography', async () => {
  const originalFetch = globalThis.fetch;
  const savedUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const savedKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const originalRow = JSON.stringify(state.row);
  globalThis.fetch = () => { throw new Error('Data test must not fetch'); };
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.test';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'public-test';
  try {
    state.tables = []; state.metadataCalls = [];
    const response = await GET(new Request(`http://localhost/api/oggi?data=${diderotAuthor.date}`));
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.breve_descrizione, diderotAuthor.description);
    assert.deepEqual(body.citazione, diderotAuthor.citation);
    assert.equal(body.autore_data_nascita, diderotAuthor.metadata.birthDate);
    assert.equal(body.autore_data_decesso, diderotAuthor.metadata.deathDate);
    assert.equal(body.autore_genere, diderotAuthor.metadata.gender);
    assert.deepEqual(state.metadataCalls, [diderotAuthor.name]);
    assert.deepEqual(state.tables, ['contenuti_giornalieri', 'editorial_media_overrides', 'editorial_content_overrides', 'author_works_collections']);
    assert.equal(JSON.stringify(state.row), originalRow);
  } finally {
    globalThis.fetch = originalFetch;
    if (savedUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = savedUrl;
    if (savedKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY; else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = savedKey;
  }
});
