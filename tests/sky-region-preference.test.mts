import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

test('Ticket and atlas share one persisted preference with same-tab and cross-tab updates', () => {
  const storage = new Map<string, string>();
  const events = new EventTarget();
  let read!: () => string, serverRead!: () => string, unsubscribe!: () => void;
  let notifications = 0;
  const loaded = { exports: {} as { useSkyRegion: () => [string, (region: string) => void] } };
  const code = ts.transpileModule(readFileSync('app/components/useSkyRegion.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  runInNewContext(code, { exports: loaded.exports, module: loaded, Event,
    window: {
      localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) },
      addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events), dispatchEvent: events.dispatchEvent.bind(events),
    },
    require: (id: string) => {
      if (id === '@/lib/constants') return { SKY_REGION_STORAGE_KEY: 'taccuino-sky-region-v1' };
      assert.equal(id, 'react');
      return { useSyncExternalStore: (subscribe: (callback: () => void) => () => void, snapshot: () => string, server: () => string) => {
        read = snapshot; serverRead = server; unsubscribe = subscribe(() => notifications++); return snapshot();
      } };
    },
  });
  const [initial, select] = loaded.exports.useSkyRegion();
  assert.equal(initial, 'center');
  select('north');
  assert.equal(storage.get('taccuino-sky-region-v1'), 'north');
  assert.equal(read(), 'north');
  assert.equal(serverRead(), 'center');
  assert.equal(notifications, 1);
  storage.set('taccuino-sky-region-v1', 'south');
  events.dispatchEvent(Object.assign(new Event('storage'), { key: 'taccuino-sky-region-v1' }));
  assert.equal(read(), 'south');
  assert.equal(notifications, 2);
  events.dispatchEvent(Object.assign(new Event('storage'), { key: 'unrelated' }));
  assert.equal(notifications, 2);
  unsubscribe();
  select('center');
  assert.equal(notifications, 2);
});
