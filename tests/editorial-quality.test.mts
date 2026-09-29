import assert from 'node:assert/strict';
import test from 'node:test';
import { EDITORIAL_SECTIONS, EDITORIAL_MEDIA_FIELDS } from '../lib/editorial-order.ts';
import { evaluateDailyEditorialQuality, editorialQualityStatus, editorialQualityStateLabel, editorialQualityWindowStart, normalizeEditorialMusicIdentity, type EditorialQualityContext, type EditorialQualityIssue } from '../lib/editorial-quality.ts';
import { sanitizeManualDayContent } from '../lib/manual-day.ts';
import type { EditorialSectionId } from '../lib/editorial-order.ts';

const clean = () => sanitizeManualDayContent({
  autore_giorno: 'Autrice verificata',
  breve_descrizione: 'Una scrittrice che ha raccontato la vita quotidiana con precisione e sensibilità, offrendo nei suoi romanzi uno sguardo attento alle relazioni umane e alla società del proprio tempo.',
  citazione: { testo: 'Una citazione breve con una fonte dichiarata.', autore: 'Autrice verificata', fonte: 'Titolo dell’opera, Editore, 1980' },
  parola_giorno: { parola: 'Ascolto', definizione: 'Attenzione alle parole altrui.', etimologia: 'Dal latino.', esempio: 'Prestare ascolto.', nota: 'Un gesto quotidiano.' },
  poesia: { testo: Array.from({ length: 8 }, (_, i) => `Verso ${i + 1} della poesia verificata`).join('\n'), autore: 'Poeta verificato', fonte: 'Titolo della raccolta', nota: '' },
  bibbia: { testo: Array.from({ length: 12 }, (_, i) => `Riga ${i + 1} del passaggio biblico`).join('\n'), fonte: 'Proverbi 2,1-12 — CEI 2008', nota: '' },
  santi: [{ nome: 'San Girolamo', biografia: 'Scrittore e traduttore della Bibbia.', ruolo: 'Dottore della Chiesa', anni: '347–420' }],
  avvenimenti: ['1980 — Un avvenimento storico con una descrizione sufficientemente articolata.'],
  musica: { brano: 'Nuovo brano', autore: 'Compositore nuovo', genere: '', motivo: '', chiave_ricerca: '' },
  keyword_arte_en: 'autumn landscape',
  traccia_giorno: { enabled: false },
});
const context: EditorialQualityContext = { date: '2026-09-29', mode: 'manual', recentMusic: [], musicHistoryStatus: 'available' };
const section = (content: ReturnType<typeof clean>, id: EditorialSectionId, ctx = context) => evaluateDailyEditorialQuality(content, ctx).sections.find((entry) => entry.section === id)!;
const has = (content: ReturnType<typeof clean>, id: EditorialSectionId, code: string, ctx = context) => section(content, id, ctx).issues.some((issue) => issue.code === code);

test('the canonical content and media order has one shared definition', () => {
  assert.deepEqual(EDITORIAL_SECTIONS.map(({ label }) => label), ['Autore', 'Citazione', 'Parola', 'Poesia', 'Bibbia', 'Santo', 'Accadde oggi', 'Traccia del giorno', 'Musica', 'Arte']);
  assert.deepEqual(EDITORIAL_MEDIA_FIELDS.map(({ id }) => id), ['autore', 'santi', 'musica', 'apod', 'opera']);
  assert.deepEqual(evaluateDailyEditorialQuality(clean(), context).sections.map(({ section }) => section), EDITORIAL_SECTIONS.map(({ id }) => id));
});

test('a complete daily draft is OK and evaluating it never mutates the content', () => {
  const draft = clean();
  const before = structuredClone(draft);
  assert.deepEqual(evaluateDailyEditorialQuality(draft, context).totals, { ok: 10, warning: 0, error: 0, incomplete: 0 });
  assert.deepEqual(draft, before);
  assert.equal(section(draft, 'author').status, 'ok');
  draft.autore_giorno = ''; draft.breve_descrizione = '';
  assert.equal(section(draft, 'author').status, 'incomplete');
});

