import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import test from 'node:test';

const {
  activeAnnotations,
  annotationKey,
  annotationMode,
  annotationTarget,
  isRenderableAnnotation,
  occurrenceAtSelection,
  occurrenceStart,
  replaceAnnotationSet,
  sanitizeAnnotationSets,
  validateAutomaticProposals,
  validateManualAnnotation,
} = await import('../lib/annotations.ts');

const root = new URL('../', import.meta.url);
const day = {
  breve_descrizione: 'La memoria custodisce la memoria delle città.',
  citazione: { testo: 'La luce salva il ricordo.', autore: 'Autore', fonte: 'Opera' },
  avvenimenti: ['1901: Una invenzione cambia la vita.'],
  parola_giorno: { parola: 'soglia', definizione: 'Il confine tra ombra e luce.', etimologia: '', esempio: 'Attraversa la soglia.', nota: 'La soglia apre una storia.' },
  santi: [{ nome: 'Santo', ruolo: '', anni: '', biografia: 'La speranza attraversa il tempo.' }],
  poesia: { testo: 'La notte custodisce\nla luce lontana.', autore: '', fonte: '', nota: 'La notte ritorna.' },
  bibbia: { testo: 'Una parola di pace.', fonte: '', nota: 'La pace resta.' },
  musica: { brano: '', autore: '', genere: '', motivo: 'La melodia cerca il silenzio.', chiave_ricerca: '' },
  traccia_giorno: { enabled: true, description: 'Una immagine della città.' },
} as unknown as Parameters<typeof annotationTarget>[0];

const underline = { target: 'breve_descrizione', text: 'memoria', occurrence: 0, style: 'underline' } as const;
const highlight = { target: 'citazione.testo', text: 'luce', occurrence: 0, style: 'highlight' } as const;

test('off hides saved annotations, auto and manual show only their own set in Italian', () => {
  const annotations = { auto: [underline], manual: [highlight] };
  assert.deepEqual(activeAnnotations({ ...day, annotation_mode: 'off', annotations }, 'IT'), []);
  assert.deepEqual(activeAnnotations({ ...day, annotation_mode: 'auto', annotations }, 'IT'), [underline]);
  assert.deepEqual(activeAnnotations({ ...day, annotation_mode: 'manual', annotations }, 'IT'), [highlight]);
  assert.deepEqual(activeAnnotations({ ...day, annotation_mode: 'auto', annotations }, 'EN'), []);
  assert.equal(annotationMode('unexpected'), 'off');
});

test('short phrases and repeated text resolve to their exact occurrence', () => {
  const source = 'la memoria e la memoria viva';
  const second = source.lastIndexOf('la memoria');
  assert.equal(occurrenceAtSelection(source, second, second + 'la memoria'.length), 1);
  assert.equal(occurrenceStart(source, 'la memoria', 1), second);
  assert.equal(occurrenceStart(source, 'la memoria', 2), -1);
  assert.equal(validateManualAnnotation(day, { ...underline, text: 'La memoria', occurrence: 0 })?.text, 'La memoria');
  assert.equal(validateManualAnnotation(day, { ...underline, occurrence: 1 })?.occurrence, 1);
  assert.equal(occurrenceAtSelection(source, 0, 0), -1);
  assert.equal(occurrenceAtSelection(' '.repeat(5), 0, 5), -1);
  assert.equal(occurrenceAtSelection('x'.repeat(81), 0, 81), -1);
});

test('stale text, unknown targets, invalid styles and absent occurrences are rejected', () => {
  assert.equal(isRenderableAnnotation({ ...day, breve_descrizione: 'Testo modificato.' }, underline), false);
  assert.equal(validateManualAnnotation(day, { ...underline, target: 'source_url' }), null);
  assert.equal(validateManualAnnotation(day, { ...underline, style: 'circle' }), null);
  assert.equal(validateManualAnnotation(day, { ...underline, occurrence: 7 }), null);
  assert.equal(annotationTarget(day, 'traccia_giorno.description')?.text, 'Una immagine della città.');
});

test('automatic proposals discard individual errors, duplicates and excess marks without failing', () => {
  const proposals = [
    underline,
    underline,
    { ...underline, text: 'custodisce', occurrence: 0 }, // same card
    highlight,
    { target: 'avvenimenti.0', text: 'invenzione', style: 'highlight' },
    { target: 'parola_giorno.definizione', text: 'confine', style: 'highlight' }, // third highlight
    { target: 'parola_giorno.esempio', text: 'soglia', style: 'underline' },
    { target: 'santi.0.biografia', text: 'speranza', style: 'underline' },
    { target: 'poesia.nota', text: 'notte', style: 'underline' },
    { target: 'bibbia.nota', text: 'pace', style: 'underline' },
    { target: 'musica.motivo', text: 'silenzio', style: 'underline' }, // seventh
    { target: 'unknown', text: 'luce', style: 'underline' },
    { target: 'citazione.testo', text: 'luce', style: 'double' },
  ];
  const valid = validateAutomaticProposals(day, proposals);
  assert.equal(valid.length, 6);
  assert.equal(valid.filter((item) => item.style === 'highlight').length, 2);
  assert.equal(valid.filter((item) => item.target.startsWith('parola_giorno.')).length, 1);
  assert.equal(new Set(valid.map(annotationKey)).size, valid.length);
  assert.equal(valid.some((item) => item.target === 'unknown'), false);
  assert.deepEqual(validateAutomaticProposals(day, [{ target: 'unknown', text: 'x', style: 'underline' }]), []);
});

test('switching modes and regenerating auto preserve manual work and saved sets', () => {
  const initial = sanitizeAnnotationSets({ auto: [underline], manual: [highlight] });
  assert.deepEqual(replaceAnnotationSet(initial, 'auto', []), { auto: [], manual: [highlight] });
  assert.deepEqual(replaceAnnotationSet(initial, 'manual', []), { auto: [underline], manual: [] });
  for (const mode of ['off', 'auto', 'manual'] as const) {
    assert.deepEqual(sanitizeAnnotationSets({ ...initial, mode }), initial);
  }
});

test('web overlay is excluded from card export and old prototype is absent', () => {
  const overlay = readFileSync(new URL('app/components/AnnotatedText.tsx', root), 'utf8');
  const ink = readFileSync(new URL('app/components/AnnotatedText.module.css', root), 'utf8');
  const card = readFileSync(new URL('app/components/Card.tsx', root), 'utf8');
  const home = readFileSync(new URL('app/components/NotebookHome.tsx', root), 'utf8');
  assert.match(overlay, /data-export-ignore/);
  assert.match(overlay, /range\.getClientRects\(\)/);
  assert.match(ink, /#9B3A32/);
  assert.match(ink, /rgba\(232, 190, 48, 0\.48\)/);
  assert.match(card, /data-export-ignore/);
  assert.doesNotMatch(home, /FiloDelGiornoPrototype/);
  assert.equal(existsSync(new URL('app/components/FiloDelGiornoPrototype.tsx', root)), false);
});
