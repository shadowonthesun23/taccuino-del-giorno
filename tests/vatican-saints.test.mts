import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fetchVaticanSaints, parseVaticanSaints, VaticanSaintsError } from '../lib/vatican-saints.ts';
import { isValidGeneratedSaintPayload, isValidResolvedSaintList, resolveGeneratedSaints } from '../lib/editorial-saint-guards.ts';

const fixture = `<main><h1>Santo del giorno</h1><h2> Ss. Cornelio, papa e Cipriano, vescovo, martiri </h2><p>Papa Cornelio muore nel 253; Cipriano, vescovo cartaginese, nel 258.</p><h2>Sant'Eufemia, martire di Calcedonia</h2><p>Eufemia raggiunge la palma del martirio nel 303.</p><h2>Beato Vittore III, papa</h2><p>Vittore è abate a Montecassino.</p><h2>Quarta voce da ignorare</h2><p>Non deve comparire.</p></main>`;
const realDomFixture = `<main><section class="page-content"><div class="page-title"><h1>Santo del giorno</h1></div><div class="saint-list"><h2>San Roberto Bellarmino, cardinale, vescovo e dottore della Chiesa</h2><p>Il padre lo voleva politico, il figlio entra fra i Gesuiti.</p><h2>Santa Colomba, vergine e martire di Cordova</h2><p>Attratta da una vita di dedizione totale al Signore.</p><h2>Santa Ildegarda di Bingen, vergine e dottore della Chiesa</h2><p>Una figura di santità e dottrina.</p></div><footer><h2>L'ATTIVITÀ DEL PAPA</h2><p>Menu footer.</p></footer></section></main>`;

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

test('empty, malformed, and HTTP-error Vatican pages fail closed', async () => {
  assert.deepEqual(parseVaticanSaints('<main><h1>Santo del giorno</h1></main>', 'https://example.test'), []);
  await assert.rejects(() => fetchVaticanSaints(9, 16, async () => new Response('no', { status: 503 })), VaticanSaintsError);
  await assert.rejects(() => fetchVaticanSaints(9, 16, async () => { throw new Error('offline'); }), VaticanSaintsError);
});

test('the editorial saint validator allows empty only when Vatican is unavailable', () => {
  assert.equal(isValidGeneratedSaintPayload([], false), true);
  assert.equal(isValidGeneratedSaintPayload([], true), false);
  assert.equal(isValidGeneratedSaintPayload([{ source_saint_id: 'S01', ruolo: '', anni: '', biografia: '' }], true), true);
  assert.equal(isValidGeneratedSaintPayload([{ source_saint_id: 'S01', ruolo: '', anni: '', biografia: '' }], false), false);
});

test('resolved saint quality allows empty only when Vatican is unavailable', () => {
  assert.equal(isValidResolvedSaintList([], false), true);
  assert.equal(isValidResolvedSaintList([], true), false);
  assert.equal(isValidResolvedSaintList([{ nome: 'Cornelio' }], true), true);
});

test('an unknown saint ID fails without an arbitrary fallback', () => {
  const payload = [{ source_saint_id: 'S02', ruolo: '', anni: '', biografia: '' }];
  assert.throws(() => resolveGeneratedSaints(payload, [{ id: 'S01', title: 'Cornelio', summary: '', url: '' }], true), /ID santo sconosciuto/u);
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
});
