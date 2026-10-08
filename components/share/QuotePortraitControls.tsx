'use client';

import { useId } from 'react';
import type { LanguageCode } from '@/lib/types';
import { t } from '@/lib/translation';
import { QUOTE_PORTRAIT_LIMITS, type QuotePortraitSettings } from '@/lib/share/quote-portrait';

export function QuotePortraitControls({ settings, lingua, className, segmentClassName, onChange }: {
  settings: QuotePortraitSettings; lingua: LanguageCode; className: string; segmentClassName: string;
  onChange: (value: QuotePortraitSettings) => void;
}) {
  const id = useId();
  return <div className={className}>
    <div className={segmentClassName} role="group" aria-label={t('shareQuoteVariant', lingua)}>
      {(['standard', 'portrait'] as const).map(variant => <button type="button" key={variant}
        aria-pressed={settings.variant === variant} onClick={() => onChange({ ...settings, variant })}>
        {t(variant === 'standard' ? 'shareQuoteStandard' : 'shareQuotePortrait', lingua)}
      </button>)}
    </div>
    {settings.variant === 'portrait' && <>
      <p>{t('shareQuotePortraitSequence', lingua)}</p>
      <div>
        {(['imageOffsetX', 'imageOffsetY', 'imageScale'] as const).map(field => {
          const scale = field === 'imageScale';
          const limits = scale ? QUOTE_PORTRAIT_LIMITS.scale : QUOTE_PORTRAIT_LIMITS.offset;
          const label = scale ? t('sharePortraitScale', lingua) : field === 'imageOffsetX' ? t('sharePortraitX', lingua) : t('sharePortraitY', lingua);
          return <label key={field} htmlFor={`${id}-${field}`}>
            <span>{label} <output htmlFor={`${id}-${field}`}>{scale ? `${settings.position[field].toFixed(2)}×` : `${settings.position[field]}%`}</output></span>
            <input id={`${id}-${field}`} type="range" {...limits} value={settings.position[field]}
              onChange={event => onChange({ ...settings, position: { ...settings.position, [field]: Number(event.target.value) } })} />
          </label>;
        })}
      </div>
    </>}
  </div>;
}
