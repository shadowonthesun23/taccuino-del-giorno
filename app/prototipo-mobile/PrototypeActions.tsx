'use client';

import { Bookmark, BookmarkCheck } from 'lucide-react';
import { useSavedCards } from '@/app/components/useSavedCards';
import type { SavedCardItem } from '@/lib/types';
import { usePrototypeLanguage } from './PrototypeLanguage';
import styles from './prototype.module.css';

export function SavedCardButton({ item }: { item: Omit<SavedCardItem, 'id' | 'savedAt'> }) {
  const { p } = usePrototypeLanguage();
  const savedId = `${item.date}:${item.section}`;
  const { items, toggle } = useSavedCards();
  const saved = items.some((entry) => entry.id === savedId);

  return <>
    <button type="button" className={styles.saveButton} onClick={() => toggle(item)} aria-pressed={saved}
      aria-label={p(saved ? 'Rimuovi dalle cose custodite' : 'Custodisci questa scheda')}>
      {saved ? <BookmarkCheck aria-hidden="true" /> : <Bookmark aria-hidden="true" />}
      <span>{p(saved ? 'Custodita' : 'Custodisci')}</span>
    </button>
    <span className="sr-only" role="status" aria-live="polite">{saved ? `${item.title} · ${p('Cose custodite')}` : ''}</span>
  </>;
}
