'use client';

import { useEffect, useState } from 'react';
import { Feather } from 'lucide-react';
import ParallaxBackground from '@/components/ui/ParallaxBackground';
import { garamond, janeAust } from '@/lib/fonts';
import { t } from '@/lib/translation';
import type { LanguageCode } from '@/lib/types';
import { getRomeDateIso } from '@/lib/date-utils';
import { isValidIsoDay } from '@/lib/public-urls';
import { getLoadingDateLabel } from '@/lib/loading-date';

export default function LoadingNotebook({ isDark, lingua = 'IT', requestedDate }: {
  isDark: boolean;
  lingua?: LanguageCode;
  // undefined: URL not resolved yet; null: the live day in Rome.
  requestedDate: string | null | undefined;
}) {
  const [currentStep, setCurrentStep] = useState(0);
  const [fadeState, setFadeState] = useState<'fade-in' | 'fade-out'>('fade-in');
  // The homepage is prerendered by Next.js. Computing the date in the initial
  // state would bake the build-time date into the online preload.
  const [todayIso, setTodayIso] = useState('');
  const explicitDate = isValidIsoDay(requestedDate) ? requestedDate : null;
  const displayDate = explicitDate ?? (requestedDate === undefined ? '' : todayIso);
  const dateLabel = displayDate ? getLoadingDateLabel(displayDate, lingua) : '';

  useEffect(() => {
    if (requestedDate === undefined || explicitDate) return;
    const updateDate = () => setTodayIso(getRomeDateIso());
    updateDate();
    // Only the live day follows Italian midnight, including after tab suspension.
    const dateTimer = window.setInterval(updateDate, 1000);
    document.addEventListener('visibilitychange', updateDate);
    return () => {
      window.clearInterval(dateTimer);
      document.removeEventListener('visibilitychange', updateDate);
    };
  }, [requestedDate, explicitDate]);

  useEffect(() => {
    const timer = setInterval(() => {
      setFadeState('fade-out');
      setTimeout(() => {
        setCurrentStep((prev) => (prev + 1) % 3);
        setFadeState('fade-in');
      }, 500); // Half a second to fade out before switching text
    }, 2500);

    return () => clearInterval(timer);
  }, []);

  const steps = [
    'preparingPageStep1',
    'preparingPageStep2',
    'preparingPageStep3',
  ] as const;

  return (
    <ParallaxBackground>
      <div className={`loading-notebook-viewport bg-transparent ${garamond.className}`}>
        <section
          aria-live="polite"
          aria-label={t('preparingNotebookAria', lingua)}
          className={`loading-notebook-paper ${isDark ? 'is-dark' : ''}`}
        >
          <div className="loading-notebook-content">
            <header className="loading-notebook-header">
              <p className="loading-date-line" aria-hidden={!dateLabel}>{dateLabel || '\u00a0'}</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="loading-brand-logo" src="/brand/day-atlas-lockup-writers-blood.svg" alt="Day Atlas" width={1539.942} height={300.208} />
            </header>

            <div className="loading-notebook-title">
              <h1 className={`${janeAust.className} jane-aust-wordmark notebook-wordmark`}>
                {t('dayTitle', lingua)}
              </h1>
            </div>

            <div className="loading-notebook-footer">
              <div className="loading-composition-mark" aria-hidden="true">
                <span className="loading-mark-rule loading-mark-rule-top" />
                <Feather className="loading-feather-icon" />
                <span className="loading-mark-rule loading-mark-rule-bottom" />
              </div>

              <div className="loading-writing-stack" aria-hidden="true">
                <span className="loading-pen-line line-one" />
                <span className="loading-pen-line line-two" />
                <span className="loading-pen-line line-three" />
                <span className="loading-pen-line line-four" />
              </div>

              <p className={`loading-step-text ${fadeState}`} aria-live="polite">
                {t(steps[currentStep], lingua)}
              </p>
            </div>
          </div>
        </section>
      </div>
    </ParallaxBackground>
  );
}
