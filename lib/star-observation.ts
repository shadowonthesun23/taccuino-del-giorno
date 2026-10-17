import { Body, Equator, EquatorFromVector, Horizon, RotateVector, Rotation_EQJ_EQD, SearchAltitude, Spherical, VectorFromSphere, type Observer } from 'astronomy-engine';
import { DISCOVERY_STARS, type DiscoveryStar } from './discovery-stars.ts';
import { getSkyObserver, makeRomeDate, type SkyRegion } from './visible-planets.ts';

const minute = 60_000;
const sampleStep = 10 * minute;
const j2000 = Date.UTC(2000, 0, 1, 12);

export interface StarObservation {
  star: DiscoveryStar;
  region: SkyRegion;
  nightDate: string;
  bestTime: string;
  windowStart: string;
  windowEnd: string;
  azimuth: number;
  maxAltitude: number;
  durationMinutes: number;
  quality: number;
}

export function getStarNight(dateIso: string): { start: Date; end: Date } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(dateIso)) return null;
  const day = new Date(`${dateIso}T12:00:00Z`);
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== dateIso) return null;
  const followingDate = new Date(day.getTime() + 86_400_000).toISOString().slice(0, 10);
  // Actual local noons, not a fixed 24-hour duration across CET/CEST changes.
  return { start: makeRomeDate(dateIso, 12), end: makeRomeDate(followingDate, 12) };
}

/** Tangential BSC proper motion in its fixed J2000 frame, then precession/nutation
 * to the equator of date. Unit vectors represent direction, not invented distance.
 * No DefineStar registers, parallax claims or mutable global ephemeris state.
 */
export function getStarHorizontal(star: DiscoveryStar, date: Date, observer: Observer) {
  const years = (date.getTime() - j2000) / (365.25 * 86_400_000);
  const dec = star.decDegrees + star.pmDecArcsecYear * years / 3600;
  const ra = star.raHours + star.pmRaCosDecArcsecYear * years / (3600 * 15 * Math.cos(star.decDegrees * Math.PI / 180));
  const direction = VectorFromSphere(new Spherical(dec, ra * 15, 1), date);
  const equatorial = EquatorFromVector(RotateVector(Rotation_EQJ_EQD(date), direction));
  return Horizon(date, observer, equatorial.ra, equatorial.dec, 'normal');
}

export function getObservableStars(dateIso: string, region: SkyRegion, catalog: readonly DiscoveryStar[] = DISCOVERY_STARS): StarObservation[] {
  const night = getStarNight(dateIso);
  if (!night) return [];
  const observer = getSkyObserver(region);
  const samples: Array<{ date: Date; dark: boolean }> = [];
  for (let time = night.start.getTime(); time <= night.end.getTime(); time += sampleStep) {
    const date = new Date(time);
    const sun = Equator(Body.Sun, date, observer, true, true);
    samples.push({ date, dark: Horizon(date, observer, sun.ra, sun.dec, 'normal').altitude < -12 });
  }
  return catalog.flatMap(star => {
    type Sample = { date: Date; altitude: number; azimuth: number };
    const runs: Sample[][] = [];
    let run: Sample[] = [];
    for (const sample of samples) {
      const horizontal = sample.dark ? getStarHorizontal(star, sample.date, observer) : null;
      if (horizontal && horizontal.altitude > 20) run.push({ date: sample.date, altitude: horizontal.altitude, azimuth: horizontal.azimuth });
      else if (run.length) { runs.push(run); run = []; }
    }
    if (run.length) runs.push(run);
    const qualified = runs.filter(part => part.at(-1)!.date.getTime() - part[0].date.getTime() >= 30 * minute);
    if (!qualified.length) return [];
    const useful = qualified.reduce((best, part) => Math.max(...part.map(sample => sample.altitude)) > Math.max(...best.map(sample => sample.altitude)) ? part : best);
    const peakIndex = useful.reduce((best, sample, index) => sample.altitude > useful[best].altitude ? index : best, 0);
    const peak = useful[peakIndex];
    // A 30–60 minute recommendation near the best altitude, entirely inside a valid run.
    const first = Math.max(0, Math.min(peakIndex - 3, useful.length - 4));
    const last = Math.min(useful.length - 1, Math.max(peakIndex + 3, first + 3));
    const durationMinutes = (useful.at(-1)!.date.getTime() - useful[0].date.getTime()) / minute;
    const quality = (peak.altitude / 90) * .6 + (Math.min(durationMinutes, 360) / 360) * .25 + ((1.5 - star.magnitude) / 3) * .15;
    return [{ star, region, nightDate: dateIso, bestTime: peak.date.toISOString(), windowStart: useful[first].date.toISOString(), windowEnd: useful[last].date.toISOString(), azimuth: peak.azimuth, maxAltitude: peak.altitude, durationMinutes, quality }];
  });
}

