'use client';

import { ShareButton } from '@/components/share/ShareButton';
import { useTheme } from '@/app/components/ThemeProvider';
import type { SavedCardItem } from '@/lib/types';
import type { InstagramDay } from '@/lib/social/instagram';
import type { ReadingChapter } from './reading-chapters';
import type { PrototypeMedia } from './usePrototypeMedia';
import { SavedCardButton } from './PrototypeActions';
import { usePrototypeLanguage } from './PrototypeLanguage';
import styles from './prototype.module.css';

type Day = Pick<InstagramDay, 'data' | 'date' | 'editorialMedia' | 'editorialMediaCrops'>;

export default function ChapterActions({ chapter, day, media, item }: {
  chapter: ReadingChapter; day: Day; media: PrototypeMedia; item: Omit<SavedCardItem, 'id' | 'savedAt'>;
}) {
  const { language, p } = usePrototypeLanguage();
  const { isDark } = useTheme();
  const shareType = chapter === 'poesia' ? 'poem' : chapter === 'bibbia' ? 'bible' : chapter === 'santi' ? 'saint' : null;
  const loading = chapter === 'poesia' && media.poesia.loading || chapter === 'santi' && media.santi.loading;
  return <div className={`${styles.secondaryActions} ${styles.readingActions}`} role="group" aria-label="Azioni della lettura">
    {shareType ? loading
      ? <span className={styles.actionPending} role="status"><span className="sr-only">{p('Preparo l’immagine per la condivisione…')}</span></span>
      : <ShareButton type={shareType} data={day.data} date={day.date} isDark={isDark} lingua={language}
          poemMedia={chapter === 'poesia' ? { artwork: media.poesia.artwork, overrides: day.editorialMedia, crop: day.editorialMediaCrops?.tavola_poesia } : undefined}
          saintMedia={chapter === 'santi' ? { artwork: media.santi.artwork, overrides: day.editorialMedia, crop: day.editorialMediaCrops?.tavola_santi } : undefined} />
      : null}
    <SavedCardButton item={item} />
  </div>;
}
