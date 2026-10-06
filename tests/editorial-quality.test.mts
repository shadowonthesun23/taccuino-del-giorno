import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { EDITORIAL_SECTIONS, EDITORIAL_MEDIA_FIELDS } from '../lib/editorial-order.ts';
import { evaluateDailyEditorialQuality, editorialQualityStatus, editorialQualityStateLabel, editorialQualityWindowStart, normalizeEditorialMusicIdentity, type EditorialQualityContext, type EditorialQualityIssue } from '../lib/editorial-quality.ts';
import { sanitizeManualDayContent } from '../lib/manual-day.ts';
import type { EditorialSectionId } from '../lib/editorial-order.ts';
import { isGenericEditorialProse, isTautologicalDefinition, normalizeEditorialIdentity, parseEditorialTraceDates } from '../lib/editorial-heuristics.ts';
import { buildEditorialQualityHistory } from '../lib/editorial-quality-history.ts';
import { buildEditorialReviewText } from '../lib/editorial-dossier.ts';

const clean = () => sanitizeManualDayContent({
  autore_giorno: 'Autrice verificata',
  breve_descrizione: 'Una scrittrice che ha raccontato la vita quotidiana con precisione e sensibilità, offrendo nei suoi romanzi uno sguardo attento alle relazioni umane e alla società del proprio tempo.',
  citazione: { testo: 'Una citazione breve con una fonte dichiarata.', autore: 'Autrice verificata', fonte: 'Titolo dell’opera, Editore, 1980' },
  parola_giorno: { parola: 'Ascolto', definizione: 'Attenzione alle parole altrui.', etimologia: 'Dal latino auscultare, prestare attenzione con l’orecchio.', esempio: 'Prestare ascolto.', nota: 'Un gesto quotidiano.' },
  poesia: { testo: Array.from({ length: 8 }, (_, i) => `Verso ${i + 1} della poesia verificata`).join('\n'), autore: 'Poeta verificato', fonte: 'Titolo della raccolta', nota: '' },
  bibbia: { testo: Array.from({ length: 12 }, (_, i) => `Riga ${i + 1} del passaggio biblico`).join('\n'), fonte: 'Proverbi 2,1-12 — CEI 2008', nota: '' },
  santi: [{ nome: 'San Girolamo', biografia: 'A Betlemme tradusse la Bibbia in latino, confrontando i manoscritti greci ed ebraici e dedicandosi allo studio delle Scritture.', ruolo: 'Dottore della Chiesa', anni: '347–420' }],
  avvenimenti: ['1980 — Un avvenimento storico con una descrizione sufficientemente articolata.'],
  musica: { brano: 'Nuovo brano', autore: 'Compositore nuovo', genere: '', motivo: '', chiave_ricerca: '' },
  keyword_arte_en: 'autumn landscape',
  traccia_giorno: { enabled: false },
});
const context: EditorialQualityContext = { date: '2026-09-29', mode: 'manual', recentMusic: [], musicHistoryStatus: 'available' };
const section = (content: ReturnType<typeof clean>, id: EditorialSectionId, ctx = context) => evaluateDailyEditorialQuality(content, ctx).sections.find((entry) => entry.section === id)!;
const has = (content: ReturnType<typeof clean>, id: EditorialSectionId, code: string, ctx = context) => section(content, id, ctx).issues.some((issue) => issue.code === code);

test('the canonical content and media order has one shared definition', () => {
  assert.deepEqual(EDITORIAL_SECTIONS.map(({ label }) => label), ['Figura', 'Citazione', 'Parola', 'Poesia', 'Bibbia', 'Santo', 'Accadde oggi', 'Traccia del giorno', 'Musica', 'Arte']);
  assert.deepEqual(EDITORIAL_MEDIA_FIELDS.map(({ id }) => id), ['autore', 'santi', 'musica', 'apod', 'opera']);
  assert.deepEqual(evaluateDailyEditorialQuality(clean(), context).sections.map(({ section }) => section), EDITORIAL_SECTIONS.map(({ id }) => id));
});

