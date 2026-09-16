import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchVaticanSaints, parseVaticanSaints, VaticanSaintsError } from '../lib/vatican-saints.ts';

const fixture = `<main><h1>Santo del giorno</h1><h2> Ss. Cornelio, papa e Cipriano, vescovo, martiri </h2><p>Papa Cornelio muore nel 253; Cipriano, vescovo cartaginese, nel 258.</p><h2>Sant'Eufemia, martire di Calcedonia</h2><p>Eufemia raggiunge la palma del martirio nel 303.</p><h2>Beato Vittore III, papa</h2><p>Vittore è abate a Montecassino.</p><h2>Quarta voce da ignorare</h2><p>Non deve comparire.</p></main>`;

test('Vatican fixture keeps the original order and caps at three', async () => {
  const saints = await fetchVaticanSaints(9, 16, async () => new Response(fixture, { status: 200 }));
  assert.equal(saints[0]?.id, 'S01');
  assert.equal(saints[0]?.title, 'Ss. Cornelio, papa e Cipriano, vescovo, martiri');
  assert.equal(saints.length, 3);
  assert.equal(saints[0]?.url, 'https://www.vaticannews.va/it/santo-del-giorno/09/16.html');
});

test('empty, malformed, and HTTP-error Vatican pages fail closed', async () => {
  assert.deepEqual(parseVaticanSaints('<main><h1>Santo del giorno</h1></main>', 'https://example.test'), []);
  await assert.rejects(() => fetchVaticanSaints(9, 16, async () => new Response('no', { status: 503 })), VaticanSaintsError);
  await assert.rejects(() => fetchVaticanSaints(9, 16, async () => { throw new Error('offline'); }), VaticanSaintsError);
});
