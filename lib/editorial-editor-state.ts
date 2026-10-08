import type { EditorialMediaDocument } from './editorial-media.ts';

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, stable(item)]));
  return value;
}

export function editorialDraftSignature(document: EditorialMediaDocument, scope: 'media' | 'share') {
  return JSON.stringify(stable(scope === 'media'
    ? { overrides: document.overrides, crops: document.crops }
    : { shareReveals: document.shareReveals ?? {}, shareStyles: document.shareStyles ?? {}, quotePortrait: document.quotePortrait ?? {} }));
}

export function confirmEditorDateChange(current: string, next: string, dirtyAreas: string[], busy: boolean, confirm: (message: string) => boolean) {
  if (current === next || busy) return false;
  return !dirtyAreas.length || confirm(`Ci sono modifiche non salvate in ${dirtyAreas.join(', ')} per il ${current}. Cambiando giornata verranno perse. Continuare con il ${next}?`);
}
