import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePoemRepairPayload } from '../lib/poem-repair-parser.ts';

test('accepts the top-level poem repair schema declared by the prompt', () => {
  const payload = { testo: 'versi', autore: 'Autore', fonte: 'Opera', nota: 'Nota' };
  assert.deepEqual(parsePoemRepairPayload(payload), payload);
});

test('rejects the old nested poem repair shape', () => {
  assert.throws(() => parsePoemRepairPayload({ poesia: {
    testo: 'versi', autore: 'Autore', fonte: 'Opera', nota: 'Nota',
  } }), /schema richiesto/u);
});

test('rejects a poem repair with a missing field', () => {
  assert.throws(() => parsePoemRepairPayload({ testo: 'versi', autore: 'Autore', fonte: 'Opera' }), /schema richiesto/u);
});

test('rejects a poem repair with an extra field', () => {
  assert.throws(() => parsePoemRepairPayload({ testo: 'versi', autore: 'Autore', fonte: 'Opera', nota: 'Nota', extra: 'no' }), /schema richiesto/u);
});
