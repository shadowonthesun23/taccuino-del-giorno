import assert from 'node:assert/strict';
import test from 'node:test';
import { createPrototypeArchiveCache } from '../app/prototipo-mobile/prototype-archive-cache.ts';
import type { ArchivioItem } from '../lib/types.ts';

const rows: ArchivioItem[] = [{ data: '2026-10-16', autore_giorno: 'Oscar Wilde' }];

test('opening, mounting and reopening the archive share one index request', async () => {
  let calls = 0;
  let complete!: (value: ArchivioItem[]) => void;
  const cache = createPrototypeArchiveCache(() => {
    calls++;
    return new Promise(resolve => { complete = resolve; });
  });
  assert.equal(cache.peek(), null);
  const prefetch = cache.load();
  assert.equal(cache.load(), prefetch);
  await Promise.resolve();
  assert.equal(calls, 1);
  // The result remains useful even if the sheet closes before it arrives.
  complete(rows);
  await prefetch;
  assert.equal(cache.peek(), rows);
  assert.equal(await cache.load(), rows);
  assert.equal(calls, 1);
});

test('stale rows stay visible during revalidation and after a transient failure', async () => {
  let clock = 0;
  let calls = 0;
  const cache = createPrototypeArchiveCache(async () => {
    calls++;
    if (calls === 2) throw new Error('offline');
    return rows;
  }, () => clock);
  await cache.load();
  clock = 5 * 60_000;
  const refresh = cache.load();
  assert.equal(cache.peek(), rows);
  await assert.rejects(refresh, /offline/);
  assert.equal(cache.peek(), rows);
  await cache.load();
  assert.equal(calls, 3);
});

test('a failed cold request can be retried, and a new Rome day invalidates the index', async () => {
  let day = '2026-10-16';
  let calls = 0;
  const cache = createPrototypeArchiveCache(async () => {
    if (++calls === 1) throw new Error('offline');
    return rows;
  }, () => 0, () => day);
  await assert.rejects(cache.load(), /offline/);
  assert.equal(cache.peek(), null);
  await cache.load();
  day = '2026-10-17';
  assert.equal(cache.peek(), null);
  await cache.load();
  assert.equal(calls, 3);
});

test('a request from the previous day cannot overwrite the current index', async () => {
  let day = '2026-10-16';
  let finishOld!: (value: ArchivioItem[]) => void;
  const updated = [{ data: '2026-10-17', autore_giorno: 'Arthur Miller' }];
  const cache = createPrototypeArchiveCache(() => day === '2026-10-16'
    ? new Promise(resolve => { finishOld = resolve; }) : Promise.resolve(updated), () => 0, () => day);
  const old = cache.load();
  await Promise.resolve();
  day = '2026-10-17';
  await cache.load();
  finishOld(rows);
  await old;
  assert.equal(cache.peek(), updated);
});