test('a complete daily draft is OK and evaluating it never mutates the content', () => {
  const draft = clean();
  const before = structuredClone(draft);
  assert.deepEqual(evaluateDailyEditorialQuality(draft, context).totals, { ok: 10, warning: 0, error: 0, incomplete: 0, suggestion: 0 });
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
    assert.equal(section(draft, 'poem').status, count < 4 ? 'suggestion' : count > 10 ? 'warning' : 'ok');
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

test('saint biography is essential when present; absent saints remain optional', () => {
  const draft = clean(); draft.santi[0].biografia = '';
  assert.ok(has(draft, 'saints', 'saint_missing_biography'));
  draft.santi[0].biografia = 'Biografia'; draft.santi[0].ruolo = '';
  assert.equal(section(draft, 'saints').status, 'warning');
  assert.ok(has(draft, 'saints', 'saint_missing_role'));
  draft.santi = [];
  assert.equal(section(draft, 'saints').status, 'ok');
  draft.santi = [{ nome: 'Santi Michele, Gabriele e Raffaele', ruolo: 'Arcangeli', anni: '', biografia: 'Michele, Gabriele e Raffaele sono messaggeri e protettori nella tradizione biblica.' }];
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
  draft.traccia_giorno.imageUrl = 'https://upload.wikimedia.org/example.jpg'; draft.traccia_giorno.linkUrl = 'https://commons.wikimedia.org/wiki/File:Example.jpg'; draft.traccia_giorno.dateLabel = '29 settembre 1920';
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
  assert.equal(section(draft, 'music', { ...ctx, musicHistoryStatus: 'unavailable' }).status, 'ok');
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
  assert.deepEqual(evaluateDailyEditorialQuality(draft, context).totals, { ok: 7, warning: 0, error: 1, incomplete: 1, suggestion: 1 });
  assert.equal(editorialQualityStateLabel(section(draft, 'poem')), '! 1 errore');
  assert.equal(editorialQualityWindowStart('2026-09-29'), '2026-07-01');
});

test('broad words are advisory while precise words are accepted', () => {
  const draft = clean();
  for (const lemma of ['Amore', 'anima', 'bellezza', 'coraggio', 'coscienza', 'destino', 'fede', 'giustizia', 'identità', 'libertà', 'memoria', 'responsabilità', 'scelta', 'speranza', 'tempo', 'verità', 'vita', 'solitudine']) {
    draft.parola_giorno.parola = lemma;
    const issue = section(draft, 'word').issues.find(({ code }) => code === 'word_generic')!;
    assert.equal(issue.severity, 'warning');
    assert.equal(issue.category, 'editorial');
    assert.match(issue.message, /molto ampia e frequente/u);
    assert.doesNotMatch(issue.message, /vietata/u);
  }
  for (const lemma of ['Retaggio', 'Alterità', 'Sodalità', 'Sineddoche']) {
    draft.parola_giorno.parola = lemma;
    assert.equal(has(draft, 'word', 'word_generic'), false);
  }
});

test('word matches only a supplied near-exact theme, without stemming or synonyms', () => {
  const draft = clean(); draft.parola_giorno.parola = 'Alterità';
  assert.ok(has(draft, 'word', 'word_matches_theme', { ...context, theme: 'L’alterità' }));
  for (const theme of ['', 'Incontro con l’alterità', 'Differenza', 'Alterare']) {
    assert.equal(has(draft, 'word', 'word_matches_theme', { ...context, theme }), false);
  }
});

test('word history compares reliable typographic equivalents and names the latest date', () => {
  const draft = clean(); draft.parola_giorno.parola = 'Alterità';
  const ctx: EditorialQualityContext = { ...context, recentWords: [
    { date: '2026-09-12', word: 'alterita' }, { date: '2026-09-28', word: '«ALTERITÀ»' },
    { date: context.date, word: 'Alterità' }, { date: '2026-09-31', word: 'Alterità' },
  ] };
  assert.match(section(draft, 'word', ctx).issues.find(({ code }) => code === 'word_recent_repeat')!.message, /«Alterità».*28 settembre 2026/u);
  assert.equal(has(draft, 'word', 'word_recent_repeat', { ...context, recentWords: [{ date: '2026-06-30', word: 'Alterità' }] }), false);
  draft.parola_giorno.parola = 'L’ascolto';
  assert.ok(has(draft, 'word', 'word_recent_repeat', { ...context, recentWords: [{ date: '2026-09-28', word: "l'ascolto" }] }));
  draft.parola_giorno.parola = 'Sodalità';
  assert.equal(has(draft, 'word', 'word_recent_repeat', { ...context, recentWords: [{ date: '2026-09-28', word: 'Solidarietà' }] }), false);
});

test('tautologies, naked etymology labels and repeated examples are conservative warnings', () => {
  const draft = clean(); draft.parola_giorno.parola = 'Ascolto';
  draft.parola_giorno.definizione = 'Ascolto è l’atto di ascolto.';
  assert.ok(has(draft, 'word', 'word_tautological_definition'));
  draft.parola_giorno.definizione = 'Ascolto è attenzione rivolta alle parole altrui.';
  assert.equal(has(draft, 'word', 'word_tautological_definition'), false);
  assert.equal(isTautologicalDefinition('Retaggio', 'Eredità ricevuta dal passato e trasmessa alle generazioni successive.'), false);
  for (const etymology of ['Dal latino.', 'Deriva dal greco antico.', 'Ha origini antiche.']) {
    draft.parola_giorno.etimologia = etymology;
    assert.ok(has(draft, 'word', 'word_generic_etymology'));
  }
  draft.parola_giorno.etimologia = 'Dal latino auscultare, prestare attenzione con l’orecchio.';
  assert.equal(has(draft, 'word', 'word_generic_etymology'), false);
  draft.parola_giorno.esempio = draft.parola_giorno.definizione.toUpperCase().replace('.', '!');
  assert.ok(has(draft, 'word', 'word_example_repeats_definition'));
  draft.parola_giorno.esempio = 'Durante la riunione Marta prestò ascolto alle obiezioni dei colleghi.';
  assert.equal(has(draft, 'word', 'word_example_repeats_definition'), false);
});

for (const note of [
  'Questa poesia ci invita a riflettere sulla vita.', 'Questi versi ci invitano a riflettere sul tema della vita.',
  'Questa parola ci ricorda che è importante nella vita.', 'Questa parola ci insegna il valore della vita.',
  'La poesia ci mostra come comprendere la vita.', 'È un invito a riflettere sul nostro tempo.',
  'Rappresenta un concetto importante.', 'Simboleggia la speranza.', 'Richiama il tema della memoria.',
  'Si collega al tema della speranza.', 'Offre uno spunto di riflessione sulla vita.',
  'Può aiutarci a comprendere il nostro destino.', 'Ci fa comprendere la bellezza della vita.',
]) test(`boilerplate is recognized only when unsubstantiated: ${note}`, () => {
  assert.equal(isGenericEditorialProse(note), true);
  const draft = clean(); draft.parola_giorno.nota = note;
  assert.ok(has(draft, 'word', 'word_generic_note'));
  assert.equal(section(draft, 'word').issues.find(({ code }) => code === 'word_generic_note')!.severity, 'warning');
});

for (const note of [
  'Questi versi ci invitano a riflettere sulla distanza fra memoria individuale e memoria collettiva, resa concreta dall’immagine della casa abbandonata.',
  'Ci ricorda il porto di Genova, dove il narratore attende la partenza delle navi.',
  'Il merlo nascosto tra i cipressi simboleggia l’attesa della partenza e interrompe il silenzio del cortile.',
  'La ripetizione di «forza» e l’immagine del povero legano il servizio alla responsabilità verso l’altro.',
  'Una casa abbandonata.', 'Un gesto quotidiano.',
]) test(`specific editorial prose remains unflagged: ${note}`, () => {
  assert.equal(isGenericEditorialProse(note), false);
  const draft = clean(); draft.parola_giorno.nota = note;
  assert.equal(has(draft, 'word', 'word_generic_note'), false);
});

test('poem, Bible and music notes share the same cautious boilerplate detector', () => {
  const draft = clean();
  draft.poesia.nota = draft.bibbia.nota = draft.musica.motivo = 'Ci invita a riflettere sulla vita.';
  assert.ok(has(draft, 'poem', 'poem_generic_note'));
  assert.ok(has(draft, 'bible', 'bible_generic_note'));
  assert.ok(has(draft, 'music', 'music_generic_reason'));
  draft.poesia.nota = 'Il poeta osserva Manhattan dal traghetto: l’alta marea unisce generazioni lontane.';
  assert.equal(has(draft, 'poem', 'poem_generic_note'), false);
});

test('poem history distinguishes a repeated work, a nearby poet and a third presence', () => {
  const draft = clean(); draft.poesia.autore = 'Ada Negri'; draft.poesia.fonte = 'Atto d’amore, in Il dono';
  let ctx: EditorialQualityContext = { ...context, recentPoems: [{ date: '2026-09-01', author: 'ADA NEGRI', source: "Atto d'amore — in Il dono" }] };
  assert.ok(has(draft, 'poem', 'poem_recent_work', ctx));
  assert.equal(has(draft, 'poem', 'poem_recent_author', ctx), false);
  ctx = { ...context, recentPoems: [{ date: '2026-09-28', author: 'Ada Negri', source: 'Altra opera' }] };
  assert.equal(has(draft, 'poem', 'poem_recent_work', ctx), false);
  assert.match(section(draft, 'poem', ctx).issues.find(({ code }) => code === 'poem_recent_author')!.message, /28 settembre/u);
  ctx.recentPoems!.push({ date: '2026-09-10', author: 'Ada Negri', source: 'Terza opera' });
  assert.match(section(draft, 'poem', ctx).issues.find(({ code }) => code === 'poem_frequent_author')!.message, /terza presenza di Ada Negri negli ultimi 30 giorni/u);
  assert.equal(section(draft, 'poem', ctx).issues.some(({ severity }) => severity === 'error'), false);
  ctx = { ...context, recentPoems: [{ date: '2026-09-01', author: 'Ada Negri', source: 'Altra opera' }] };
  assert.equal(section(draft, 'poem', ctx).status, 'ok');
});

test('four natural verses and five through ten verses are accepted, eleven is only advisory', () => {
  const draft = clean();
  for (const count of [4, 5, 6, 7, 8, 9, 10]) {
    draft.poesia.testo = Array.from({ length: count }, () => 'Il mare si stende oltre il molo').join('\n');
    assert.equal(section(draft, 'poem').status, 'ok');
  }
  draft.poesia.testo += '\nUn gabbiano sale verso le nuvole';
  const issue = section(draft, 'poem').issues.find(({ code }) => code === 'poem_too_long')!;
  assert.equal(issue.severity, 'warning');
  assert.match(issue.message, /senza essere un limite assoluto/u);
});

test('lost poem newlines do not claim a long text is a single verse', () => {
  const draft = clean(); draft.poesia.testo = Array.from({ length: 8 }, () => 'Il mare si stende oltre il molo').join(' ');
  assert.ok(has(draft, 'poem', 'poem_line_breaks_uncertain'));
  assert.equal(section(draft, 'poem').status, 'suggestion');
  assert.equal(has(draft, 'poem', 'poem_text_too_short'), false);
  draft.poesia.testo = 'Un frammento.';
  assert.ok(has(draft, 'poem', 'poem_text_too_short'));
});

test('long Bible prose in two paragraphs has no false short-passage warning and is never rewritten', () => {
  const draft = clean();
  draft.bibbia.testo = `${'Un uomo scendeva da Gerusalemme a Gerico e incontrò persone lungo la strada. '.repeat(5)}\n${'Un Samaritano si fece vicino e si prese cura del viaggiatore ferito. '.repeat(5)}`;
  draft.bibbia.fonte = 'Luca 10,25-37 — CEI 2008';
  const before = draft.bibbia.testo;
  assert.equal(section(draft, 'bible').status, 'ok');
  assert.equal(draft.bibbia.testo, before);
  draft.bibbia.testo = 'Una frase molto breve.';
  assert.ok(has(draft, 'bible', 'bible_too_short'));
  assert.doesNotMatch(section(draft, 'bible').issues.find(({ code }) => code === 'bible_too_short')!.message, /righe/u);
});

test('Bible length combines words, sentences and verse span instead of absolute lines', () => {
  const draft = clean();
  draft.bibbia.testo = 'La carità non sia ipocrita: detestate il male e attaccatevi al bene, amatevi gli uni gli altri con affetto fraterno.';
  draft.bibbia.fonte = 'Romani 12,9-10 — CEI 2008';
  assert.equal(has(draft, 'bible', 'bible_too_short'), false);
  draft.bibbia.fonte = 'Romani 12,9-16 — CEI 2008';
  assert.ok(has(draft, 'bible', 'bible_too_short'));
  draft.bibbia.testo = 'La carità non sia ipocrita e porti conforto ai viaggiatori. Detestate il male e attaccatevi al bene. Amatevi gli uni gli altri con affetto fraterno.';
  assert.equal(has(draft, 'bible', 'bible_too_short'), false);
  draft.bibbia.testo = Array.from({ length: 20 }, () => 'Una breve riga').join('\n');
  assert.equal(has(draft, 'bible', 'bible_too_long'), false);
});

test('vague quote sources are flagged only when no further bibliographic information is present', () => {
  const draft = clean();
  for (const source of ['opera', 'Scritti', 'aforismi', 'internet', 'web', 'citazione', 'raccolta']) {
    draft.citazione.fonte = source;
    assert.ok(has(draft, 'quote', 'quote_vague_source'));
  }
  for (const source of ['Scritti, volume II, 1980', 'Aforismi sulla saggezza della vita', 'La raccolta delle rose (1923)', 'Opera omnia, Einaudi, 1980']) {
    draft.citazione.fonte = source;
    assert.equal(has(draft, 'quote', 'quote_vague_source'), false);
  }
});

test('quote history detects exact and punctuation-only duplicates without truncation or semantic guesses', () => {
  const draft = clean(); draft.citazione.testo = 'È una finestra sul tempo.';
  for (const previous of ['È una finestra sul tempo.', '«E una finestra sul tempo!»']) {
    const ctx = { ...context, recentQuotes: [{ date: '2026-09-28', textKey: normalizeEditorialIdentity(previous), author: 'Autrice verificata' }] };
    assert.ok(has(draft, 'quote', 'quote_recent_repeat', ctx));
  }
  const ctx = { ...context, recentQuotes: [{ date: '2026-09-28', textKey: normalizeEditorialIdentity('È una finestra sulla storia.'), author: 'Autrice verificata' }] };
  assert.equal(has(draft, 'quote', 'quote_recent_repeat', ctx), false);
  draft.citazione.autore = 'Un altro autore';
  assert.ok(has(draft, 'quote', 'quote_author_mismatch'));
  draft.citazione.autore = 'AUTRICE VERIFICATA';
  assert.equal(has(draft, 'quote', 'quote_author_mismatch'), false);
});

test('forty-five words remain a layout reference, not an editorial warning or error', () => {
  const draft = clean(); draft.citazione.testo = 'Parola '.repeat(46);
  const before = draft.citazione.testo;
  assert.equal(section(draft, 'quote').status, 'suggestion');
  assert.equal(draft.citazione.testo, before);
});

const traceDraft = () => {
  const draft = clean();
  draft.traccia_giorno = { enabled: true, title: 'Documento storico', type: 'Fotografia', dateLabel: '29 settembre 1945', source: 'Gallica', linkUrl: 'https://gallica.bnf.fr/ark:/12148/example', imageUrl: 'https://gallica.bnf.fr/iiif/example/full/600,/0/default.jpg' };
  return draft;
};

test('trace recognizes Italian, numeric and ISO complete dates with a date-linked signal', () => {
  const draft = traceDraft();
  for (const label of ['29 settembre 1945', '29/09/1945', '1945-09-29', 'Documento del 29 settembre 1945']) {
    draft.traccia_giorno!.dateLabel = label;
    assert.equal(section(draft, 'trace').signals?.dateLinked, true);
    assert.equal(section(draft, 'trace').status, 'ok');
  }
  const october = { ...context, date: '2026-10-04' };
  draft.traccia_giorno!.dateLabel = '4 ottobre 1945';
  assert.equal(section(draft, 'trace', october).signals?.dateLinked, true);
  draft.traccia_giorno!.dateLabel = '12 aprile 1945';
  assert.ok(has(draft, 'trace', 'trace_date_mismatch', october));
  assert.equal(section(draft, 'trace', october).status, 'warning');
});

test('unknown and impossible trace dates produce only a connection suggestion', () => {
  const draft = traceDraft();
  for (const label of ['Ottobre 1936', 'circa 1945', '31 febbraio 1945', 'Data non precisata', '29/09/45']) {
    draft.traccia_giorno!.dateLabel = label;
    assert.equal(section(draft, 'trace').signals?.dateLinked, false);
    assert.equal(has(draft, 'trace', 'trace_date_mismatch'), false);
    assert.equal(section(draft, 'trace').status, 'suggestion');
  }
  assert.deepEqual(parseEditorialTraceDates('31 febbraio 1945'), []);
  assert.deepEqual(parseEditorialTraceDates('29 febbraio 1948'), [{ day: 29, month: 2, year: 1948 }]);
});

test('trace provider inconsistencies require evidence from a known source-page domain', () => {
  const draft = traceDraft();
  for (const [source, link] of [['Gallica', 'https://gallica.bnf.fr/ark:/12148/example'], ['Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Example.jpg'], ['Europeana', 'https://www.europeana.eu/en/item/123']]) {
    draft.traccia_giorno!.source = source; draft.traccia_giorno!.linkUrl = link;
    assert.equal(has(draft, 'trace', 'trace_provider_mismatch'), false);
  }
  draft.traccia_giorno!.source = 'Gallica'; draft.traccia_giorno!.linkUrl = 'https://commons.wikimedia.org/wiki/File:Example.jpg';
  assert.ok(has(draft, 'trace', 'trace_provider_mismatch'));
  for (const link of ['https://archive.example.org/item/123', 'https://gallica.bnf.fr.example.org/item/123', '/archivio/documento']) {
    draft.traccia_giorno!.linkUrl = link;
    assert.equal(has(draft, 'trace', 'trace_provider_mismatch'), false);
  }
  draft.traccia_giorno!.linkUrl = 'javascript:alert(1)';
  assert.ok(has(draft, 'trace', 'trace_invalid_source_link'));
  draft.traccia_giorno!.imageUrl = '';
  assert.ok(has(draft, 'trace', 'trace_missing_image'));
});

test('events flag placeholders, too many items and clear future years, including ancient-year exceptions', () => {
  const draft = clean(); draft.avvenimenti = ['2099 — Un evento storico ancora futuro rispetto alla giornata.', '1980 — TODO: completare descrizione'];
  assert.ok(has(draft, 'events', 'event_future_year'));
  assert.ok(has(draft, 'events', 'events_placeholder'));
  draft.avvenimenti = ['44 a.C. — Un evento della storia romana con anno antico.', '800 — Un evento della storia europea con anno antico.'];
  assert.equal(has(draft, 'events', 'event_missing_year'), false);
  assert.equal(has(draft, 'events', 'event_future_year'), false);
  draft.avvenimenti = Array.from({ length: 7 }, (_, i) => `${1900 + i} — Un evento storico distinto con sufficiente descrizione.`);
  assert.ok(has(draft, 'events', 'event_too_many'));
});

test('event history accepts only exact normalized text and excludes unrelated years and older dates', () => {
  const draft = clean(); draft.avvenimenti = ['1957 — Lancio dello Sputnik, primo satellite artificiale della Terra.'];
  const key = normalizeEditorialIdentity('1957: lancio dello Sputnik — primo satellite artificiale della Terra!');
  assert.ok(has(draft, 'events', 'event_recent_repeat', { ...context, recentEvents: [{ date: '2026-09-28', textKeys: [key] }] }));
  for (const previous of [normalizeEditorialIdentity('1958 — Lancio dello Sputnik, primo satellite artificiale della Terra.'), normalizeEditorialIdentity('1957 — Un altro evento dello stesso anno.')]) {
    assert.equal(has(draft, 'events', 'event_recent_repeat', { ...context, recentEvents: [{ date: '2026-09-28', textKeys: [previous] }] }), false);
  }
  assert.equal(has(draft, 'events', 'event_recent_repeat', { ...context, recentEvents: [{ date: '2026-08-01', textKeys: [key] }] }), false);
});

test('music warns on explicitly declared trap and never guesses genre or penalizes classical music', () => {
  const draft = clean();
  for (const genre of ['trap', 'Trap / hip hop', 'jazz-trap']) {
    draft.musica.genere = genre;
    assert.ok(has(draft, 'music', 'music_trap_genre'));
  }
  for (const genre of ['', 'Classical / Orchestral', 'no trap', 'non trap', 'folk', 'jazz']) {
    draft.musica.genere = genre;
    assert.equal(section(draft, 'music').status, 'ok');
  }
});

test('music genre variation requires five complete, nearby and matching labels', () => {
  const draft = clean(); draft.musica.genere = 'Jazz';
  const recentMusic = Array.from({ length: 5 }, (_, i) => ({ date: `2026-09-${28 - i}`, title: `Altro ${i}`, author: `Altro autore ${i}`, genre: 'jazz' }));
  assert.ok(has(draft, 'music', 'music_repeated_genre', { ...context, recentMusic }));
  assert.equal(section(draft, 'music', { ...context, recentMusic }).status, 'suggestion');
  delete (recentMusic[2] as { genre?: string }).genre;
  assert.equal(has(draft, 'music', 'music_repeated_genre', { ...context, recentMusic }), false);
});

test('author repeats are close-date warnings while older and current-day matches are ignored', () => {
  const draft = clean();
  assert.match(section(draft, 'author', { ...context, recentAuthors: [{ date: '2026-09-28', author: draft.autore_giorno }] }).issues.find(({ code }) => code === 'author_recent_repeat')!.message, /28 settembre 2026/u);
  for (const date of ['2026-09-01', context.date, '2026-10-01', 'invalid']) {
    assert.equal(has(draft, 'author', 'author_recent_repeat', { ...context, recentAuthors: [{ date, author: draft.autore_giorno }] }), false);
  }
  draft.breve_descrizione = 'Un grande scrittore importante per la letteratura e una figura culturale importante che rappresenta un concetto universale di vita e memoria.';
  assert.ok(has(draft, 'author', 'author_description_generic'));
  draft.autore_giorno = 'TBD';
  assert.ok(has(draft, 'author', 'author_placeholder'));
});

test('author anniversary keeps using existing metadata without new lookups', () => {
  const draft = clean(); draft.breve_descrizione = 'Nata in questo giorno nel 1900, a Londra, scrittrice attenta alle relazioni sociali e alla vita delle famiglie nelle città industriali inglesi.';
  const ctx: EditorialQualityContext = { ...context, mode: 'automatic', authorMetadata: { imageUrl: null, gender: 'female', birthDate: '1900-09-29', deathDate: null } };
  assert.equal(has(draft, 'author', 'author_anniversary_mismatch', ctx), false);
  draft.breve_descrizione = draft.breve_descrizione.replace('Nata', 'Scomparsa');
  assert.ok(has(draft, 'author', 'author_anniversary_mismatch', ctx));
});

test('saints detect role-only biographies, placeholders, duplicates and inverted years', () => {
  const draft = clean();
  draft.santi[0].biografia = draft.santi[0].ruolo;
  assert.ok(has(draft, 'saints', 'saint_biography_repeats_role'));
  draft.santi[0].biografia = 'Un santo importante che ci ricorda il valore della vita.';
  assert.ok(has(draft, 'saints', 'saint_biography_generic'));
  draft.santi[0].biografia = 'TODO: completare';
  assert.ok(has(draft, 'saints', 'saints_placeholder'));
  draft.santi[0].anni = '420–347';
  assert.ok(has(draft, 'saints', 'saint_inverted_years'));
  draft.santi.push({ ...draft.santi[0], nome: draft.santi[0].nome.toUpperCase() });
  assert.ok(has(draft, 'saints', 'saint_duplicate'));
});

test('lexical redundancy needs disproportionate repetition across nearly every substantive note', () => {
  const draft = clean();
  const repetition = 'Memoria, memoria, memoria: la memoria attraversa le stanze abbandonate.';
  draft.citazione.testo = draft.parola_giorno.definizione = draft.parola_giorno.nota = draft.poesia.nota = draft.bibbia.nota = draft.musica.motivo = repetition;
  assert.ok(has(draft, 'word', 'daily_lexical_redundancy'));
  assert.match(section(draft, 'word').issues.find(({ code }) => code === 'daily_lexical_redundancy')!.message, /«memoria»/u);
  assert.equal(section(draft, 'word').issues.find(({ code }) => code === 'daily_lexical_redundancy')!.category, 'coherence');
  draft.musica.motivo = 'Il violino sale lentamente sopra il paesaggio e accompagna il volo.';
  assert.equal(has(draft, 'word', 'daily_lexical_redundancy'), false);
});

test('normal thematic coherence, proper names, technical and short words do not count as redundancy', () => {
  const draft = clean();
  draft.citazione.testo = 'La memoria attraversa il fiume e incontra voci lontane.';
  draft.parola_giorno.nota = 'La memoria del porto sopravvive nel retaggio delle famiglie di pescatori.';
  draft.poesia.nota = 'La memoria di Manhattan prende forma nelle barche e nelle isole.';
  draft.bibbia.nota = 'La memoria delle generazioni misura il tempo contro la durata delle montagne.';
  draft.musica.motivo = 'La memoria della melodia di Tallis diventa materia orchestrale moderna.';
  assert.equal(has(draft, 'word', 'daily_lexical_redundancy'), false);
  for (const token of ['Autrice verificata', 'citazione', 'vita']) {
    const note = `${token} `.repeat(15) + 'attraversa fiumi e montagne';
    draft.citazione.testo = draft.parola_giorno.nota = draft.poesia.nota = draft.bibbia.nota = draft.musica.motivo = note;
    assert.equal(has(draft, 'word', 'daily_lexical_redundancy'), false);
  }
});

test('history failure never prevents a local evaluation or pollutes every section with warnings', () => {
  const draft = clean();
  const unavailable = { ...context, recentMusic: undefined, historyStatus: 'unavailable', musicHistoryStatus: 'unavailable' } as const;
  assert.deepEqual(evaluateDailyEditorialQuality(draft, unavailable).totals, { ok: 10, warning: 0, error: 0, incomplete: 0, suggestion: 0 });
  draft.parola_giorno.parola = 'Memoria';
  assert.ok(has(draft, 'word', 'word_generic', unavailable));
});

test('history projection uses effective overrides including explicit empties and exports no large reading texts', () => {
  const row = { data: '2026-09-28', autore_giorno: 'Autrice verificata', word: 'Memoria', poet: 'Ada Negri', poem_source: 'Vecchia opera', quote_text: 'Vecchia citazione.', quote_author: 'Autrice verificata', music_title: 'Brano', music_author: 'Musicista', music_genre: 'Jazz', avvenimenti: ['1900 — Un evento'], bibbia: { testo: 'BIBLE_SECRET' }, poesia: { testo: 'POEM_SECRET' }, imageUrl: 'MEDIA_SECRET' };
  const override = { data: row.data, word: 'Retaggio', poet: null, poem_source: 'Nuova opera', quote_text: '', quote_author: null, avvenimenti: [] };
  const original = structuredClone(row);
  const history = buildEditorialQualityHistory(context.date, [row], [override]);
  assert.deepEqual(history.recentWords, [{ date: row.data, word: 'Retaggio' }]);
  assert.deepEqual(history.recentPoems, [{ date: row.data, author: 'Ada Negri', source: 'Nuova opera' }]);
  assert.deepEqual(history.recentQuotes, []);
  assert.deepEqual(history.recentEvents, []);
  assert.equal(history.recentMusic[0].genre, 'Jazz');
  assert.doesNotMatch(JSON.stringify(history), /BIBLE_SECRET|POEM_SECRET|MEDIA_SECRET/u);
  assert.deepEqual(row, original);
  const base = buildEditorialQualityHistory(context.date, [row]);
  assert.equal(base.recentQuotes[0].textKey, 'vecchia citazione');
});

test('history bounds dates, rows and complete quote/event identities without comparing truncated prefixes', () => {
  const row = { data: '2026-09-28', word: 'Retaggio', quote_text: 'A'.repeat(12_001), avvenimenti: ['B'.repeat(4_001)] };
  const history = buildEditorialQualityHistory(context.date, [row, { ...row, data: context.date }, { ...row, data: '2026-06-30' }, { ...row, data: 'invalid' }]);
  assert.equal(history.recentWords.length, 1);
  assert.deepEqual(history.recentQuotes, []);
  assert.deepEqual(history.recentEvents, []);
  assert.equal(buildEditorialQualityHistory(context.date, Array.from({ length: 200 }, () => row)).recentWords.length, 90);
});

test('review copy uses all current editorial fields, preserves reading text and omits internal data and URLs', () => {
  const draft = traceDraft();
  draft.parola_giorno.parola = 'Retaggio non ancora salvato';
  draft.traccia_giorno!.credit = 'Bibliothèque nationale de France';
  const withInternal = Object.assign(draft, { apiKey: 'SECRET_KEY', editorial_media: { imageUrl: 'data:image/png;base64,SECRET_IMAGE' }, annotations: ['INTERNAL_ANNOTATION'] });
  const review = buildEditorialReviewText(withInternal, { ...context, theme: 'Memoria nel presente', historyStatus: 'unavailable' });
  for (const label of ['DAY ATLAS — REVISIONE EDITORIALE', 'FIGURA DEL GIORNO', 'CITAZIONE', 'PAROLA', 'POESIA', 'BIBBIA', 'SANTO', 'ACCADDE OGGI', 'TRACCIA DEL GIORNO', 'MUSICA', 'ARTE', 'CONTROLLI AUTOMATICI']) assert.ok(review.includes(label));
  for (const value of [draft.autore_giorno, draft.parola_giorno.parola, draft.poesia.testo, draft.bibbia.testo, 'Memoria nel presente', 'Bibliothèque nationale de France', 'Storico non disponibile']) assert.ok(review.includes(value));
  assert.doesNotMatch(review, /https?:|base64|SECRET_|INTERNAL_ANNOTATION|apiKey|chiave_ricerca/u);
});

test('review copy reflects automatic findings and accepts empty or disabled sections', () => {
  const draft = clean(); draft.parola_giorno.parola = 'Memoria';
  const review = buildEditorialReviewText(draft, context);
  assert.match(review, /Parola — Da controllare: La parola è molto ampia/u);
  assert.match(review, /TRACCIA DEL GIORNO\nNon attiva/u);
  assert.doesNotThrow(() => buildEditorialReviewText(sanitizeManualDayContent({}), context));
});

test('review copy removes embedded data URIs while preserving ordinary date labels', () => {
  const draft = clean(); draft.parola_giorno.nota = 'Data:2026-10-04. Un’immagine data:image/png;base64,AAAA';
  const review = buildEditorialReviewText(draft, context);
  assert.match(review, /Data:2026-10-04/u);
  assert.doesNotMatch(review, /data:image|base64|AAAA/u);
});

test('new evaluator categories and suggestions aggregate with stable legacy status precedence', () => {
  const draft = clean(); draft.parola_giorno.parola = 'Memoria'; draft.citazione.testo = 'Parola '.repeat(46);
  const report = evaluateDailyEditorialQuality(draft, context);
  assert.equal(report.totals.warning, 1);
  assert.equal(report.totals.suggestion, 1);
  assert.equal(report.categoryTotals.editorial, 2);
  assert.ok(report.sections.flatMap(({ issues }) => issues).every(({ origin }) => origin === 'deterministic'));
  const issue = (severity: EditorialQualityIssue['severity']): EditorialQualityIssue => ({ section: 'word', code: severity, severity, message: severity });
  assert.equal(editorialQualityStatus([issue('suggestion')]), 'suggestion');
  assert.equal(editorialQualityStatus([issue('suggestion'), issue('incomplete')]), 'incomplete');
  assert.equal(editorialQualityStatus([issue('suggestion'), issue('warning')]), 'warning');
  assert.equal(editorialQualityStateLabel(section(draft, 'quote')), '◇ suggerimento');
});

test('controller, history endpoint and clipboard helper introduce no AI, network evaluation or generation actions', () => {
  for (const path of ['lib/editorial-quality.ts', 'lib/editorial-heuristics.ts', 'lib/editorial-quality-history.ts', 'lib/editorial-rules.ts', 'lib/editorial-dossier.ts', 'app/api/editor/editorial-quality-context/route.ts']) {
    const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /@google\/generative-ai|GEMINI_API_KEY|\/api\/generate|api\.openai|from ['"]openai|generateContent\(/u);
    if (path.startsWith('lib/')) assert.doesNotMatch(source, /\bfetch\s*\(|\bprocess\.env|\.from\(['"]contenuti/u);
  }
  const component = readFileSync(new URL('../app/editor/components/EditorContentPanel.tsx', import.meta.url), 'utf8');
  const handler = component.slice(component.indexOf('async function copyForReview'), component.indexOf('function emitRoot'));
  assert.match(handler, /navigator\.clipboard\.writeText\(buildEditorialReviewText\(value,/u);
  assert.doesNotMatch(handler, /\bfetch\s*\(|\/api\/generate|onSave|execCommand/u);
  assert.match(component, /Copiato/u);
});
