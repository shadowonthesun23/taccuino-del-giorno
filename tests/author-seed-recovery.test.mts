import assert from 'node:assert/strict';
import test from 'node:test';
import { generateInitialAuthorSeedWithRecovery } from '../lib/author-seed-recovery.ts';

type Seed = { autore_giorno: string; breve_descrizione: string };

function invalidSeedError(rejectedAuthor: string): Error & { rejectedAuthor: string } {
  const error = new Error('data biografica non valida') as Error & { rejectedAuthor: string };
  error.rejectedAuthor = rejectedAuthor;
  return error;
}

function recoveryOptions(forcedAuthor = '') {
  return {
    forcedAuthor,
    getRecoveryInfo: (error: unknown) => error instanceof Error && 'rejectedAuthor' in error
      ? { rejectedAuthor: String(error.rejectedAuthor) }
      : null,
  };
}

test('a valid first author seed makes one call and no recovery', async () => {
  let calls = 0;
  const seed: Seed = { autore_giorno: 'Autore valido', breve_descrizione: 'Descrizione' };
  const result = await generateInitialAuthorSeedWithRecovery(
    async () => { calls++; return seed; },
    async () => { throw new Error('recovery inatteso'); },
    recoveryOptions(),
  );
  assert.deepEqual(result, seed);
  assert.equal(calls, 1);
});

test('an invalid first seed triggers one recovery with the rejected author', async () => {
  let calls = 0;
  let rejectedAuthor = '';
  const result = await generateInitialAuthorSeedWithRecovery(
    async () => { calls++; throw invalidSeedError('Arthur Schopenhauer'); },
    async (rejected) => {
      calls++;
      rejectedAuthor = rejected;
      return { autore_giorno: 'Autore del 17 settembre', breve_descrizione: 'Descrizione' };
    },
    { ...recoveryOptions(), onRecoverySucceeded: (author) => assert.equal(author, 'Autore del 17 settembre') },
  );
  assert.equal(result.autore_giorno, 'Autore del 17 settembre');
  assert.equal(rejectedAuthor, 'Arthur Schopenhauer');
  assert.equal(calls, 2);
});

test('a second invalid seed fails closed without a third call', async () => {
  let calls = 0;
  await assert.rejects(() => generateInitialAuthorSeedWithRecovery(
    async () => { calls++; throw invalidSeedError('Primo autore'); },
    async (rejected) => {
      calls++;
      assert.equal(rejected, 'Primo autore');
      throw invalidSeedError('Secondo autore');
    },
    recoveryOptions(),
  ), /data biografica non valida/u);
  assert.equal(calls, 2);
});

test('a recovery that repeats the rejected author is rejected without another recovery', async () => {
  let calls = 0;
  await assert.rejects(() => generateInitialAuthorSeedWithRecovery(
    async () => { calls++; throw invalidSeedError('Arthur Schopenhauer'); },
    async (rejected) => {
      calls++;
      assert.equal(rejected, 'Arthur Schopenhauer');
      throw new Error('il recovery autore ha riproposto l’autore escluso');
    },
    recoveryOptions(),
  ), /riproposto/u);
  assert.equal(calls, 2);
});

test('forced author keeps the existing fail-closed behavior without date recovery', async () => {
  let calls = 0;
  let recoveryInfoCalls = 0;
  await assert.rejects(() => generateInitialAuthorSeedWithRecovery(
    async () => { calls++; throw invalidSeedError('Autore imposto'); },
    async () => { calls++; throw new Error('recovery inatteso'); },
    {
      ...recoveryOptions('Autore imposto'),
      getRecoveryInfo: () => { recoveryInfoCalls++; return { rejectedAuthor: 'Autore imposto' }; },
    },
  ), /data biografica non valida/u);
  assert.equal(calls, 1);
  assert.equal(recoveryInfoCalls, 0);
});
