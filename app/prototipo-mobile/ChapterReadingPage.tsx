'use client';

/* eslint-disable @next/next/no-img-element -- original editorial media, shared with the prototype previews. */
import { useState, type ReactNode, type RefObject } from 'react';
import { ArrowLeft } from 'lucide-react';
import { janeAust } from '@/lib/fonts';
import { formatBookmarkDate, getMarginalia } from '@/lib/date-utils';
import { getRenderableImageUrl } from '@/lib/editorial-media';
import { getPublicMuseumPath } from '@/lib/public-urls';
import { getRenderableDailyTrace } from '@/lib/manual-day';
import { getMoonPhase } from '@/lib/astronomy';
import { SpotifyIcon, YouTubeIcon } from '@/components/ui/Icons';
import type { SavedCardItem } from '@/lib/types';
import type { InstagramDay } from '@/lib/social/instagram';
import { READING_CHAPTERS, type ReadingChapter } from './reading-chapters';
import type { PrototypeMedia } from './usePrototypeMedia';
import ChapterActions from './ChapterActions';
import PrototypeApod, { type PrototypeApodState } from './PrototypeApod';
import { getPrototypeApodContent } from './prototype-apod';
import { usePrototypeLanguage } from './PrototypeLanguage';
import styles from './prototype.module.css';
import { useSoftImage } from './useSoftImage';

type Day = Pick<InstagramDay, 'date' | 'data' | 'seasonalArtwork' | 'editorialMedia' | 'editorialMediaCrops'>;

