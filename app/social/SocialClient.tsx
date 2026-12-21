'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getRomeDateIso } from '@/lib/date-utils';
import { isValidIsoDate } from '@/lib/manual-day';
import { garamond, janeAust } from '@/lib/fonts';
import type { InstagramDay } from '@/lib/social/instagram';
import { instagramStoryIdentity } from '@/lib/social/instagram-story';
import { SOCIAL_OPEN_ERROR, socialClientLog, startSocialClientLoad } from '@/lib/social/client-day-load';
import { markSocialClientMounted } from '@/lib/social/client-bootstrap';
import ThemeModeControl from '@/app/components/ThemeModeControl';
import InstagramCarousel from './InstagramCarousel';
import InstagramCaption from './InstagramCaption';
import InstagramStory from './InstagramStory';
import EditorialCards from './EditorialCards';
import PersonalTextComposer from './PersonalTextComposer';
import { useTheme } from '@/app/components/ThemeProvider';
import styles from './social.module.css';

function adjacentDate(date: string, delta: number) {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + delta);
  return next.toISOString().slice(0, 10);
}

export default function SocialClient({ initialDate }: { initialDate: string }) {
  const [date, setDate] = useState(initialDate);
  const [day, setDay] = useState<InstagramDay | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [section, setSection] = useState<'artwork' | 'cards' | 'quotes'>('artwork');
  const { isDark } = useTheme();

  useEffect(() => {
    markSocialClientMounted();
    socialClientLog({ stage: 'mounted' });
    return startSocialClientLoad(date, {
      onDay: setDay, onError: setError, onFinished: () => setLoading(false),
      onUnauthorized: () => {
          window.location.assign(`/login?${new URLSearchParams({ next: `/social?data=${date}` })}`);
      },
    });
  }, [date, retry]);

  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setLoading(true); setError(''); setDay(null); setRetry(value => value + 1);
      }
    };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);

  function selectDate(next: string) {
    if (!isValidIsoDate(next) || next === date) return;
    setLoading(true); setError(''); setDay(null);
    setDate(next);
    window.history.replaceState(null, '', `/social?data=${next}`);
  }

  function refresh() { setLoading(true); setError(''); setDay(null); setRetry(value => value + 1); }

  return <main id="social-client-root" className={`${styles.root} ${garamond.className} ${garamond.variable}`}>
    <header className={styles.header}>
      <div><Link href="/" className={`${styles.brand} ${janeAust.className}`}>Day Atlas</Link><h1>Studio di esportazione</h1></div>
      <div className={styles.headerActions}><Link href="/editor">Editor</Link><ThemeModeControl /></div>
    </header>
    <nav className={styles.dateNav} aria-label="Data della giornata">
      <div className={styles.dateNavDay}>
        <button type="button" onClick={() => selectDate(adjacentDate(date, -1))} aria-label="Giorno precedente">←</button>
        <label><span className={styles.dateLabel}>Giornata</span><input type="date" value={date} aria-label="Scegli la data" onChange={(event) => selectDate(event.target.value)} /></label>
        <button type="button" onClick={() => selectDate(adjacentDate(date, 1))} aria-label="Giorno successivo">→</button>
      </div>
      <div className={styles.dateNavActions}>
        <button type="button" onClick={() => {
          try { selectDate(getRomeDateIso()); }
          catch { setLoading(false); setError(SOCIAL_OPEN_ERROR); }
        }}>Oggi</button>
        <button type="button" onClick={refresh} aria-label="Aggiorna i dati pubblicati">Aggiorna</button>
      </div>
    </nav>
    <nav className={styles.sectionNav} aria-label="Sezioni dello studio">
      <button type="button" aria-current={section === 'artwork' ? 'page' : undefined} onClick={() => setSection('artwork')}>Opera del giorno</button>
      <button type="button" aria-current={section === 'cards' ? 'page' : undefined} onClick={() => setSection('cards')}>Card editoriali</button>
      <button type="button" aria-current={section === 'quotes' ? 'page' : undefined} onClick={() => setSection('quotes')}>Citazioni</button>
    </nav>
    {section !== 'quotes' && loading ? <p id="social-initial-loading" role="status" className={styles.loadState}>Apro la giornata…</p> : null}
    <div id="social-bootstrap-error" hidden className={styles.error} role="alert" suppressHydrationWarning>
      <p>{SOCIAL_OPEN_ERROR}</p><a href={`/social?data=${date}`}>Riprova</a>
    </div>
    {section !== 'quotes' && error ? <div className={styles.error} role="alert"><p>{error}</p><button type="button" onClick={() => { setLoading(true); setError(''); setRetry((value) => value + 1); }}>Riprova</button></div> : null}
    {section === 'quotes' ? <PersonalTextComposer isDark={isDark} date={date} />
      : day && day.date === date && !loading ? section === 'artwork'
      ? <div key={date} id="opera-del-giorno"><InstagramCarousel day={day} /><InstagramCaption day={day} /><InstagramStory key={instagramStoryIdentity(day)} day={day} /></div>
      : <EditorialCards key={date} day={day} /> : null}
  </main>;
}
