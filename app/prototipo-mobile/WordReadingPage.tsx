'use client';

import { type ReactNode, type RefObject } from 'react';
import { ArrowLeft } from 'lucide-react';
import { ShareButton } from '@/components/share/ShareButton';
import { janeAust } from '@/lib/fonts';
import { formatBookmarkDate, getMarginalia } from '@/lib/date-utils';
import type { DatiTaccuino } from '@/lib/types';
import { SavedCardButton } from './PrototypeActions';
import { usePrototypeLanguage } from './PrototypeLanguage';
import styles from './prototype.module.css';

export default function WordReadingPage({ data, date, isDark, titleRef, onBack, toolsButton, interactive }: {
  data: DatiTaccuino; date: string; isDark: boolean; titleRef: RefObject<HTMLHeadingElement | null>;
  onBack: () => void; toolsButton: ReactNode; interactive: boolean;
}) {
  const { language, p } = usePrototypeLanguage();
  const word = data.parola_giorno;

  return (
    <div className={styles.readingFolio}>
      <nav className={styles.readingNav} aria-label="Navigazione di lettura">
        <button type="button" className={styles.backButton} onClick={onBack}><ArrowLeft aria-hidden="true" /><span>{p('Indice')}</span></button>
        <span className={styles.chapterLabel}>01 / {p('Parola')}</span>
        {toolsButton}
      </nav>
      <article id="parola" className={styles.wordPage} aria-labelledby="prototype-word-title" inert={!interactive}>
        <header className={styles.wordPageHeading}>
          <div className={styles.readingMasthead}>
            <div className={styles.readingHeadingMeta}>
              <time dateTime={date}>{formatBookmarkDate(date, language)}</time>
              <p className={janeAust.className}>{p('Parola del giorno')}</p>
            </div>
            <div className={`${styles.secondaryActions} ${styles.readingActions}`} role="group" aria-label="Azioni della lettura">
              <ShareButton type="word" data={data} date={date} isDark={isDark} lingua={language} />
              <SavedCardButton item={{ date, section: 'parola', title: word.parola, excerpt: word.definizione, source: word.etimologia }} />
            </div>
          </div>
          <h1 ref={titleRef} tabIndex={-1} id="prototype-word-title">{word.parola}</h1>
          <p className={styles.etymology}>{word.etimologia}</p>
        </header>
        <div className={styles.definition}>
          <h2>{p('Definizione')}</h2>
          <p>{word.definizione}</p>
        </div>
        {word.esempio && word.esempio !== 'null' ? <blockquote className={styles.wordExample}><p>«{word.esempio}»</p></blockquote> : null}
        {word.nota ? <aside className={styles.wordNote}><span className={styles.sectionNumber}>{p('A margine')}</span><p>{getMarginalia(word.nota)}</p></aside> : null}
        <footer className={styles.wordClosing}>
          {/* eslint-disable-next-line @next/next/no-img-element -- original local Day Atlas seal. */}
          <img src="/brand/day-atlas/seals/seal-editorial.png" alt="" width="60" height="60" />
        </footer>
      </article>
      <button type="button" className={styles.returnToIndex} onClick={onBack}><ArrowLeft aria-hidden="true" />{p('Torna all’indice')}</button>
    </div>
  );
}
