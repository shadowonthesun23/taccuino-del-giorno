'use client';

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { garamond, janeAust } from '@/lib/fonts';
import { proxiedImageUrl } from '@/lib/browser-utils';
import type { InstagramDay } from '@/lib/social/instagram';
import {
  createStoryPreparation, DEFAULT_STORY_FRAMING, dragStoryFraming, instagramStoryContent,
  INSTAGRAM_STORY, normalizeStoryFraming, storyImageGeometry, type StoryFraming,
} from '@/lib/social/instagram-story';
import { renderInstagramStoryBlob, saveInstagramStoryFile, shareInstagramStoryFile } from './instagramStoryExport';
import shared from './social.module.css';
import styles from './instagramStory.module.css';

export default function InstagramStory({ day }: { day: InstagramDay }) {
  const content = instagramStoryContent(day);
  const imageUrl = content?.artwork.imageUrl || '';
  const stageRef = useRef<HTMLDivElement>(null);
  const sourceRef = useRef<HTMLDivElement>(null);
  const [previewWidth, setPreviewWidth] = useState(0);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [framing, setFraming] = useState<StoryFraming>({ ...DEFAULT_STORY_FRAMING });
  const [preparation] = useState(createStoryPreparation);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [retry, setRetry] = useState(0);
  const running = useRef(false);
  const alive = useRef(true);
  const drag = useRef<{ x: number; y: number; framing: StoryFraming } | null>(null);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; preparation.invalidate(); };
  }, [preparation]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const resize = () => setPreviewWidth(stage.getBoundingClientRect().width);
    resize();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(resize);
      observer.observe(stage);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [imageUrl]);

  useEffect(() => {
    if (!imageUrl || dimensions) return;
    const timeout = window.setTimeout(() => setError('Caricamento del quadro troppo lungo. Riprova.'), 20_000);
    return () => window.clearTimeout(timeout);
  }, [imageUrl, dimensions, retry]);

  function changeFraming(next: StoryFraming) {
    if (running.current) return;
    preparation.invalidate();
    setMessage(''); setError(''); setFraming(normalizeStoryFraming(next));
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!dimensions || running.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, framing };
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || !dimensions || running.current) return;
    changeFraming(dragStoryFraming(dimensions, start.framing, {
      x: event.clientX - start.x, y: event.clientY - start.y,
    }, previewWidth));
  }

  function pointerUp(event: PointerEvent<HTMLDivElement>) {
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  async function deliver(action: 'save' | 'share') {
    if (running.current || !dimensions || !sourceRef.current) return;
    running.current = true;
    drag.current = null;
    setBusy(true); setError(''); setMessage('Preparo la Story…');
    const source = sourceRef.current;
    try {
      // A cached file avoids an await before navigator.share on the next iOS gesture.
      const file = preparation.current() || await preparation.prepare(() => renderInstagramStoryBlob(source), day.date);
      if (!alive.current) return;
      if (action === 'save') {
        saveInstagramStoryFile(file); setMessage('Download della Story richiesto.');
      } else {
        const outcome = await shareInstagramStoryFile(file);
        if (!alive.current) return;
        if (outcome === 'shared') setMessage('Story condivisa.');
        else if (outcome === 'cancelled') setMessage('Condivisione annullata. La Story è pronta.');
        else if (outcome === 'retry') setMessage('Story pronta. Tocca di nuovo Condividi per aprire il menu del dispositivo.');
        else { saveInstagramStoryFile(file); setMessage('Condivisione file non disponibile: download della Story richiesto.'); }
      }
    } catch (cause) {
      if (alive.current) {
        setError(cause instanceof Error ? cause.message : 'Impossibile esportare la Story. Riprova.');
        setMessage('');
      }
    } finally {
      running.current = false;
      if (alive.current) setBusy(false);
    }
  }

  const rect = dimensions ? storyImageGeometry(dimensions.width, dimensions.height, framing) : null;
  const source = /^https?:\/\//iu.test(imageUrl) ? proxiedImageUrl(imageUrl) : imageUrl;

  return <section className={shared.section} aria-labelledby="story-heading">
    <div className={shared.sectionHeading}><span>03</span><h2 id="story-heading">Story Instagram</h2><small>Il quadro, in verticale</small></div>
    {content ? <div className={styles.layout}>
      <div>
        <div ref={stageRef} className={styles.preview} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp}
          aria-label="Anteprima Story. Trascina il quadro oppure usa i controlli di inquadratura.">
          <div ref={sourceRef} className={`${styles.canvas} ${garamond.className}`} data-instagram-story={day.date}
            style={{ width: INSTAGRAM_STORY.width, height: INSTAGRAM_STORY.height, transform: `scale(${previewWidth / INSTAGRAM_STORY.width})` }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- Fixed DOM canvas, mirrored verbatim in html-to-image. */}
            <img key={retry} className={styles.painting} src={source} alt={content.artwork.title} draggable={false} decoding="async"
              style={rect ? { left: rect.x, top: rect.y, width: rect.width, height: rect.height } : undefined}
              onLoad={event => {
                const image = event.currentTarget;
                if (image.naturalWidth > 0 && image.naturalHeight > 0) {
                  setDimensions({ width: image.naturalWidth, height: image.naturalHeight }); setError('');
                } else setError('Il quadro non è disponibile. Riprova.');
              }}
              onError={() => { setDimensions(null); preparation.invalidate(); setError('Il quadro non è disponibile. Riprova.'); }} />
            <div className={styles.shade} />
            <div className={styles.top}>
              <p className={styles.date}>{content.dateLabel}</p>
              <p className={styles.season}>{content.seasonLabel}</p>
            </div>
            <div className={styles.bottom}>
              <div className={styles.artworkLabel}>
                <p className={styles.title}>{content.artwork.title}</p>
                <p className={styles.artist}>{[content.artwork.artist, content.artwork.year].filter(Boolean).join(' · ')}</p>
              </div>
              <p className={`${styles.signature} ${janeAust.className}`}>Il giorno<br />da custodire</p>
              <p className={styles.website}>{content.website}</p>
            </div>
          </div>
          {!dimensions ? <p className={styles.loading}>{error ? 'Quadro non disponibile' : 'Carico il quadro…'}</p> : null}
        </div>
        <p className={shared.hint}>Trascina il quadro o usa i cursori. Questa è la composizione che verrà salvata.</p>
      </div>
      <div className={styles.controls}>
        <fieldset className={shared.framing} disabled={busy || !dimensions}>
          <legend>Inquadratura Story</legend>
          {([
            ['x', 'Posizione orizzontale', 0, 100, 1], ['y', 'Posizione verticale', 0, 100, 1], ['zoom', 'Zoom', 1, 3, 0.05],
          ] as const).map(([key, label, min, max, step]) => <label key={key}>
            <span>{label}<output>{key === 'zoom' ? `${framing.zoom.toFixed(2)}×` : `${Math.round(framing[key])}%`}</output></span>
            <input aria-label={`${label} Story`} type="range" min={min} max={max} step={step} value={framing[key]}
              onChange={event => changeFraming({ ...framing, [key]: Number(event.target.value) })} />
          </label>)}
          <button type="button" onClick={() => changeFraming(DEFAULT_STORY_FRAMING)}>Ripristina inquadratura</button>
        </fieldset>
        <p className={styles.fileInfo}>JPEG · 1080 × 1920 · 9:16</p>
        <div className={shared.actions}>
          <button className={shared.primary} type="button" disabled={busy || !dimensions} onClick={() => void deliver('save')}>Salva</button>
          <button type="button" disabled={busy || !dimensions} onClick={() => void deliver('share')}>Condividi</button>
        </div>
        <p className={shared.hint}>Condividi apre il menu nativo quando disponibile. Altrimenti la Story viene scaricata.</p>
        {error ? <div role="alert" className={shared.error}>{error}{!dimensions ? <button type="button" onClick={() => { setError(''); setRetry(value => value + 1); }}>Riprova</button> : null}</div> : null}
        <p role="status" className={shared.status}>{message}</p>
      </div>
    </div> : <p>Per questa data non è configurato un quadro stagionale. La Story sarà disponibile quando verrà assegnato nell’Editor.</p>}
  </section>;
}
