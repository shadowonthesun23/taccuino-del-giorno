import assert from 'node:assert/strict';
import test from 'node:test';
import { loadDailyTranslation } from '../lib/daily-translation-client.ts';
import { sanitizeManualDayContent } from '../lib/manual-day.ts';
import type { DatiTaccuino } from '../lib/types.ts';

const day = (date: string): DatiTaccuino => ({ data: date, data_odierna: date, ...sanitizeManualDayContent({
  autore_giorno: 'Italo Calvino', breve_descrizione: 'Biografia', tema_guida: 'Il filo del giorno',
  citazione: { testo: 'Pensiero', autore: 'Calvino', fonte: 'Opera' },
  parola_giorno: { parola: 'Diafano', definizione: 'Luce', etimologia: 'Greco', esempio: '', nota: '' },
  santi: [], bibbia: { testo: 'Testo', fonte: 'Riferimento', nota: '' },
  poesia: { testo: 'Versi', autore: 'Poeta', fonte: 'Titolo', nota: '' },
  musica: { brano: 'Brano', autore: 'Musicista', genere: '', motivo: 'Motivo', chiave_ricerca: 'Originale' }, avvenimenti: ['Evento'],
}) });

test('shared translation deduplicates requests, caches by source and retains untranslated fields', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (_url, init) => {
    calls++;
    const body = JSON.parse(String(init?.body));
    assert.equal(body.targetLang, 'EN');
    return Response.json({ traduzioni: body.testi.map((text: string) => `EN ${text}`) });
  };
  try {
    const source = day('2026-10-15');
    assert.equal(await loadDailyTranslation(source, 'IT'), source);
    const [a, b] = await Promise.all([loadDailyTranslation(source, 'EN'), loadDailyTranslation(source, 'EN')]);
    assert.equal(calls, 1); assert.deepEqual(a, b); assert.equal(a.parola_giorno.parola, 'EN Diafano');
    assert.equal(a.musica.chiave_ricerca, 'Originale'); assert.equal(a.bibbia.fonte, 'Riferimento');
    const refreshed = { ...source, foto_autore_url: 'updated-image' };
    assert.equal((await loadDailyTranslation(refreshed, 'EN')).foto_autore_url, 'updated-image');
    assert.equal(calls, 1);
    await loadDailyTranslation({ ...source, breve_descrizione: 'Correzione editoriale' }, 'EN');
    assert.equal(calls, 2);
  } finally { globalThis.fetch = originalFetch; }
});

test('failed or incomplete translations are not cached and can be retried', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (_url, init) => {
    calls++;
    if (calls === 1) return new Response('', { status: 503 });
    if (calls === 2) return Response.json({ traduzioni: ['Incomplete'] });
    return Response.json({ traduzioni: JSON.parse(String(init?.body)).testi });
  };
  try {
    const source = day('2026-10-10');
    await assert.rejects(loadDailyTranslation(source, 'FR'));
    await assert.rejects(loadDailyTranslation(source, 'FR'));
    assert.equal((await loadDailyTranslation(source, 'FR')).autore_giorno, source.autore_giorno);
    assert.equal(calls, 3);
  } finally { globalThis.fetch = originalFetch; }
});
