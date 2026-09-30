import assert from 'node:assert/strict';
import test from 'node:test';
import { isSameOriginRequest } from '../lib/editor-origin.ts';

const requestUrl = 'http://localhost:3000/api/editorial-media';
const bindUrl = 'http://0.0.0.0:3000/api/social/instagram/thought';

test('accepts an exact origin when request headers are not supplied', () => {
  assert.equal(isSameOriginRequest('http://localhost:3000', requestUrl), true);
  assert.equal(isSameOriginRequest('https://dayatlas.vercel.app', 'https://dayatlas.vercel.app/api/editor'), true);
});

test('uses actual Host for localhost, loopback, arbitrary LAN and IPv6 independently of bind address', () => {
  for (const host of ['localhost:3000', '127.0.0.1:3000', '192.168.1.42:3000', '192.168.50.91:3000', '10.0.0.12:3000', '[::1]:3000']) {
    for (const internalUrl of [bindUrl, 'http://127.0.0.1:3000/api/social/instagram/thought']) {
      assert.equal(isSameOriginRequest('http://' + host, internalUrl, new Headers({ host })), true, host);
      assert.equal(isSameOriginRequest('http://' + host, internalUrl, new Headers({ host, 'x-forwarded-host': host, 'x-forwarded-proto': 'http' })), true, host);
    }
  }
});

test('uses forwarded host without Host and forwarded protocol behind HTTPS termination', () => {
  assert.equal(isSameOriginRequest('http://192.168.1.42:3000', bindUrl, new Headers({ 'x-forwarded-host': '192.168.1.42:3000', 'x-forwarded-proto': 'http' })), true);
  assert.equal(isSameOriginRequest('https://dayatlas.vercel.app', 'http://internal:3000/api/editor', new Headers({ host: 'dayatlas.vercel.app', 'x-forwarded-host': 'dayatlas.vercel.app', 'x-forwarded-proto': 'https' })), true);
  assert.equal(isSameOriginRequest('https://dayatlas.vercel.app:443', bindUrl, new Headers({ host: 'dayatlas.vercel.app', 'x-forwarded-host': 'dayatlas.vercel.app:443', 'x-forwarded-proto': 'https' })), true);
});

test('rejects different origins, ports and protocols even between local addresses', () => {
  const headers = new Headers({ host: '192.168.1.42:3000', 'x-forwarded-proto': 'http' });
  for (const origin of ['http://192.168.1.43:3000', 'http://192.168.1.42:3001', 'https://192.168.1.42:3000', 'http://localhost:3000', 'http://example.com:3000']) {
    assert.equal(isSameOriginRequest(origin, bindUrl, headers), false, origin);
  }
  assert.equal(isSameOriginRequest('http://127.0.0.1:3000', requestUrl, new Headers({ host: 'localhost:3000' })), false);
});

test('keeps production cross-origin protection despite an internal request hostname', () => {
  const headers = new Headers({ host: 'dayatlas.vercel.app', 'x-forwarded-host': 'dayatlas.vercel.app', 'x-forwarded-proto': 'https' });
  assert.equal(isSameOriginRequest('https://dayatlas.vercel.app', 'http://internal:3000/api/editor', headers), true);
  for (const origin of ['https://attacker.example', 'https://dayatlas.vercel.app.attacker.example', 'http://dayatlas.vercel.app', 'https://dayatlas.vercel.app:8443']) {
    assert.equal(isSameOriginRequest(origin, 'http://internal:3000/api/editor', headers), false, origin);
  }
});

test('rejects ambiguous, conflicting or malformed forwarding headers instead of overriding Host', () => {
  const cases: Record<string, string>[] = [
    { host: 'localhost:3000', 'x-forwarded-host': 'attacker.example' },
    { host: 'localhost:3000', 'x-forwarded-host': 'localhost:3000, attacker.example' },
    { host: 'localhost:3000', 'x-forwarded-proto': 'http, https' },
    { host: 'localhost:3000', 'x-forwarded-proto': 'ftp' },
    { host: 'attacker.example@localhost:3000' }, { host: 'localhost:3000/path' },
  ];
  for (const values of cases) assert.equal(isSameOriginRequest('http://localhost:3000', bindUrl, new Headers(values)), false);
  assert.equal(isSameOriginRequest('http://attacker.example', bindUrl, new Headers({ host: 'localhost:3000', 'x-forwarded-host': 'attacker.example' })), false);
});

test('preserves missing-Origin behavior and rejects null, malformed and non-origin URLs', () => {
  assert.equal(isSameOriginRequest(null, requestUrl), true);
  for (const origin of ['null', 'not an origin', 'http://localhost:3000/path', 'http://localhost:3000?query', 'http://localhost:3000#hash', 'http://user:password@localhost:3000']) {
    assert.equal(isSameOriginRequest(origin, requestUrl), false, origin);
  }
});
