'use client';

import { useId, useState } from 'react';
import { getQuotePortraitPosition, normalizeQuotePortraitPosition, QUOTE_PORTRAIT_LIMITS, type QuotePortraitConfig } from '@/lib/share/quote-portrait';
import type { QuoteSharePayload, ShareFormat } from '@/lib/share/types';
import { ShareRevealPreview } from './ShareRevealPreview';
import styles from './shareRevealEditor.module.css';

export function QuotePortraitEditor({ value, previewPayload, onChange, disabled = false }: {
  value: QuotePortraitConfig; previewPayload?: QuoteSharePayload;
  onChange: (value: QuotePortraitConfig) => void; disabled?: boolean;
}) {
  const id = useId();
  const [format, setFormat] = useState<ShareFormat>('post');
  const position = getQuotePortraitPosition(value, format);
  const hasImage = !!previewPayload?.portraitImageUrl;
  return <section className={styles.panel} aria-labelledby={`${id}-title`}>
    <h3 id={`${id}-title`}>Condividi · Citazione + ritratto</h3>
    <div className={styles.layout}>
      <div className={styles.controlPanel}>
        <p className={styles.hint}>Prepara il ritratto e la firma della seconda slide. Post e Story hanno posizioni indipendenti.</p>
        <fieldset className={styles.controls} disabled={disabled || !hasImage}>
          <legend className={styles.legend}>Posizione del ritratto · {format === 'post' ? 'Post' : 'Story'}</legend>
          {(['imageOffsetX', 'imageOffsetY', 'imageScale'] as const).map(field => {
            const scale = field === 'imageScale', limits = scale ? QUOTE_PORTRAIT_LIMITS.scale : QUOTE_PORTRAIT_LIMITS.offset;
            const label = scale ? 'Scala immagine' : field === 'imageOffsetX' ? 'Posizione X immagine' : 'Posizione Y immagine';
            const amount = `${Math.round(position[field] * (scale ? 100 : 1))}%`;
            return <label key={field} htmlFor={`${id}-${field}`}>
              <span className={styles.axisLabel}>{label}<output htmlFor={`${id}-${field}`}>{amount}</output></span>
              <input id={`${id}-${field}`} type="range" {...limits} value={position[field]} aria-valuetext={amount}
                onChange={event => onChange({ ...value, [format]: normalizeQuotePortraitPosition({ ...position, [field]: Number(event.target.value) }) })} />
            </label>;
          })}
        </fieldset>
        <button type="button" className={styles.reset} disabled={disabled || !value[format]}
          onClick={() => { const next = { ...value }; delete next[format]; onChange(next); }}>Centra il ritratto · {format === 'post' ? 'Post' : 'Story'}</button>
        {!hasImage && <p className={styles.hint}>Serve il ritratto della figura associata alla citazione. In sua assenza viene esportata la sola citazione.</p>}
      </div>
      <ShareRevealPreview payload={previewPayload ? { ...previewPayload, portraitConfig: value } : undefined}
        contentType="quote" format={format} onFormatChange={setFormat} />
    </div>
  </section>;
}
