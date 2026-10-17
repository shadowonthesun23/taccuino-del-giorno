import type { LanguageCode } from '@/lib/types';
import type { SkyRegion } from '@/lib/visible-planets';
import { SKY_REGION_OPTIONS } from '@/lib/constants';
import { selectCelestialEvent, formatCelestialEventDate, formatCelestialEventTime } from '@/lib/celestial-events';
import { t } from '@/lib/translation';

const visibilityKeys = {
  observable: 'skyEventObservable', conditional: 'skyEventConditional',
  'not-visible': 'skyEventNotVisible', unverified: 'skyEventUnverified',
};

export default function TavolaCelestialEvent({ dateIso, region, lingua }: { dateIso: string; region: SkyRegion; lingua: LanguageCode }) {
  const selected = selectCelestialEvent(dateIso);
  const location = SKY_REGION_OPTIONS.find(option => option.id === region)!;
  if (!selected) return <p className="tavola-sky-empty">{t('skyEventEmpty', lingua)}</p>;
  const { event, context } = selected;
  const time = formatCelestialEventTime(event, lingua);
  return <>
    <span className="tavola-sky-location">{lingua === 'EN' ? location.cityEN : location.cityIT} · {event.startDate.slice(0, 4)}</span>
    <div className="tavola-sky-event" data-event-id={event.id} data-event-context={context} data-event-visibility={event.visibility[region]}>
      <span className="tavola-sky-event-art" title={t('skyEventIllustration', lingua)}>
        {/* eslint-disable-next-line @next/next/no-img-element -- existing original engraving converted to transparent WebP */}
        <img src={`/images/sky/events/sky-event-${event.assetType}.webp`} width={512} height={512} alt="" aria-hidden="true" decoding="async" />
      </span>
      <div className="tavola-sky-event-copy">
        <a className="tavola-sky-event-context" href={event.sourceMirrorUrl ?? event.sourceUrl} target="_blank" rel="noopener noreferrer" title={t('skyEventSource', lingua)}>{t(context === 'today' ? 'skyEventToday' : 'skyEventUpcoming', lingua)}</a>
        <strong className="tavola-sky-event-name" data-long-title={event.title[lingua].length > 23}>{event.title[lingua]}</strong>
        <span className="tavola-sky-event-date">{event.period === 'night' ? `${t('skyEventNight', lingua)} ` : ''}{formatCelestialEventDate(event, lingua)}{time ? <span className="tavola-sky-event-time">{t('skyEventPeak', lingua)} · <span>{time}</span></span> : null}</span>
        <span className="tavola-sky-event-visibility" title={t('tavolaSkyEstimate', lingua)}>{t(visibilityKeys[event.visibility[region]], lingua)}</span>
        <p className="tavola-sky-event-note">{event.description[lingua]}</p>
      </div>
    </div>
  </>;
}
