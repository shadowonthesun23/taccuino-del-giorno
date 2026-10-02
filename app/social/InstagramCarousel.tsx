'use client';

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { garamond, janeAust } from '@/lib/fonts';
import { getSeasonalArtworkPostcardPosition } from '@/lib/seasonal-artwork';
import type { InstagramDay } from '@/lib/social/instagram';
import { clamp, DEFAULT_INSTAGRAM_FRAMING, INSTAGRAM_CAROUSEL_VARIANT_KEY, instagramImageGeometry, type InstagramFraming, type InstagramCarouselVariant } from '@/lib/social/instagram-carousel';
import {
  canShareInstagramFiles, exportInstagramSlides, loadInstagramPainting, paintInstagramMaster, saveInstagramFile, shareInstagramFiles,
  type InstagramCanvasFonts,
} from './instagramCarouselExport';
import styles from './social.module.css';

function initialFraming(day: InstagramDay): InstagramFraming {
  const position = day.seasonalArtwork ? getSeasonalArtworkPostcardPosition(day.seasonalArtwork) : 'center center';
  const parts = position.split(/\s+/u);
  const percent = (part: string | undefined) => part?.endsWith('%') ? clamp(parseFloat(part), 0, 100)
    : part === 'left' || part === 'top' ? 0 : part === 'right' || part === 'bottom' ? 100 : 50;
  return { x: percent(parts[0]), y: percent(parts[1]), zoom: 1 };
}

