import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

test('shared preference restores a valid language, synchronizes listeners and preserves explicit language routes', () => {
  const source = readFileSync(new URL('../app/components/useLanguagePreference.ts', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  for (const pathname of ['/prototipo-mobile', '/', '/fr']) {
    let stored: string | null = 'DE', state = 'FR';
    const listeners = new Map<string, (event?: { key: string }) => void>();
    let effect: () => () => void = () => () => {};
    const exports: Record<string, unknown> = {};
    const window = { location: { pathname }, localStorage: {
      getItem: () => stored, setItem: (_key: string, value: string) => { stored = value; },
    }, addEventListener: (name: string, callback: (event?: { key: string }) => void) => listeners.set(name, callback),
    removeEventListener: (name: string) => listeners.delete(name),
    dispatchEvent: (event: { type: string }) => listeners.get(event.type)?.() };
    runInNewContext(code, { exports, window, Event, require: () => ({
      useState: () => [state, (value: string) => { state = value; }],
      useCallback: <T>(callback: T) => callback, useEffect: (callback: typeof effect) => { effect = callback; },
    }) });
    const [, select] = (exports.useLanguagePreference as (initial: string) => [string, (language: string) => void])('FR');
    const cleanup = effect();
    assert.equal(state, pathname === '/fr' ? 'FR' : 'DE');
    select('ES'); assert.equal(stored, 'ES'); assert.equal(state, 'ES');
    stored = 'PT'; listeners.get('storage')?.({ key: exports.LANGUAGE_STORAGE_KEY as string }); assert.equal(state, 'PT');
    stored = 'invalid'; assert.equal((exports.readLanguagePreference as () => string | null)(), null);
    cleanup(); assert.equal(listeners.size, 0);
  }
});
