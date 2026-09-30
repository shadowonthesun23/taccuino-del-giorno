import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import test, { beforeEach, after } from 'node:test';
import { safeNextPath } from '../lib/login.ts';

const require = createRequire(import.meta.url);
const { registerHooks } = require('node:module') as { registerHooks: (hooks: { resolve: (specifier: string, context: { parentURL?: string }, nextResolve: (specifier: string, context: unknown) => unknown) => unknown }) => unknown };
const root = new URL('..', import.meta.url);
const state = { valid: true, session: true, userId: 'editor-test', signedOut: false, cookieNames: [] as string[], credentials: null as unknown, secure: false };
Object.assign(globalThis, { loginTestState: state });
const mocks: Record<string, string> = {
  'server-only': '',
  '@supabase/ssr': `export const createServerClient=(url,key,options)=>({auth:{
    signInWithPassword:async(credentials)=>{const s=globalThis.loginTestState;s.credentials=credentials;s.secure=options.cookieOptions.secure;
      if(!s.valid)return {data:{session:null,user:null},error:{status:400,code:'invalid_credentials'}};
      if(s.session){options.cookies.setAll([0,1].map(i=>({name:'sb-test-auth-token.'+i,value:'private-cookie-'+i,options:{...options.cookieOptions,path:'/',maxAge:3600}})),{'cache-control':'private, no-store'});s.cookieNames=options.cookies.getAll().map(c=>c.name);}
      return {data:{session:s.session?{access_token:'private-token'}:null,user:{id:s.userId}},error:null};},
    signOut:async()=>{globalThis.loginTestState.signedOut=true;options.cookies.setAll([0,1].map(i=>({name:'sb-test-auth-token.'+i,value:'',options:{path:'/',maxAge:0}})),{});return {error:null};}
  }})`,
};
registerHooks({ resolve(specifier, context, nextResolve) {
  if (Object.hasOwn(mocks, specifier)) return nextResolve(`data:text/javascript,${encodeURIComponent(mocks[specifier])}`, context);
  if (specifier === './config' && context.parentURL?.endsWith('/lib/supabase/login.ts')) {
    return nextResolve(`data:text/javascript,${encodeURIComponent('export const getSupabasePublicConfig=()=>({url:"https://example.test",key:"public-test"});')}`, context);
  }
  if (specifier === 'next/server') return nextResolve(new URL('node_modules/next/server.js', root).href, context);
  if (specifier.startsWith('@/')) return nextResolve(new URL(`${specifier.slice(2)}.ts`, root).href, context);
  if (specifier.startsWith('.') && context.parentURL?.startsWith(root.href)) {
    const file = new URL(`${specifier}.ts`, context.parentURL);
    if (existsSync(file)) return nextResolve(file.href, context);
  }
  return nextResolve(specifier, context);
} });
const { POST } = await import('../app/auth/login/route.ts');
const { createLoginClient } = await import('../lib/supabase/login.ts');
const { NextRequest, NextResponse } = require('next/server.js') as typeof import('next/server');
const originalEnv = { editor: process.env.EDITOR_USER_ID, node: process.env.NODE_ENV };
beforeEach(() => {
  Object.assign(process.env, { EDITOR_USER_ID: 'editor-test', NODE_ENV: 'development' });
  Object.assign(state, { valid: true, session: true, userId: 'editor-test', signedOut: false, cookieNames: [], credentials: null });
});
after(() => {
  if (originalEnv.editor === undefined) delete process.env.EDITOR_USER_ID; else process.env.EDITOR_USER_ID = originalEnv.editor;
  if (originalEnv.node === undefined) Reflect.deleteProperty(process.env, 'NODE_ENV'); else Object.assign(process.env, { NODE_ENV: originalEnv.node });
});
function login(next = '/social', host = '192.168.1.42:3000', origin = `http://${host}`) {
  return new NextRequest('http://0.0.0.0:3000/auth/login', { method: 'POST', headers: { Host: host, Origin: origin, 'X-Forwarded-Host': host, 'X-Forwarded-Proto': 'http' },
    body: new URLSearchParams({ email: ' editor@example.test ', password: 'private-password', next }) });
}