export default function InstagramCarousel({ day }: { day: InstagramDay }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const editorialRef = useRef<HTMLSpanElement>(null);
  const signatureRef = useRef<HTMLSpanElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [painting, setPainting] = useState<{ image: HTMLImageElement; fonts: InstagramCanvasFonts } | null>(null);
  const [framing, setFraming] = useState(() => initialFraming(day));
  const [variant, setVariant] = useState<InstagramCarouselVariant>(() => {
    try { return window.sessionStorage.getItem(INSTAGRAM_CAROUSEL_VARIANT_KEY) === 'quote' ? 'quote' : 'classic'; }
    catch { return 'classic'; }
  });
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const drag = useRef<{ x: number; y: number; framing: InstagramFraming } | null>(null);
  const revision = useRef(0);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      controller.abort();
      if (active) setError('Caricamento troppo lungo. Riprova.');
    }, 20_000);
    const source = day.seasonalArtwork?.imageUrl;
    if (!source) { window.clearTimeout(timeout); return; }
    void (async () => {
      try {
        const image = await loadInstagramPainting(source, controller.signal);
        await document.fonts.ready;
        const fonts = {
          editorial: window.getComputedStyle(editorialRef.current!).fontFamily,
          signature: window.getComputedStyle(signatureRef.current!).fontFamily,
        };
        await Promise.all([document.fonts.load(`62px ${fonts.editorial}`), document.fonts.load(`88px ${fonts.signature}`), document.fonts.load(`italic 40px ${fonts.editorial}`)]);
        if (active && !controller.signal.aborted) { setPainting({ image, fonts }); setError(''); }
      } catch (cause) {
        if (active) setError(controller.signal.aborted ? 'Caricamento troppo lungo. Riprova.' : cause instanceof Error ? cause.message : 'Impossibile preparare il quadro.');
      } finally { window.clearTimeout(timeout); }
    })();
    return () => { active = false; window.clearTimeout(timeout); controller.abort(); };
  }, [day.seasonalArtwork?.imageUrl, retry]);

  useEffect(() => {
    if (!painting || !canvasRef.current) return;
    const frame = window.requestAnimationFrame(() => {
      try {
        paintInstagramMaster(canvasRef.current!, painting.image, day, framing, painting.fonts, variant);
        setReady(true);
      } catch (cause) { setError(cause instanceof Error ? cause.message : 'Esportazione non disponibile.'); }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [day, framing, painting, variant]);

  function changeVariant(next: InstagramCarouselVariant) {
    if (next === variant || busy) return;
    revision.current += 1;
    setReady(false);
    setFiles([]);
    setMessage('');
    setVariant(next);
    try { window.sessionStorage.setItem(INSTAGRAM_CAROUSEL_VARIANT_KEY, next); }
    catch { /* The current component still retains the selection if storage is unavailable. */ }
  }

  function changeFraming(next: InstagramFraming) {
    revision.current += 1;
    setReady(false);
    setFiles([]);
    setMessage('');
    setFraming(next);
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!painting || busy) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, framing };
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current || !painting || busy) return;
    const start = drag.current;
    const rect = stageRef.current!.getBoundingClientRect();
    const geometry = instagramImageGeometry(painting.image.naturalWidth, painting.image.naturalHeight, start.framing);
    const deltaX = (event.clientX - start.x) * 2160 / rect.width;
    const deltaY = (event.clientY - start.y) * 1350 / rect.height;
    changeFraming({
      ...start.framing,
      x: geometry.width > 2160 ? clamp(start.framing.x - deltaX / (geometry.width - 2160) * 100, 0, 100) : start.framing.x,
      y: geometry.height > 1350 ? clamp(start.framing.y - deltaY / (geometry.height - 1350) * 100, 0, 100) : start.framing.y,
    });
  }

  function pointerUp(event: PointerEvent<HTMLDivElement>) {
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  async function prepare() {
    if (!canvasRef.current || !ready || busy) return;
    const currentRevision = revision.current;
    setBusy(true); setError('');
    try {
      const result = await exportInstagramSlides(canvasRef.current, day.date);
      if (alive.current && revision.current === currentRevision) {
        setFiles(result);
        setMessage('Due slide pronte. Scegli Condividi oppure Salva.');
      }
    } catch (cause) { if (alive.current) setError(cause instanceof Error ? cause.message : 'Impossibile esportare.'); }
    finally { if (alive.current) setBusy(false); }
  }

  async function share() {
    // Files are prepared first: navigator.share runs immediately from this fresh user gesture on iOS.
    const outcome = await shareInstagramFiles(files);
    if (outcome === 'unavailable') setMessage('Condivisione file non disponibile. Usa Salva o salva una slide alla volta.');
    else if (outcome === 'shared') setMessage('Slide condivise.');
  }

  function save() {
    files.forEach(saveInstagramFile);
    setMessage('Download richiesto. Se il browser salva un solo file, usa i pulsanti delle singole slide.');
  }

  return (
    <section className={styles.section} aria-labelledby="carousel-heading">
      <div className={styles.sectionHeading}><span>01</span><h2 id="carousel-heading">Carosello</h2><small>Una cartolina, due slide</small></div>
      <span ref={editorialRef} className={`${styles.fontProbe} ${garamond.className}`} aria-hidden="true">Carta</span>
      <span ref={signatureRef} className={`${styles.fontProbe} ${janeAust.className}`} aria-hidden="true">Day Atlas</span>
      {day.seasonalArtwork ? <>
        <div className={styles.styles} role="group" aria-label="Variante del carosello" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', marginBottom: 16 }}>
          {([['classic', 'Classico'], ['quote', 'Con citazione']] as const).map(([value, label]) =>
            <button key={value} type="button" aria-pressed={variant === value} disabled={busy} onClick={() => changeVariant(value)}>{label}</button>)}
        </div>
        <div ref={stageRef} className={styles.stage} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp}>
          <canvas ref={canvasRef} width={2160} height={1350} aria-label={`Anteprima del carosello: ${day.seasonalArtwork.title}. Usa i controlli di inquadratura per spostare il quadro.`} />
          <span className={styles.cutGuide} aria-hidden="true" />
          {!painting ? <span className={styles.stageLoading}>Preparo la cartolina…</span> : null}
        </div>
        <div className={styles.slideLabels} aria-hidden="true"><span>Slide 1</span><span>Slide 2</span></div>
        <p className={styles.hint}>Trascina il quadro o usa i cursori. La linea centrale indica il taglio e non viene esportata.</p>
        <div className={styles.carouselLayout}>
          <fieldset className={styles.framing} disabled={busy || !painting}>
            <legend>Inquadratura</legend>
            {([
              ['x', 'Posizione orizzontale', 0, 100, 1], ['y', 'Posizione verticale', 0, 100, 1], ['zoom', 'Zoom', 1, 3, 0.05],
            ] as const).map(([key, label, min, max, step]) => <label key={key}>
              <span>{label}<output>{key === 'zoom' ? `${framing.zoom.toFixed(2)}×` : `${Math.round(framing[key])}%`}</output></span>
              <input type="range" min={min} max={max} step={step} value={framing[key]} onChange={(event) => changeFraming({ ...framing, [key]: Number(event.target.value) })} />
            </label>)}
            <button type="button" onClick={() => changeFraming(day.seasonalArtwork ? initialFraming(day) : DEFAULT_INSTAGRAM_FRAMING)}>Ripristina inquadratura</button>
          </fieldset>
          <div className={styles.exportArea}>
            <p>Due JPEG · 1080 × 1350 ciascuno</p>
            <button className={styles.primary} type="button" disabled={!ready || busy} onClick={prepare}>{busy ? 'Preparo le slide…' : files.length ? 'Esporta di nuovo' : 'Esporta carosello'}</button>
            {files.length ? <>
              <div className={styles.actions}>
                {canShareInstagramFiles(files) ? <button type="button" className={styles.primary} onClick={share}>Condividi</button> : null}
                <button type="button" onClick={save}>Salva</button>
              </div>
              <div className={styles.actions}>{files.map((file, index) => <button type="button" key={file.name} onClick={() => saveInstagramFile(file)}>Salva slide {index + 1}</button>)}</div>
              <p className={styles.hint}>Condividi apre il menu di condivisione del telefono con entrambe le immagini. Salva usa il download del browser.</p>
            </> : null}
          </div>
        </div>
      </> : <p>Per questa data non è configurato un quadro stagionale. Il carosello sarà disponibile quando verrà assegnato nell’Editor.</p>}
      {error ? <div role="alert" className={styles.error}>{error}{!painting && day.seasonalArtwork ? <button type="button" onClick={() => { setError(''); setRetry((value) => value + 1); }}>Riprova</button> : null}</div> : null}
      <p className={styles.status} role="status">{message}</p>
    </section>
  );
}
