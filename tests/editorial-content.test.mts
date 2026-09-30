import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyEditorialContentOverrides,
  sanitizeEditorialContentOverrides,
} from '../lib/editorial-content.ts';

test('clears the generated source when a quote is overridden without a replacement source', () => {
  const overrides = sanitizeEditorialContentOverrides({
    citazione: {
      testo: 'Una citazione riscritta in redazione.',
    },
  });

  assert.deepEqual(overrides, {
    citazione: {
      testo: 'Una citazione riscritta in redazione.',
      fonte: '',
    },
  });

  const applied = applyEditorialContentOverrides({
    data_odierna: '1 settembre',
    autore_giorno: 'Blaise Cendrars',
    breve_descrizione: '',
    citazione: {
      testo: 'Testo automatico',
      autore: 'Blaise Cendrars',
      fonte: 'Prose du Transsibérien et de la petite Jehanne de France',
    },
    avvenimenti: [],
    parola_giorno: { parola: '', definizione: '', etimologia: '', esempio: '', nota: '' },
    santi: [],
    bibbia: { testo: '', fonte: '', nota: '' },
    poesia: { testo: '', autore: '', fonte: '', nota: '' },
    musica: { brano: '', autore: '', genere: '', motivo: '', chiave_ricerca: '' },
  }, overrides);

  assert.equal(applied.citazione.testo, 'Una citazione riscritta in redazione.');
  assert.equal(applied.citazione.fonte, '');
});

test('keeps an explicitly supplied source alongside a quote override', () => {
  assert.deepEqual(
    sanitizeEditorialContentOverrides({
      citazione: { testo: 'Un testo tradotto.', fonte: 'Edizione italiana' },
    }),
    { citazione: { testo: 'Un testo tradotto.', fonte: 'Edizione italiana' } },
  );
});

test('sanitizes outer quote marks in manually edited citation overrides', () => {
  const overrides = sanitizeEditorialContentOverrides({ citazione: { testo: ' “Testo citato.” ' } });
  assert.equal(overrides.citazione?.testo, 'Testo citato.');
});

test('sanitizes and applies an author description override', () => {
  const overrides = sanitizeEditorialContentOverrides({
    breve_descrizione: '  Una descrizione corretta dalla redazione.  ',
  });

  assert.deepEqual(overrides, {
    breve_descrizione: 'Una descrizione corretta dalla redazione.',
  });

  const applied = applyEditorialContentOverrides({
    data_odierna: '5 settembre',
    autore_giorno: 'Autore automatico',
    breve_descrizione: 'Descrizione automatica.',
    citazione: { testo: '', autore: '', fonte: '' },
    avvenimenti: [],
    parola_giorno: { parola: '', definizione: '', etimologia: '', esempio: '', nota: '' },
    santi: [],
    bibbia: { testo: '', fonte: '', nota: '' },
    poesia: { testo: '', autore: '', fonte: '', nota: '' },
    musica: { brano: '', autore: '', genere: '', motivo: '', chiave_ricerca: '' },
  }, overrides);

  assert.equal(applied.breve_descrizione, 'Una descrizione corretta dalla redazione.');
});

test('preserves an explicitly empty events list', () => {
  assert.deepEqual(
    sanitizeEditorialContentOverrides({ avvenimenti: ['  ', '\n'] }),
    { avvenimenti: [] },
  );
});

test('sanitizes saint overrides, removes empty entries, and caps at four', () => {
  const saints = Array.from({ length: 6 }, (_, index) => ({ nome: index === 1 ? '' : `Santo ${index}`, ruolo: '', anni: '', biografia: '' }));
  assert.equal(sanitizeEditorialContentOverrides({ santi: saints }).santi?.length, 4);
  assert.equal(sanitizeEditorialContentOverrides({ santi: [{ nome: '', ruolo: '', anni: '', biografia: '' }] }).santi, undefined);
});

test('a non-empty saint override replaces automatic saints, including an empty automatic list', () => {
  const override = sanitizeEditorialContentOverrides({ santi: [{ nome: 'Cornelio', ruolo: 'papa', anni: '253', biografia: 'Martire.' }] });
  const applied = applyEditorialContentOverrides({
    data_odierna: '16 settembre', autore_giorno: 'Autore', breve_descrizione: '',
    citazione: { testo: '', autore: '', fonte: '' }, avvenimenti: [],
    parola_giorno: { parola: '', definizione: '', etimologia: '', esempio: '', nota: '' }, santi: [],
    bibbia: { testo: '', fonte: '', nota: '' }, poesia: { testo: '', autore: '', fonte: '', nota: '' },
    musica: { brano: '', autore: '', genere: '', motivo: '', chiave_ricerca: '' },
  }, override);
  assert.deepEqual(applied.santi, override.santi);
});
