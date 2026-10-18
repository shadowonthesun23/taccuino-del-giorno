'use client';

import Image from 'next/image';
import { Moon, Sun } from 'lucide-react';
import { t } from '@/lib/translation';
import type { LanguageCode } from '@/lib/types';
import type { SharePreferences } from '@/lib/share/home';
import { defaultSharePalette, SHARE_BACKGROUNDS, SHARE_TEXTURES, type SharePaletteId, type ShareTextureId } from '@/lib/share/background';
import styles from './ShareDialog.module.css';

export function ShareBackgroundControl({ preferences, lingua, onChange }: {
  preferences: SharePreferences; lingua: LanguageCode; onChange: (next: Partial<SharePreferences>) => void;
}) {
  const palette = preferences.palette ?? defaultSharePalette(preferences.theme);
  const texture = preferences.texture ?? 'none';
  return <div className={styles.backgroundControl}>
    <div className={styles.backgroundRow}>
      <span className={styles.controlLabel}>{t('shareBackground', lingua)}</span>
      <div className={styles.backgroundChoices}>
        <div className={styles.segment} role="group" aria-label={t('shareImageTheme', lingua)}>
          {(['light', 'dark'] as const).map(theme => <button type="button" key={theme}
            aria-pressed={preferences.theme === theme} onClick={() => onChange({ theme,
              palette: preferences.theme === theme ? preferences.palette : defaultSharePalette(theme) })}>
            {theme === 'light' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
            {t(theme === 'light' ? 'shareLight' : 'shareDark', lingua)}
          </button>)}
        </div>
        <div className={styles.swatches} role="group" aria-label={t('shareBackgroundColour', lingua)}>
          {(Object.keys(SHARE_BACKGROUNDS) as SharePaletteId[]).filter(id => SHARE_BACKGROUNDS[id].theme === preferences.theme)
            .map(id => <button type="button" key={id} title={SHARE_BACKGROUNDS[id].name} aria-label={SHARE_BACKGROUNDS[id].name}
              aria-pressed={palette === id} onClick={() => onChange({ palette: id })}>
              <i style={{ backgroundColor: SHARE_BACKGROUNDS[id].paper }} aria-hidden="true" />
            </button>)}
        </div>
      </div>
    </div>
    <div className={styles.backgroundRow}>
      <span className={styles.controlLabel}>{t('shareBackgroundTexture', lingua)}</span>
      <div className={styles.textureChoices} role="group" aria-label={t('shareBackgroundTexture', lingua)}>
        {(Object.keys(SHARE_TEXTURES) as ShareTextureId[]).map(id => {
          const item = SHARE_TEXTURES[id];
          const label = item.number ? `${t('shareBackgroundTexture', lingua)} ${item.number}` : t('shareTextureNone', lingua);
          return <button type="button" key={id} aria-label={label} title={label} aria-pressed={texture === id}
            className={item.number ? styles.textureButton : styles.textureNone} onClick={() => onChange({ texture: id })}>
            {item.thumbnail ? <>
              <Image src={item.thumbnail} width={96} height={96} unoptimized alt="" />
              <span aria-hidden="true">{item.number}</span>
            </> : label}
          </button>;
        })}
      </div>
    </div>
  </div>;
}
