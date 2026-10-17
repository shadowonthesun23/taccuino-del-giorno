import { Body, Equator, Horizon, Illumination, Observer, SearchRiseSet } from 'astronomy-engine';

export type SkyRegion = 'north' | 'center' | 'south';

export interface VisiblePlanet {
  body: Body;
  name: string;
  direction: string;
  bestTime: string;
  altitude: number;
  magnitude: number;
  viewingAid: 'naked-eye' | 'binoculars-recommended';
}

interface SkyLocation {
  latitude: number;
  longitude: number;
  height: number;
}

const ROME_TIME_ZONE = 'Europe/Rome';
const SAMPLE_MINUTES = 15;
const MINIMUM_ALTITUDE = 8;
const MAXIMUM_MAGNITUDE = 2.5;
const COMFORTABLE_NAKED_EYE_MAGNITUDE = 1.5;
const COMFORTABLE_NAKED_EYE_ALTITUDE = 15;

const LOCATIONS: Record<SkyRegion, SkyLocation> = {
  north: { latitude: 45.4642, longitude: 9.19, height: 120 },
  center: { latitude: 41.9028, longitude: 12.4964, height: 20 },
  south: { latitude: 38.1157, longitude: 13.3615, height: 14 },
};

type LanguageCode = 'IT' | 'EN' | 'FR' | 'DE' | 'ES' | 'PT';

const PLANETS: ReadonlyArray<{
  body: Body;
  IT: string; EN: string; FR: string; DE: string; ES: string; PT: string;
}> = [
  { body: Body.Mercury, IT: 'Mercurio', EN: 'Mercury', FR: 'Mercure', DE: 'Merkur', ES: 'Mercurio', PT: 'Mercúrio' },
  { body: Body.Venus, IT: 'Venere', EN: 'Venus', FR: 'Vénus', DE: 'Venus', ES: 'Venus', PT: 'Vénus' },
  { body: Body.Mars, IT: 'Marte', EN: 'Mars', FR: 'Mars', DE: 'Mars', ES: 'Marte', PT: 'Marte' },
  { body: Body.Jupiter, IT: 'Giove', EN: 'Jupiter', FR: 'Jupiter', DE: 'Jupiter', ES: 'Júpiter', PT: 'Júpiter' },
  { body: Body.Saturn, IT: 'Saturno', EN: 'Saturn', FR: 'Saturne', DE: 'Saturn', ES: 'Saturno', PT: 'Saturno' },
];

function getTimeZoneOffset(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: ROME_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const localAsUtc = Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day),
    Number(values.hour),
    Number(values.minute),
    Number(values.second),
  );

  return localAsUtc - date.getTime();
}

export function makeRomeDate(dataIso: string, hour: number): Date {
  const [year, month, day] = dataIso.split('-').map(Number);
  const desiredWallTime = Date.UTC(year, month - 1, day, hour);
  let result = new Date(desiredWallTime);

  // A second pass handles the rare case in which the first estimate crosses a DST boundary.
  for (let pass = 0; pass < 2; pass += 1) {
    result = new Date(desiredWallTime - getTimeZoneOffset(result));
  }

  return result;
}

function getHorizontalPosition(body: Body, date: Date, observer: Observer) {
  const equatorial = Equator(body, date, observer, true, true);
  return Horizon(date, observer, equatorial.ra, equatorial.dec, 'normal');
}

const DIRECTION_LABELS: Record<LanguageCode, readonly string[]> = {
  IT: ['Nord', 'Nord-est', 'Est', 'Sud-est', 'Sud', 'Sud-ovest', 'Ovest', 'Nord-ovest'],
  EN: ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'],
  FR: ['Nord', 'Nord-est', 'Est', 'Sud-est', 'Sud', 'Sud-ouest', 'Ouest', 'Nord-ouest'],
  DE: ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'],
  ES: ['Norte', 'Noreste', 'Este', 'Sureste', 'Sur', 'Suroeste', 'Oeste', 'Noroeste'],
  PT: ['Norte', 'Nordeste', 'Leste', 'Sudeste', 'Sul', 'Sudoeste', 'Oeste', 'Noroeste'],
};

