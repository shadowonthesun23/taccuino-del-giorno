import assert from 'node:assert/strict';
import test from 'node:test';
import { Body, DefineStar, Equator, Horizon } from 'astronomy-engine';
import { DISCOVERY_STARS } from '../lib/discovery-stars.ts';
import { getObservableStars, getStarHorizontal, getStarNight, getStarObservingBand, selectDiscoveryStar } from '../lib/star-observation.ts';
import { getSkyObserver } from '../lib/visible-planets.ts';

test('six catalog entries retain source astrometry, proper-motion units, assets and six-language editorial notes', () => {
  assert.equal(DISCOVERY_STARS.length, 6);
  assert.deepEqual(DISCOVERY_STARS.map(star => star.hr), [2491, 7001, 5340, 1457, 6134, 1708]);
  const sirius = DISCOVERY_STARS[0];
  assert.equal(sirius.raHours, 6 + 45 / 60 + 8.9 / 3600);
  assert.equal(sirius.decDegrees, -(16 + 42 / 60 + 58 / 3600));
  assert.equal(sirius.pmRaCosDecArcsecYear, -0.553);
  for (const star of DISCOVERY_STARS) {
    assert.equal(star.epoch, 2000);
    assert.ok(star.raHours >= 0 && star.raHours < 24 && Math.abs(star.decDegrees) <= 90);
    assert.equal(star.asset, `star-${star.id}.webp`);
    assert.match(star.coordinateSourceUrl, /cdsarc.*V\/50/u);
    for (const language of ['IT', 'EN', 'FR', 'DE', 'ES', 'PT'] as const) assert.ok(star.names[language] && star.constellation[language] && star.note[language]);
  }
});

test('night boundaries use local noons and have 23 or 25 hours across DST', () => {
  const spring = getStarNight('2026-03-28')!;
  const autumn = getStarNight('2026-10-24')!;
  assert.equal((spring.end.getTime() - spring.start.getTime()) / 3_600_000, 23);
  assert.equal((autumn.end.getTime() - autumn.start.getTime()) / 3_600_000, 25);
  assert.equal(spring.end.toISOString(), '2026-03-29T10:00:00.000Z');
  assert.equal(autumn.end.toISOString(), '2026-10-25T11:00:00.000Z');
  assert.equal(getStarNight('2026-02-30'), null);
});

for (const date of ['2026-01-15', '2026-04-15', '2026-07-15', '2026-10-17', '2026-03-28', '2026-10-24']) {
  test(`every eligible recommendation on ${date} stays above 20° with the Sun below −12° for at least 30 minutes`, () => {
    for (const region of ['north', 'center', 'south'] as const) {
      const night = getStarNight(date)!;
      const observer = getSkyObserver(region);
      const eligible = getObservableStars(date, region);
      assert.ok(eligible.length > 0);
      for (const item of eligible) {
        const start = new Date(item.windowStart).getTime(), end = new Date(item.windowEnd).getTime();
        assert.ok(start >= night.start.getTime() && end <= night.end.getTime());
        assert.ok(end - start >= 30 * 60_000);
        // Finer than the production grid, independently check intermediate instants.
        for (let time = start; time <= end; time += 2 * 60_000) {
          const instant = new Date(time);
          const sun = Equator(Body.Sun, instant, observer, true, true);
          assert.ok(Horizon(instant, observer, sun.ra, sun.dec, 'normal').altitude < -12);
          assert.ok(getStarHorizontal(item.star, instant, observer).altitude > 20);
        }
      }
      const selected = selectDiscoveryStar(date, region)!;
      assert.ok(eligible.some(item => item.star.id === selected.star.id));
    }
  });
}

test('all six stars can be selected naturally, while Antares is not falsely promoted in the North', () => {
  const cases = [
    ['2026-01-01', 'south', 'capella'], ['2026-01-04', 'south', 'sirius'], ['2026-01-07', 'south', 'vega'],
    ['2026-01-07', 'center', 'aldebaran'], ['2026-01-10', 'south', 'arcturus'], ['2026-03-05', 'south', 'antares'],
  ] as const;
  for (const [date, region, id] of cases) assert.equal(selectDiscoveryStar(date, region)?.star.id, id);
  const antares = DISCOVERY_STARS.find(star => star.id === 'antares')!;
  assert.equal(selectDiscoveryStar('2026-06-15', 'north', [antares]), null);
  assert.ok(selectDiscoveryStar('2026-06-15', 'south', [antares]));
  assert.equal(selectDiscoveryStar('2026-10-17', 'center', []), null);
  assert.equal(selectDiscoveryStar('invalid', 'center'), null);
});

