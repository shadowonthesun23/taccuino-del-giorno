import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getCanonicalBaseUrl, getCanonicalSiteLabel, getCanonicalDayUrl, getHomeDayEntry, getHomeDayNavigationUrl,
  getCanonicalMuseumUrl, getPublicDayPath, getPublicMuseumPath, getPublicShareUrl, isoToPublicDaySlug, isValidIsoDay,
  parsePublicDayPath, publicDaySlugToIso, PUBLIC_DAY_SECTIONS,
} from '../lib/public-urls.ts';
import { scheduleDayArrival } from '../lib/day-navigation.ts';

test('ISO and public slugs roundtrip across all twelve Italian months', () => {
  const months = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  for (const [index, month] of months.entries()) {
    const iso = `2026-${String(index + 1).padStart(2, '0')}-05`;
    assert.equal(isoToPublicDaySlug(iso), `5-${month}-2026`);
    assert.equal(publicDaySlugToIso(`5-${month}-2026`), iso);
  }
  for (const [iso, slug] of [['2026-01-01', '1-gennaio-2026'], ['2026-12-31', '31-dicembre-2026'], ['2024-02-29', '29-febbraio-2024'], ['0001-01-01', '1-gennaio-0001'], ['0099-12-31', '31-dicembre-0099']] as const) {
    assert.equal(isoToPublicDaySlug(iso), slug);
    assert.equal(publicDaySlugToIso(slug), iso);
  }
});

test('Impossible dates, invalid years/months and malformed/noncanonical slugs are rejected', () => {
  for (const date of ['2026-02-29', '2026-02-30', '1900-02-29', '2100-02-29', '2026-04-31', '2026-00-01', '2026-13-01', '2026-01-00', '0000-01-01', '10000-01-01', '2026-1-1', '26-10-05', '2026-10-05x', ' 2026-10-05']) {
    assert.equal(isValidIsoDay(date), false, date);
    assert.throws(() => isoToPublicDaySlug(date));
  }
  assert.equal(isValidIsoDay('2000-02-29'), true);
  for (const slug of ['29-febbraio-2026', '31-aprile-2026', '5-october-2026', '5-Ottobre-2026', '05-ottobre-2026', '0-ottobre-2026', '32-ottobre-2026', '5-ottobre-0000', '5-ottobre-26', '5-ottobre-10000', '2026-10-05', '5--ottobre-2026', '5-ottobre-2026/poesia', '5-ottobre-2026 ', '', null, undefined]) {
    assert.equal(publicDaySlugToIso(slug), null, String(slug));
  }
});

test('Dated routes accept only a valid day and one supported Italian section', () => {
  assert.deepEqual(parsePublicDayPath('/5-ottobre-2026'), { date: '2026-10-05' });
  for (const section of Object.keys(PUBLIC_DAY_SECTIONS) as (keyof typeof PUBLIC_DAY_SECTIONS)[]) {
    const path = `/5-ottobre-2026/${section}`;
    assert.equal(getPublicDayPath('2026-10-05', section), path);
    assert.deepEqual(parsePublicDayPath(path), { date: '2026-10-05', section });
    assert.equal(getHomeDayEntry(`http://192.168.1.75:3000${path}`).anchor, PUBLIC_DAY_SECTIONS[section]);
  }
  for (const path of ['/31-febbraio-2026', '/5-ottobre-2026/quote', '/5-ottobre-2026/santi', '/5-ottobre-2026/citazione/extra', '/bad', '/5-ottobre-2026//parola']) assert.equal(parsePublicDayPath(path), null);
});

test('Museum routes roundtrip as a dated destination without changing existing section routes', () => {
  const museumPath = '/11-ottobre-2026/museo';
  assert.equal(getPublicMuseumPath('2026-10-11'), museumPath);
  assert.deepEqual(parsePublicDayPath(museumPath), { date: '2026-10-11', section: 'museo' });
  assert.deepEqual(getHomeDayEntry(`https://dayatlas.vercel.app${museumPath}`), { date: '2026-10-11' });
  assert.equal(getCanonicalMuseumUrl('2026-10-11'), `https://dayatlas.vercel.app${museumPath}`);
  assert.equal(getHomeDayNavigationUrl(`https://dayatlas.vercel.app${museumPath}?preview=1`, '2026-10-12'), 'https://dayatlas.vercel.app/12-ottobre-2026/museo?preview=1');
  assert.equal(getHomeDayNavigationUrl('https://dayatlas.vercel.app/11-ottobre-2026/poesia', '2026-10-12'), 'https://dayatlas.vercel.app/12-ottobre-2026');
  for (const path of ['/11-ottobre-2026/museo/extra', '/31-febbraio-2026/museo', '/11-ottobre-2026/Museo']) assert.equal(parsePublicDayPath(path), null);
});

test('Explicit route date wins over query/client state, while old date/hash links resolve to the same ISO and anchor', () => {
  const entry = { date: '2026-10-05', section: 'citazione' } as const;
  assert.deepEqual(getHomeDayEntry('http://localhost:3000/5-ottobre-2026/citazione?data=2026-01-01#parola', entry), { date: '2026-10-05', anchor: 'citazione' });
  assert.deepEqual(getHomeDayEntry('http://localhost:3000/?data=2026-10-05#citazione'), { date: '2026-10-05', anchor: 'citazione' });
  assert.deepEqual(getHomeDayEntry('http://localhost:3000/?data=2026-10-05#santi'), { date: '2026-10-05', anchor: 'santi' });
  assert.deepEqual(getHomeDayEntry('http://localhost:3000/?data=2026-10-05#avvenimenti'), { date: '2026-10-05', anchor: 'avvenimenti' });
  assert.deepEqual(getHomeDayEntry('http://localhost:3000/'), { date: null });
  assert.deepEqual(getHomeDayEntry('http://localhost:3000/?data=broken#unexpected'), { date: null });
});