function baseSelection(eligible: StarObservation[], dateIso: string): StarObservation | null {
  eligible = [...eligible].sort((a, b) => b.quality - a.quality || a.star.id.localeCompare(b.star.id));
  if (!eligible.length) return null;
  const favored = eligible.filter(item => item.quality >= eligible[0].quality - .18);
  const rotation = [...eligible, ...favored];
  const ordinal = Math.floor(new Date(`${dateIso}T12:00:00Z`).getTime() / 86_400_000);
  return rotation[((ordinal % rotation.length) + rotation.length) % rotation.length];
}

/** Preserve the weighted daily rotation. A recent nominal pick incurs a small
 * cooldown, only against alternatives within 0.08 quality. Compare the preceding
 * three BASE picks, not visits or recursive selections: bounded and order-independent.
 */
export function selectDiscoveryStar(dateIso: string, region: SkyRegion, catalog: readonly DiscoveryStar[] = DISCOVERY_STARS): StarObservation | null {
  const eligible = getObservableStars(dateIso, region, catalog);
  const base = baseSelection(eligible, dateIso);
  if (!base || eligible.length === 1) return base;
  const penalties = new Map<string, number>();
  for (const [index, penalty] of [.08, .05, .025].entries()) {
    const previousDate = new Date(new Date(`${dateIso}T12:00:00Z`).getTime() - (index + 1) * 86_400_000).toISOString().slice(0, 10);
    const previous = baseSelection(getObservableStars(previousDate, region, catalog), previousDate);
    if (previous) penalties.set(previous.star.id, (penalties.get(previous.star.id) ?? 0) + penalty);
  }
  if (!penalties.has(base.star.id)) return base;
  const comparable = eligible.filter(item => Math.abs(item.quality - base.quality) <= .08);
  const score = (item: StarObservation) => item.quality - (penalties.get(item.star.id) ?? 0) + (item === base ? .03 : 0);
  return comparable.sort((a, b) => score(b) - score(a) || a.star.id.localeCompare(b.star.id))[0];
}

export type StarObservingBand = 'evening' | 'night' | 'afterMidnight' | 'beforeDawn';

/** Classify the midpoint of the real recommendation, so a boundary-spanning
 * window follows its majority. Before dawn = final two hours before morning
 * nautical twilight (Sun rising through −12°) at the selected regional observer.
 * Otherwise: before 22:00 evening; 22:00–00:00 night; 00:00 onward after midnight.
 * This presentation helper never changes eligibility, peak or recommended times.
 */
export function getStarObservingBand(observation: StarObservation): StarObservingBand {
  const middle = new Date((Date.parse(observation.windowStart) + Date.parse(observation.windowEnd)) / 2);
  const night = getStarNight(observation.nightDate)!;
  const dawn = SearchAltitude(Body.Sun, getSkyObserver(observation.region), 1, night.start, (night.end.getTime() - night.start.getTime()) / 86_400_000, -12)?.date;
  if (dawn && middle.getTime() >= dawn.getTime() - 120 * minute && middle <= dawn) return 'beforeDawn';
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', hourCycle: 'h23' }).format(middle));
  return hour >= 12 && hour < 22 ? 'evening' : hour >= 22 ? 'night' : 'afterMidnight';
}
