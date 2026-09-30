import assert from 'node:assert/strict';
import test from 'node:test';
import { getMoonPhaseGeometry } from '../lib/moon-phase-geometry.ts';
import type { MoonPhaseId } from '../lib/types.ts';

const cases: Array<[MoonPhaseId, number, boolean]> = [
  ['waxing-crescent', 12, false],
  ['first-quarter', 50, false],
  ['waxing-gibbous', 88, false],
  ['full', 100, false],
  ['waning-gibbous', 88, true],
  ['last-quarter', 50, true],
  ['waning-crescent', 12, true],
];

for (const [phase, illumination, isWaning] of cases) {
  test(`${phase} at ${illumination}% illuminates the correct area and side`, () => {
    const geometry = getMoonPhaseGeometry(phase, illumination);
    assert.equal(geometry.isWaning, isWaning);
    assert.ok(geometry.litPath);
    const arcs = [...geometry.litPath.matchAll(/A([\d.]+) ([\d.]+) 0 0 ([01])/gu)];
    const outerRadius = Number(arcs[0][1]);
    const discArea = Math.PI * outerRadius ** 2;
    // SVG sweep 0 returns along the right half (crescent), sweep 1 along the left (gibbous).
    const terminator = arcs[1];
    const terminatorArea = terminator ? Math.PI * Number(terminator[1]) * Number(terminator[2]) / 2 : 0;
    const litArea = discArea / 2 + (terminator?.[3] === '1' ? terminatorArea : -terminatorArea);
    assert.ok(Math.abs(litArea / discArea * 100 - illumination) < 0.00001);
  });
}

test('waxing and waning share the same illuminated area, mirrored rather than complemented', () => {
  assert.equal(getMoonPhaseGeometry('waxing-gibbous', 88).litPath, getMoonPhaseGeometry('waning-gibbous', 88).litPath);
  assert.equal(getMoonPhaseGeometry('new', 0).litPath, null);
});
