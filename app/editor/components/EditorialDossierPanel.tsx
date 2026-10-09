'use client';

import { useMemo, useRef, useState } from 'react';
import { exportEditorialDossier, parseEditorialDossier, type EditorialDossier } from '@/lib/editorial-dossier';
import { evaluateDailyEditorialQuality, type EditorialQualityContext } from '@/lib/editorial-quality';
import type { ManualDayContent } from '@/lib/manual-day';
import { isValidIsoDate } from '@/lib/manual-day';
import styles from '../editorWorkspace.module.css';

export function EditorialDossierPanel({ date, content, context, busy, active, unsaved, onUse }: {
  date: string; content: ManualDayContent; context: EditorialQualityContext; busy: boolean;
  active: boolean; unsaved: boolean;
  onUse: (dossier: EditorialDossier) => Promise<boolean>;
}) {
  const theme = content.tema_guida ?? '';
  const [pending, setPending] = useState<EditorialDossier | null>(null);
  const [json, setJson] = useState('');
  const [pasting, setPasting] = useState(false);
  const [error, setError] = useState('');
  const [using, setUsing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const locked = busy || using;
  const quality = useMemo(() => pending ? evaluateDailyEditorialQuality(pending.content, { ...context, date, theme: pending.theme, mode: 'manual' }) : null, [pending, context, date]);
  function importJson(text: string) {
    setPending(null);
    setError('');
    setConfirming(false);
    try { setPending(parseEditorialDossier(text, date)); setPasting(false); }
    catch (error) { setError(error instanceof Error ? error.message : 'Importazione non riuscita.'); }
  }
  function download() {
    try {
      const url = URL.createObjectURL(new Blob([exportEditorialDossier(date, content)], { type: 'application/json' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `day-atlas-${date}.json`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setError(error instanceof Error ? error.message : 'Export non riuscito.'); }
  }
  const displayDate = pending?.date ?? (active && isValidIsoDate(date) ? date : '');
  const dossierDate = displayDate ? new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${displayDate}T12:00:00Z`)) : '';
  const activeState = active && !pending;
  return <section className={`${styles.dossierCard} ${activeState ? styles.dossierCardActive : ''}`} aria-label="Dossier editoriale">
    <h3>Dossier editoriale</h3>
    {!pending && !activeState ? <p className={styles.dossierDescription}>Importa una giornata preparata in anticipo. L’import non modifica la giornata finché non scegli di attivarla.</p> : null}
    {activeState ? <>
      <p className={styles.dossierActive} role="status">Dossier attivo{unsaved ? ' · modifiche non salvate' : ''}</p>
      <div className={styles.dossierCompactMetadata}>
        <span>{dossierDate}</span>
        <strong>{content.autore_giorno || 'Figura mancante'}</strong>
        {theme ? <span>{theme}</span> : null}
      </div>
    </> : null}
    <div className={`${styles.dossierToolbar} ${pending ? styles.dossierToolbarSecondary : ''}`}>
      <button type="button" className={styles.secondaryButton} disabled={locked} onClick={() => fileInput.current?.click()}>Importa JSON</button>
      <button type="button" className={styles.secondaryButton} disabled={locked} onClick={() => setPasting(true)}>Incolla JSON</button>
      <button type="button" className={styles.quietButton} disabled={locked} onClick={download}>Esporta JSON</button>
    </div>
    <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={async (event) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (file) {
        try { importJson(await file.text()); }
        catch { setPending(null); setError('Impossibile leggere il file.'); }
      }
    }} />
    {pasting ? <div className={styles.dossierPaste}>
      <label className={styles.field}><span>JSON del dossier</span><textarea rows={6} value={json} onChange={(event) => setJson(event.target.value)} /></label>
      <div className={styles.dossierToolbar}>
      <button type="button" className={styles.secondaryButton} disabled={locked} onClick={() => importJson(json)}>Importa</button>
      <button type="button" className={styles.quietButton} disabled={locked} onClick={() => { setPasting(false); setJson(''); }}>Annulla</button>
      </div>
    </div> : null}
    {pending && quality ? <div className={styles.dossierPreview}>
      <div className={styles.dossierMetadata} role="status">
        <p className={styles.dossierDate}>{dossierDate}</p>
        <p className={styles.dossierAuthor}>{pending.content.autore_giorno || 'Figura mancante'}</p>
        <p className={styles.dossierTheme}>{pending.theme || 'Tema non indicato'}</p>
        <div className={styles.dossierBadges}>
          <span>✓ {quality.sections.length} sezioni</span>
          <span>{quality.totals.error + quality.totals.incomplete > 0 ? '○ Revisione: errori/incompleti' : quality.totals.warning > 0 ? '⚠ Revisione: da controllare' : quality.totals.suggestion > 0 ? '◇ Revisione: suggerimenti' : '✓ Revisione OK'}</span>
        </div>
      </div>
      {!active ? <div className={styles.dossierActivation}>
      <p className={styles.dossierDescription}>Attivando il dossier, la giornata diventa manuale e non verrà modificata dalla generazione automatica. Il contenuto resterà comunque da salvare.</p>
      {confirming ? <p className={styles.dossierConfirmation} role="status">Attivare questo dossier per il {dossierDate}?<br />La giornata verrà protetta dalla generazione automatica.</p> : null}
      <div className={styles.dossierToolbar}>
      <button type="button" className={styles.secondaryButton} disabled={locked} onClick={() => {
        if (confirming) setConfirming(false);
        else { setPending(null); setError(''); }
      }}>Annulla</button>
      <button type="button" className={styles.primaryButton} disabled={locked} onClick={async () => {
        if (!confirming) { setConfirming(true); return; }
        setUsing(true); setError('');
        try { if (await onUse(pending)) { setPending(null); setConfirming(false); } else setError('Impossibile attivare il dossier. Controlla lo stato della giornata.'); }
        catch (error) { setError(error instanceof Error ? error.message : 'Attivazione non riuscita.'); }
        finally { setUsing(false); }
      }}>{using ? 'Attivazione…' : 'Attiva dossier'}</button>
      </div>
      </div>
      : null}
    </div> : null}
    {error ? <p className={styles.error} role="alert">{error}</p> : null}
  </section>;
}
