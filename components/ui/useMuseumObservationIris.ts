import { useEffect, useRef, useState } from 'react';
import { MUSEUM_OBSERVATION_DURATION_MS } from '@/lib/museum-guided-camera';
import type { MuseumGuidedObservation } from '@/lib/museum-guided-observation';

type Ellipse = { focusX: number; focusY: number; radiusX: number; radiusY: number };
export function interpolateMuseumIris(from: Ellipse, to: Ellipse, progress: number): Ellipse {
  const t = Math.min(1, Math.max(0, progress));
  // Same cubic-bezier(.4,0,.2,1) timing as the guided camera transform.
  let low = 0, high = 1;
  for (let i = 0; i < 20; i++) {
    const u = (low + high) / 2;
    const x = 3 * (1 - u) ** 2 * u * 0.4 + 3 * (1 - u) * u ** 2 * 0.2 + u ** 3;
    if (x < t) low = u; else high = u;
  }
  const u = (low + high) / 2;
  const ease = t === 0 || t === 1 ? t : 3 * (1 - u) * u ** 2 + u ** 3;
  return { focusX: from.focusX + (to.focusX - from.focusX) * ease, focusY: from.focusY + (to.focusY - from.focusY) * ease,
    radiusX: from.radiusX + (to.radiusX - from.radiusX) * ease, radiusY: from.radiusY + (to.radiusY - from.radiusY) * ease };
}
export const museumIrisTransform = (ellipse: Ellipse) => `translate(${ellipse.focusX} ${ellipse.focusY}) scale(${ellipse.radiusX} ${ellipse.radiusY})`;

export function useMuseumObservationIris(detail: MuseumGuidedObservation, active: boolean) {
  const { focusX, focusY } = detail.focus;
  const { radiusX, radiusY } = detail.irisRadii ?? detail.focus;
  const gradientRef = useRef<SVGRadialGradientElement>(null);
  const displayed = useRef({ focusX, focusY, radiusX, radiusY });
  const [initialTransform] = useState(() => museumIrisTransform({ focusX, focusY, radiusX, radiusY }));
  useEffect(() => {
    const target = { focusX, focusY, radiusX, radiusY };
    const from = displayed.current;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame: number | undefined;
    const write = (ellipse: Ellipse) => {
      displayed.current = ellipse;
      gradientRef.current?.setAttribute('gradientTransform', museumIrisTransform(ellipse));
    };
    const finish = () => { if (frame !== undefined) cancelAnimationFrame(frame); write(target); };
    if (!active || media.matches) finish();
    else if (Object.keys(target).some(key => target[key as keyof Ellipse] !== from[key as keyof Ellipse])) {
      const start = performance.now();
      const animate = (now: number) => {
        const progress = Math.min(1, (now - start) / MUSEUM_OBSERVATION_DURATION_MS);
        write(interpolateMuseumIris(from, target, progress));
        if (progress < 1) frame = requestAnimationFrame(animate);
      };
      frame = requestAnimationFrame(animate);
    }
    const motionChanged = () => { if (media.matches) finish(); };
    media.addEventListener('change', motionChanged);
    return () => { if (frame !== undefined) cancelAnimationFrame(frame); media.removeEventListener('change', motionChanged); };
  }, [focusX, focusY, radiusX, radiusY, active]);
  return { gradientRef, initialTransform };
}
