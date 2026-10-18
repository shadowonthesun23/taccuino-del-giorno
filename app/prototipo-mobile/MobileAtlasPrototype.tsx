'use client';

/* eslint-disable @next/next/no-img-element -- authentic, dynamic editorial media; no generated or placeholder assets. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowDown, ArrowUpRight, SlidersHorizontal } from 'lucide-react';
import { useTheme } from '@/app/components/ThemeProvider';
import { TypewriterText } from '@/components/ui/Typography';
import { ShareButton } from '@/components/share/ShareButton';
import { garamond, janeAust } from '@/lib/fonts';
import { getDayOfYearInfo, formatBookmarkDate } from '@/lib/date-utils';
import { getAuthorTeaser } from '@/lib/author-description';
import { getEditorialMediaCropImageStyle, getRenderableImageUrl } from '@/lib/editorial-media';
import { getRenderableDailyTrace } from '@/lib/manual-day';
import type { InstagramDay } from '@/lib/social/instagram';
import WordReadingPage from './WordReadingPage';
import ChapterReadingPage from './ChapterReadingPage';
import { readingChapterFromHash, type ReadingChapter } from './reading-chapters';
import { usePrototypeMedia } from './usePrototypeMedia';
import { SavedCardButton } from './PrototypeActions';
import PrototypeTools from './PrototypeTools';
import PrototypeLibrary from './PrototypeLibrary';
import PrototypePostcard from './PrototypePostcard';
import PrototypeApod, { usePrototypeApod } from './PrototypeApod';
import { getPublicMuseumPath, getPublicDayPath } from '@/lib/public-urls';
import type { SavedCardItem } from '@/lib/types';
import { usePrototypeLanguage } from './PrototypeLanguage';
import styles from './prototype.module.css';
import atmosphereStyles from './summary-atmosphere.module.css';
import { usePhotoContrast } from './usePhotoContrast';
import { useSoftImage } from './useSoftImage';
import AdaptivePreviewText from './AdaptivePreviewText';
import TavolaSkyIllustration from '@/app/components/TavolaSkyIllustration';
import { useSkyRegion } from '@/app/components/useSkyRegion';
import { getTavolaMoonPhase } from '@/lib/tavola-moon-phase';
import { getVisiblePlanets } from '@/lib/visible-planets';
import { moonLabels } from '@/lib/moon-phase-labels';


type PrototypeDay = Pick<InstagramDay, 'date' | 'data' | 'seasonalArtwork' | 'editorialMedia' | 'editorialMediaCrops'>;

function excerpt(text: string, limit = 100) {
  const clean = text.replace(/\s+/gu, ' ').trim();
  if (clean.length <= limit) return clean;
  const boundary = clean.lastIndexOf(' ', limit);
  const end = boundary > 0 ? boundary : clean.indexOf(' ', limit);
  return end < 0 ? clean : `${clean.slice(0, end).replace(/[,;:]$/u, '')}…`;
}

function Preview({ label, children, href, onOpen, coverLink = false, className = '', image, imageLoading = false, imageAlt = '', imageRail = false, imageStyle, secondaryLink, immersiveArtwork = false, immersivePhoto = false, adaptivePhoto = false }: {
  label: string; children: ReactNode; href?: string; onOpen?: (trigger: HTMLAnchorElement) => void; coverLink?: boolean;
  className?: string; image?: string | null; imageLoading?: boolean; imageAlt?: string;
  imageRail?: boolean;
  imageStyle?: CSSProperties;
  secondaryLink?: { href: string; label: string };
  immersiveArtwork?: boolean;
  immersivePhoto?: boolean;
  adaptivePhoto?: boolean;
}) {
  const { p } = usePrototypeLanguage();
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const photoRef = usePhotoContrast(immersivePhoto || immersiveArtwork || adaptivePhoto, image);
  const softImageRef = useSoftImage(image);
  const photo = image && failedImage !== image ? <img ref={softImageRef} data-soft-image-pending="" className={styles.previewImage} src={getRenderableImageUrl(image)} alt={imageAlt}
    loading="lazy" decoding="async" style={imageStyle} onError={() => setFailedImage(image)} /> : null;
  const content = <>
      <div className={styles.previewLabel} data-photo-ink="top">{p(label)}</div>
      {imageRail ? <div className={styles.sideImageRail}>{photo}</div> : photo
        || (imageLoading ? <span className={`${styles.previewImage} ${styles.pendingImage}`} aria-hidden="true" /> : null)}
      {(immersiveArtwork || immersivePhoto) && photo ? <span className={styles.artworkProgressiveBlur} aria-hidden="true"><span /><span /></span> : null}
      <div className={styles.previewCopy} data-photo-ink={immersiveArtwork || immersivePhoto ? 'bottom' : undefined}>{children}</div>
      {onOpen ? <span className={styles.previewReadLink} data-photo-ink="bottom">{p(coverLink ? 'Torna alla copertina' : 'Apri la lettura')}</span> : null}
    </>;
  const previewClass = `${styles.preview} ${className} ${imageRail ? styles.sideImageCard : ''} ${immersivePhoto ? styles.immersivePreview : ''}`;
  if (onOpen && secondaryLink) return <article ref={photoRef} className={previewClass} aria-label={label}>
    <a className={styles.previewPrimary} href={href} aria-label={`${p(label)} · ${p('Apri la lettura')}`}
      onClick={(event) => { event.preventDefault(); onOpen(event.currentTarget); }}>{content}</a>
    <Link className={styles.museumEntry} data-photo-ink="bottom" href={secondaryLink.href} prefetch={true}
      aria-label={p(secondaryLink.label)}>{p(secondaryLink.label)}</Link>
  </article>;
  return onOpen ? <a ref={photoRef} className={previewClass} href={href} aria-label={`${p(label)} · ${p(coverLink ? 'Torna alla copertina' : 'Apri la lettura')}`}
    onClick={(event) => { event.preventDefault(); onOpen(event.currentTarget); }}>{content}</a>
    : <article ref={photoRef} className={previewClass} aria-label={`${label} · Capitolo in preparazione`}>{content}</article>;
}

export default function MobileAtlasPrototype({ day, atmosphere = 'originale' }: {
  day: PrototypeDay; atmosphere?: 'originale' | 'colore' | 'schizzi';
}) {
  const { language, p, source } = usePrototypeLanguage();
  const { data, date, seasonalArtwork, editorialMedia: media, editorialMediaCrops: crops } = day;
  const previewMedia = usePrototypeMedia(source, media);
  const apodState = usePrototypeApod(date);
  const [skyRegion, setSkyRegion] = useSkyRegion();
  const skyMoon = useMemo(() => getTavolaMoonPhase(date), [date]);
  const skyPlanets = useMemo(() => getVisiblePlanets(date, skyRegion, language), [date, skyRegion, language]);
  const { isDark } = useTheme();
  const router = useRouter();
  const [pendingDay, startDayNavigation] = useTransition();
  const [toolsOpen, setToolsOpen] = useState(false);
  const [toolsActive, setToolsActive] = useState(false);
  const [libraryActive, setLibraryActive] = useState(false);
  const [postcardActive, setPostcardActive] = useState(false);
  const toolsTriggerRef = useRef<HTMLButtonElement>(null);
  const wasToolsActive = useRef(false);
  const requestToolsClose = useCallback(() => setToolsOpen(false), []);
  const [reading, setReading] = useState(false);
  const [activeChapter, setActiveChapter] = useState<ReadingChapter>('parola');
  const [readerReady, setReaderReady] = useState(false);
  const homeRef = useRef<HTMLElement>(null);
  const mastheadRef = useRef<HTMLElement>(null);
  const [floatingTools, setFloatingTools] = useState(false);
  const readerRef = useRef<HTMLElement>(null);
  const indexRef = useRef<HTMLElement>(null);
  const wordTriggerRef = useRef<HTMLButtonElement>(null);
  const readingTriggerRef = useRef<HTMLElement>(null);
  const readingTitleRef = useRef<HTMLHeadingElement>(null);
  const intentRef = useRef(false);
  const historyBackPendingRef = useRef(false);
  const syncedHashRef = useRef<string | null>(null);
  const hadReadingRef = useRef(false);
  const homePositionRef = useRef(0);
  const dayInfo = getDayOfYearInfo(date);
  const trace = getRenderableDailyTrace(data.traccia_giorno);
  const authorImage = media?.autore || data.foto_autore_url;
  const authorImageRef = useSoftImage(authorImage);
  const artwork = data.opera_giorno;
  const artworkImage = media?.opera || artwork?.immagine_url || seasonalArtwork?.imageUrl;
  const artworkTitle = artwork?.titolo || seasonalArtwork?.title;
  const artworkArtist = artwork?.artista || seasonalArtwork?.artist;
  const historyText = data.avvenimenti[0] ?? '';
  const historyYear = historyText.match(/^(\d{3,4}(?:\s*[ad]\.?\s*C\.?)?)[\s:—–-]*/iu);

  useEffect(() => {
    const home = homeRef.current;
    const header = mastheadRef.current;
    if (!home || !header) return;
    let headerVisible = true;
    let last = home.scrollTop;
    let travel = 0;
    let shown = false;
    const show = (next: boolean) => {
      if (shown === next) return;
      shown = next;
      setFloatingTools(next);
    };
    const observer = new IntersectionObserver(([entry]) => {
      headerVisible = entry.isIntersecting;
      travel = 0;
      last = home.scrollTop;
      if (headerVisible) show(false);
    }, { root: home });
    observer.observe(header);
    const scroll = () => {
      const top = Math.max(0, home.scrollTop);
      const delta = top - last;
      last = top;
      if (home.inert || document.querySelector('dialog[open]') || headerVisible) {
        travel = 0;
        show(false);
        return;
      }
      // Accumulate movement in one direction, ignoring small reversals/jitter.
      if (Math.abs(delta) < 2) return;
      travel = Math.sign(delta) === Math.sign(travel) ? travel + delta : delta;
      if (travel <= -28) show(true);
      else if (travel >= 20) show(false);
    };
    home.addEventListener('scroll', scroll, { passive: true });
    return () => { observer.disconnect(); home.removeEventListener('scroll', scroll); };
  }, []);

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      const hash = window.location.hash;
      // A single history traversal can emit both popstate and hashchange.
      // Processing it twice marks the entering folio ready and focuses it
      // while it is still translated, letting WebKit scroll its ancestors.
      if (hash === syncedHashRef.current) return;
      syncedHashRef.current = hash;
      const chapter = readingChapterFromHash(hash);
      const next = Boolean(chapter);
      const wasReading = intentRef.current;
      if (next && !intentRef.current) {
        const position = homeRef.current?.scrollTop ?? 0;
        const owned = window.history.state?.dayAtlasPrototypeChapter || window.history.state?.dayAtlasPrototypeWord;
        homePositionRef.current = owned ? position : Math.max(position, indexRef.current?.offsetTop ?? 0);
        if (chapter && chapter !== 'parola') {
          readingTriggerRef.current = homeRef.current?.querySelector<HTMLAnchorElement>(`a[href="#${chapter}"]`) ?? null;
        }
      }
      historyBackPendingRef.current = false;
      intentRef.current = next;
      setReaderReady(next && (motion.matches || wasReading));
      setReading(next);
      if (chapter) setActiveChapter(chapter);
      if (window.location.hash === '#citazione') homeRef.current?.querySelector('#prototype-cover-quote')?.scrollIntoView({ block: 'center' });
    };
    const syncMotion = () => { if (motion.matches && intentRef.current) setReaderReady(true); };
    sync();
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    motion.addEventListener('change', syncMotion);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
      motion.removeEventListener('change', syncMotion);
    };
  }, []);

  useLayoutEffect(() => {
    if (wasToolsActive.current && !toolsActive) {
      const trigger = toolsTriggerRef.current;
      if (trigger?.getClientRects().length && !trigger.closest('[inert]')) trigger.focus({ preventScroll: true });
    }
    wasToolsActive.current = toolsActive;
  }, [toolsActive]);

  useLayoutEffect(() => {
    if (reading) {
      hadReadingRef.current = true;
      if (readerReady) readingTitleRef.current?.focus({ preventScroll: true });
      // A browser edge-swipe can restore the outgoing scroller's horizontal
      // offset. Keep its vertical reading position, but never carry that offset
      // into the next entry (including the focus handoff after the transition).
      if (readerRef.current?.scrollLeft) readerRef.current.scrollLeft = 0;
    } else if (hadReadingRef.current) {
      homeRef.current?.scrollTo({ left: 0, top: homePositionRef.current, behavior: 'instant' });
      (readingTriggerRef.current ?? wordTriggerRef.current)?.focus({ preventScroll: true });
      if (homeRef.current?.scrollLeft) homeRef.current.scrollLeft = 0;
    }
  }, [reading, readerReady, activeChapter]);

  const openChapter = (chapter: ReadingChapter, trigger?: HTMLElement) => {
    // Update the intent synchronously: repeated taps cannot push duplicate
    // entries before React commits. CSS transitions can reverse at any frame.
    if (intentRef.current || historyBackPendingRef.current) return;
    homePositionRef.current = homeRef.current?.scrollTop ?? 0;
    homeRef.current?.scrollTo({ left: 0, top: homePositionRef.current, behavior: 'instant' });
    intentRef.current = true;
    readingTriggerRef.current = trigger ?? wordTriggerRef.current;
    setActiveChapter(chapter);
    readerRef.current?.scrollTo({ left: 0, top: 0, behavior: 'instant' });
    setReaderReady(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    window.history.pushState({ ...window.history.state, dayAtlasPrototypeChapter: true }, '', `#${chapter}`);
    syncedHashRef.current = `#${chapter}`;
    setReading(true);
  };
  const openWord = () => openChapter('parola');
  const closeWord = useCallback(() => {
    if (!intentRef.current) return;
    intentRef.current = false;
    setReaderReady(false);
    setReading(false);
    if (window.history.state?.dayAtlasPrototypeChapter || window.history.state?.dayAtlasPrototypeWord) {
      historyBackPendingRef.current = true;
      window.history.back();
    }
    else {
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`);
      syncedHashRef.current = '';
    }
  }, []);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      // An existing ShareDialog owns Escape while its native dialog is open.
      if (event.key === 'Escape' && !event.defaultPrevented && !toolsActive && intentRef.current && !document.querySelector('dialog[open]')) closeWord();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [closeWord, toolsActive]);

  const toolsButton = (
    <button type="button" className={styles.iconButton} aria-label={p("Strumenti")} aria-haspopup="dialog"
      aria-expanded={toolsActive} aria-controls="mobile-tools-panel" onClick={(event) => {
        toolsTriggerRef.current = event.currentTarget; setToolsActive(true); setToolsOpen(true);
      }}>
      <SlidersHorizontal aria-hidden="true" />
    </button>
  );
  const selectDay = (selected: string, section?: ReadingChapter | 'citazione') => {
    if (selected === date) {
      if (section === 'citazione') {
        closeWord();
        requestAnimationFrame(() => homeRef.current?.querySelector('#prototype-cover-quote')?.scrollIntoView({ block: 'center' }));
      }
      else if (section && intentRef.current) {
        if (section !== activeChapter) {
          window.history.replaceState(window.history.state, '', `#${section}`);
          syncedHashRef.current = `#${section}`;
          setActiveChapter(section);
          setReaderReady(true);
          readerRef.current?.scrollTo({ left: 0, top: 0, behavior: 'instant' });
        }
      }
      else if (section) openChapter(section);
      return;
    }
    startDayNavigation(() => router.push(`${getPublicDayPath(selected)}${section ? `#${section}` : ''}`, { scroll: false }));
  };
  const openSaved = (item: SavedCardItem) => {
    selectDay(item.date, item.section === 'apod' ? 'cielo' : item.section);
  };
  const musicPreview = data.musica.brano.trim() ? <Preview label="Musica" href="#musica"
    onOpen={(trigger) => openChapter('musica', trigger)}
    className={`${styles.musicPreview} ${atmosphereStyles.music} ${trace ? styles.compactMusic : ''}`}
    immersivePhoto image={previewMedia.musica.image} imageLoading={previewMedia.musica.loading}
    imageAlt={`${data.musica.brano} · ${data.musica.autore}`}>
    <h3>{data.musica.brano}</h3><p>{data.musica.autore}</p>
    {data.musica.genere ? <p className={styles.musicGenre}>{data.musica.genere}</p> : null}
  </Preview> : null;

  return (
    <div className={`${styles.shell} ${garamond.className}`} data-prototype-theme={isDark ? 'dark' : 'light'} data-reading={reading} data-tools-active={toolsActive} data-library-active={libraryActive} data-postcard-active={postcardActive} aria-busy={pendingDay}>
      <main ref={homeRef} className={styles.home} aria-label="Day Atlas, copertina e indice" aria-hidden={reading || toolsActive || libraryActive || postcardActive} inert={reading || toolsActive || libraryActive || postcardActive}>
        <div className={styles.folio}>
          <header ref={mastheadRef} className={styles.masthead}>
            <div className={styles.coverBrand}>
              <img src="/brand/day-atlas-lockup-writers-blood.svg" alt="Day Atlas" width="176" height="35" />
              <p className={`${styles.coverSignature} ${janeAust.className}`}>{p('Il giorno da custodire')}</p>
            </div>
            {toolsButton}
          </header>

          <section className={styles.cover} aria-labelledby="prototype-cover-title">
            <div className={styles.editionLine}>
              <time dateTime={date}>{formatBookmarkDate(date, language)}</time>
              <span>N. {String(dayInfo.day).padStart(3, '0')} / {dayInfo.total}</span>
            </div>
            <p className={`${styles.figureLabel} ${styles.sectionNumber}`}>{p('Figura del giorno')}</p>
            <h1 id="prototype-cover-title" className={styles.authorName}><TypewriterText text={data.autore_giorno} /></h1>
            <figure className={styles.portraitComposition}>
              {authorImage ? <div className={styles.portraitPaper}>
                <div className={styles.portraitFrame}>
                  <img ref={authorImageRef} data-soft-image-pending="" src={getRenderableImageUrl(authorImage)} alt={`Ritratto illustrato di ${data.autore_giorno}`}
                    width="220" height="280" fetchPriority="high" decoding="async"
                    style={crops?.autore ? getEditorialMediaCropImageStyle(crops.autore) : undefined} />
                </div>
              </div> : null}
              <img className={styles.editorialSeal} src="/brand/day-atlas/seals/seal-editorial.png" alt="Sigillo Day Atlas" width="100" height="100" />
            </figure>
            <p className={styles.authorIntro}>{getAuthorTeaser(data.breve_descrizione, 205)}</p>
            <PrototypeLibrary collection={data.author_works_collection ?? null} onActiveChange={setLibraryActive} />
            {data.tema_guida ? <div className={styles.guidingTheme}>
              <p className={styles.sectionNumber}>{p('Il filo del giorno')}</p>
              <p className={styles.guidingThemeText}>{data.tema_guida}</p>
            </div> : null}
            <blockquote id="prototype-cover-quote" className={styles.coverQuote}>
              <p>«{data.citazione.testo}»</p>
              <footer>{data.citazione.autore}<span>{data.citazione.fonte}</span></footer>
            </blockquote>
            <div className={`${styles.secondaryActions} ${styles.coverQuoteActions}`} role="group" aria-label="Azioni della Citazione del giorno">
              <ShareButton type="quote" data={data} date={date} isDark={isDark} lingua={language} />
              <SavedCardButton item={{ date, section: 'citazione', title: `Citazione di ${data.citazione.autore}`,
                excerpt: data.citazione.testo, source: data.citazione.fonte }} />
            </div>
            <a href="#indice" className={styles.indexInvitation} onClick={(event) => {
              event.preventDefault();
              indexRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
            }}><span>{p('Sfoglia il giorno')}</span><ArrowDown aria-hidden="true" /></a>
          </section>

          <section id="indice" ref={indexRef} className={`${styles.index} ${atmosphereStyles.summary}`}
            data-atmosfera={atmosphere} data-atmosfera-theme={isDark ? 'dark' : 'light'} aria-labelledby="prototype-index-title">
            <header className={styles.indexHeading}>
              <span className={styles.sectionNumber}>{p('Il sommario')}</span>
              <h2 id="prototype-index-title" className={janeAust.className}>{p('Dentro il giorno')}</h2>
              <p className={styles.prototypeNote}>{p('Un giorno da sfogliare, un incontro alla volta.')}</p>
            </header>

            <button ref={wordTriggerRef} type="button" id="indice-parola" className={styles.wordPreview} onClick={openWord}
              aria-label={`${p('Parola del giorno')} · ${p('Apri la lettura')}: ${data.parola_giorno.parola}`} aria-controls="parola">
              <span className={styles.previewLabel}>01 / {p('Parola del giorno')}</span>
              <span className={styles.wordPreviewTitle}>{data.parola_giorno.parola}</span>
              <span className={styles.wordPreviewExcerpt}>{excerpt(data.parola_giorno.definizione, 100)}</span>
              <span className={styles.readLink}>{p('Apri la lettura')} <ArrowUpRight aria-hidden="true" /></span>
            </button>

              {data.poesia.testo.trim() ? <Preview label="Poesia del giorno" href="#poesia" onOpen={(trigger) => openChapter('poesia', trigger)} className={`${styles.poemPreview} ${atmosphereStyles.poem}`}
                immersivePhoto image={previewMedia.poesia.image} imageLoading={previewMedia.poesia.loading} imageAlt={`Ritratto di ${data.poesia.autore}`}
                imageStyle={crops?.tavola_poesia ? getEditorialMediaCropImageStyle(crops.tavola_poesia) : undefined}>
                <h3>{data.poesia.autore}</h3><p className={styles.verse}>{excerpt(data.poesia.testo, 85)}</p>
                {data.poesia.fonte ? <p className={styles.smallSource}>{data.poesia.fonte}</p> : null}
              </Preview> : null}
            <div className={styles.previewPair}>
            {data.santi.length ? <Preview label="Santo del giorno" href="#santi" onOpen={(trigger) => openChapter('santi', trigger)} className={styles.saintPreview}
              immersivePhoto image={previewMedia.santi.image} imageLoading={previewMedia.santi.loading} imageAlt={data.santi[0].nome}
              imageStyle={crops?.tavola_santi ? getEditorialMediaCropImageStyle(crops.tavola_santi) : undefined}>
              <h3>{data.santi[0].nome}</h3><p>{excerpt(data.santi[0].ruolo, 35)}</p>
            </Preview> : null}
            {data.bibbia.testo.trim() ? <Preview label="Passaggio biblico" href="#bibbia" onOpen={(trigger) => openChapter('bibbia', trigger)} className={`${styles.biblePreview} ${styles.adaptiveTextPreview}`}>
              <h3>{data.bibbia.fonte}</h3><AdaptivePreviewText text={data.bibbia.testo} />
            </Preview> : null}
            </div>

            <div className={styles.previewPair}>
            {historyText ? <Preview label="Accadde oggi" href="#avvenimenti" onOpen={(trigger) => openChapter('avvenimenti', trigger)} className={`${styles.historyPreview} ${atmosphereStyles.history} ${styles.adaptiveTextPreview}`}>
              {historyYear ? <h3 className={styles.historyYear}>{historyYear[1]}</h3> : null}
              <AdaptivePreviewText text={(historyYear ? historyText.slice(historyYear[0].length) : historyText).trim()} />
            </Preview> : null}
            {trace ? <Preview label="Traccia del giorno" href="#traccia" onOpen={(trigger) => openChapter('traccia', trigger)} className={styles.tracePreview}
              immersivePhoto image={trace.imageUrl} imageAlt={trace.title}>
              <h3>{trace.title}</h3><p>{trace.dateLabel || trace.type}</p>
            </Preview> : musicPreview}
            </div>

            {trace ? musicPreview : null}

            <div className={`mobile-sky-host ${garamond.variable}`} style={{ '--tavola-section-font': janeAust.style.fontFamily } as CSSProperties}>
              <TavolaSkyIllustration key={date} dateIso={date} phase={skyMoon.phase} illumination={skyMoon.illumination}
                phaseLabel={moonLabels[skyMoon.phase][language]} phaseLabels={moonLabels} lingua={language}
                planets={skyPlanets} region={skyRegion} onRegionChange={setSkyRegion} />
            </div>

            <Preview label="Foto astronomica del giorno" href="#cielo" onOpen={(trigger) => openChapter('cielo', trigger)} className={styles.skyPreview} adaptivePhoto>
              <PrototypeApod state={apodState} override={media?.apod} />
            </Preview>

            {artworkTitle && artworkImage ? <Preview label="Opera del giorno" href="#opera" onOpen={(trigger) => openChapter('opera', trigger)} className={`${styles.artworkPreview} ${styles.artworkImmersive}`} image={artworkImage} imageAlt={artworkTitle} immersiveArtwork
              secondaryLink={{ href: getPublicMuseumPath(date), label: 'Entra nella sala museo' }}>
              <h3>{artworkTitle}</h3><p>{artworkArtist}{artwork?.anno || seasonalArtwork?.year ? ` · ${artwork?.anno || seasonalArtwork?.year}` : ''}</p>
            </Preview> : null}

            <PrototypePostcard day={day} onActiveChange={setPostcardActive} />
            <footer className={styles.colophon}>
              <img src="/brand/day-atlas/seals/seal-editorial.png" alt="" width="50" height="50" loading="lazy" />
            </footer>
          </section>
        </div>
      </main>

      <section ref={readerRef} className={styles.reader} role="main" aria-label="Pagina di lettura" aria-hidden={!reading || toolsActive} inert={!reading || toolsActive}
        onTransitionEnd={(event) => {
          if (event.target === event.currentTarget && event.propertyName === 'transform' && intentRef.current) setReaderReady(true);
        }}>
        {activeChapter === 'parola' ? <WordReadingPage data={data} date={date} isDark={isDark} titleRef={readingTitleRef} onBack={closeWord}
          toolsButton={toolsButton} interactive={readerReady} />
          : <ChapterReadingPage chapter={activeChapter} day={day} resolvedMedia={previewMedia} apodState={apodState} titleRef={readingTitleRef} onBack={closeWord}
            toolsButton={toolsButton} interactive={readerReady} />}
      </section>
      <div className={styles.floatingTools} data-visible={floatingTools && !reading && !toolsActive}
        aria-hidden={!floatingTools || reading || toolsActive} inert={!floatingTools || reading || toolsActive}>
        {toolsButton}
      </div>
      <PrototypeTools open={toolsOpen} date={date} triggerRef={toolsTriggerRef} onRequestClose={requestToolsClose}
        onActiveChange={setToolsActive} onSelectDay={selectDay} onOpenSaved={openSaved} />
      <span className="sr-only" role="status">{pendingDay ? p('Apertura del giorno…') : ''}</span>
    </div>
  );
}
