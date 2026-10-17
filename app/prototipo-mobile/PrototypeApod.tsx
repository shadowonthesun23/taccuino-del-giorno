'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';
import { MoonPhaseGlyph } from '@/components/ui/Doodles';
import { getMoonPhase } from '@/lib/astronomy';
import { getRenderableImageUrl } from '@/lib/editorial-media';
import { getApodOriginalResolutionUrl } from '@/lib/apod';
import type { ApodData } from '@/lib/types';
import { usePrototypeLanguage } from './PrototypeLanguage';
import { getPrototypeApodContent, loadPrototypeApod } from './prototype-apod';
import styles from './prototype.module.css';
import { useSoftImage } from './useSoftImage';

export type PrototypeApodState = { date: string; apod: ApodData | null; loading: boolean };

export function usePrototypeApod(date: string): PrototypeApodState {
  const [result, setResult] = useState<{ date: string; apod: ApodData | null } | null>(null);
  useEffect(() => {
    let current = true;
    void loadPrototypeApod(date).then(apod => { if (current) setResult({ date, apod }); });
    return () => { current = false; };
  }, [date]);
  return { date, apod: result?.date === date ? result.apod : null, loading: result?.date !== date };
}

export default function PrototypeApod({ state, override, reading = false }: {
  state: PrototypeApodState; override?: string; reading?: boolean;
}) {
  const { language, p } = usePrototypeLanguage();
  const { apod, date, loading } = state;
  const { title, translatedTitle, image, explanation } = getPrototypeApodContent(apod, language, override);
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const softImageRef = useSoftImage(image);
  const moon = getMoonPhase(date);
  const moonName = { new: 'Luna nuova', 'waxing-crescent': 'Luna crescente', 'first-quarter': 'Primo quarto',
    'waxing-gibbous': 'Luna crescente', full: 'Luna piena', 'waning-gibbous': 'Luna calante',
    'last-quarter': 'Ultimo quarto', 'waning-crescent': 'Luna calante' }[moon.phase];
  const source = apod ? (apod.media_type === 'video' ? apod.permalink || apod.url : getApodOriginalResolutionUrl(apod)) : '';
  const moonLine = <p className={styles.apodMoon}><span aria-hidden="true"><MoonPhaseGlyph phase={moon.phase} illumination={moon.illumination} /></span>
    <span>{p(moonName)} · {p('Illuminazione')} {moon.illumination}%</span></p>;

  // Summary-only photographic experiment. The reading page and unavailable
  // media retain their existing presentation and the same APOD data.
  if (!reading && image && image !== failedImage) return <div className={`${styles.apodContent} ${styles.apodPhoto}`} aria-busy={loading}>
    <Image ref={softImageRef} data-soft-image-pending="" src={getRenderableImageUrl(image)} alt={apod?.alt || title || 'NASA APOD'}
      fill sizes="(max-width: 430px) calc(100vw - 52px), 378px" quality={75} loading="lazy"
      onError={() => setFailedImage(image)} />
    <div className={styles.apodProgressiveBlur} aria-hidden="true"><span /><span /><span /></div>
    {apod?.media_type === 'video' ? <span className={styles.apodVideo}>▷ Video</span> : null}
    <div className={styles.apodPhotoCaption} data-photo-ink="bottom">
      <h3 className={styles.apodTitle}>{title || 'NASA APOD'}</h3>
      {translatedTitle ? <p className={styles.apodTranslation}>{translatedTitle}</p> : null}
      <p className={styles.apodCredit}>{apod?.copyright || (apod ? 'NASA APOD' : '')}</p>
      {moonLine}
    </div>
  </div>;

  return <div className={styles.apodContent} aria-busy={loading}>
    <div className={styles.apodMedia}>
      {image && image !== failedImage ? <Image ref={softImageRef} data-soft-image-pending="" src={getRenderableImageUrl(image)} alt={apod?.alt || title || 'NASA APOD'}
        fill sizes="(max-width: 430px) calc(100vw - 84px), 346px" quality={75} loading="lazy"
        onError={() => setFailedImage(image)} />
        : <p className={styles.apodFallback} role={loading ? 'status' : undefined}>{p(loading ? 'Il cielo si sta preparando…'
          : apod?.media_type === 'video' ? 'Video astronomico del giorno' : 'Fotografia astronomica non disponibile.')}</p>}
      {apod?.media_type === 'video' ? <span className={styles.apodVideo}>▷ Video</span> : null}
    </div>
    {!reading ? <h3 className={styles.apodTitle}>{title || 'NASA APOD'}</h3> : null}
    {translatedTitle ? <p className={styles.apodTranslation}>{translatedTitle}</p> : null}
    <p className={styles.apodCredit}>{apod?.copyright || (apod ? 'NASA APOD' : '')}</p>
    {reading && explanation ? <p className={styles.chapterProse}>{explanation}</p> : null}
    {reading && /^https?:\/\//iu.test(source) ? <a className={styles.chapterSourceLink} href={source} target="_blank" rel="noopener noreferrer">
      {p(apod?.media_type === 'video' ? 'Guarda il video originale' : 'Consulta la fonte')}</a> : null}
    {moonLine}
  </div>;
}