test('Archive navigation on a dated page updates the public path; local origins, previews and legacy locale flows remain local', () => {
  assert.equal(getHomeDayNavigationUrl('http://localhost:3000/5-ottobre-2026/citazione?previewTrace=1', '2026-09-12', 'parola'), 'http://localhost:3000/12-settembre-2026/parola?previewTrace=1');
  assert.equal(getHomeDayNavigationUrl('http://localhost:3000/5-ottobre-2026/parola', null, undefined, '2026-10-06'), 'http://localhost:3000/6-ottobre-2026');
  assert.equal(getHomeDayNavigationUrl('http://localhost:3000/5-ottobre-2026/parola', '2026-01-01'), 'http://localhost:3000/1-gennaio-2026');
  assert.equal(getHomeDayNavigationUrl('http://192.168.1.75:3000/en?data=2026-10-05', '2026-09-12'), 'http://192.168.1.75:3000/en?data=2026-09-12');
  assert.equal(getHomeDayNavigationUrl('http://localhost:3000/?data=2026-10-05#citazione', '2026-10-05', 'citazione'), 'http://localhost:3000/?data=2026-10-05#citazione');
});

test('Canonical base is configurable but never accepts HTTP, local/LAN hosts, IPs, credentials or URL suffixes', () => {
  assert.equal(getCanonicalBaseUrl('https://www.dayatlas.example'), 'https://www.dayatlas.example');
  assert.equal(getCanonicalBaseUrl('https://www.dayatlas.example/'), 'https://www.dayatlas.example');
  for (const base of ['', 'broken', 'http://dayatlas.vercel.app', 'http://localhost:3000', 'https://localhost:3000', 'https://127.0.0.1', 'https://192.168.1.75:3000', 'https://10.0.0.1', 'https://[::1]', 'https://dayatlas.local', 'https://dev.localhost', 'https://user:secret@example.com', 'https://example.com/path', 'https://example.com/?data=x', 'https://example.com/#x']) {
    assert.equal(getCanonicalBaseUrl(base), 'https://dayatlas.vercel.app', base);
  }
  assert.equal(getCanonicalDayUrl('2026-10-05'), 'https://dayatlas.vercel.app/5-ottobre-2026');
  for (const [type, section] of [['poem', 'poesia'], ['bible', 'bibbia'], ['quote', 'citazione'], ['word', 'parola']] as const) {
    assert.equal(getPublicShareUrl(type, '2026-10-05'), `https://dayatlas.vercel.app/5-ottobre-2026/${section}`);
  }
});

test('Printed website label uses the configured canonical base while functional sharing still points to the dated section', () => {
  const previous = process.env.NEXT_PUBLIC_DAY_ATLAS_BASE_URL;
  process.env.NEXT_PUBLIC_DAY_ATLAS_BASE_URL = 'https://www.dayatlas.example';
  try {
    assert.equal(getCanonicalSiteLabel(), 'www.dayatlas.example');
    assert.equal(getCanonicalBaseUrl(), 'https://www.dayatlas.example');
    assert.equal(getPublicShareUrl('quote', '2026-10-08'), 'https://www.dayatlas.example/8-ottobre-2026/citazione');
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_DAY_ATLAS_BASE_URL; else process.env.NEXT_PUBLIC_DAY_ATLAS_BASE_URL = previous;
  }
});

function navigationHarness(reduced: boolean) {
  let ready!: () => void;
  const fonts = new Promise<void>(resolve => { ready = resolve; });
  const frames = new Map<number, FrameRequestCallback>();
  let index = 0, mounted = false, arrivals = 0;
  const calls: unknown[] = [];
  const doc = { fonts: { ready: fonts }, getElementById: (id: string) => mounted ? { scrollIntoView: (options: unknown) => calls.push({ id, options }) } : null } as unknown as Document;
  const win = {
    requestAnimationFrame: (callback: FrameRequestCallback) => { frames.set(++index, callback); return index; },
    cancelAnimationFrame: (id: number) => frames.delete(id), matchMedia: () => ({ matches: reduced }),
    scrollTo: (options: unknown) => calls.push(options),
  } as unknown as Window;
  const flush = () => { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback(0)); };
  return { doc, win, ready, calls, flush, mount: () => { mounted = true; }, arrived: () => { arrivals++; }, count: () => arrivals };
}

test('Section arrival waits for fonts and committed frames, respects reduced motion and consumes one arrival', async () => {
  for (const reduced of [false, true]) {
    const h = navigationHarness(reduced);
    scheduleDayArrival('parola', h.arrived, h.doc, h.win);
    h.flush(); assert.equal(h.calls.length, 0);
    h.mount(); h.ready(); await Promise.resolve();
    h.flush(); assert.equal(h.calls.length, 0);
    h.flush();
    assert.deepEqual(h.calls, [{ id: 'parola', options: { behavior: reduced ? 'auto' : 'smooth', block: 'start' } }]);
    assert.equal(h.count(), 1);
  }
});

test('Cancelled/stale arrivals never scroll; the bare day opens at the top', async () => {
  const h = navigationHarness(false);
  const cancel = scheduleDayArrival('citazione', h.arrived, h.doc, h.win);
  h.ready(); await Promise.resolve(); h.flush(); cancel(); h.mount(); h.flush();
  assert.deepEqual(h.calls, []); assert.equal(h.count(), 0);
  const top = navigationHarness(true);
  scheduleDayArrival(undefined, top.arrived, top.doc, top.win);
  top.ready(); await Promise.resolve(); top.flush(); top.flush();
  assert.deepEqual(top.calls, [{ top: 0, behavior: 'auto' }]);
});
