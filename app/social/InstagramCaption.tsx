'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { composeInstagramCaption, INSTAGRAM_STYLES, type InstagramDay, type InstagramStyle } from '@/lib/social/instagram';
import { instagramDraftKey, parseInstagramDraft, updateInstagramDraftThought, type InstagramDraft } from '@/lib/social/instagram-draft';
import styles from './social.module.css';

export default function InstagramCaption({ day }: { day: InstagramDay }) {
  const [draft, setDraft] = useState<InstagramDraft>(() => {
    // This section mounts only after the client has loaded the day. No saved text is rendered on the server.
    if (typeof window !== 'undefined') {
      try {
        const saved = parseInstagramDraft(window.localStorage.getItem(instagramDraftKey(day.date)));
        if (saved) return saved.manual ? saved : { ...saved, text: composeInstagramCaption(day, saved.thought) };
      } catch { /* Keep the editable automatic caption when device storage is unavailable. */ }
    }
    return { version: 1, style: 'editoriale', thought: '', text: composeInstagramCaption(day), manual: false };
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const textRef = useRef<HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);
  const latestDraft = useRef(draft);
  const autoAttempted = useRef(false);
  useEffect(() => { latestDraft.current = draft; }, [draft]);
  useEffect(() => () => {
    const pending = request.current;
    request.current = null;
    pending?.abort();
  }, []);

  useEffect(() => {
    try { window.localStorage.setItem(instagramDraftKey(day.date), JSON.stringify(draft)); }
    catch { queueMicrotask(() => setMessage('La bozza resta aperta, ma non è stato possibile salvarla sul dispositivo.')); }
  }, [day.date, draft]);

  const generate = useCallback(async (style: InstagramStyle = latestDraft.current.style) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 50_000);
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/social/instagram/thought', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: day.date, style }), signal: controller.signal,
      });
      if (!response.ok) {
        if (response.headers.get('content-type')?.includes('application/json')) {
          const failure = await response.json() as { message?: string };
          throw new Error(failure.message || 'Impossibile generare il pensiero. La caption resta disponibile.');
        }
        throw new Error(await response.text());
      }
      const result = await response.json() as { thought: string };
      if (controller.signal.aborted) return;
      setDraft((current) => updateInstagramDraftThought(current, result.thought, composeInstagramCaption(day, result.thought)));
      setMessage(latestDraft.current.manual ? 'Nuovo pensiero pronto. La tua caption manuale è intatta: usa Ripristina automatico per applicarlo.' : 'Pensiero aggiornato.');
    } catch (cause) {
      if (request.current === controller) setError(controller.signal.aborted ? 'Generazione troppo lunga. La caption è intatta; puoi riprovare.' : cause instanceof Error ? cause.message : 'Impossibile generare il pensiero.');
    } finally {
      window.clearTimeout(timeout);
      if (request.current === controller) { setBusy(false); request.current = null; }
    }
  }, [day]);

  useEffect(() => {
    if (autoAttempted.current || draft.thought || draft.manual) return;
    // Defer until after local draft restoration; cleanup prevents duplicate Strict Mode requests.
    const timer = window.setTimeout(() => { autoAttempted.current = true; void generate(); }, 0);
    return () => window.clearTimeout(timer);
  }, [draft.thought, draft.manual, generate]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(draft.text);
      setMessage('Caption copiata.');
    } catch {
      textRef.current?.focus(); textRef.current?.select();
      setMessage('Il browser non permette la copia automatica. Il testo è selezionato: usa Copia dal menu.');
    }
  }

  return <section className={styles.section} aria-labelledby="caption-heading">
    <div className={styles.sectionHeading}><span>02</span><h2 id="caption-heading">Caption</h2><small>Instagram</small></div>
    <div className={styles.styles} role="group" aria-label="Stile del micro-pensiero">
      {INSTAGRAM_STYLES.map((style) => <button key={style} type="button" aria-pressed={draft.style === style} disabled={busy}
        onClick={() => { setDraft((current) => ({ ...current, style })); void generate(style); }}>
        {style[0].toUpperCase() + style.slice(1)}
      </button>)}
    </div>
    <p className={styles.hint}>I fatti vengono dalla giornata salvata. Il modello scrive soltanto il breve pensiero: generarlo non cambia citazione, autore, opera o hashtag.</p>
    <label className={styles.captionLabel} htmlFor="instagram-caption">Caption Instagram{draft.manual ? ' · bozza modificata' : ' · automatica'}</label>
    <textarea ref={textRef} id="instagram-caption" className={styles.caption} value={draft.text} spellCheck rows={15}
      onChange={(event) => setDraft((current) => ({ ...current, text: event.target.value, manual: true }))} />
    <div className={styles.actions}>
      <button className={styles.primary} type="button" onClick={copy}>Copia</button>
      <button type="button" onClick={() => generate()} disabled={busy}>{busy ? 'Scrivo il pensiero…' : draft.thought ? 'Rigenera pensiero' : 'Genera pensiero'}</button>
      <button type="button" onClick={() => { setDraft((current) => ({ ...current, manual: false, text: composeInstagramCaption(day, current.thought) })); setMessage('Caption automatica ripristinata.'); }}>Ripristina automatico</button>
    </div>
    {draft.manual && draft.thought ? <details className={styles.thought}><summary>Pensiero automatico disponibile</summary><p>{draft.thought}</p></details> : null}
    <p className={styles.hint}>La bozza viene conservata su questo dispositivo per la data selezionata.</p>
    {error ? <p className={styles.error} role="alert">{error}</p> : null}
    <p className={styles.status} role="status">{message}</p>
  </section>;
}
