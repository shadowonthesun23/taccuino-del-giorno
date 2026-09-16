import assert from 'node:assert/strict';
import test from 'node:test';
import { finalizeGeneratedPoem } from '../lib/finalize-generated-poem.ts';

const data = { poesia: { testo: 'falsa Città vecchia', autore: 'Poeta', fonte: 'Opera', nota: 'nota' }, parola_giorno: { parola: 'soglia' } };
const verified = (text: string) => ({ status: 'verified' as const, sourceName: 'Wikisource', sourceUrl: 'https://it.wikisource.org/wiki/Opera', matchedText: text, verificationMethod: 'fixture', reason: 'ok' });
const unverified = { status: 'unverified' as const, sourceName: 'Wikisource', sourceUrl: 'https://it.wikisource.org', matchedText: null, verificationMethod: 'fixture', reason: 'not_found' };
const technical = { status: 'error' as const, sourceName: 'Wikisource', sourceUrl: 'https://it.wikisource.org', matchedText: null, verificationMethod: 'fixture', reason: 'offline' };

test('verified poetry persists only Wikisource matchedText', async () => {
  const result = await finalizeGeneratedPoem(data, { verifyPoem: async () => verified('testo verificato') });
  assert.equal(result.poesia.testo, 'testo verificato');
});

test('unverified poetry gets exactly one repair and then fails closed if still unverified', async () => {
  let repairs = 0;
  await assert.rejects(() => finalizeGeneratedPoem(data, {
    verifyPoem: async () => unverified,
    repairPoem: async () => { repairs++; return { ...data.poesia, testo: 'altra proposta' }; },
  }));
  assert.equal(repairs, 1);
});

test('technical Wikisource errors do not trigger repair', async () => {
  let repairs = 0;
  await assert.rejects(() => finalizeGeneratedPoem(data, { verifyPoem: async () => technical, repairPoem: async () => { repairs++; return data.poesia; } }));
  assert.equal(repairs, 0);
});

test('one repair can change only poetry and its verified text is authoritative', async () => {
  let calls = 0;
  const result = await finalizeGeneratedPoem({ ...data, tema_guida: 'memoria' }, {
    verifyPoem: async () => calls++ === 0 ? unverified : verified('matched repair'),
    repairPoem: async () => ({ testo: 'repair', autore: 'Nuovo', fonte: 'Nuova opera', nota: 'nuova nota' }),
  });
  assert.equal(result.poesia.testo, 'matched repair');
  assert.equal(result.tema_guida, 'memoria');
});
