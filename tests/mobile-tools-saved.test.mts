import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchPublicArchive, getSavedCards, persistSavedCards, toggleSavedCardItems } from '../lib/archive-utils.ts';

test('saved identity is shared by Home and prototype; toggling preserves other sections and metadata', () => {
  const quote = { date: '2026-10-15', section: 'citazione' as const, title: 'Citazione di Italo Calvino', excerpt: 'Testo', source: 'Fonte' };
  const word = { ...quote, section: 'parola' as const, title: 'Diafano' };
  const initial = toggleSavedCardItems([], word, 1);
  const saved = toggleSavedCardItems(initial, quote, 2);
  assert.deepEqual(saved[0], { ...quote, id: '2026-10-15:citazione', savedAt: 2 });
  assert.deepEqual(toggleSavedCardItems(saved, quote, 3), initial);
  const full = Array.from({ length: 80 }, (_, index) => ({ ...saved[0], id: `other-${index}` }));
  assert.equal(toggleSavedCardItems(full, word).length, 80);
});

test('persistence notifies same-tab subscribers after writing the existing storage key', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const values = new Map<string, string>();
  const events: string[] = [];
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    localStorage: { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) },
    dispatchEvent: (event: Event) => { assert.equal(values.size, 1); events.push(event.type); },
  } });
  try {
    const saved = toggleSavedCardItems([], { date: '2026-10-15', section: 'parola', title: 'Diafano', excerpt: 'Definizione' }, 1);
    persistSavedCards(saved);
    assert.deepEqual(getSavedCards(), saved);
    assert.deepEqual([...values.keys()], ['taccuino-saved-cards-v1']);
    assert.deepEqual(events, ['day-atlas:saved-cards-change']);
  } finally {
    if (original) Object.defineProperty(globalThis, 'window', original);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('archive loader uses the existing API, passes cancellation and rejects an unavailable archive', async () => {
  const original = globalThis.fetch;
  const controller = new AbortController();
  globalThis.fetch = (async (url, options) => {
    assert.equal(url, '/api/archivio');
    assert.equal(options?.signal, controller.signal);
    return Response.json([{ data: '2026-10-15', autore_giorno: 'Italo Calvino' }]);
  }) as typeof fetch;
  try {
    assert.equal((await fetchPublicArchive(controller.signal))[0].autore_giorno, 'Italo Calvino');
    globalThis.fetch = (async () => new Response(null, { status: 503 })) as typeof fetch;
    await assert.rejects(fetchPublicArchive(), /Archivio non disponibile/);
  } finally { globalThis.fetch = original; }
});