test('rotation is repeatable, varies across consecutive nights and ignores device clock and timezone', () => {
  const expected = selectDiscoveryStar('2026-10-17', 'center');
  const timezone = process.env.TZ, now = Date.now, random = Math.random;
  try {
    process.env.TZ = 'Pacific/Honolulu'; Date.now = () => Date.UTC(2040, 0, 1);
    Math.random = () => { throw new Error('No random selection'); };
    assert.deepEqual(selectDiscoveryStar('2026-10-17', 'center'), expected);
    const ids = new Set(Array.from({ length: 12 }, (_, index) => selectDiscoveryStar(`2026-01-${String(index + 1).padStart(2, '0')}`, 'center')?.star.id));
    assert.ok(ids.size >= 3);
  } finally {
    if (timezone === undefined) delete process.env.TZ; else process.env.TZ = timezone;
    Date.now = now; Math.random = random;
  }
});

test('pure vector positions agree with the independent far-field DefineStar reference within 0.02 degrees', () => {
  const date = new Date('2026-07-15T21:00:00Z'), observer = getSkyObserver('center');
  const years = (date.getTime() - Date.UTC(2000, 0, 1, 12)) / (365.25 * 86_400_000);
  for (const star of DISCOVERY_STARS) {
    const ra = star.raHours + star.pmRaCosDecArcsecYear * years / (3600 * 15 * Math.cos(star.decDegrees * Math.PI / 180));
    const dec = star.decDegrees + star.pmDecArcsecYear * years / 3600;
    DefineStar(Body.Star8, ra, dec, 1000); // Test-only far-field reference, never used by application code.
    const eq = Equator(Body.Star8, date, observer, true, true);
    const reference = Horizon(date, observer, eq.ra, eq.dec, 'normal');
    const actual = getStarHorizontal(star, date, observer);
    assert.ok(Math.abs(reference.altitude - actual.altitude) < .02);
    const azimuthError = Math.abs(((reference.azimuth - actual.azimuth + 540) % 360) - 180);
    assert.ok(azimuthError < .02);
  }
});

test('human observing bands use Rome time, window midpoint and regional morning twilight', () => {
  const observation = getObservableStars('2026-10-17', 'center')[0];
  for (const [start, end, expected] of [
    ['2026-10-17T19:00Z', '2026-10-17T19:40Z', 'evening'],
    ['2026-10-17T20:00Z', '2026-10-17T20:40Z', 'night'],
    ['2026-10-17T22:00Z', '2026-10-17T22:40Z', 'afterMidnight'],
    ['2026-10-18T03:00Z', '2026-10-18T03:40Z', 'beforeDawn'],
    ['2026-10-17T19:40Z', '2026-10-17T20:00Z', 'evening'],
    ['2026-10-17T21:50Z', '2026-10-17T22:10Z', 'afterMidnight'],
  ] as const) assert.equal(getStarObservingBand({ ...observation, windowStart: start, windowEnd: end }), expected);
  // Same UTC recommendation shifts band after the autumn change, still Rome time.
  assert.equal(getStarObservingBand({ ...observation, nightDate: '2026-10-25', windowStart: '2026-10-25T20:00Z', windowEnd: '2026-10-25T20:40Z' }), 'evening');
  assert.equal(getStarObservingBand(selectDiscoveryStar('2026-10-03', 'center')!), 'beforeDawn');
  assert.equal(getStarObservingBand(selectDiscoveryStar('2026-10-17', 'center')!), 'afterMidnight');
});

test('recent repetition changes only comparable eligible picks and leaves single candidates untouched', () => {
  const selected = selectDiscoveryStar('2026-01-09', 'center')!;
  assert.equal(selected.star.id, 'arcturus');
  const eligible = getObservableStars('2026-01-09', 'center');
  const previousNominal = eligible.find(item => item.star.id === 'aldebaran')!;
  assert.ok(Math.abs(selected.quality - previousNominal.quality) <= .08);
  const catalog = [selected.star];
  assert.deepEqual(selectDiscoveryStar('2026-01-09', 'center', catalog), getObservableStars('2026-01-09', 'center', catalog)[0]);
});
