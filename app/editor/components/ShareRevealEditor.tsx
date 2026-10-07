'use client';

import { useId, useState } from 'react';
import { normalizeShareReveal, resolveShareReveal, SHARE_REVEAL_IMAGE_LIMITS,
  SHARE_TEAR_VARIANTS, type ShareRevealConfig, type ShareTearVariant } from '@/lib/share/reveal';
import type { PoemSharePayload, SaintSharePayload, ShareCardStyle } from '@/lib/share/types';
import { getAvailableShareCardStyles, getDefaultShareCardStyle,
  normalizeShareCardStyleConfig, resolveShareCardStyle, type ShareCardStyleConfig } from '@/lib/share/card-style';
import { ShareRevealPreview } from './ShareRevealPreview';
import styles from './shareRevealEditor.module.css';

const labels: Record<ShareTearVariant, string> = {
  'soft-curve': 'Curva morbida', 'deep-curve': 'Curva profonda', 'narrow-reveal': 'Apertura stretta',
  'wide-reveal': 'Apertura ampia', 'vertical-full': 'Verticale completo',
};

const styleLabels = { base: 'Base', classic: 'Classica', material: 'Materica' } as const;

export function ShareRevealEditor({ date, value, onChange, onReset, hasImage, disabled = false, title, previewPayload, contentType = 'saint', styleConfig, onStylesChange }: {
  date: string; value?: ShareRevealConfig; onChange: (value: ShareRevealConfig) => void;
  onReset: () => void; hasImage: boolean; disabled?: boolean; title: string;
  previewPayload?: SaintSharePayload | PoemSharePayload;
  contentType?: 'saint' | 'poem';
  styleConfig: ShareCardStyleConfig;
  onStylesChange: (value: ShareCardStyleConfig) => void;
}) {
  const id = useId(), config = normalizeShareReveal(value), selected = resolveShareReveal(date, config).variant;
  const cardConfig = normalizeShareCardStyleConfig(styleConfig);
  const source = { artwork: hasImage, shareStyles: cardConfig };
  const available = getAvailableShareCardStyles(source);
  const scope = `${contentType}:${date}:${cardConfig.defaultStyle}`;
  const [previewSelection, setPreviewSelection] = useState<{ scope: string; style: ShareCardStyle }>();
  const previewStyle = resolveShareCardStyle(source, previewSelection?.scope === scope
    ? previewSelection.style : getDefaultShareCardStyle(source));
  const updateStyles = (patch: Partial<ShareCardStyleConfig>) => onStylesChange(normalizeShareCardStyleConfig({ ...cardConfig, ...patch }));
  const update = (patch: Partial<ShareRevealConfig>) => onChange(normalizeShareReveal({ ...config, ...patch }));
  return <section className={styles.panel} aria-labelledby={`${id}-title`}>
    <h3 id={`${id}-title`}>{title}</h3>
    <div className={styles.layout}>
      <div className={styles.controlPanel}>
        <p className={styles.hint}>Base è sempre disponibile. Scegli le composizioni illustrate da pubblicare per questa giornata.</p>
        <fieldset className={styles.controls} disabled={disabled}>
          <legend className={styles.legend}>Composizioni disponibili</legend>
          {(['classic', 'material'] as const).map(style => <label key={style} className={styles.styleToggle} htmlFor={`${id}-${style}`}>
            <input id={`${id}-${style}`} type="checkbox" checked={cardConfig[style]}
              onChange={event => updateStyles({ [style]: event.target.checked })} />
            {styleLabels[style]}
          </label>)}
          <label htmlFor={`${id}-default`}>Versione iniziale in Condividi
            <select id={`${id}-default`} value={getDefaultShareCardStyle(source)} onChange={event => {
              updateStyles({ defaultStyle: event.target.value as ShareCardStyle }); setPreviewSelection(undefined);
            }}>
              {available.map(style => <option key={style} value={style}>{styleLabels[style]}</option>)}
            </select>
          </label>
          <label htmlFor={`${id}-preview-style`}>Composizione in anteprima
            <select id={`${id}-preview-style`} value={previewStyle}
              onChange={event => setPreviewSelection({ scope, style: event.target.value as ShareCardStyle })}>
              {available.map(style => <option key={style} value={style}>{styleLabels[style]}</option>)}
            </select>
          </label>
        </fieldset>
        {cardConfig.classic || cardConfig.material ? <fieldset className={styles.controls} disabled={disabled}>
          <legend className={styles.legend}>Strappo e fotografia</legend>
          {cardConfig.material ? <>
          <label htmlFor={`${id}-mode`}>Modalità dello strappo
            <select id={`${id}-mode`} value={config.mode} onChange={event => update(event.target.value === 'manual'
              ? { mode: 'manual', variant: selected } : { mode: 'auto', variant: null })}>
              <option value="auto">Automatica, in base alla data</option>
              <option value="manual">Manuale</option>
            </select>
          </label>
          <label htmlFor={`${id}-variant`}>Variante dello strappo
            <select id={`${id}-variant`} value={selected} disabled={config.mode === 'auto'}
              onChange={event => update({ variant: event.target.value as ShareTearVariant })}>
              {SHARE_TEAR_VARIANTS.map(variant => <option key={variant} value={variant}>{labels[variant]}</option>)}
            </select>
          </label>
          </> : null}
          {(['imageOffsetX', 'imageOffsetY', 'imageScale'] as const).map(field => {
            const scale = field === 'imageScale', limits = scale ? SHARE_REVEAL_IMAGE_LIMITS.scale : SHARE_REVEAL_IMAGE_LIMITS.offset;
            const label = scale ? 'Scala immagine' : field === 'imageOffsetX' ? 'Posizione X immagine' : 'Posizione Y immagine';
            const amount = scale ? `${Math.round(config[field] * 100)}%` : `${config[field] > 0 ? '+' : ''}${config[field]}%`;
            return <label key={field} htmlFor={`${id}-${field}`}>
              <span className={styles.axisLabel}>{label}<output htmlFor={`${id}-${field}`}>{amount}</output></span>
              <input id={`${id}-${field}`} type="range" min={limits.min} max={limits.max} step={limits.step}
                value={config[field]} disabled={!hasImage} aria-valuetext={amount}
                onChange={event => update({ [field]: Number(event.target.value) })} />
            </label>;
          })}
        </fieldset> : null}
        <p className={styles.hint}>{hasImage
          ? 'X e Y positivi spostano la fotografia verso destra e verso il basso, entro i limiti del ritaglio.'
          : 'La card conserverà la composizione senza fotografia finché non sarà disponibile un’immagine.'}</p>
        {cardConfig.classic || cardConfig.material ? <button type="button" className={styles.reset} disabled={disabled || !value}
          onClick={onReset}>{cardConfig.material ? 'Ripristina strappo e posizione automatici' : 'Ripristina posizione automatica'}</button> : null}
      </div>
      <ShareRevealPreview payload={previewPayload ? { ...previewPayload, shareReveal: config, shareStyles: cardConfig } : undefined}
        cardStyle={previewStyle} contentType={contentType} />
    </div>
  </section>;
}