test('quote source, length and technical residue are reported without truncation', () => {
  const draft = clean(); draft.citazione.fonte = ''; draft.citazione.testo = 'Parola '.repeat(46);
  assert.ok(has(draft, 'quote', 'quote_missing_source'));
  assert.ok(has(draft, 'quote', 'quote_too_long'));
  for (const source of ['ISBN 9788845970139', '<b>Fonte</b>', '{"source":"Opera"}']) {
    draft.citazione.fonte = source;
    assert.ok(has(draft, 'quote', 'quote_dirty_source'));
  }
  draft.citazione.fonte = 'Un’opera, Adelphi, ISBN 9788845970139';
  assert.equal(has(draft, 'quote', 'quote_dirty_source'), false);
});

test('word definition is essential while etymology, example and note are warnings', () => {
  const draft = clean(); draft.parola_giorno.definizione = '';
  assert.equal(section(draft, 'word').status, 'incomplete');
  draft.parola_giorno.etimologia = ''; draft.parola_giorno.esempio = ''; draft.parola_giorno.nota = '';
  assert.equal(section(draft, 'word').issues.filter(({ severity }) => severity === 'warning').length, 3);
  draft.parola_giorno.parola = 'undefined';
  assert.ok(has(draft, 'word', 'word_placeholder'));
});

test('poem uses existing identity guards and keeps a four-verse stanza advisory', () => {
  const draft = clean();
  for (const author of ['Anonimo', 'Anonymous', 'autore ignoto', 'Tradizione popolare']) {
    draft.poesia.autore = author;
    assert.equal(section(draft, 'poem').status, 'error');
    assert.ok(has(draft, 'poem', 'poem_anonymous'));
  }
  draft.poesia.autore = 'Poeta verificato'; draft.poesia.fonte = '';
  assert.ok(has(draft, 'poem', 'poem_missing_source'));
  draft.poesia.fonte = 'Padre nostro';
  assert.ok(has(draft, 'poem', 'poem_liturgical'));
  draft.poesia.fonte = 'Raccolta';
  for (const count of [3, 4, 6, 7, 8, 11]) {
    draft.poesia.testo = Array.from({ length: count }, () => 'Un verso con parole della poesia').join('\n');
    assert.equal(section(draft, 'poem').status, count < 5 || count > 10 ? 'warning' : 'ok');
    assert.equal(section(draft, 'poem').issues.some(({ severity }) => severity === 'error'), false);
  }
});

test('bible checks missing references, explicit line count and the existing CEI parser', () => {
  const draft = clean(); draft.bibbia.fonte = '';
  assert.ok(has(draft, 'bible', 'bible_missing_source'));
  draft.bibbia.fonte = 'Proverbi 2,1–12 (CEI 2008)'; draft.bibbia.testo = 'Una sola riga';
  assert.ok(has(draft, 'bible', 'bible_too_short'));
  assert.equal(has(draft, 'bible', 'bible_invalid_reference'), false);
  draft.bibbia.fonte = 'Riferimento senza capitolo';
  assert.ok(has(draft, 'bible', 'bible_invalid_reference'));
});

test('a partial final CEI verse with its edition suffix does not trigger a reference warning', () => {
  const draft = clean();
  draft.bibbia.fonte = '1 Corinzi 13,4-8a — CEI';
  assert.equal(section(draft, 'bible').status, 'ok');
  assert.equal(has(draft, 'bible', 'bible_invalid_reference'), false);
});

test('saint biography is essential and missing role is a warning', () => {
  const draft = clean(); draft.santi[0].biografia = '';
  assert.ok(has(draft, 'saints', 'saint_missing_biography'));
  draft.santi[0].biografia = 'Biografia'; draft.santi[0].ruolo = '';
  assert.equal(section(draft, 'saints').status, 'warning');
  assert.ok(has(draft, 'saints', 'saint_missing_role'));
  draft.santi = [];
  assert.equal(section(draft, 'saints').status, 'incomplete');
  draft.santi = [{ nome: 'Santi Michele, Gabriele e Raffaele', ruolo: 'Arcangeli', anni: '', biografia: 'Gli Arcangeli della tradizione cristiana.' }];
  assert.equal(section(draft, 'saints').status, 'ok');
});

