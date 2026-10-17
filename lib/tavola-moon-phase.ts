import { Body, Illumination, MoonPhase, SearchMoonPhase } from 'astronomy-engine';
import type { MoonPhaseId } from './types';

const dayInMs = 86_400_000;
const romeDateTime = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Rome',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const principalPhases: Array<{ angle: number; phase: MoonPhaseId }> = [
  { angle: 0, phase: 'new' },
  { angle: 90, phase: 'first-quarter' },
  { angle: 180, phase: 'full' },
  { angle: 270, phase: 'last-quarter' },
];

function getRomeInstant(dateIso: string, hour: number): Date {
  const [year, month, day] = dateIso.split('-').map(Number);
  const targetUtc = Date.UTC(year, month - 1, day, hour);
  const parts = Object.fromEntries(romeDateTime.formatToParts(new Date(targetUtc)).map(({ type, value }) => [type, Number(value)]));
  const displayedAsUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return new Date(targetUtc - (displayedAsUtc - targetUtc));
}

function getRomeDateEnd(dateIso: string): Date {
  const [year, month, day] = dateIso.split('-').map(Number);
  const nextDate = new Date(Date.UTC(year, month - 1, day + 1));
  return getRomeInstant(nextDate.toISOString().slice(0, 10), 0);
}

function getPhaseAtAngle(angle: number): MoonPhaseId {
  if (angle < 90) return 'waxing-crescent';
  if (angle < 180) return 'waxing-gibbous';
  if (angle < 270) return 'waning-gibbous';
  return 'waning-crescent';
}

/**
 * Describes the selected Europe/Rome calendar day. Principal phases occurring
 * during that day take naming priority; illumination is always sampled at
 * 12:00 Europe/Rome, regardless of the device timezone or current time.
 */
export function getTavolaMoonPhase(dateIso: string): { phase: MoonPhaseId; illumination: number } {
  const start = getRomeInstant(dateIso, 0);
  const end = getRomeDateEnd(dateIso);
  const referenceTime = getRomeInstant(dateIso, 12);
  const durationDays = (end.getTime() - start.getTime()) / dayInMs;
  const dailyEvent = principalPhases.find(({ angle }) => SearchMoonPhase(angle, start, durationDays) !== null);
  const angleAtReference = MoonPhase(referenceTime);
  const illumination = Math.round(Illumination(Body.Moon, referenceTime).phase_fraction * 100);

  return {
    phase: dailyEvent?.phase ?? getPhaseAtAngle(angleAtReference),
    illumination,
  };
}
