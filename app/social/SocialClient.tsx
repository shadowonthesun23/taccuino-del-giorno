'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getRomeDateIso } from '@/lib/date-utils';
import { isValidIsoDate } from '@/lib/manual-day';
import { garamond, janeAust } from '@/lib/fonts';
import type { InstagramDay } from '@/lib/social/instagram';
import { SOCIAL_OPEN_ERROR, socialClientLog, startSocialClientLoad } from '@/lib/social/client-day-load';
import { markSocialClientMounted } from '@/lib/social/client-bootstrap';
import ThemeModeControl from '@/app/components/ThemeModeControl';
import InstagramCarousel from './InstagramCarousel';
import InstagramCaption from './InstagramCaption';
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

  function selectDate(next: string) {
    if (!isValidIsoDate(next) || next === date) return;
    setLoading(true); setError(''); setDay(null);
    setDate(next);
    window.history.replaceState(null, '', `/social?data=${next}`);
  }

  return <main id="social-client-root" className={`${styles.root} ${garamond.className} ${garamond.variable}`}>
    <header className={styles.header}>
      <div><Link href="/" className={`${styles.brand} ${janeAust.className}`}>Day Atlas</Link><h1>Social <span>· Instagram</span></h1></div>
      <div className={styles.headerActions}><Link href="/editor">Editor</Link><ThemeModeControl /></div>
    </header>
    <nav className={styles.dateNav} aria-label="Data della giornata">
      <button type="button" onClick={() => selectDate(adjacentDate(date, -1))} aria-label="Giorno precedente">←</button>
      <label><span className={styles.dateLabel}>Giornata</span><input type="date" value={date} aria-label="Scegli la data" onChange={(event) => selectDate(event.target.value)} /></label>
      <button type="button" onClick={() => selectDate(adjacentDate(date, 1))} aria-label="Giorno successivo">→</button>
      <button type="button" onClick={() => {
        try { selectDate(getRomeDateIso()); }
        catch { setLoading(false); setError(SOCIAL_OPEN_ERROR); }
      }}>Oggi</button>
    </nav>
    {loading ? <p id="social-initial-loading" role="status" className={styles.loadState}>Apro la giornata…</p> : null}
    <div id="social-bootstrap-error" hidden className={styles.error} role="alert" suppressHydrationWarning>
      <p>{SOCIAL_OPEN_ERROR}</p><a href={`/social?data=${date}`}>Riprova</a>
    </div>
    {error ? <div className={styles.error} role="alert"><p>{error}</p><button type="button" onClick={() => { setLoading(true); setError(''); setRetry((value) => value + 1); }}>Riprova</button></div> : null}
    {day && day.date === date && !loading ? <div key={date}><InstagramCarousel day={day} /><InstagramCaption day={day} /></div> : null}
    {/* Independent sections let the existing SocialStories/export modules be mounted here in tranche two. */}
    <section className={`${styles.section} ${styles.future}`} aria-labelledby="stories-heading"><div className={styles.sectionHeading}><span>03</span><h2 id="stories-heading">Stories</h2><small>In preparazione</small></div><p>Le Stories del giorno arriveranno qui nella prossima tranche.</p></section>
  </main>;
}
