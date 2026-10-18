'use client';

import { useId, useState } from 'react';
import './TavolaSkyIllustration.css';
import type { LanguageCode, MoonPhaseId } from '@/lib/types';
import type { SkyRegion, VisiblePlanet } from '@/lib/visible-planets';
import { Binoculars, ChevronLeft, ChevronRight, Eye, Moon } from 'lucide-react';
import { SKY_REGION_OPTIONS } from '@/lib/constants';
import { t } from '@/lib/translation';
import TavolaCelestialEvent from './TavolaCelestialEvent';
import TavolaDiscoveryStar from './TavolaDiscoveryStar';

const planetAssets: Record<string, string> = {
  Mercury: 'mercury', Venus: 'venus', Mars: 'mars', Jupiter: 'jupiter', Saturn: 'saturn',
};

export default function TavolaSkyIllustration({ dateIso, phase, illumination, phaseLabel, phaseLabels, lingua, planets, region, onRegionChange }: {
  dateIso: string;
  phase: MoonPhaseId; illumination: number; phaseLabel: string;
  phaseLabels?: Record<string, Record<LanguageCode, string>>;
  lingua: LanguageCode; planets: readonly VisiblePlanet[] | null; region: SkyRegion;
  onRegionChange?: (region: SkyRegion) => void;
}) {
  const [face, setFace] = useState(0);
  const [selectedBody, setSelectedBody] = useState<string | null>(null);
  const id = useId();
  const label = phaseLabels?.[phase]?.[lingua] ?? phaseLabel;
  const shownPlanets = planets?.slice(0, 3) ?? [];
  const activeIndex = Math.max(0, shownPlanets.findIndex(planet => planet.body === selectedBody));
  const activeBody = shownPlanets[activeIndex]?.body ?? null;
  // Keep a valid selection across recalculations, including the pending state.
  if (planets !== null && selectedBody !== activeBody) setSelectedBody(activeBody);
  const faces = ['moon', 'planets', 'events', 'star'] as const;
  const faceLabels = ['tavolaMoonFace', 'tavolaVisiblePlanets', 'tavolaCelestialEvents', 'tavolaDiscoveryStar'] as const;
  const turn = (direction: number) => setFace(current => (current + direction + faces.length) % faces.length);
  const next = (face + 1) % faces.length;
  const previous = (face + faces.length - 1) % faces.length;
  const invitation = t(face === 0 ? 'tavolaDiscoverPlanets' : face === 1 ? 'tavolaCelestialEvents' : face === 2 ? 'tavolaDiscoveryStar' : 'tavolaBackToMoon', lingua);

  return (
    <div className="correspondence-entry correspondence-sky tavola-sky-atlas" role="region" aria-label={t('correspondenceSky', lingua)} data-sky-face={faces[face]}>
      <div className="tavola-sky-illustration" data-moon-phase={phase}>
        <span className="tavola-sky-title"><Moon aria-hidden="true" />{t('correspondenceSky', lingua)}</span>
        <div id={`${id}-moon`} className="tavola-sky-face tavola-sky-face-moon" data-active={face === 0} aria-hidden={face !== 0} inert={face !== 0}>
          <span className="tavola-sky-moon">
            {/* eslint-disable-next-line @next/next/no-img-element -- pre-optimised transparent editorial WebP */}
            <img src={`/images/cielo/lune/moon-${phase}.webp`} width={800} height={800} alt="" aria-hidden="true" decoding="async" />
          </span>
          <span className="tavola-sky-copy">
            <strong className="tavola-sky-phase">{label}</strong>
            <span className="tavola-sky-illumination">{illumination}% · {t('tavolaMoonIlluminated', lingua)}</span>
            <span className="tavola-sky-planets">
              {planets === null ? null : shownPlanets.length ? <><span>{t('planets', lingua)}</span><em>{shownPlanets.map(planet => planet.name).join(' · ')}</em></> : <em>{t('noPlanets', lingua)}</em>}
            </span>
          </span>
        </div>
        <div id={`${id}-planets`} className="tavola-sky-face tavola-sky-face-planets" data-active={face === 1} aria-hidden={face !== 1} inert={face !== 1}>
          <label className="tavola-sky-location" title={t('tavolaSkyEstimate', lingua)}>
            <select aria-label={t('tavolaSkyRegion', lingua)} value={region} onChange={event => onRegionChange?.(event.target.value as SkyRegion)}>
              {SKY_REGION_OPTIONS.map(option => <option key={option.id} value={option.id}>{lingua === 'EN' ? option.cityEN : option.cityIT}</option>)}
            </select>
            <span>· {t('tavolaSkyEstimateShort', lingua)}</span>
          </label>
          {planets === null ? <p className="tavola-sky-empty" role="status">{t('tavolaSkyCalculating', lingua)}</p> : shownPlanets.length ? (
            <div className="tavola-sky-orbit" data-count={shownPlanets.length} data-active-planet={activeBody}>
              <div className="tavola-sky-orbit-stage" role={shownPlanets.length > 1 ? 'group' : undefined} aria-label={t('tavolaVisiblePlanets', lingua)}>
                {shownPlanets.map((planet, index) => {
                  const slot = (index - activeIndex + shownPlanets.length) % shownPlanets.length;
                  const engraving = <>
                    {/* eslint-disable-next-line @next/next/no-img-element -- existing transparent engraving, contained including Saturn's rings */}
                    <img src={`/images/sky/planets/sky-planet-${planetAssets[planet.body]}.webp`} width={384} height={384} alt="" decoding="async" />
                  </>;
                  return shownPlanets.length > 1 ? <button key={planet.body} type="button" className="tavola-sky-orbit-planet" data-planet={planet.body} data-slot={slot} aria-label={planet.name} aria-pressed={index === activeIndex} aria-controls={`${id}-planet-details`} onClick={() => setSelectedBody(planet.body)}>{engraving}</button>
                    : <span key={planet.body} className="tavola-sky-orbit-planet" data-planet={planet.body} data-slot={0}>{engraving}</span>;
                })}
              </div>
              <div id={`${id}-planet-details`} className="tavola-sky-orbit-details" aria-live="polite" aria-atomic="true">
                {shownPlanets.map((planet, index) => {
                  const aid = t(planet.viewingAid === 'binoculars-recommended' ? 'binocularsRecommended' : 'nakedEye', lingua);
                  const AidIcon = planet.viewingAid === 'binoculars-recommended' ? Binoculars : Eye;
                  return <div key={planet.body} className="tavola-sky-orbit-copy" data-active={index === activeIndex} aria-hidden={index !== activeIndex} inert={index !== activeIndex}>
                    <strong className="tavola-sky-orbit-name">{planet.name}</strong>
                    <span className="tavola-sky-orbit-direction">{planet.direction}</span>
                    <time className="tavola-sky-orbit-time">{planet.bestTime}</time>
                    <span className="tavola-sky-orbit-aid"><AidIcon aria-hidden="true" /><span>{aid}</span></span>
                  </div>;
                })}
              </div>
            </div>
          ) : <p className="tavola-sky-empty">{t('tavolaNoVisiblePlanets', lingua)}</p>}
        </div>
        <div id={`${id}-events`} className="tavola-sky-face tavola-sky-face-events" data-active={face === 2} aria-hidden={face !== 2} inert={face !== 2}>
          <TavolaCelestialEvent dateIso={dateIso} region={region} lingua={lingua} />
        </div>
        <div id={`${id}-star`} className="tavola-sky-face tavola-sky-face-star" data-active={face === 3} aria-hidden={face !== 3} inert={face !== 3}>
          <TavolaDiscoveryStar dateIso={dateIso} region={region} lingua={lingua} />
        </div>
        <nav className="tavola-sky-navigation" aria-label={t('tavolaSkyNavigation', lingua)} onKeyDown={event => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); turn(event.key === 'ArrowLeft' ? -1 : 1); }
        }}>
          <button type="button" onClick={() => turn(-1)} aria-label={`${t('tavolaPreviousFace', lingua)}: ${t(faceLabels[previous], lingua)}`} aria-controls={`${id}-${faces[previous]}`}><ChevronLeft aria-hidden="true" /></button>
          <span className="tavola-sky-page-hint" aria-hidden="true">{invitation}<span className="tavola-sky-page-marks">{faces.map((name, index) => <i key={name} data-active={face === index} />)}</span></span>
          <button type="button" onClick={() => turn(1)} aria-label={`${t('tavolaNextFace', lingua)}: ${t(faceLabels[next], lingua)}`} aria-controls={`${id}-${faces[next]}`}><ChevronRight aria-hidden="true" /></button>
        </nav>
        <span className="sr-only" role="status" aria-live="polite">{t(faceLabels[face], lingua)} · {face + 1}/{faces.length}</span>
      </div>
    </div>
  );
}
