'use client';

import { useEffect, useMemo, useState } from 'react';
import { ShareButton } from '@/components/share/ShareButton';
import { useTheme } from '@/app/components/ThemeProvider';
import { getEditorialPoemMedia } from '@/lib/editorial-media';
import type { InstagramDay } from '@/lib/social/instagram';
import type { ReadingMedia, SaintArtworkResult } from '@/lib/types';
import PersonalTextComposer from './PersonalTextComposer';
import styles from './social.module.css';

export default function EditorialCards({ day }: { day: InstagramDay }) {
  const { isDark } = useTheme();
  const media = useMemo(() => day.editorialMedia ?? {}, [day]);
  const crops = day.editorialMediaCrops ?? {};
  const [poemArtwork, setPoemArtwork] = useState<ReadingMedia | null>(() => getEditorialPoemMedia(media, null));
  const [saintArtwork, setSaintArtwork] = useState<SaintArtworkResult | null>(null);
  const [poemReady, setPoemReady] = useState(Boolean(media.poesia || !day.data.poesia.autore.trim()));
  const [saintReady, setSaintReady] = useState(Boolean(media.santi) || day.data.santi.length !== 1);

  useEffect(() => {
    const controller = new AbortController();
    const poet = day.data.poesia.autore.trim();
    const saint = day.data.santi[0]?.nome?.trim();
    if (!media.poesia && poet) {
      fetch(`/api/reading-media?autore=${encodeURIComponent(poet)}`, { signal: controller.signal })
        .then(response => response.ok ? response.json() as Promise<{ poesia: ReadingMedia | null }> : null)
        .then(result => { if (!controller.signal.aborted) setPoemArtwork(getEditorialPoemMedia(media, result?.poesia ?? null)); })
        .catch(() => {})
        .finally(() => { if (!controller.signal.aborted) setPoemReady(true); });
    }
    if (!media.santi && day.data.santi.length === 1 && saint) {
      fetch(`/api/santo-immagine?nome=${encodeURIComponent(saint)}`, { signal: controller.signal })
        .then(response => response.ok && response.status !== 204 ? response.json() as Promise<SaintArtworkResult> : null)
        .then(result => { if (!controller.signal.aborted) setSaintArtwork(result ? { ...result, saintName: saint } : null); })
        .catch(() => {})
        .finally(() => { if (!controller.signal.aborted) setSaintReady(true); });
    }
    return () => controller.abort();
  }, [day, media]);

  const cards = [
    { type: 'quote' as const, title: 'Citazione', excerpt: day.data.citazione.testo, detail: day.data.citazione.autore },
    { type: 'word' as const, title: 'Parola del giorno', excerpt: day.data.parola_giorno.parola, detail: day.data.parola_giorno.definizione },
    { type: 'poem' as const, title: 'Poesia', excerpt: day.data.poesia.testo, detail: day.data.poesia.autore },
    { type: 'bible' as const, title: 'Passaggio biblico', excerpt: day.data.bibbia.testo, detail: day.data.bibbia.fonte },
    { type: 'saint' as const, title: 'Santo del giorno', excerpt: day.data.santi.map(saint => saint.nome).join(' · '), detail: day.data.santi[0]?.ruolo ?? '' },
  ];

  return <section id="card-editoriali" className={styles.editorialSection} aria-label="Card editoriali">
    <div className={styles.editorialIntro}><h2>Card editoriali</h2><p>Le stesse composizioni della Home, pronte per Post e Story.</p></div>
    <div className={styles.editorialList}>
      {cards.map((card, index) => <article key={card.type} className={styles.editorialCard}>
        <span className={styles.editorialIndex}>{String(index + 1).padStart(2, '0')}</span>
        <div className={styles.editorialCopy}><h3>{card.title}</h3><p className={styles.editorialExcerpt}>{card.excerpt}</p><p className={styles.editorialDetail}>{card.detail}</p></div>
        <div className={styles.editorialShare}>
          {card.type === 'poem' && !poemReady || card.type === 'saint' && !saintReady
            ? <span role="status">Preparo l’immagine…</span>
            : <ShareButton type={card.type} data={day.data} date={day.date} isDark={isDark} lingua="IT"
                poemMedia={card.type === 'poem' ? { artwork: poemArtwork, overrides: media, crop: crops.tavola_poesia } : undefined}
                saintMedia={card.type === 'saint' ? { artwork: saintArtwork, overrides: media, crop: crops.tavola_santi } : undefined} />}
        </div>
      </article>)}
    </div>
    <PersonalTextComposer isDark={isDark} date={day.date} />
  </section>;
}
