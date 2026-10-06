import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDailyFigureSeedPrompt, findUsedDailyFigure, isSameDailyFigure, loadDailyFigureHistory, normalizeFigureName } from '../lib/daily-figure.ts';
import { generateInitialAuthorSeedWithRecovery } from '../lib/author-seed-recovery.ts';
import { getAuthorQualification, getAuthorShortDescription } from '../lib/author-description.ts';

test('Tennyson is excluded across titles, punctuation and the full prior archive', async () => {
  const history = await loadDailyFigureHistory('2026-10-06', async () => [
    { data: '2026-08-06', autore_giorno: 'Alfred, Lord Tennyson' },
    { data: '2025-01-01', autore_giorno: 'Samuel Langhorne Clemens' },
    { data: '2026-10-07', autore_giorno: 'Figura futura' },
  ]);
  assert.equal(findUsedDailyFigure({ name: 'Alfred Tennyson' }, history)?.date, '2026-08-06');
  assert.equal(findUsedDailyFigure({ name: 'Mark Twain', aliases: ['Samuel Langhorne Clemens'], wikidataId: 'Q7245' }, history)?.date, '2025-01-01');
  assert.equal(history.length, 2);
});

test('identity handles initials, diacritics and aliases while QIDs distinguish homonyms', () => {
  assert.equal(normalizeFigureName('Alfred, Lord Tennyson'), 'alfred tennyson');
  assert.equal(isSameDailyFigure({ name: 'W. A. Mozart' }, { name: 'Wolfgang Amadeus Mozart' }), true);
  assert.equal(isSameDailyFigure({ name: 'José Saramago' }, { name: 'Jose Saramago' }), true);
  assert.equal(isSameDailyFigure({ name: 'Maria Rossi' }, { name: 'Mario Rossi' }), false);
  assert.equal(isSameDailyFigure({ name: 'Mozart' }, { name: 'Wolfgang Amadeus Mozart' }), false);
  assert.equal(isSameDailyFigure({ name: 'Pseudonimo', wikidataId: 'Q1' }, { name: 'Nome diverso', wikidataId: 'Q1' }), true);
  assert.equal(isSameDailyFigure({ name: 'Mario Rossi', wikidataId: 'Q1' }, { name: 'Mario Rossi', wikidataId: 'Q2' }), false);
});

test('figure history is paginated beyond 500 rows and never accepts a partial failed archive', async () => {
  const calls: number[][] = [];
  const history = await loadDailyFigureHistory('2026-10-06', async (from, to) => {
    calls.push([from, to]);
    return from === 0 ? Array.from({ length: 500 }, () => ({ data: '2026-01-01', autore_giorno: 'Una figura' }))
      : [{ data: '2020-01-01', autore_giorno: 'Figura molto precedente' }];
  });
  assert.deepEqual(calls, [[0, 499], [500, 999]]);
  assert.equal(history.length, 501);
  assert.equal(history.at(-1)?.name, 'Figura molto precedente');
  await assert.rejects(() => loadDailyFigureHistory('2026-10-06', async () => { throw new Error('offline'); }), /offline/u);
});

test('automatic recovery continues to the next unused identity within the existing call budget', async () => {
  const history = [{ date: '2026-08-06', name: 'Alfred, Lord Tennyson' }];
  const choices = ['Alfred Tennyson', 'Alfred, Lord Tennyson', 'Figura nuova'];
  const rejected: string[] = [];
  const next = async () => {
    const name = choices.shift()!;
    if (findUsedDailyFigure({ name }, history)) throw Object.assign(new Error('duplicate'), { rejectedAuthor: name });
    return { autore_giorno: name };
  };
  const seed = await generateInitialAuthorSeedWithRecovery(next, async name => { rejected.push(name); return next(); }, {
    forcedAuthor: '', maxRecoveries: 2,
    getRecoveryInfo: error => error instanceof Error && 'rejectedAuthor' in error ? { rejectedAuthor: String(error.rejectedAuthor) } : null,
  });
  assert.equal(seed.autore_giorno, 'Figura nuova');
  assert.deepEqual(rejected, ['Alfred Tennyson', 'Alfred, Lord Tennyson']);
});

test('prompt puts cultural importance first, includes all arts and reserves duplicates for manual overrides', () => {
  const history = [{ date: '2026-08-06', name: 'Alfred, Lord Tennyson' }];
  const automatic = buildDailyFigureSeedPrompt('2026-10-06', '6 ottobre', '', history);
  for (const term of ['pittori', 'scultori', 'compositori', 'architetti', 'registi', 'nascita o morte', 'Alfred, Lord Tennyson']) assert.ok(automatic.includes(term));
  assert.ok(automatic.indexOf('1. Importanza') < automatic.indexOf('4. Qualità'));
  assert.doesNotMatch(automatic, /Evita musicisti|Preferisci la nascita/u);
  assert.match(buildDailyFigureSeedPrompt('2026-10-06', '6 ottobre', 'Alfred Tennyson', history), /override editoriale manuale esplicito/u);
});

test('nonliterary figures retain their real saved qualification in exports and Social', () => {
  for (const [name, role] of [['Andy Warhol', 'artista statunitense'], ['Auguste Rodin', 'scultore francese'], ['Le Corbusier', 'architetto svizzero'], ['Akira Kurosawa', 'regista giapponese']]) {
    const bio = `Nato in questo giorno nel 1900, ${role}.`;
    assert.equal(getAuthorQualification(bio, name), role);
    assert.equal(getAuthorShortDescription(bio, name), `${role[0].toUpperCase()}${role.slice(1)}.`);
  }
});