function ReadingImage({ url, alt }: { url: string; alt: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const softImageRef = useSoftImage(url);
  return failedUrl === url ? null : <img ref={softImageRef} data-soft-image-pending="" className={styles.chapterImage} src={getRenderableImageUrl(url)}
    alt={alt} decoding="async" onError={() => setFailedUrl(url)} />;
}

export default function ChapterReadingPage({ chapter, day, resolvedMedia, apodState, titleRef, toolsButton, onBack, interactive }: {
  chapter: Exclude<ReadingChapter, 'parola'>; day: Day; titleRef: RefObject<HTMLHeadingElement | null>;
  toolsButton: ReactNode; onBack: () => void; interactive: boolean;
  resolvedMedia: PrototypeMedia;
  apodState: PrototypeApodState;
}) {
  const { language, p } = usePrototypeLanguage();
  const { data, date, editorialMedia: media, seasonalArtwork } = day;
  const meta = { ...READING_CHAPTERS[chapter], label: p(READING_CHAPTERS[chapter].label) };
  const trace = getRenderableDailyTrace(data.traccia_giorno);
  const artwork = data.opera_giorno;
  const moon = getMoonPhase(date);
  const apodContent = getPrototypeApodContent(apodState.apod, language, media?.apod);
  const image = (url: string | null | undefined, alt: string) => url ? <ReadingImage url={url} alt={alt} /> : null;
  const note = (text?: string) => text && text !== 'null'
    ? <aside className={styles.chapterNote}><span className={styles.sectionNumber}>{p('A margine')}</span><p>{getMarginalia(text)}</p></aside> : null;
  let title = meta.label as string;
  let content: ReactNode;
  switch (chapter) {
    case 'poesia':
      title = data.poesia.autore;
      content = <>
        {image(resolvedMedia.poesia.image, data.poesia.autore)}
        <p className={styles.chapterVerse}>{data.poesia.testo}</p>
        {data.poesia.fonte ? <p className={styles.chapterSource}>{data.poesia.fonte}</p> : null}
        {note(data.poesia.nota)}
      </>;
      break;
    case 'bibbia':
      title = data.bibbia.fonte;
      content = <><p className={styles.chapterProse}>{data.bibbia.testo}</p>{note(data.bibbia.nota)}</>;
      break;
    case 'santi':
      title = data.santi[0]?.nome || meta.label;
      content = <>{image(resolvedMedia.santi.image, title)}{data.santi.map((saint, index) => <section key={`${saint.nome}-${index}`} className={styles.chapterEntry}>
        {index > 0 ? <h2>{saint.nome}</h2> : null}
        <p className={styles.chapterSource}>{[saint.ruolo, saint.anni].filter(Boolean).join(' · ')}</p>
        {saint.biografia ? <p className={styles.chapterProse}>{saint.biografia}</p> : null}
      </section>)}</>;
      break;
    case 'avvenimenti':
      content = <ol className={styles.chapterEvents}>{data.avvenimenti.map((event, index) =>
        <li key={index}><p className={styles.chapterProse}>{event}</p></li>)}</ol>;
      break;
    case 'traccia':
      title = trace?.title || meta.label;
      content = trace ? <>
        {image(trace.imageUrl, trace.title)}
        <p className={styles.chapterSource}>{[trace.dateLabel, trace.source].filter(Boolean).join(' · ')}</p>
        {trace.description ? <p className={styles.chapterProse}>{trace.description}</p> : null}
        {trace.credit ? <p className={styles.chapterSource}>{trace.credit}</p> : null}
        {trace.linkUrl && /^https?:\/\//iu.test(trace.linkUrl) ? <a className={styles.chapterSourceLink} href={trace.linkUrl} target="_blank" rel="noopener noreferrer">{trace.linkLabel || p('Consulta la fonte')}</a> : null}
      </> : null;
      break;
    case 'musica':
      title = data.musica.brano;
      content = <>
        {image(resolvedMedia.musica.image, `${data.musica.brano} · ${data.musica.autore}`)}
        <p className={styles.chapterByline}>{data.musica.autore}</p>
        {data.musica.genere ? <p className={styles.chapterSource}>{data.musica.genere}</p> : null}
        <nav className={styles.musicPlatforms} aria-label={p("Ascolta sulle piattaforme")}>
          <a href={`https://open.spotify.com/search/${encodeURIComponent(data.musica.chiave_ricerca || `${data.musica.autore} ${data.musica.brano}`)}`} target="_blank" rel="noopener noreferrer"><SpotifyIcon className={styles.platformIcon} />Spotify</a>
          <a href={`https://www.youtube.com/results?search_query=${encodeURIComponent(data.musica.chiave_ricerca || `${data.musica.autore} ${data.musica.brano}`)}`} target="_blank" rel="noopener noreferrer"><YouTubeIcon className={styles.platformIcon} />YouTube</a>
        </nav>
        <p className={styles.chapterProse}>{data.musica.motivo}</p>
      </>;
      break;
    case 'cielo':
      title = apodContent.title || meta.label;
      content = <PrototypeApod state={apodState} override={media?.apod} reading />;
      break;
    case 'opera':
      title = artwork?.titolo || seasonalArtwork?.title || meta.label;
      content = <>
        {image(media?.opera || artwork?.immagine_url || seasonalArtwork?.imageUrl, title)}
        <p className={styles.chapterByline}>{artwork?.artista || seasonalArtwork?.artist}</p>
        <p className={styles.chapterSource}>{[artwork?.anno || seasonalArtwork?.year, artwork?.museo || seasonalArtwork?.collection, artwork?.medium_it || artwork?.medium || seasonalArtwork?.medium].filter(Boolean).join(' · ')}</p>
        <p className={styles.chapterMuseumEntry}><a className={styles.museumEntry} href={getPublicMuseumPath(date)} target="_blank" rel="noopener noreferrer">{p('Entra nella sala museo')}</a></p>
        {artwork?.nota ? <p className={styles.chapterProse}>{artwork.nota}</p> : null}
      </>;
      break;
  }
  const available = {
    poesia: Boolean(data.poesia.testo.trim()), bibbia: Boolean(data.bibbia.testo.trim()),
    santi: data.santi.length > 0, avvenimenti: data.avvenimenti.length > 0, traccia: Boolean(trace),
    musica: Boolean(data.musica.brano.trim()), cielo: true,
    opera: Boolean((artwork?.titolo || seasonalArtwork?.title) && (media?.opera || artwork?.immagine_url || seasonalArtwork?.imageUrl)),
  }[chapter];
  const savedItem: Omit<SavedCardItem, 'id' | 'savedAt'> = {
    date, section: chapter === 'cielo' ? 'apod' : chapter, title,
    excerpt: chapter === 'poesia' ? data.poesia.testo : chapter === 'bibbia' ? data.bibbia.testo
      : chapter === 'santi' ? data.santi[0]?.biografia || data.santi[0]?.ruolo || ''
        : chapter === 'avvenimenti' ? data.avvenimenti[0] || '' : chapter === 'traccia' ? trace?.description || trace?.type || ''
          : chapter === 'musica' ? data.musica.motivo : chapter === 'cielo' ? apodContent.explanation || `${p('Illuminazione')} ${moon.illumination}%` : artwork?.nota || '',
    source: chapter === 'poesia' ? data.poesia.autore : chapter === 'bibbia' ? data.bibbia.fonte
      : chapter === 'musica' ? data.musica.autore : chapter === 'traccia' ? trace?.source
        : chapter === 'opera' ? artwork?.artista || seasonalArtwork?.artist : chapter === 'cielo' ? apodState.apod?.copyright : undefined,
  };
  return <div className={styles.readingFolio}>
    <nav className={styles.readingNav} aria-label="Navigazione di lettura">
      <button type="button" className={styles.backButton} onClick={onBack}><ArrowLeft aria-hidden="true" /><span>{p('Indice')}</span></button>
      <span className={styles.chapterLabel}>{meta.number} / {meta.label}</span>
      {toolsButton}
    </nav>
    <article className={styles.chapterPage} aria-labelledby="prototype-chapter-title" inert={!interactive} data-chapter={chapter}>
      <header className={styles.chapterHeading}>
        <div className={styles.readingMasthead}>
          <div className={styles.readingHeadingMeta}>
            <time dateTime={date}>{formatBookmarkDate(date, language)}</time>
            <p className={janeAust.className}>{meta.label}</p>
          </div>
          {available ? <ChapterActions chapter={chapter} day={day} media={resolvedMedia} item={savedItem} /> : null}
        </div>
        <h1 id="prototype-chapter-title" tabIndex={-1} ref={titleRef}>{title || meta.label}</h1>
      </header>
      {available ? content : <p className={styles.chapterProse}>{p('Questo capitolo non è disponibile per questa giornata.')}</p>}
      <footer className={styles.wordClosing}>
        <img src="/brand/day-atlas/seals/seal-editorial.png" alt="Sigillo Day Atlas" width="60" height="60" />
      </footer>
    </article>
    <button type="button" className={styles.returnToIndex} onClick={onBack}><ArrowLeft aria-hidden="true" />{p('Torna all’indice')}</button>
  </div>;
}
