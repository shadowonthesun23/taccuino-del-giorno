'use client';

import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { getQuotePortraitPosition, getQuoteSignaturePosition, normalizeQuotePortraitBlendMode, normalizeQuotePortraitDarkPreset, normalizeQuotePortraitPosition, QUOTE_PORTRAIT_LIMITS, QUOTE_SIGNATURE_MAX_DATA_URL_LENGTH, type QuotePortraitConfig } from '@/lib/share/quote-portrait';
import { POET_IMAGE_TYPES, readEditorialImageFile } from '@/lib/editorial-image-upload';
import type { QuoteSharePayload, ShareFormat } from '@/lib/share/types';
import { ShareRevealPreview } from './ShareRevealPreview';
import styles from './shareRevealEditor.module.css';

export function QuotePortraitEditor({ value, previewPayload, onChange, disabled = false }: {
  value: QuotePortraitConfig; previewPayload?: QuoteSharePayload;
  onChange: (value: QuotePortraitConfig) => void; disabled?: boolean;
}) {
  const id = useId();
  const [format, setFormat] = useState<ShareFormat>('post');
  const [upload, setUpload] = useState({ busy: false, error: '' });
  const uploadJob = useRef(0);
  useEffect(() => () => { uploadJob.current++; }, []);
  const position = getQuotePortraitPosition(value, format);
  const signaturePosition = getQuoteSignaturePosition(value, format);
  const signatureMode = value.signature?.mode ?? 'typographic';
  const hasImage = !!previewPayload?.portraitImageUrl;
  const controlsDisabled = disabled || upload.busy;
  async function uploadSignature(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    const job = ++uploadJob.current;
    setUpload({ busy: true, error: '' });
    try {
      const imageUrl = await readEditorialImageFile(file, POET_IMAGE_TYPES, {
        preserveTransparency: true, maxDimension: 1200, maxDataUrlLength: QUOTE_SIGNATURE_MAX_DATA_URL_LENGTH,
      });
      if (job !== uploadJob.current) return;
      onChange({ ...value, signature: { ...value.signature, mode: 'uploaded', imageUrl } });
      setUpload({ busy: false, error: '' });
    } catch (error) {
      if (job !== uploadJob.current) return;
      onChange({ ...value, signature: { ...value.signature, mode: 'typographic', imageUrl: undefined } });
      setUpload({ busy: false, error: error instanceof Error ? error.message : 'Firma non valida: uso il nome in Jane Austen.' });
    }
  }
  return <section className={styles.panel} aria-labelledby={`${id}-title`}>
    <h3 id={`${id}-title`}>Condividi · Citazione + ritratto</h3>
    <div className={styles.layout}>
      <div className={styles.controlPanel}>
        <p className={styles.hint}>Prepara il ritratto e la firma della seconda slide. Post e Story hanno posizioni indipendenti.</p>
        <fieldset className={styles.controls} disabled={controlsDisabled || !hasImage}>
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
        <label className={styles.blendControl} htmlFor={`${id}-blend-mode`}>Fusione del ritratto · Light
          <select id={`${id}-blend-mode`} disabled={controlsDisabled || !hasImage} value={normalizeQuotePortraitBlendMode(value.blendMode)}
            aria-describedby={`${id}-blend-hint`} onChange={event => onChange({ ...value, blendMode: normalizeQuotePortraitBlendMode(event.target.value) })}>
            <option value="multiply">Moltiplica</option>
            <option value="normal">Normale</option>
            <option value="darken">Scurisci</option>
          </select>
        </label>
        <p id={`${id}-blend-hint`} className={styles.hint}>In Light: Moltiplica integra il disegno nella carta; Normale conserva i colori; Scurisci mantiene i segni più scuri della carta.</p>
        <label className={styles.blendControl} htmlFor={`${id}-dark-preset`}>Trattamento del ritratto · Dark
          <select id={`${id}-dark-preset`} disabled={controlsDisabled || !hasImage} value={normalizeQuotePortraitDarkPreset(value.darkPreset)}
            aria-describedby={`${id}-dark-hint`} onChange={event => onChange({ ...value, darkPreset: normalizeQuotePortraitDarkPreset(event.target.value) })}>
            <option value="normal">Normale · consigliato</option>
            <option value="chalk">Disegno chiaro</option>
            <option value="engraving">Incisione morbida</option>
            <option value="auto">Automatico dark</option>
          </select>
        </label>
        <p id={`${id}-dark-hint`} className={styles.hint}>Normale conserva colori e toni del ritratto. Disegno chiaro trasferisce i toni in gesso caldo; Incisione morbida lavora sui dettagli locali. Automatico sceglie in base a colore, ombre e tratti. Il preset vale per Post e Story.</p>
        <button type="button" className={styles.reset} disabled={controlsDisabled || !value[format]}
          onClick={() => { const next = { ...value }; delete next[format]; onChange(next); }}>Centra il ritratto · {format === 'post' ? 'Post' : 'Story'}</button>
        {!hasImage && <p className={styles.hint}>Serve il ritratto della figura associata alla citazione. In sua assenza viene esportata la sola citazione.</p>}
        <fieldset className={styles.controls} disabled={controlsDisabled}>
          <legend className={styles.legend}>Firma della seconda slide</legend>
          <label htmlFor={`${id}-signature-mode`}>Firma
            <select id={`${id}-signature-mode`} value={signatureMode} onChange={event => onChange({ ...value,
              signature: { ...value.signature, mode: event.target.value === 'uploaded' ? 'uploaded' : 'typographic' } })}>
              <option value="typographic">Firma tipografica · Jane Austen</option>
              <option value="uploaded">Firma caricata</option>
            </select>
          </label>
          {signatureMode === 'uploaded' && <>
            <label htmlFor={`${id}-signature-file`}>Carica la firma
              <input className={styles.signatureFile} id={`${id}-signature-file`} type="file" accept="image/png,image/jpeg,image/webp"
                aria-describedby={`${id}-signature-help`} onChange={event => void uploadSignature(event)} />
            </label>
            <p id={`${id}-signature-help`} className={styles.hint}>PNG trasparente, JPG o WebP. Il fondo chiaro viene neutralizzato nell’anteprima e nell’export.</p>
            {value.signature?.imageUrl ? <>
              {(['imageOffsetX', 'imageOffsetY', 'imageScale'] as const).map(field => {
                const scale = field === 'imageScale', amount = `${Math.round(signaturePosition[field] * (scale ? 100 : 1))}%`;
                return <label key={field} htmlFor={`${id}-signature-${field}`}>
                  <span className={styles.axisLabel}>{scale ? 'Scala firma' : field === 'imageOffsetX' ? 'Posizione X firma' : 'Posizione Y firma'}<output>{amount}</output></span>
                  <input id={`${id}-signature-${field}`} type="range" {...(scale ? QUOTE_PORTRAIT_LIMITS.scale : QUOTE_PORTRAIT_LIMITS.offset)}
                    value={signaturePosition[field]} aria-valuetext={amount} onChange={event => onChange({ ...value,
                      signature: { ...value.signature!, positions: { ...value.signature?.positions,
                        [format]: normalizeQuotePortraitPosition({ ...signaturePosition, [field]: Number(event.target.value) }) } } })} />
                </label>;
              })}
              <button type="button" className={styles.reset} onClick={() => onChange({ ...value,
                signature: { ...value.signature!, positions: { ...value.signature?.positions, [format]: normalizeQuotePortraitPosition() } } })}>Centra la firma · {format === 'post' ? 'Post' : 'Story'}</button>
              <button type="button" className={styles.reset} onClick={() => onChange({ ...value,
                signature: { ...value.signature!, mode: 'typographic', imageUrl: undefined } })}>Rimuovi la firma caricata</button>
            </> : <p className={styles.hint}>Senza un’immagine valida viene usato il nome dell’autore in Jane Austen.</p>}
          </>}
        </fieldset>
        {upload.busy && <p className={styles.hint} role="status">Preparo la firma…</p>}
        {upload.error && <p className={styles.hint} role="alert">{upload.error} Viene usata la firma tipografica.</p>}
      </div>
      <ShareRevealPreview payload={previewPayload ? { ...previewPayload, portraitConfig: value } : undefined}
        contentType="quote" format={format} onFormatChange={setFormat} />
    </div>
  </section>;
}
