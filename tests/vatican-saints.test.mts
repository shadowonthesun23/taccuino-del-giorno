import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fetchVaticanSaints, parseVaticanSaints, VaticanSaintsError } from '../lib/vatican-saints.ts';
import { getSaintDisplayName, isValidGeneratedSaintPayload, isValidResolvedSaintList, resolveGeneratedSaints } from '../lib/editorial-saint-guards.ts';

const fixture = `<main><h1>Santo del giorno</h1><h2> Ss. Cornelio, papa e Cipriano, vescovo, martiri </h2><p>Papa Cornelio muore nel 253; Cipriano, vescovo cartaginese, nel 258.</p><h2>Sant'Eufemia, martire di Calcedonia</h2><p>Eufemia raggiunge la palma del martirio nel 303.</p><h2>Beato Vittore III, papa</h2><p>Vittore è abate a Montecassino.</p><h2>Quarta voce da ignorare</h2><p>Non deve comparire.</p></main>`;
const realDomFixture = `<main><section class="page-content"><div class="page-title"><h1>Santo del giorno</h1></div><div class="saint-list"><h2>San Roberto Bellarmino, cardinale, vescovo e dottore della Chiesa</h2><p>Il padre lo voleva politico, il figlio entra fra i Gesuiti.</p><h2>Santa Colomba, vergine e martire di Cordova</h2><p>Attratta da una vita di dedizione totale al Signore.</p><h2>Santa Ildegarda di Bingen, vergine e dottore della Chiesa</h2><p>Una figura di santità e dottrina.</p></div><footer><h2>L'ATTIVITÀ DEL PAPA</h2><p>Menu footer.</p></footer></section></main>`;
const september21Fixture = await readFile(new URL('./fixtures/vatican-09-21.html', import.meta.url), 'utf8');

test('Vatican fixture keeps the original order and caps at three', async () => {
  const saints = await fetchVaticanSaints(9, 16, async () => new Response(fixture, { status: 200 }));
  assert.equal(saints[0]?.id, 'S01');
  assert.equal(saints[0]?.title, 'Ss. Cornelio, papa e Cipriano, vescovo, martiri');
  assert.equal(saints.length, 3);
  assert.equal(saints[0]?.url, 'https://www.vaticannews.va/it/santo-del-giorno/09/16.html');
});

test('the real-DOM shape finds the saint list beyond the h1 parent', () => {
  const saints = parseVaticanSaints(realDomFixture, 'https://example.test/09/17.html');
  assert.deepEqual(saints.map((saint) => saint.title), [
    'San Roberto Bellarmino, cardinale, vescovo e dottore della Chiesa',
    'Santa Colomba, vergine e martire di Cordova',
    'Santa Ildegarda di Bingen, vergine e dottore della Chiesa',
  ]);
});

test('the verified September 21 structure uses saint blocks and individual URLs', () => {
  const saints = parseVaticanSaints(september21Fixture, 'https://www.vaticannews.va/it/santo-del-giorno/09/21.html');
  assert.equal(saints.length, 3);
  assert.deepEqual(saints.map((saint) => saint.title), [
    'San Matteo, apostolo ed evangelista',
    'San Panfilo, martire',
    'Santa Ifigenia',
  ]);
  assert.equal(saints[0]?.url, 'https://www.vaticannews.va/it/santo-del-giorno/09/21/san-matteo--apostolo-ed-evangelista.html');
  assert.equal(saints[1]?.url, 'https://www.vaticannews.va/it/santo-del-giorno/09/21.html');
  assert.match(saints[0]?.summary ?? '', /Da esattore/u);
  assert.match(saints[2]?.summary ?? '', /cristianesimo/u);
});

test('Vatican parser deduplicates saint title and URL and ignores navigation/footer', () => {
  const html = `<header><h2>San Menu</h2></header><main><h1>Santo del giorno</h1><div><article><h2>San Luca</h2><p>Biografia.</p><a href="/it/santo-del-giorno/09/21/san-luca.html">Leggi</a></article><article><h2>San Luca</h2><p>Duplicato.</p><a href="/it/santo-del-giorno/09/21/san-luca.html">Leggi</a></article><article><h2>Santa Marta</h2><p>Seconda.</p></article></div></main><footer><h2>LA NOSTRA FEDE</h2></footer>`;
  const saints = parseVaticanSaints(html, 'https://www.vaticannews.va/it/santo-del-giorno/09/21.html');
  assert.deepEqual(saints.map((saint) => saint.title), ['San Luca', 'Santa Marta']);
});

test('empty, malformed, and HTTP-error Vatican pages fail closed', async () => {
  assert.deepEqual(parseVaticanSaints('<main><h1>Santo del giorno</h1></main>', 'https://example.test'), []);
  await assert.rejects(() => fetchVaticanSaints(9, 16, async () => new Response('no', { status: 503 })), VaticanSaintsError);
  await assert.rejects(() => fetchVaticanSaints(9, 16, async () => { throw new Error('offline'); }), VaticanSaintsError);
});

