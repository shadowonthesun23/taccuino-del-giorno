import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';
import { initializeSocialDate, loadSocialClientDay, startSocialClientLoad, SOCIAL_OPEN_ERROR, type SocialLoadEvent } from '../lib/social/client-day-load.ts';
import { SOCIAL_BOOTSTRAP_SCRIPT } from '../lib/social/client-bootstrap.ts';
import { localDevOrigins } from '../lib/local-dev-origins.ts';
import { getRomeDateIso } from '../lib/date-utils.ts';

const day = { date: '2026-09-30', data: {}, authorMetadata: {}, seasonalArtwork: null };
const fetcher = (implementation: (url: unknown, options?: RequestInit) => Response | Promise<Response>) => implementation as typeof fetch;
const flush = async () => { for (let index = 0; index < 12; index++) await Promise.resolve(); };

test('initial date uses the server ISO date without browser timezone/Intl recalculation', () => {
  const saved = Intl.DateTimeFormat;
  Intl.DateTimeFormat = (() => { throw new Error('Browser Intl unavailable'); }) as unknown as typeof Intl.DateTimeFormat;
  try {
    assert.equal(initializeSocialDate('2026-09-30'), '2026-09-30');
    assert.throws(() => initializeSocialDate('2026-02-30'), /initial_date_invalid/);
    assert.throws(() => initializeSocialDate('30/09/2026'), /initial_date_invalid/);
  } finally { Intl.DateTimeFormat = saved; }
  assert.equal(getRomeDateIso(new Date('2026-09-29T22:30:00Z')), '2026-09-30');
  assert.equal(getRomeDateIso(new Date('2026-01-01T23:30:00Z')), '2026-01-02');
});

test('fetch starts on a relative same-origin URL and diagnostics cover the complete load', async () => {
  const events: SocialLoadEvent[] = [];
  const calls: unknown[] = [];
  let loaded: unknown;
  let loading = true;
  startSocialClientLoad(day.date, {
    onDay: value => { loaded = value; }, onError: message => assert.fail(message),
    onFinished: () => { loading = false; }, onUnauthorized: () => assert.fail('Unexpected auth redirect'),
  }, { onEvent: event => events.push(event), fetcher: fetcher((url, options) => {
    calls.push(url);
    assert.equal(options?.credentials, 'same-origin');
    return Response.json(day);
  }) });
  await flush();
  assert.deepEqual(calls, ['/api/social/instagram/day?data=2026-09-30']);
  assert.deepEqual(loaded, day); assert.equal(loading, false);
  assert.deepEqual(events.map(event => event.stage), ['effect_entered', 'initial_date_ready', 'fetch_start', 'response_received', 'parsing_succeeded', 'state_updated']);
  assert.doesNotMatch(JSON.stringify(events), /authorMetadata|seasonalArtwork|token|cookie/);
});

test('missing AbortController does not prevent fetch from starting', async () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'AbortController')!;
  Object.defineProperty(globalThis, 'AbortController', { configurable: true, value: undefined });
  try {
    const result = await loadSocialClientDay(day.date, { fetcher: fetcher((_url, options) => {
      assert.equal(options?.signal, undefined);
      return Response.json(day);
    }) });
    assert.deepEqual(result, day);
  } finally { Object.defineProperty(globalThis, 'AbortController', saved); }
});

test('synchronous initialization and fetch errors show error and finish loading', async () => {
  for (const options of [
    { createController: () => { throw new Error('Initialization crash'); } },
    { fetcher: fetcher(() => { throw new Error('Synchronous fetch crash'); }) },
  ]) {
    let error = ''; let loading = true;
    startSocialClientLoad(day.date, { onDay: () => assert.fail(), onError: value => { error = value; },
      onFinished: () => { loading = false; }, onUnauthorized: () => assert.fail() }, { ...options, onEvent: () => {} });
    await flush();
    assert.equal(error, SOCIAL_OPEN_ERROR); assert.equal(loading, false);
  }
});

test('independent deadline ends loading even when fetch ignores abort or JSON parsing hangs', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  for (const mode of ['fetch', 'json']) {
    let error = ''; let loading = true;
    startSocialClientLoad(day.date, { onDay: () => assert.fail(), onError: value => { error = value; },
      onFinished: () => { loading = false; }, onUnauthorized: () => assert.fail() }, {
      timeoutMs: 25_000, createController: () => undefined, onEvent: () => {},
      fetcher: fetcher(() => mode === 'fetch' ? new Promise(() => {}) : { status: 200, ok: true, json: () => new Promise(() => {}) } as Response),
    });
    await flush();
    context.mock.timers.tick(25_000);
    await flush();
    assert.equal(error, SOCIAL_OPEN_ERROR); assert.equal(loading, false);
  }
});

test('invalid server payload and invalid initial date fail rather than rendering blank forever', async () => {
  await assert.rejects(loadSocialClientDay(day.date, { fetcher: fetcher(() => Response.json({ ...day, date: '2026-09-29' })) }), /Non riesco/);
  await assert.rejects(loadSocialClientDay('bad-date', { fetcher: fetcher(() => assert.fail('Fetch must not run')) }), /Non riesco/);
});

test('cleanup aborts the old request and ignores its later state update', async () => {
  let resolve!: (response: Response) => void;
  let signal: AbortSignal | undefined;
  const cleanup = startSocialClientLoad(day.date, { onDay: () => assert.fail(), onError: () => assert.fail(),
    onFinished: () => assert.fail(), onUnauthorized: () => assert.fail() }, {
    onEvent: () => {}, fetcher: fetcher((_url, options) => { signal = options?.signal as AbortSignal; return new Promise(done => { resolve = done; }); }),
  });
  cleanup(); assert.equal(signal?.aborted, true);
  resolve(Response.json(day)); await flush();
});

test('HTML watchdog replaces loading even when React never mounts, and leaves mounted clients alone', () => {
  for (const mounted of [false, true]) {
    const loading = { hidden: false, setAttribute: () => { loading.hidden = true; } };
    const failure = { hidden: true, removeAttribute: () => { failure.hidden = false; } };
    let timeout!: () => void;
    runInNewContext(SOCIAL_BOOTSTRAP_SCRIPT, {
      setTimeout: (callback: () => void, ms: number) => { assert.equal(ms, 25_000); timeout = callback; },
      document: { getElementById: (id: string) => id === 'social-client-root' ? { getAttribute: () => mounted ? 'true' : null }
        : id === 'social-initial-loading' ? loading : failure },
    });
    timeout();
    assert.equal(loading.hidden, !mounted); assert.equal(failure.hidden, mounted);
  }
});

test('Next development resource guard admits only current local interface addresses', () => {
  const interfaces = { en0: [{ address: '192.168.1.75' }, { address: '192.168.1.75' }], lo0: [{ address: '127.0.0.1' }, { address: '::1' }] };
  const allowed = localDevOrigins(interfaces);
  assert.deepEqual(allowed, ['192.168.1.75', '127.0.0.1', '[::1]']);
  const require = createRequire(import.meta.url);
  require('next/dist/server/node-environment-baseline.js');
  const { blockCrossSiteDEV } = require('next/dist/server/lib/router-utils/block-cross-site-dev.js');
  for (const [origin, expected] of [['http://192.168.1.75:3000', false], ['http://192.168.1.76:3000', true], ['https://evil.example', true]] as const) {
    const request = { url: '/_next/webpack-hmr', headers: { origin } };
    const response = { statusCode: 200, end: () => {} };
    assert.equal(blockCrossSiteDEV(request, response, allowed, '0.0.0.0'), expected);
    if (expected) assert.equal(response.statusCode, 403);
  }
});
