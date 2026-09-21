import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { addEditorialSaint, emptyEditorialSaint, removeEditorialSaint, updateEditorialSaint } from '../lib/editorial-saint-draft.ts';
import { sanitizeEditorialContentOverrides } from '../lib/editorial-content.ts';

test('automatic saint override keeps an empty UI row until it is edited', () => {
  const draft = addEditorialSaint([]);
  assert.deepEqual(draft, [emptyEditorialSaint()]);
  assert.deepEqual(Object.keys(draft[0] ?? {}).sort(), ['anni', 'biografia', 'nome', 'ruolo']);
  const edited = updateEditorialSaint(draft, 0, 'nome', 'San Matteo');
  const completed = updateEditorialSaint(edited, 0, 'biografia', 'Apostolo ed evangelista.');
  assert.equal(completed[0]?.nome, 'San Matteo');
  assert.equal(completed[0]?.biografia, 'Apostolo ed evangelista.');
});

test('saint draft removal and cap remain local to the editor', () => {
  let draft = Array.from({ length: 4 }, () => emptyEditorialSaint());
  assert.equal(addEditorialSaint(draft).length, 4);
  draft = removeEditorialSaint(draft, 1);
  assert.equal(draft.length, 3);
  assert.equal(sanitizeEditorialContentOverrides({ santi: draft }).santi, undefined);
  assert.equal(sanitizeEditorialContentOverrides({ santi: [{ nome: 'San Matteo', biografia: 'Apostolo.' }] }).santi?.length, 1);
});

test('the saint override draft does not change generation mode', () => {
  const editorSource = readFileSync(new URL('../app/editor/page.tsx', import.meta.url), 'utf8');
  assert.match(editorSource, /setAutomaticSaintDraft\(change\.value\)/u);
  assert.doesNotMatch(editorSource, /generation_mode.*manual.*santi/u);
});
