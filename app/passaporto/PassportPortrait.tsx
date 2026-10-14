'use client';

import { useState } from 'react';
import { getEditorialMediaCropImageStyle, getRenderableImageUrl, type EditorialMediaCrop } from '@/lib/editorial-media';
import styles from './passaporto.module.css';

export default function PassportPortrait({ source, fallbackSource, crop, name, initials }: {
  source?: string | null; fallbackSource?: string | null; crop: EditorialMediaCrop | null; name: string; initials: string;
}) {
  const candidates = [...new Set([source, fallbackSource].filter(Boolean).map(value => getRenderableImageUrl(value)))];
  const [failed, setFailed] = useState(0);
  const image = candidates[failed];
  return <figure className={styles.authorPortrait} aria-label={`Ritratto di ${name}`}>
    {image ? <img key={image} src={image} alt={`Ritratto di ${name}`} draggable={false} loading="eager" decoding="sync"
      style={failed === 0 && crop ? getEditorialMediaCropImageStyle(crop) : undefined}
      onError={() => setFailed(index => index + 1)} />
      : <span className={styles.portraitInitials} aria-label="Ritratto non disponibile">{initials}</span>}
  </figure>;
}
