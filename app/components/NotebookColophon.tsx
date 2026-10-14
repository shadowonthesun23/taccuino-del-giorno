import { FileDown } from 'lucide-react';
import type { MouseEventHandler, Ref } from 'react';
import { garamond, janeAust } from '@/lib/fonts';
import { t } from '@/lib/translation';
import type { LanguageCode } from '@/lib/types';
import styles from './NotebookColophon.module.css';

interface NotebookColophonProps {
  dataIso: string;
  lingua: LanguageCode;
  isDark: boolean;
  endingRef: Ref<HTMLElement>;
  onHomeClick: MouseEventHandler<HTMLAnchorElement>;
  onGuestbookOpen: () => void;
}

export default function NotebookColophon({
  dataIso, lingua, isDark, endingRef, onHomeClick, onGuestbookOpen,
}: NotebookColophonProps) {
  return (
    <section ref={endingRef} className={`${styles.ending} ${garamond.className} ${isDark ? styles.dark : ''}`} aria-label={t('colophon', lingua)}>
      <div className={styles.passportInvitation}>
        <p>{t('keepThisDay', lingua)}</p>
        <a className={styles.passportLink} href={`/passaporto?data=${encodeURIComponent(dataIso)}`} target="_blank" rel="noopener noreferrer">
          <FileDown size={16} strokeWidth={1.5} aria-hidden="true" />
          <span>{t('createPassport', lingua)}</span>
        </a>
      </div>

      <footer className={styles.colophon}>
        <div className={styles.brands} role="img" aria-label="Day Atlas">
          {/* eslint-disable-next-line @next/next/no-img-element -- original brand assets with their transparency and proportions */}
          <img className={styles.brandEditorial} src="/brand/day-atlas/seals/seal-editorial.png" width={84} height={84} alt="" draggable={false} />
          {/* eslint-disable-next-line @next/next/no-img-element -- original standalone Day Atlas symbol, without the textual wordmark */}
          <img className={styles.brandSymbol} src="/brand/day-atlas/seals/seal-day.png" width={76} height={76} alt="" draggable={false} />
          {/* eslint-disable-next-line @next/next/no-img-element -- original knockout stamp on dark paper, cream lettering on light paper */}
          <img className={styles.brandArchive} src={isDark ? '/brand/day-atlas/seals/seal-archive-knockout.png' : '/brand/day-atlas/seals/seal-archive-cream.png'} width={72} height={72} alt="" draggable={false} />
        </div>
        <p className={`${styles.title} ${janeAust.className}`}>{t('dayTitle', lingua)}</p>
        <p className={styles.note}>{t('footerText', lingua)}</p>

        <div className={styles.columns}>
          <nav aria-label={t('colophonBrowse', lingua)}>
            <p className={styles.columnTitle}>{t('colophonBrowse', lingua)}</p>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- same native/in-app navigation as the Home wordmark */}
            <a className={styles.link} href="/" onClick={onHomeClick}>Day Atlas</a>
            <a className={styles.link} href="#corrispondenze">{t('correspondencesTitle', lingua)}</a>
          </nav>
          <nav aria-label={t('socialLinks', lingua)}>
            <p className={styles.columnTitle}>{t('colophonElsewhere', lingua)}</p>
            <a className={styles.link} href="https://www.instagram.com/antonelloan23/" target="_blank" rel="noopener noreferrer">Instagram</a>
            <a className={styles.link} href="https://x.com/antonello23" target="_blank" rel="noopener noreferrer">X</a>
          </nav>
          <div className={styles.contact}>
            <p className={styles.columnTitle}>{t('colophonContact', lingua)}</p>
            <button className={styles.link} type="button" onClick={onGuestbookOpen}>{t('leaveAPenny', lingua)}</button>
            <a className={styles.link} href="https://buymeacoffee.com/antonello23" target="_blank" rel="noopener noreferrer">{t('support', lingua)}</a>
          </div>
        </div>

        <p className={styles.credit}>{t('madeWithLove', lingua)}</p>
      </footer>
    </section>
  );
}
