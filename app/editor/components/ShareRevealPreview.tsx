'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { fetchShareImages, type PreparedShareImages } from '@/lib/share/browser';
import type { ShareImageRequest } from '@/lib/share/home';
import { SHARE_FORMATS } from '@/lib/share/tokens';
import type { ShareCardStyle, ShareFormat, SharePayload, ShareTheme } from '@/lib/share/types';
import styles from './shareRevealEditor.module.css';

export function ShareRevealPreview({ payload, contentType = 'saint', cardStyle, format: controlledFormat, onFormatChange }: {
  payload?: SharePayload; contentType?: 'saint' | 'poem' | 'quote'; cardStyle?: ShareCardStyle;
  format?: ShareFormat; onFormatChange?: (format: ShareFormat) => void;
}) {
  const [localFormat, setLocalFormat] = useState<ShareFormat>('post');
  const format = controlledFormat ?? localFormat, setFormat = onFormatChange ?? setLocalFormat;
  const [theme, setTheme] = useState<ShareTheme>('light');
  const [attempt, setAttempt] = useState(0);
  const [render, setRender] = useState<{ key: string; scope: string; document?: PreparedShareImages; error?: string }>();
  const ownedDocument = useRef<PreparedShareImages | undefined>(undefined);
  // A serialized key avoids another render request when unrelated Editor state changes.
  const requestKey = payload ? JSON.stringify({ payload, options: { format, theme, imageFormat: 'png',
    ...(payload.type === 'quote' ? { composition: 'editorial', quoteVariant: 'portrait' } : { cardStyle }) } } satisfies ShareImageRequest) : '';
  const key = requestKey ? `${requestKey}:${attempt}` : '';
  const scope = payload ? `${payload.type}:${payload.date}` : '';
  const document = render?.scope === scope ? render.document : undefined;
  const error = render?.key === key ? render.error : undefined;
  const loading = !!key && render?.key !== key;
  const dimensions = document?.manifest ?? SHARE_FORMATS[format];

  useEffect(() => {
    if (!requestKey) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetchShareImages(JSON.parse(requestKey) as ShareImageRequest, controller.signal).then(prepared => {
        if (controller.signal.aborted) { prepared.dispose(); return; }
        const previous = ownedDocument.current;
        ownedDocument.current = prepared;
        setRender({ key, scope, document: prepared });
        previous?.dispose();
      }).catch((failure: unknown) => {
        if (!controller.signal.aborted) setRender(current => ({ key, scope,
          document: current?.scope === scope ? current.document : undefined,
          error: failure instanceof Error ? failure.message : 'Impossibile aggiornare l’anteprima.' }));
      });
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [requestKey, key, scope]);

  useEffect(() => () => { ownedDocument.current?.dispose(); ownedDocument.current = undefined; }, []);

  return <div className={styles.previewPane}>
    <div className={styles.previewOptions}>
      <div className={styles.segment} role="group" aria-label="Formato dell’anteprima">
        {(['post', 'story'] as const).map(value => <button key={value} type="button"
          aria-pressed={format === value} onClick={() => setFormat(value)}>{value === 'post' ? 'Post' : 'Story'}</button>)}
      </div>
      <div className={styles.segment} role="group" aria-label="Tema dell’anteprima">
        {(['light', 'dark'] as const).map(value => <button key={value} type="button"
          aria-pressed={theme === value} onClick={() => setTheme(value)}>{value === 'light' ? 'Light' : 'Dark'}</button>)}
      </div>
    </div>
    <div className={styles.previewStage} aria-busy={loading}
      style={{ aspectRatio: `${dimensions.width} / ${dimensions.height}`,
        '--preview-ratio': dimensions.width / dimensions.height } as CSSProperties}>
      {document ? <>
        {/* eslint-disable-next-line @next/next/no-img-element -- exact server-rendered PNG blob, no image optimization */}
        <img className={styles.previewImage} src={document.pages[Math.min(contentType === 'quote' ? 1 : 0, document.pages.length - 1)].src} width={dimensions.width} height={dimensions.height}
          alt={contentType === 'quote' ? document.pages.length > 1 ? 'Anteprima della seconda slide: ritratto e firma' : 'Anteprima della citazione senza ritratto' : contentType === 'poem' ? 'Anteprima della share card della poesia' : 'Anteprima della share card del santo'} />
      </> : <p className={styles.previewPlaceholder}>{payload
        ? error ? 'Anteprima non disponibile.' : 'Preparo l’anteprima…'
        : contentType === 'quote' ? 'Carica una giornata con una citazione per vedere l’anteprima.'
          : contentType === 'poem' ? 'Carica una giornata con una poesia per vedere l’anteprima.'
          : 'Carica una giornata con i contenuti del santo per vedere l’anteprima.'}</p>}
      {loading ? <span className={styles.previewLoading} role="status">Aggiorno l’anteprima…</span> : null}
    </div>
    {document?.manifest.warning === 'quote-portrait-unavailable' && <p className={styles.hint} role="status">Ritratto non disponibile: viene esportata la sola citazione.</p>}
    {error ? <div className={styles.previewError} role="alert">
      <p>Anteprima non aggiornata. {error}</p>
      <button type="button" onClick={() => setAttempt(value => value + 1)}>Riprova</button>
    </div> : null}
    <p className={styles.hint}>Anteprima con i valori correnti. Le modifiche vengono salvate con “Pubblica media e share”.</p>
  </div>;
}
