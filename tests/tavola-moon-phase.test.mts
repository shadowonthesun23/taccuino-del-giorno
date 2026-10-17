import assert from 'node:assert/strict';
import test from 'node:test';
import { Body, Illumination } from 'astronomy-engine';
import { getTavolaMoonPhase } from '../lib/tavola-moon-phase.ts';

test('a principal phase occurring during the Rome calendar day takes naming priority', () => {
  const cases = [
    ['2026-09-11', 'new'],
    ['2026-09-18', 'first-quarter'],
    ['2026-09-26', 'full'],
    ['2026-10-03', 'last-quarter'],
    ['2026-10-10', 'new'],
  ] as const;
  for (const [dateIso, phase] of cases) assert.equal(getTavolaMoonPhase(dateIso).phase, phase, dateIso);
});

test('days adjacent to principal phases retain the correct intermediate phase', () => {
  const cases = [
    ['2026-09-10', 'waning-crescent'], ['2026-09-12', 'waxing-crescent'],
    ['2026-09-17', 'waxing-crescent'], ['2026-09-19', 'waxing-gibbous'],
    ['2026-09-25', 'waxing-gibbous'], ['2026-09-27', 'waning-gibbous'],
    ['2026-10-02', 'waning-gibbous'], ['2026-10-04', 'waning-crescent'],
    ['2026-10-09', 'waning-crescent'], ['2026-10-11', 'waxing-crescent'],
    ['2026-10-16', 'waxing-crescent'], ['2026-10-17', 'waxing-crescent'],
    ['2026-10-18', 'first-quarter'], ['2026-10-19', 'waxing-gibbous'],
  ] as const;
  for (const [dateIso, phase] of cases) assert.equal(getTavolaMoonPhase(dateIso).phase, phase, dateIso);
});

test('illumination is astronomical at noon Europe/Rome across the daylight-saving change', () => {
  const summer = getTavolaMoonPhase('2026-10-24');
  const winter = getTavolaMoonPhase('2026-10-25');
  assert.equal(summer.illumination, Math.round(Illumination(Body.Moon, new Date('2026-10-24T10:00:00Z')).phase_fraction * 100));
  assert.equal(winter.illumination, Math.round(Illumination(Body.Moon, new Date('2026-10-25T11:00:00Z')).phase_fraction * 100));
  assert.equal(getTavolaMoonPhase('2026-10-25').phase, 'waxing-gibbous');
  assert.equal(getTavolaMoonPhase('2026-10-26').phase, 'full');
  assert.deepEqual(getTavolaMoonPhase('2026-10-17'), getTavolaMoonPhase('2026-10-17'));
  const priorTimezone = process.env.TZ;
  try {
    process.env.TZ = 'America/Los_Angeles';
    assert.deepEqual(getTavolaMoonPhase('2026-10-17'), { phase: 'waxing-crescent', illumination: 38 });
  } finally {
    if (priorTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = priorTimezone;
  }
});
