import assert from 'node:assert/strict';
import test from 'node:test';
import { Body, Equator, Horizon, Observer } from 'astronomy-engine';
import { getVisiblePlanets } from '../lib/visible-planets.ts';

test('archive planet estimates use the selected date and existing region', () => {
  const september = getVisiblePlanets('2026-09-18', 'center', 'IT');
  const october = getVisiblePlanets('2026-10-17', 'center', 'IT');
  assert.notDeepEqual(september, october);
  assert.notDeepEqual(october, getVisiblePlanets('2026-10-17', 'north', 'IT'));
  assert.notDeepEqual(october, getVisiblePlanets('2026-10-17', 'south', 'IT'));
  assert.ok(october.length <= 3);
  for (const planet of october) {
    assert.ok(planet.altitude >= 8);
    assert.match(planet.bestTime, /^\d\d:\d\d$/u);
  }
});

test('the archived observing night formats times correctly across Rome daylight-saving end', () => {
  const before = getVisiblePlanets('2026-10-24', 'center', 'IT');
  const after = getVisiblePlanets('2026-10-25', 'center', 'IT');
  assert.equal(before.find(planet => planet.body === Body.Saturn)?.bestTime, '23:30');
  assert.equal(after.find(planet => planet.body === Body.Saturn)?.bestTime, '22:30');
  const jupiter = before.find(planet => planet.body === Body.Jupiter)!;
  assert.equal(jupiter.bestTime, '06:00');
  const observer = new Observer(41.9028, 12.4964, 20);
  const instant = new Date('2026-10-25T05:00:00Z'); // 06:00 CET, in the night beginning on October 24.
  const equatorial = Equator(Body.Jupiter, instant, observer, true, true);
  const horizontal = Horizon(instant, observer, equatorial.ra, equatorial.dec, 'normal');
  assert.equal(jupiter.altitude, Math.round(horizontal.altitude));
  assert.equal(jupiter.direction, 'Sud-est');
  assert.ok(horizontal.azimuth >= 112.5 && horizontal.azimuth < 157.5);
});

test('archived planet results do not depend on the device timezone or current clock', () => {
  const expected = getVisiblePlanets('2026-09-18', 'south', 'EN');
  const oldTimezone = process.env.TZ;
  const oldNow = Date.now;
  try {
    process.env.TZ = 'Pacific/Honolulu';
    Date.now = () => Date.UTC(2040, 0, 1);
    assert.deepEqual(getVisiblePlanets('2026-09-18', 'south', 'EN'), expected);
  } finally {
    Date.now = oldNow;
    if (oldTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = oldTimezone;
  }
});
