import assert from 'node:assert/strict';
import test from 'node:test';
import {
  generateAuthorSeedWithTechnicalFallback,
  generateInitialAuthorSeedWithRecovery,
} from '../lib/author-seed-recovery.ts';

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

function technicalFallbackOptions(budget = 2) {
  return {
    budget: { remaining: budget },
    isRetryableTechnicalError: (error: unknown) => error instanceof Error && error.name.startsWith('Technical'),
  };
}

test('a successful preferred-model author seed makes one technical attempt', async () => {
  let preferredCalls = 0;
  let alternateCalls = 0;
  const result = await generateAuthorSeedWithTechnicalFallback(
    async () => { preferredCalls++; return 'preferred'; },
    async () => { alternateCalls++; return 'alternate'; },
    technicalFallbackOptions(),
  );
  assert.equal(result, 'preferred');
  assert.equal(preferredCalls, 1);
  assert.equal(alternateCalls, 0);
});

test('a timeout-like technical error uses exactly one alternate-model attempt', async () => {
  let preferredCalls = 0;
  let alternateCalls = 0;
  const result = await generateAuthorSeedWithTechnicalFallback(
    async () => {
      preferredCalls++;
      const error = new Error('The operation was aborted');
      error.name = 'TechnicalTimeoutError';
      throw error;
    },
    async () => { alternateCalls++; return 'recovered'; },
    technicalFallbackOptions(),
  );
  assert.equal(result, 'recovered');
  assert.equal(preferredCalls, 1);
  assert.equal(alternateCalls, 1);
});

test('a network-like technical error uses the alternate model', async () => {
  let alternateCalls = 0;
  const result = await generateAuthorSeedWithTechnicalFallback(
    async () => {
      const error = new Error('fetch failed');
      error.name = 'TechnicalNetworkError';
      throw error;
    },
    async () => { alternateCalls++; return 'network recovered'; },
    technicalFallbackOptions(),
  );
  assert.equal(result, 'network recovered');
  assert.equal(alternateCalls, 1);
});

test('an empty or malformed author seed response can be recovered by the alternate model', async () => {
  let alternateCalls = 0;
  const result = await generateAuthorSeedWithTechnicalFallback(
    async () => {
      const error = new Error('author seed JSON schema non valido');
      error.name = 'TechnicalParseError';
      throw error;
    },
    async () => { alternateCalls++; return { autore_giorno: 'Autore valido' }; },
    technicalFallbackOptions(),
  );
  assert.deepEqual(result, { autore_giorno: 'Autore valido' });
  assert.equal(alternateCalls, 1);
});

test('a biographical validation error is not converted into technical fallback', async () => {
  let preferredCalls = 0;
  let alternateCalls = 0;
  await assert.rejects(() => generateAuthorSeedWithTechnicalFallback(
    async () => {
      preferredCalls++;
      const error = new Error('data biografica non valida');
      error.name = 'EditorialValidationError';
      throw error;
    },
    async () => { alternateCalls++; return 'unexpected'; },
    technicalFallbackOptions(),
  ), /data biografica/u);
  assert.equal(preferredCalls, 1);
  assert.equal(alternateCalls, 0);
});

test('an alternate-model failure is fail closed with no third technical attempt', async () => {
  let calls = 0;
  await assert.rejects(() => generateAuthorSeedWithTechnicalFallback(
    async () => {
      calls++;
      const error = new Error('primary unavailable');
      error.name = 'TechnicalApiError';
      throw error;
    },
    async () => {
      calls++;
      throw new Error('alternate unavailable');
    },
    technicalFallbackOptions(),
  ), /alternate unavailable/u);
  assert.equal(calls, 2);
});

test('the shared author budget prevents a fourth call across technical and editorial recovery', async () => {
  const budget = { remaining: 3 };
  let calls = 0;
  const technicalOptions = {
    budget,
    isRetryableTechnicalError: () => true,
  };
  await generateAuthorSeedWithTechnicalFallback(
    async () => { calls++; throw new Error('primary technical failure'); },
    async () => { calls++; return 'technical recovery'; },
    technicalOptions,
  );
  await assert.rejects(() => generateAuthorSeedWithTechnicalFallback(
    async () => { calls++; throw new Error('date recovery technical failure'); },
    async () => { calls++; return 'must not run'; },
    technicalOptions,
  ), /date recovery technical failure/u);
  assert.equal(calls, 3);
  assert.equal(budget.remaining, 0);
});