test('next admits internal paths and rejects external, protocol-relative, backslash and control-character redirects', () => {
  for (const next of ['/social', '/social?data=2026-09-30', '/editor', '/studio']) assert.equal(safeNextPath(next), next);
  for (const next of ['//evil.example', 'https://evil.example', 'http://evil.example', '/\\evil.example', '/\n/evil.example', ' /social', null]) assert.equal(safeNextPath(next), '/editor');
});

test('valid login sends official Supabase cookie chunks and a relative HTTP 303 to each private route', async () => {
  for (const next of ['/social', '/social?data=2026-09-30', '/editor', '/studio']) {
    const response = await POST(login(next));
    assert.equal(response.status, 303); assert.equal(response.headers.get('location'), next);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const cookies = response.cookies.getAll();
    assert.deepEqual(cookies.map(c => c.name), ['sb-test-auth-token.0', 'sb-test-auth-token.1']);
    assert.ok(cookies.every(c => c.sameSite === 'lax' && !c.secure && c.path === '/'));
    assert.deepEqual(state.cookieNames, cookies.map(c => c.name));
    assert.deepEqual(state.credentials, { email: 'editor@example.test', password: 'private-password' });
  }
});

test('login accepts localhost, loopback and LAN without special IP treatment', async () => {
  for (const host of ['localhost:3000', '127.0.0.1:3000', '192.168.50.23:3000', '10.0.0.42:3000']) {
    assert.equal((await POST(login('/social', host))).headers.get('location'), '/social');
  }
  assert.equal((await POST(login('/social', 'localhost:3000', 'https://evil.example'))).status, 403);
  const missingOrigin = login(); missingOrigin.headers.delete('origin');
  assert.equal((await POST(missingOrigin)).status, 403);
});

test('incorrect credentials return to login without session cookies or password in the URL', async () => {
  state.valid = false;
  const response = await POST(login());
  assert.equal(response.status, 303); assert.deepEqual(response.cookies.getAll(), []);
  assert.match(response.headers.get('location')!, /error=invalid_credentials/);
  assert.doesNotMatch(response.headers.get('location')!, /private-password|editor%40/);
});

test('session missing, missing editor config and unauthorized users fail closed', async () => {
  state.session = false;
  assert.match((await POST(login())).headers.get('location')!, /error=no_session/);
  state.session = true; state.userId = 'other';
  const denied = await POST(login());
  assert.match(denied.headers.get('location')!, /error=denied/); assert.equal(state.signedOut, true);
  assert.ok(denied.cookies.getAll().every(c => c.maxAge === 0));
  delete process.env.EDITOR_USER_ID;
  assert.match((await POST(login())).headers.get('location')!, /error=not_configured/);
});

test('POST sanitizes forged next independently of the page and never redirects outside the app', async () => {
  for (const next of ['//evil.example', 'https://evil.example', 'http://evil.example', '/\\evil.example']) {
    assert.equal((await POST(login(next))).headers.get('location'), '/editor');
  }
});

test('production HTTPS retains secure lax cookies without a manual Domain', async () => {
  Object.assign(process.env, { NODE_ENV: 'production' });
  const request = login('/social', 'dayatlas.vercel.app', 'https://dayatlas.vercel.app');
  request.headers.set('x-forwarded-proto', 'https');
  const response = await POST(request);
  assert.equal(state.secure, true);
  assert.ok(response.cookies.getAll().every(c => c.secure && c.sameSite === 'lax' && !c.domain));
});

test('login adapter never suppresses response cookie write errors', async () => {
  const response = new NextResponse();
  response.cookies.set = () => { throw new Error('Cookie write failed'); };
  const client = createLoginClient(login(), response);
  await assert.rejects(client.auth.signInWithPassword({ email: 'editor@example.test', password: 'private-password' }), /Cookie write failed/);
});

test('server login diagnostics omit credentials, token and cookie values', async () => {
  const savedInfo = console.info;
  const logs: unknown[][] = [];
  console.info = (...values: unknown[]) => { logs.push(values); };
  try {
    await POST(login());
    const text = JSON.stringify(logs);
    assert.match(text, /sessionPresent.*true/); assert.match(text, /sb-test-auth-token/);
    assert.doesNotMatch(text, /private-password|private-cookie|private-token|editor@example/);
  } finally { console.info = savedInfo; }
});