test('the editorial saint validator keeps an empty Vatican payload non-blocking', () => {
  assert.equal(isValidGeneratedSaintPayload([], false), true);
  assert.equal(isValidGeneratedSaintPayload([], true), true);
  assert.equal(isValidGeneratedSaintPayload([{ source_saint_id: 'S01', ruolo: '', anni: '', biografia: '' }], true), true);
  assert.equal(isValidGeneratedSaintPayload([{ source_saint_id: 'S01', ruolo: '', anni: '', biografia: '' }], false), false);
  assert.equal(isValidGeneratedSaintPayload([{ source_saint_id: 'S02', ruolo: '', anni: '', biografia: '' }], true), false);
  assert.equal(isValidGeneratedSaintPayload([
    { source_saint_id: 'S01', ruolo: '', anni: '', biografia: '' },
    { source_saint_id: 'S01', ruolo: '', anni: '', biografia: '' },
  ], true), false);
});

test('resolved saint quality is non-blocking even when Vatican metadata is partial', () => {
  assert.equal(isValidResolvedSaintList([], false), true);
  assert.equal(isValidResolvedSaintList([], true), true);
  assert.equal(isValidResolvedSaintList([{ nome: 'Cornelio' }], true), true);
});

test('saint display name drops the role from a singular Vatican title', () => {
  assert.equal(
    getSaintDisplayName('San Firmino, vescovo di Amiens e martire', 'Vescovo di Amiens e martire'),
    'San Firmino',
  );
  assert.equal(
    getSaintDisplayName('San Roberto Bellarmino, cardinale, vescovo e dottore della Chiesa', ''),
    'San Roberto Bellarmino',
  );
});

const saintCandidates = [
  { id: 'S01' as const, title: 'Ss. Cosma e Damiano, martiri', summary: '', url: '' },
  { id: 'S02' as const, title: 'San Nilo da Rossano', summary: '', url: '' },
];
const primaryPayload = { source_saint_id: 'S01', ruolo: 'martiri', anni: 'III secolo', biografia: 'Cosma e Damiano erano fratelli.' };
const secondaryPayload = { source_saint_id: 'S02', ruolo: 'monaco', anni: 'X secolo', biografia: 'Nilo visse a Rossano.' };

test('a malformed or secondary-only saint payload falls back to Vatican S01 without blocking the day', () => {
  assert.deepEqual(resolveGeneratedSaints([secondaryPayload], saintCandidates, true), [{
    nome: getSaintDisplayName(saintCandidates[0].title, 'martiri'),
    ruolo: 'martiri',
    anni: '',
    biografia: '',
  }]);
});

test('S01 metadata is selected by ID even when S02 comes first', () => {
  assert.deepEqual(resolveGeneratedSaints([secondaryPayload, primaryPayload], saintCandidates, true), [{
    nome: getSaintDisplayName(saintCandidates[0].title, primaryPayload.ruolo),
    ruolo: primaryPayload.ruolo,
    anni: primaryPayload.anni,
    biografia: primaryPayload.biografia,
  }]);
});

test('S01 alone resolves normally', () => {
  assert.deepEqual(resolveGeneratedSaints([primaryPayload], saintCandidates, true), [{
    nome: getSaintDisplayName(saintCandidates[0].title, primaryPayload.ruolo),
    ruolo: primaryPayload.ruolo,
    anni: primaryPayload.anni,
    biografia: primaryPayload.biografia,
  }]);
});

test('an unknown saint ID is ignored and Vatican S01 remains available', () => {
  const payload = [{ source_saint_id: 'S99', ruolo: '', anni: '', biografia: '' }];
  assert.deepEqual(resolveGeneratedSaints(payload, [{ id: 'S01', title: 'San Cornelio, papa', summary: 'Papa e martire.', url: '' }], true), [{
    nome: 'San Cornelio',
    ruolo: 'papa',
    anni: '',
    biografia: 'Papa e martire.',
  }]);
});

test('unavailable Vatican resolves the only valid payload to an empty list', () => {
  assert.deepEqual(resolveGeneratedSaints([], [], false), []);
});

test('the generation route keeps Vatican errors soft and gates the prompt and quality check', async () => {
  const route = await readFile(new URL('../app/api/generate/route.ts', import.meta.url), 'utf8');
  assert.match(route, /let vaticanSaints: VaticanSaintCandidate\[\] = \[\];[\s\S]*?try \{[\s\S]*?vaticanSaints = await fetchVaticanSaints\([\s\S]*?\} catch \(error\)/u);
  assert.match(route, /generazione prosegue senza santo/u);
  assert.match(route, /La fonte autenticata non è disponibile\.[\s\S]*?"santi": \[\][\s\S]*?Non inventare nomi, festività o biografie/u);
  assert.match(route, /isValidGeneratedSaintPayload\(parsed\.santi, vaticanSourceAvailable\)/u);
  assert.match(route, /isValidResolvedSaintList\(data\.santi, vaticanSourceAvailable\)/u);
  assert.match(route, /resolveGeneratedSaints\(editorialData\.santi, vaticanSaints, vaticanSourceAvailable\)/u);
  assert.match(route, /formatVaticanSaints\(vaticanSaints\.slice\(0, 1\)\)/u);
  assert.match(route, /Ruolo, anni e biografia devono derivare esclusivamente dal titolo e dal sommario di S01/u);
});
