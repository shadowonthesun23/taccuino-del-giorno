import assert from 'node:assert/strict';
import test from 'node:test';
import { finalizeGeneratedPoem } from '../lib/finalize-generated-poem.ts';
import { verifyPoemWithWikisource } from '../lib/content-verifier/wikisource.ts';

const data = {
  autore_giorno: 'Autore verificato', breve_descrizione: 'Descrizione',
  citazione: { testo: 'Citazione', autore: 'Autore verificato', fonte: 'Fonte' }, tema_guida: 'memoria',
  parola_giorno: { parola: 'soglia', definizione: 'def', etimologia: 'et', esempio: 'es', nota: 'nota' },
  santi: [{ nome: 'Cornelio', ruolo: 'papa', anni: '253', biografia: 'martire' }],
  bibbia: { testo: 'CEI', fonte: 'Proverbi', nota: 'nota bibbia' },
  musica: { brano: 'Brano', autore: 'Musicista', genere: 'folk', motivo: 'motivo', chiave_ricerca: 'Musicista Brano' },
  avvenimenti: ['1900: evento'], keyword_arte_en: 'memory',
  poesia: { testo: 'falsa Città vecchia', autore: 'Poeta', fonte: 'Opera', nota: 'nota' },
};
const verified = (text: string) => ({ status: 'verified' as const, sourceName: 'Wikisource', sourceUrl: 'https://it.wikisource.org/wiki/Opera', matchedText: text, verificationMethod: 'fixture', reason: 'ok' });
const unverified = { status: 'unverified' as const, sourceName: 'Wikisource', sourceUrl: 'https://it.wikisource.org', matchedText: null, verificationMethod: 'fixture', reason: 'not_found' };
const technical = { status: 'error' as const, sourceName: 'Wikisource', sourceUrl: 'https://it.wikisource.org', matchedText: null, verificationMethod: 'fixture', reason: 'offline' };
const wikisourceHtml = '<div class="ws-header"><a href="/wiki/Autore:Giovanni_Pascoli">Giovanni Pascoli</a></div><div class="poem">Al mio cantuccio, donde non sento<br>se non le reste brusir del grano.</div>';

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
  const beforeNonPoetry = { ...data, poesia: undefined };
  const afterNonPoetry = { ...result, poesia: undefined };
  assert.deepEqual(afterNonPoetry, beforeNonPoetry);
});

test('Wikisource verifies the structured author and rejects a different author', async () => {
  const fetchFixture = async (input: string | URL | Request) => String(input).includes('action=query')
    ? new Response(JSON.stringify({ query: { pages: [{ pageid: 1, title: 'Lora' }] } }), { status: 200 })
    : new Response(JSON.stringify({ parse: { pageid: 1, title: "L'ora", text: wikisourceHtml } }), { status: 200 });
  const correct = await verifyPoemWithWikisource({ text: 'Al mio cantuccio, donde non sento', author: 'Giovanni Pascoli', source: 'L’ora' }, { fetch: fetchFixture });
  assert.equal(correct.status, 'verified');
  const wrong = await verifyPoemWithWikisource({ text: 'Al mio cantuccio, donde non sento', author: 'Autore diverso', source: 'L’ora' }, { fetch: fetchFixture });
  assert.equal(wrong.status, 'unverified');
  assert.equal(wrong.reason, 'candidate_author_mismatch');
});