test('events detect an empty list, missing year and exact normalized duplicates', () => {
  const draft = clean(); draft.avvenimenti = [];
  assert.equal(section(draft, 'events').status, 'incomplete');
  draft.avvenimenti = ['Un evento storico con una lunga descrizione', 'Un evento storico con una lunga descrizione.'];
  assert.ok(has(draft, 'events', 'event_missing_year'));
  assert.ok(has(draft, 'events', 'event_duplicate'));
});

test('disabled trace is OK while enabled traces require a renderable image', () => {
  const draft = clean(); assert.equal(section(draft, 'trace').status, 'ok');
  draft.traccia_giorno = { enabled: true, title: 'Documento', type: 'Fotografia', dateLabel: '1920', source: 'Wikimedia Commons' };
  assert.ok(has(draft, 'trace', 'trace_missing_image'));
  assert.ok(has(draft, 'trace', 'trace_missing_source_link'));
  draft.traccia_giorno.imageUrl = 'https://upload.wikimedia.org/example.jpg'; draft.traccia_giorno.linkUrl = 'https://commons.wikimedia.org/wiki/File:Example.jpg';
  assert.equal(section(draft, 'trace').status, 'ok');
  draft.traccia_giorno.imageUrl = 'javascript:alert(1)';
  assert.equal(section(draft, 'trace').status, 'error');
});

test('music compares unsaved drafts against exact title and author identities and date windows', () => {
  const draft = clean(); draft.musica.brano = 'Prélude, op. 1'; draft.musica.autore = 'Frédéric Chopin';
  const ctx = { ...context, recentMusic: [
    { date: '2026-09-17', title: 'PRELUDE OP 1', author: 'Frederic Chopin' },
    { date: '2026-09-10', title: 'Altro', author: 'Frederic Chopin' },
    { date: '2026-09-01', title: 'Ancora altro', author: 'Frederic Chopin' },
    { date: '2026-07-15', title: 'Un quarto brano', author: 'Frederic Chopin' },
    { date: '2026-09-29', title: 'Prélude op 1', author: 'Frederic Chopin' },
    { date: '2026-01-01', title: 'Prélude op 1', author: 'Frederic Chopin' },
  ] };
  const report = section(draft, 'music', ctx);
  assert.match(report.issues.find(({ code }) => code === 'music_recent_track')!.message, /12 giorni/u);
  assert.match(report.issues.find(({ code }) => code === 'music_recent_composer')!.message, /3 volte/u);
  assert.match(report.issues.find(({ code }) => code === 'music_frequent_composer')!.message, /4 volte/u);
  draft.musica.autore = 'Un altro compositore';
  assert.equal(section(draft, 'music', ctx).status, 'ok');
  assert.notEqual(normalizeEditorialMusicIdentity('Johann Sebastian Bach'), normalizeEditorialMusicIdentity('J. S. Bach'));
  assert.equal(section(draft, 'music', { ...ctx, musicHistoryStatus: 'unavailable' }).status, 'warning');
});

test('art keyword is required only for manual days and aggregation has stable precedence', () => {
  const draft = clean(); draft.keyword_arte_en = '';
  assert.equal(section(draft, 'art').status, 'incomplete');
  assert.equal(section(draft, 'art', { ...context, mode: 'automatic' }).status, 'ok');
  const make = (severity: EditorialQualityIssue['severity']): EditorialQualityIssue => ({ section: 'quote', code: severity, severity, message: severity });
  assert.equal(editorialQualityStatus([make('incomplete'), make('warning')]), 'warning');
  assert.equal(editorialQualityStatus([make('warning'), make('error')]), 'error');
  assert.equal(editorialQualityStatus([make('incomplete')]), 'incomplete');
  draft.poesia.autore = 'Anonimo'; draft.citazione.testo = 'Parola '.repeat(46);
  assert.deepEqual(evaluateDailyEditorialQuality(draft, context).totals, { ok: 7, warning: 1, error: 1, incomplete: 1 });
  assert.equal(editorialQualityStateLabel(section(draft, 'poem')), '! 1 errore');
  assert.equal(editorialQualityWindowStart('2026-09-29'), '2026-07-01');
});
