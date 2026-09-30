import type { MoonPhaseId } from './types.ts';

/** The elliptical terminator encloses exactly the requested fraction of the disc. */
export function getMoonPhaseGeometry(phase: MoonPhaseId, illumination: number) {
  const fraction = Number.isFinite(illumination) ? Math.min(100, Math.max(0, illumination)) / 100 : 0;
  const radius = 41;
  const terminatorRadius = Number((radius * Math.abs(1 - 2 * fraction)).toFixed(6));
  const outerLimb = `M50 9A${radius} ${radius} 0 0 1 50 91`;
  const litPath = fraction === 0
    ? null
    : fraction === 0.5
      ? `${outerLimb}L50 9Z`
      : `${outerLimb}A${terminatorRadius} ${radius} 0 0 ${fraction > 0.5 ? 1 : 0} 50 9Z`;

  return {
    litPath,
    isWaning: phase.startsWith('waning') || phase === 'last-quarter',
  };
}
