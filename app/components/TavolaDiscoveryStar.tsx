import { useMemo } from 'react';
import type { LanguageCode } from '@/lib/types';
import { SKY_REGION_OPTIONS } from '@/lib/constants';
import { getDirection, type SkyRegion } from '@/lib/visible-planets';
import { getStarNight, getStarObservingBand, selectDiscoveryStar } from '@/lib/star-observation';
import { t } from '@/lib/translation';

export default function TavolaDiscoveryStar({ dateIso, region, lingua }: { dateIso: string; region: SkyRegion; lingua: LanguageCode }) {
  const observation = useMemo(() => selectDiscoveryStar(dateIso, region), [dateIso, region]);
  if (!observation) return <p className="tavola-sky-empty">{t('skyStarEmpty', lingua)}</p>;
  const { star } = observation;
  const location = SKY_REGION_OPTIONS.find(option => option.id === region)!;
  const start = new Date(observation.windowStart);
  const end = new Date(observation.windowEnd);
  const night = getStarNight(dateIso)!;
  const dateFormat = new Intl.DateTimeFormat(lingua.toLowerCase(), { dateStyle: 'long', timeZone: 'Europe/Rome' });
  const context = t('skyStarNightBetween', lingua).replace('{start}', dateFormat.format(night.start)).replace('{end}', dateFormat.format(night.end));
  const fullFormat = new Intl.DateTimeFormat(lingua.toLowerCase(), { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Rome' });
  const fullRange = `${context} · ${fullFormat.format(start)} — ${fullFormat.format(end)} · Europe/Rome`;
  return <>
    <span className="tavola-sky-location" title={t('skyStarEstimate', lingua)}>{lingua === 'EN' ? location.cityEN : location.cityIT} · {t('tavolaSkyEstimateShort', lingua)}</span>
    <div className="tavola-sky-star" data-star-id={star.id} data-star-night={dateIso}>
      <span className="tavola-sky-star-art" title={t('skyStarIllustration', lingua)}>
        {/* eslint-disable-next-line @next/next/no-img-element -- original symbolic transparent engraving, always contained */}
        <img src={`/images/sky/stars/${star.asset}`} width={512} height={512} alt="" aria-hidden="true" decoding="async" />
      </span>
      <div className="tavola-sky-star-copy">
        <a className="tavola-sky-star-context" href={star.noteSourceUrl} target="_blank" rel="noopener noreferrer" title={t('skyEventSource', lingua)}>{t('tavolaDiscoveryStar', lingua)}</a>
        <strong className="tavola-sky-star-name">{star.names[lingua]}</strong>
        <span className="tavola-sky-star-constellation">{star.constellation[lingua]}</span>
        <p className="tavola-sky-star-note">{star.note[lingua]}</p>
        <time className="tavola-sky-star-observation" dateTime={observation.windowStart} title={fullRange} aria-label={`${getDirection(observation.azimuth, lingua)} · ${fullRange}`}>
          {getDirection(observation.azimuth, lingua)} · {t(`skyStarBand_${getStarObservingBand(observation)}`, lingua)}
        </time>
      </div>
    </div>
  </>;
}
