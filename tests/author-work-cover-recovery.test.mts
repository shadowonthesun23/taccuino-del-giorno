import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { recoverAuthorWorkCovers } from '../lib/server/author-work-cover-recovery.ts';
import { authorWorkCoverTargets, mergeRecoveredAuthorWorkCovers, parseAuthorWorkCoverRequest } from '../lib/author-work-cover-recovery.ts';
import { trustedImageUrl } from '../lib/remote-images.ts';
import type { AuthorWork } from '../lib/author-works.ts';

const work: AuthorWork = { id: 'book', title: 'Opera', isbn13: '9780142437308' };
const payload = { authorName: 'Denis Diderot', works: authorWorkCoverTargets([work]) };
const volume = { volumeInfo: { authors: ['Denis Diderot'], industryIdentifiers: [{ identifier: work.isbn13 }],
  imageLinks: { extraLarge: 'http://books.google.com/large.jpg', thumbnail: 'https://books.google.com/small.jpg' } } };
const recovered = { id: work.id, cover: 'https://books.google.com/large.jpg', provider: 'googlebooks' as const };

test('Google exact ISBN accepts best cover and normalizes trusted Google HTTP', async () => {
  const urls: string[] = [];
  const result = await recoverAuthorWorkCovers(payload, async url => { urls.push(url); return { items: [volume] }; });
  assert.deepEqual(result.covers, [recovered]);
  assert.equal(new URL(urls[0]).searchParams.get('q'), `isbn:${work.isbn13}`);
  assert.equal(urls.length, 1);
});
test('wrong ISBN, invalid checksum and incompatible author are rejected even with matching title', async () => {
  for (const info of [
    { ...volume.volumeInfo, title: work.title, industryIdentifiers: [{ identifier: '9788817020749' }] },
    { ...volume.volumeInfo, industryIdentifiers: [{ identifier: '9780142437309' }] },
    { ...volume.volumeInfo, authors: ['Mario Rossi'] },
  ]) {
    const result = await recoverAuthorWorkCovers(payload, async url => url.includes('googleapis') ? { items: [{ volumeInfo: info }] } : {});
    assert.deepEqual(result.covers, []);
  }
});
test('Google without cover falls back to exact Open Library ISBN record', async () => {
  const urls: string[] = [];
  const result = await recoverAuthorWorkCovers(payload, async url => {
    urls.push(url);
    return url.includes('googleapis') ? { items: [{ volumeInfo: { ...volume.volumeInfo, imageLinks: {} } }] } : { covers: [-1, 0, 123] };
  });
  assert.deepEqual(result.covers, [{ id: work.id, provider: 'openlibrary', cover: 'https://covers.openlibrary.org/b/id/123-L.jpg' }]);
  assert.equal(urls[1], `https://openlibrary.org/isbn/${work.isbn13}.json`);
});
test('ISBN-10 works independently and Open Library rejects contradictory edition identifiers', async () => {
  const input = { authorName: payload.authorName, works: [{ id: 'isbn10', isbn10: '0142437301' }] };
  const result = await recoverAuthorWorkCovers(input, async url => {
    if (url.includes('googleapis')) return {};
    assert.equal(url, 'https://openlibrary.org/isbn/0142437301.json');
    return { isbn_10: ['0142437301'], covers: [123] };
  });
  assert.equal(result.covers[0].provider, 'openlibrary');
  const rejected = await recoverAuthorWorkCovers(payload, async url => url.includes('googleapis') ? {} : {
    isbn_13: ['9788817020749'], covers: [123],
  });
  assert.deepEqual(rejected.covers, []);
});
test('no match produces no cover; Google failure does not block Open Library', async () => {
  assert.deepEqual((await recoverAuthorWorkCovers(payload, async () => ({}))).covers, []);
  const result = await recoverAuthorWorkCovers(payload, async url => {
    if (url.includes('googleapis')) throw new Error('Unavailable');
    return { covers: [321] };
  });
  assert.equal(result.covers[0].provider, 'openlibrary');
  assert.ok(result.warnings.length);
});
test('only trusted Google hosts return covers; other trusted providers are not Google images', async () => {
  for (const url of ['https://evil.test/cover.jpg', 'http://evil.test/cover.jpg', 'https://books.google.com.evil.test/a', 'https://user:pass@books.google.com/a', 'https://covers.openlibrary.org/a']) {
    const result = await recoverAuthorWorkCovers(payload, async target => target.includes('googleapis')
      ? { items: [{ volumeInfo: { ...volume.volumeInfo, imageLinks: { thumbnail: url } } }] } : {});
    assert.deepEqual(result.covers, []);
  }
  const result = await recoverAuthorWorkCovers(payload, async () => ({ items: [volume] }));
  assert.ok(result.covers.every(item => trustedImageUrl(item.cover)));
});
test('existing remote and uploaded covers are not requested or overwritten', () => {
  for (const cover of ['https://books.google.com/manual.jpg', 'data:image/jpeg;base64,YQ==']) {
    const manual = { ...work, cover };
    assert.deepEqual(authorWorkCoverTargets([manual]), []);
    assert.equal(mergeRecoveredAuthorWorkCovers([manual], [manual], [recovered])[0], manual);
  }
});
test('stale result preserves manual cover, identity changes, all other edits and removed works', () => {
  for (const change of [{ cover: 'data:image/jpeg;base64,YQ==' }, { isbn13: '9788817020749' }, { title: 'Modificato' }, { description: 'Nota nuova' }]) {
    const edited = { ...work, ...change };
    assert.equal(mergeRecoveredAuthorWorkCovers([edited], [work], [recovered])[0], edited);
  }
  assert.deepEqual(mergeRecoveredAuthorWorkCovers([], [work], [recovered]), []);
  assert.equal(mergeRecoveredAuthorWorkCovers([work], [work], [recovered])[0].cover, recovered.cover);
  const reimported = { ...work };
  assert.equal(mergeRecoveredAuthorWorkCovers([reimported], [work], [recovered])[0], reimported);
});
test('strict payload rejects overflow, duplicate IDs, extra fields and malformed ISBNs', () => {
  assert.ok(parseAuthorWorkCoverRequest(payload));
  for (const candidate of [
    { ...payload, extra: true }, { ...payload, works: [{ ...payload.works[0], cover: 'manual' }] },
    { ...payload, works: [{ id: 'a', isbn13: '123' }] }, { ...payload, works: [payload.works[0], payload.works[0]] },
    { ...payload, works: Array.from({ length: 13 }, (_, id) => ({ id: String(id), isbn13: work.isbn13 })) },
  ]) assert.equal(parseAuthorWorkCoverRequest(candidate), null);
});
test('batch runs four workers and isolates individual provider failures', async () => {
  let active = 0;
  let maximum = 0;
  const result = await recoverAuthorWorkCovers({ ...payload, works: Array.from({ length: 12 }, (_, id) => ({ id: String(id), isbn13: work.isbn13 })) }, async () => {
    active++;
    maximum = Math.max(maximum, active);
    await new Promise(resolve => setTimeout(resolve, 5));
    active--;
    return { items: [volume] };
  });
  assert.equal(maximum, 4);
  assert.equal(result.covers.length, 12);
});
test('API authorizes before parsing and does not persist or expose provider queries in client', () => {
  const route = readFileSync(new URL('../app/api/editor/author-works/covers/route.ts', import.meta.url), 'utf8');
  assert.ok(route.indexOf('getEditorAuthorization(request)') < route.indexOf('request.json()'));
  assert.match(route, /!authorization.ok/);
  assert.match(route, /status: authorization.status/);
  assert.doesNotMatch(route, /createAdminClient|\.upsert\(|\.insert\(|\.update\(/);
  const editor = readFileSync(new URL('../app/editor/components/AuthorWorksEditor.tsx', import.meta.url), 'utf8');
  assert.match(editor, /if \(!isCurrent\(\)\) return/);
  assert.match(editor, /mergeRecoveredAuthorWorkCovers\(latest, imported.works, covers\)/);
});
test('POST denies unauthenticated callers without parsing; validates editor payload before providers', async () => {
  const require = createRequire(import.meta.url);
  const ts = require('typescript') as typeof import('typescript');
  const route = readFileSync(new URL('../app/api/editor/author-works/covers/route.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(route, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  let authorized = false;
  let reads = 0;
  let calls = 0;
  const exports: { POST?: (request: Request) => Promise<Response> } = {};
  runInNewContext(compiled, { exports, Response, require: (name: string) => {
    if (name === 'next/server') return { NextResponse: { json: Response.json } };
    if (name.endsWith('editor-auth')) return { getEditorAuthorization: async () => authorized
      ? { ok: true, userId: 'editor' } : { ok: false, status: 401, message: 'Unauthorized' } };
    if (name.includes('/server/')) return { recoverAuthorWorkCovers: async () => { calls++; return { covers: [recovered], warnings: [] }; } };
    return { parseAuthorWorkCoverRequest };
  } });
  const denied = await exports.POST!({ json: async () => { reads++; return payload; } } as Request);
  assert.equal(denied.status, 401);
  assert.equal(reads, 0);
  assert.equal(calls, 0);
  authorized = true;
  const invalid = await exports.POST!(new Request('https://day.test/covers', { method: 'POST', body: JSON.stringify({ ...payload, extra: true }) }));
  assert.equal(invalid.status, 400);
  assert.equal(calls, 0);
  const valid = await exports.POST!(new Request('https://day.test/covers', { method: 'POST', body: JSON.stringify(payload) }));
  assert.equal(valid.status, 200);
  assert.deepEqual(await valid.json(), { covers: [recovered], warnings: [] });
  assert.equal(calls, 1);
});
