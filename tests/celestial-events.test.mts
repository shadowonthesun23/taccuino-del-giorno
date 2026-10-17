import assert from 'node:assert/strict';
import test from 'node:test';
import { Body, Observer, Equator, Horizon, SearchRelativeLongitude } from 'astronomy-engine';
import { CELESTIAL_EVENTS_2026 } from '../lib/celestial-events-2026.ts';
import { selectCelestialEvent, formatCelestialEventDate, formatCelestialEventTime } from '../lib/celestial-events.ts';

test('selected day takes priority; otherwise use the rest of this month, then the next month only', () => {
  assert.equal(selectCelestialEvent('2026-10-21')?.context, 'today');
  assert.equal(selectCelestialEvent('2026-10-21')?.event.id, '2026-orionids');
  assert.equal(selectCelestialEvent('2026-10-17')?.event.id, '2026-orionids');
  assert.equal(selectCelestialEvent('2026-10-17')?.context, 'upcoming');
  assert.equal(selectCelestialEvent('2026-09-27')?.event.id, '2026-Saturn-opposition');
  assert.equal(selectCelestialEvent('2026-07-01')?.event.id, '2026-perseids');
  assert.equal(selectCelestialEvent('2025-12-31')?.event.id, '2026-quadrantids');
  assert.equal(selectCelestialEvent('2026-06-10'), null); // No verified July event; do not leap to August.
  assert.equal(selectCelestialEvent('2026-12-24'), null); // No inferred annual recurrence.
  assert.equal(selectCelestialEvent('2027-10-17'), null);
  for (const invalid of ['', '2026-02-30', 'invalid', '2026-13-01']) assert.equal(selectCelestialEvent(invalid), null);
});

test('explicit nights cover both calendar dates, without extending the entire shower activity period', () => {
  for (const date of ['2026-08-12', '2026-08-13']) assert.equal(selectCelestialEvent(date)?.event.id, '2026-perseids');
  for (const date of ['2026-11-17', '2026-11-18']) assert.equal(selectCelestialEvent(date)?.event.id, '2026-leonids');
  assert.equal(selectCelestialEvent('2026-11-19')?.event.id, '2026-Uranus-opposition');
  assert.equal(selectCelestialEvent('2026-10-22')?.event.id, '2026-leonids');
});

test('Rome formatting distinguishes approximate maxima, night ranges and summer/winter offsets', () => {
  const find = (id: string) => CELESTIAL_EVENTS_2026.find(event => event.id === id)!;
  assert.equal(formatCelestialEventTime(find('2026-march-lunar-eclipse'), 'IT'), '12:34');
  assert.equal(formatCelestialEventTime(find('2026-august-lunar-eclipse'), 'IT'), '06:13');
  assert.equal(formatCelestialEventTime(find('2026-perseids'), 'IT'), '≈ 04:00–06:00');
  assert.equal(formatCelestialEventTime(find('2026-leonids'), 'IT'), '≈ 00:45');
  assert.equal(formatCelestialEventTime(find('2026-draconids'), 'IT'), '≈ 03:00');
  assert.equal(formatCelestialEventTime(find('2026-Saturn-opposition'), 'IT'), null);
  assert.equal(formatCelestialEventTime(find('2026-orionids'), 'IT'), null);
  assert.match(formatCelestialEventDate(find('2026-leonids'), 'IT'), /17.*18.*nov/u);
  assert.equal(formatCelestialEventDate(find('2026-august-lunar-eclipse'), 'IT'), '28 agosto');
  const before = { ...find('2026-leonids'), peakUtc: '2026-10-25T00:30:00Z' };
  const after = { ...before, peakUtc: '2026-10-25T01:30:00Z' };
  assert.equal(formatCelestialEventTime(before, 'IT'), '≈ 02:30');
  assert.equal(formatCelestialEventTime(after, 'IT'), '≈ 02:30');
});

test('archive selection and displayed times are independent of the current clock and device timezone', () => {
  const expected = selectCelestialEvent('2026-08-28')!;
  const timezone = process.env.TZ;
  const now = Date.now;
  try {
    process.env.TZ = 'Pacific/Honolulu';
    Date.now = () => Date.UTC(2040, 1, 1);
    assert.deepEqual(selectCelestialEvent('2026-08-28'), expected);
    assert.equal(formatCelestialEventTime(expected.event, 'IT'), '06:13');
  } finally {
    if (timezone === undefined) delete process.env.TZ;
    else process.env.TZ = timezone;
    Date.now = now;
  }
});

test('catalog is sourced, localized, has coherent assets and does not claim unverified occultations', () => {
  assert.equal(new Set(CELESTIAL_EVENTS_2026.map(event => event.id)).size, CELESTIAL_EVENTS_2026.length);
  for (const event of CELESTIAL_EVENTS_2026) {
    assert.equal(event.type, event.assetType);
    assert.ok(event.startDate <= event.endDate);
    assert.match(event.sourceUrl, /^https:\/\//u);
    assert.ok(event.verification.length > 20 && event.visibilityEvidence.length > 20);
    for (const language of ['IT', 'EN', 'FR', 'DE', 'ES', 'PT'] as const) {
      assert.ok(event.title[language] && event.description[language]);
    }
    for (const region of ['north', 'center', 'south'] as const) assert.ok(event.visibility[region]);
  }
  assert.ok(!CELESTIAL_EVENTS_2026.some(event => event.type === 'occultation'));
  assert.equal(CELESTIAL_EVENTS_2026.filter(event => event.type === 'lunar-eclipse').length, 2);
  assert.equal(selectCelestialEvent('2026-03-03')?.event.visibility.center, 'not-visible');
  assert.equal(selectCelestialEvent('2026-06-09')?.event.visibility.center, 'unverified');
});

const locations = [new Observer(45.4642, 9.19, 20), new Observer(41.9028, 12.4964, 20), new Observer(38.1157, 13.3615, 20)];
function altitude(body: Body, date: Date, observer: Observer) {
  const equatorial = Equator(body, date, observer, true, true);
  return Horizon(date, observer, equatorial.ra, equatorial.dec, 'normal').altitude;
}

test('versioned opposition instants reproduce astronomy-engine and nighttime visibility at all three cities', () => {
  for (const event of CELESTIAL_EVENTS_2026.filter(event => event.type === 'opposition')) {
    const body = event.id.split('-')[1] as Body;
    const computed = SearchRelativeLongitude(body, 0, new Date('2026-01-01T00:00:00Z'));
    assert.ok(Math.abs(computed.date.getTime() - new Date(event.peakUtc!).getTime()) < 1000);
    const night = new Date(`${event.startDate}T22:00:00Z`);
    for (const observer of locations) {
      assert.ok(altitude(body, night, observer) > 8);
      assert.ok(altitude(Body.Sun, night, observer) < -12);
    }
  }
});

test('March eclipse is below every reference horizon; August is visible only in part and low at maximum', () => {
  for (const observer of locations) {
    for (let minute = 0; minute <= 339; minute += 3) {
      const date = new Date(new Date('2026-03-03T08:44:00Z').getTime() + minute * 60_000);
      assert.ok(altitude(Body.Moon, date, observer) < 0);
    }
    assert.ok(altitude(Body.Moon, new Date('2026-08-28T02:34:00Z'), observer) > 15);
    const peak = altitude(Body.Moon, new Date('2026-08-28T04:13:00Z'), observer);
    assert.ok(peak > 3 && peak < 5);
    assert.ok(altitude(Body.Moon, new Date('2026-08-28T05:52:00Z'), observer) < 0);
  }
});
