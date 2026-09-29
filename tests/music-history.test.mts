import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { evaluateDailyEditorialQuality, type EditorialQualityContext } from '../lib/editorial-quality.ts';
import { evaluateMusicHistory, repairMusicOnly, validateGeneratedMusic, type DailyMusicProposal, type RecentMusicHistoryEntry } from '../lib/music-history.ts';
import { sanitizeManualDayContent } from '../lib/manual-day.ts';

const TODAY = '2026-09-29';
const proposal: DailyMusicProposal = {
  brano: 'Prélude, op. 1', autore: 'Frédéric Chopin', genere: 'piano',
  motivo: 'Una scelta coerente con il tema.', chiave_ricerca: 'Frédéric Chopin Prélude op. 1',
};
const ago = (days: number) => {
  const date = new Date(`${TODAY}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
};
const historyRow = (days: number, title: string, author = 'Frederic Chopin'): RecentMusicHistoryEntry => ({ date: ago(days), title, author });

test('rejects the same normalized track and author within 90 days', () => {
  const issues = evaluateMusicHistory(proposal, [historyRow(46, 'PRELUDE OP. 1')], TODAY);
  assert.ok(issues.some(({ code }) => code === 'music_recent_track'));
});

test('rejects an author used within 30 days even for a different track', () => {
  const issues = evaluateMusicHistory(proposal, [historyRow(12, 'Un altro brano')], TODAY);
  assert.ok(issues.some(({ code }) => code === 'music_recent_composer'));
  assert.equal(issues.some(({ code }) => code === 'music_recent_track'), false);
});

test('rejects an author with four dated entries inside 90 days', () => {
  const history = [historyRow(10, 'A'), historyRow(35, 'B'), historyRow(60, 'C'), historyRow(89, 'D')];
  assert.ok(evaluateMusicHistory(proposal, history, TODAY).some(({ code }) => code === 'music_frequent_composer'));
});

test('accepts a track and author outside their temporal windows', () => {
  const history = [
    historyRow(31, 'Track 1'), historyRow(45, 'Track 2'), historyRow(60, 'Track 3'),
    historyRow(91, proposal.brano),
  ];
  assert.deepEqual(evaluateMusicHistory(proposal, history, TODAY), []);
});

test('the verified Prowler entry from August 13 is rejected 46 days later', () => {
  const issues = evaluateMusicHistory(
    { brano: 'Prowler', autore: 'Bohren & der Club of Gore' },
    [{ date: '2026-08-13', title: 'Prowler', author: 'Bohren & der Club of Gore' }],
    '2026-09-28',
  );
  assert.equal(issues.find(({ code }) => code === 'music_recent_track')?.daysAgo, 46);
});

test('rejects generated music missing any required text field', () => {
  const invalid = { ...proposal, motivo: '  ' };
  assert.ok(validateGeneratedMusic(invalid, [], TODAY).some(({ code }) => code === 'music_missing_reason'));
});

test('music repair replaces only the musica property', async () => {
  const source = {
    tema_guida: 'resistenza', autore_giorno: 'Autrice', citazione: { testo: 'Una frase' },
    parola_giorno: { parola: 'Tenacia' }, musica: proposal,
  };
  const before = structuredClone(source);
  const replacement = { ...proposal, brano: 'A New Song', autore: 'Different Artist' };
  const result = await repairMusicOnly(source, {
    date: TODAY, history: [historyRow(46, proposal.brano)],
    generateProposal: async () => replacement,
  });
  assert.deepEqual({ ...result, musica: before.musica }, before);
  assert.deepEqual(result.musica, replacement);
});

test('music repair retries one rejected response and accepts the second valid one', async () => {
  const initial = proposal;
  const firstRepair = { ...proposal, brano: 'PRELUDE OP. 1', genere: 'variante non valida' };
  const accepted = { ...proposal, brano: 'New composition', autore: 'A Different Artist' };
  const seenRejected: unknown[] = [];
  let calls = 0;
  const result = await repairMusicOnly({ musica: initial, citazione: { testo: 'Invariant' } }, {
    date: TODAY, history: [historyRow(46, proposal.brano)],
    generateProposal: async ({ rejectedProposal }) => {
      seenRejected.push(rejectedProposal);
      calls += 1;
      return calls === 1 ? firstRepair : accepted;
    },
  });
  assert.equal(calls, 2);
  assert.deepEqual(seenRejected, [initial, firstRepair]);
  assert.equal(result.musica.brano, accepted.brano);
  assert.deepEqual(result.citazione, { testo: 'Invariant' });
});

test('quality gate and generation use the shared music history helper', async () => {
  const content = sanitizeManualDayContent({
    autore_giorno: 'Autrice', breve_descrizione: 'Una descrizione abbastanza articolata per superare il controllo.',
    citazione: { testo: 'Una frase', autore: 'Autrice', fonte: 'Un libro' },
    parola_giorno: { parola: 'Tenacia', definizione: 'Determinazione.', etimologia: 'Latino.', esempio: 'Un esempio.', nota: 'Una nota.' },
    poesia: { testo: 'Un testo poetico abbastanza articolato\ncon due righe valide e autore vero.', autore: 'Poeta', fonte: 'Raccolta' },
    bibbia: { testo: 'Riga\n'.repeat(7), fonte: 'Proverbi 2,1-7' },
    santi: [{ nome: 'Santo', biografia: 'Una biografia.', ruolo: 'Santo', anni: '100–150' }],
    avvenimenti: ['1980 — Un evento storico descritto con sufficiente ampiezza.'], musica: proposal,
    keyword_arte_en: 'resilience', traccia_giorno: { enabled: false },
  });
  const history = [historyRow(12, 'Altro titolo')];
  const context: EditorialQualityContext = { date: TODAY, mode: 'manual', recentMusic: history, musicHistoryStatus: 'available' };
  const qualityCodes = evaluateDailyEditorialQuality(content, context).sections.find(({ section }) => section === 'music')!.issues.map(({ code }) => code);
  const generationCodes = validateGeneratedMusic(proposal, history, TODAY).map(({ code }) => code);
  assert.deepEqual(qualityCodes, generationCodes);

  const qualitySource = await readFile(new URL('../lib/editorial-quality.ts', import.meta.url), 'utf8');
  const helperSource = await readFile(new URL('../lib/music-history.ts', import.meta.url), 'utf8');
  const generationSource = await readFile(new URL('../app/api/generate/route.ts', import.meta.url), 'utf8');
  assert.match(qualitySource, /evaluateMusicHistory/u);
  assert.match(helperSource, /function evaluateMusicHistory/u);
  assert.match(helperSource, /return evaluateMusicHistory\(/u);
  assert.match(generationSource, /validateGeneratedMusic/u);
  assert.match(generationSource, /from ['"]@\/lib\/music-history['"]/u);
});