export function getDirection(azimuth: number, lingua: LanguageCode): string {
  const directions = DIRECTION_LABELS[lingua] || DIRECTION_LABELS.EN;
  return directions[Math.round(azimuth / 45) % directions.length];
}

export function formatTime(date: Date, lingua: LanguageCode): string {
  const localeMap: Record<LanguageCode, string> = {
    IT: 'it-IT',
    FR: 'fr-FR',
    DE: 'de-DE',
    ES: 'es-ES',
    PT: 'pt-PT',
    EN: 'en-GB'
  };
  return new Intl.DateTimeFormat(localeMap[lingua] || 'en-GB', {
    timeZone: ROME_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

/** Shared reference cities; keeps star and planet observations on the same coordinates. */
export function getSkyObserver(region: SkyRegion): Observer {
  const location = LOCATIONS[region];
  return new Observer(location.latitude, location.longitude, location.height);
}

export function getVisiblePlanets(
  dataIso: string,
  region: SkyRegion,
  lingua: LanguageCode,
): VisiblePlanet[] {
  const observer = getSkyObserver(region);
  const start = makeRomeDate(dataIso, 12);
  const sampleCount = (24 * 60) / SAMPLE_MINUTES;
  const darkSamples: Date[] = [];

  for (let index = 0; index <= sampleCount; index += 1) {
    const date = new Date(start.getTime() + index * SAMPLE_MINUTES * 60_000);
    const sun = getHorizontalPosition(Body.Sun, date, observer);
    if (sun.altitude <= -6) darkSamples.push(date);
  }

  return PLANETS.flatMap((planet) => {
    const magnitude = Illumination(planet.body, start).mag;
    if (magnitude > MAXIMUM_MAGNITUDE) return [];

    const visibleSamples = darkSamples
      .map((date) => ({
        date,
        horizontal: getHorizontalPosition(planet.body, date, observer),
      }))
      .filter(({ horizontal }) => horizontal.altitude >= MINIMUM_ALTITUDE);

    if (visibleSamples.length < 2) return [];

    const best = visibleSamples.reduce((current, sample) => (
      sample.horizontal.altitude > current.horizontal.altitude ? sample : current
    ));
    const viewingAid: VisiblePlanet['viewingAid'] = magnitude > COMFORTABLE_NAKED_EYE_MAGNITUDE || best.horizontal.altitude < COMFORTABLE_NAKED_EYE_ALTITUDE
      ? 'binoculars-recommended'
      : 'naked-eye';

    return [{
      body: planet.body,
      name: planet[lingua],
      direction: getDirection(best.horizontal.azimuth, lingua),
      bestTime: formatTime(best.date, lingua),
      altitude: Math.round(best.horizontal.altitude),
      magnitude,
      viewingAid,
    }];
  })
    .sort((first, second) => (
      first.magnitude - second.magnitude ||
      second.altitude - first.altitude
    ))
    .slice(0, 3);
}

function getSolarEvents(dataIso: string) {
  const observer = new Observer(41.9028, 12.4964, 20);
  const midnight = makeRomeDate(dataIso, 0);
  const rise = SearchRiseSet(Body.Sun, observer, 1, midnight, 1);
  const searchStart = rise ? rise.date : midnight;
  const set = SearchRiseSet(Body.Sun, observer, -1, searchStart, 1);

  return { rise, set };
}

export function getSolarDayTimes(dataIso: string, lingua: LanguageCode): { sunrise: string; sunset: string } {
  const { rise, set } = getSolarEvents(dataIso);

  return {
    sunrise: rise ? formatTime(rise.date, lingua) : '—',
    sunset: set ? formatTime(set.date, lingua) : '—',
  };
}

export function getDaylightDuration(dataIso: string): string {
  // Use Rome coordinates (latitude, longitude, height) as the standard observer location
  const { rise, set } = getSolarEvents(dataIso);

  if (rise && set) {
    const diffMs = set.date.getTime() - rise.date.getTime();
    const diffMinutes = Math.round(diffMs / 60_000);
    if (diffMinutes > 0) {
      const hours = Math.floor(diffMinutes / 60);
      const minutes = diffMinutes % 60;
      return `${hours} h ${minutes} min`;
    }
  }

  return '—';
}
