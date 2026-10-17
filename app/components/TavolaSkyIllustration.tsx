import type { LanguageCode, MoonPhaseId } from '@/lib/types';
import { Moon } from 'lucide-react';
import { t } from '@/lib/translation';

export default function TavolaSkyIllustration({ phase, illumination, phaseLabel, phaseLabels, lingua, planets }: {
  phase: MoonPhaseId; illumination: number; phaseLabel: string;
  phaseLabels?: Record<string, Record<LanguageCode, string>>;
  lingua: LanguageCode; planets: readonly string[] | null;
}) {
  const illustratedPhase = phase;
  const label = phaseLabels?.[illustratedPhase]?.[lingua] ?? phaseLabel;
  return (
    <span className="tavola-sky-illustration" data-moon-phase={illustratedPhase}>
      <span className="tavola-sky-title"><Moon aria-hidden="true" />{t('correspondenceSky', lingua)}</span>
      <span className="tavola-sky-moon">
        {/* eslint-disable-next-line @next/next/no-img-element -- one pre-optimised transparent WebP, no additional image transformation */}
        <img src={`/images/cielo/lune/moon-${illustratedPhase}.webp`} width={800} height={800} alt="" aria-hidden="true" decoding="async" />
      </span>
      <span className="tavola-sky-copy">
        <strong className="tavola-sky-phase">{label}</strong>
        <span className="tavola-sky-illumination">{illumination}% · {t('tavolaMoonIlluminated', lingua)}</span>
        <span className="tavola-sky-planets">
          {planets === null ? null : planets.length ? <><span>{t('planets', lingua)}</span><em>{planets.slice(0, 3).join(' · ')}</em></> : <em>{t('noPlanets', lingua)}</em>}
        </span>
        <span className="tavola-sky-open">{t('tavolaExploreSky', lingua)}<span aria-hidden="true">↗</span></span>
      </span>
    </span>
  );
}
