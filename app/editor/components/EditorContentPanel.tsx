'use client';

import { useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { ChevronDown, Plus, Save, Trash2, Upload } from 'lucide-react';
import {
  annotationKey,
  annotationTarget,
  occurrenceStart,
  occurrenceAtSelection,
  sanitizeAnnotationSets,
  type AnnotationMode,
  type AnnotationStyle,
  type DailyAnnotation,
  type DailyAnnotationSets,
  MAX_ANNOTATION_TEXT,
} from '@/lib/annotations';
import type { GenerationMode } from '@/lib/generation-control';
import { getRenderableDailyTrace, type ManualDayContent } from '@/lib/manual-day';
import type { DailyTrace } from '@/lib/types';
import styles from '../editorContentPanel.module.css';
import { EditorPanelHeader } from './EditorShell';
import { AuthorWorksEditor } from './AuthorWorksEditor';
import type { AuthorWorksCollection } from '@/lib/author-works';
import { DailyTraceSuggestions } from './DailyTraceSuggestions';
import type { DailyTraceCandidate } from '@/lib/types';
import { addEditorialSaint, removeEditorialSaint, updateEditorialSaint } from '@/lib/editorial-saint-draft';
import { getRenderableImageUrl } from '@/lib/editorial-media';
import { EDITORIAL_SECTIONS, type EditorialSectionId } from '@/lib/editorial-order';
import { evaluateDailyEditorialQuality, editorialQualityStateLabel, editorialQualitySeverityLabel, EDITORIAL_QUALITY_CATEGORY_LABELS, type EditorialQualityContext } from '@/lib/editorial-quality';
import { buildEditorialReviewText } from '@/lib/editorial-dossier';
import { MAX_GUIDING_THEME_LENGTH } from '@/lib/guiding-theme';

export type EditorContentChange =
  | { section: 'root'; field: 'autore_giorno' | 'tema_guida' | 'breve_descrizione' | 'keyword_arte_en'; value: string }
  | { section: 'citazione'; field: keyof ManualDayContent['citazione']; value: string }
  | { section: 'parola_giorno'; field: keyof ManualDayContent['parola_giorno']; value: string }
  | { section: 'bibbia'; field: keyof ManualDayContent['bibbia']; value: string }
  | { section: 'poesia'; field: keyof ManualDayContent['poesia']; value: string }
  | { section: 'musica'; field: keyof ManualDayContent['musica']; value: string }
  | { section: 'traccia_giorno'; field: keyof DailyTrace; value: string | boolean }
  | { section: 'avvenimenti'; value: string[] }
  | { section: 'santi'; value: ManualDayContent['santi'] };

type SectionId = EditorialSectionId;

type SelectionAction = (target: string, source: string, start: number, end: number, style: AnnotationStyle) => void;

function Field({ label, children, annotationTarget, onAnnotate, annotationDisabled }: {
  label: string;
  children: React.ReactNode;
  annotationTarget?: string;
  onAnnotate?: SelectionAction;
  annotationDisabled?: boolean;
}) {
  const [selection, setSelection] = useState<{ source: string; start: number; end: number } | null>(null);
  const field = (
    <label className={styles.field} onSelectCapture={(event: SyntheticEvent<HTMLLabelElement>) => {
      if (!annotationTarget || !onAnnotate) return;
      const input = event.target;
      if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement)) return;
      const start = input.selectionStart;
      const end = input.selectionEnd;
      if (start === null || end === null || occurrenceAtSelection(input.value, start, end) < 0) {
        setSelection(null);
        return;
      }
      setSelection({ source: input.value, start, end });
    }}>
      <span>{label}</span>{children}
    </label>
  );
  if (!annotationTarget || !onAnnotate) return field;
  return (
    <div className={styles.annotatableField}>
      {field}
      {selection ? (
        <div className={styles.annotationSelectionActions}>
          <span>“{selection.source.slice(selection.start, selection.end)}”</span>
          <button type="button" disabled={annotationDisabled} onMouseDown={(event) => event.preventDefault()} onClick={() => onAnnotate(annotationTarget, selection.source, selection.start, selection.end, 'underline')}>Sottolinea</button>
          <button type="button" disabled={annotationDisabled} onMouseDown={(event) => event.preventDefault()} onClick={() => onAnnotate(annotationTarget, selection.source, selection.start, selection.end, 'highlight')}>Evidenzia</button>
        </div>
      ) : null}
    </div>
  );
}

export function EditorContentPanel({
  date,
  mode,
  value,
  onChange,
  onSave,
  onResetAutomatic,
  saving,
  unsaved,
  message,
  onAuthorWorksSaved,
  onUseTrace,
  onInsertTraceManually,
  dayExists,
  qualityContext,
  musicMoments,
}: {
  date: string;
  mode: GenerationMode;
  value: ManualDayContent;
  onChange: (change: EditorContentChange) => void;
  onSave: () => void;
  onResetAutomatic?: () => void;
  saving: boolean;
  unsaved: boolean;
  message?: { tone: 'success' | 'error'; text: string } | null;
  onAuthorWorksSaved?: (collection: AuthorWorksCollection | null) => void;
  onUseTrace: (candidate: DailyTraceCandidate) => void;
  onInsertTraceManually: () => void;
  dayExists: boolean;
  qualityContext: EditorialQualityContext;
  musicMoments?: React.ReactNode;
}) {
  const [openSection, setOpenSection] = useState<SectionId>(() => (
    getRenderableDailyTrace(value.traccia_giorno) ? 'author' : 'trace'
  ));
  const traceFileInputRef = useRef<HTMLInputElement>(null);
  const traceUploadControllerRef = useRef<AbortController | null>(null);
  const [traceUploadState, setTraceUploadState] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [traceUploadMessage, setTraceUploadMessage] = useState('');
  const manual = mode === 'manual';
  const quality = useMemo(() => evaluateDailyEditorialQuality(value, { ...qualityContext, date, mode }), [value, qualityContext, date, mode]);
  const historyStatus = qualityContext.historyStatus ?? qualityContext.musicHistoryStatus;
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const events = value.avvenimenti.length ? value.avvenimenti : [''];
  const [annotationMode, setAnnotationMode] = useState<AnnotationMode>('off');
  const [annotationSets, setAnnotationSets] = useState<DailyAnnotationSets>({ auto: [], manual: [] });
  const [annotationBusy, setAnnotationBusy] = useState(false);
  const [annotationMessage, setAnnotationMessage] = useState('');
  const annotationActionDisabled = annotationBusy || unsaved || !dayExists;

  useEffect(() => {
    if (!dayExists) return;
    let cancelled = false;
    fetch(`/api/editor/annotations?data=${encodeURIComponent(date)}`, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error(await response.text() || 'Impossibile leggere le annotazioni.');
        return response.json() as Promise<{ mode?: AnnotationMode; annotations?: unknown }>;
      })
      .then((result) => {
        if (cancelled) return;
        setAnnotationMode(result.mode === 'auto' || result.mode === 'manual' ? result.mode : 'off');
        setAnnotationSets(sanitizeAnnotationSets(result.annotations));
      })
      .catch((error) => { if (!cancelled) setAnnotationMessage(error instanceof Error ? error.message : 'Annotazioni non disponibili.'); });
    return () => { cancelled = true; };
  }, [date, dayExists]);

  async function persistAnnotation(action: Record<string, unknown>, generate = false) {
    setAnnotationBusy(true);
    setAnnotationMessage('');
    try {
      const response = await fetch('/api/editor/annotations', {
        method: generate ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: date, ...action }),
      });
      if (!response.ok) throw new Error(await response.text() || 'Operazione non riuscita.');
      const result = await response.json() as { mode?: AnnotationMode; annotations?: unknown };
      setAnnotationMode(result.mode === 'auto' || result.mode === 'manual' ? result.mode : 'off');
      setAnnotationSets(sanitizeAnnotationSets(result.annotations));
      setAnnotationMessage(generate ? 'Annotazioni automatiche salvate.' : 'Annotazioni salvate.');
    } catch (error) {
      setAnnotationMessage(error instanceof Error ? error.message : 'Operazione non riuscita.');
    } finally {
      setAnnotationBusy(false);
    }
  }

  const annotate: SelectionAction = (target, source, start, end, style) => {
    const occurrence = occurrenceAtSelection(source, start, end);
    if (occurrence < 0 || annotationActionDisabled) return;
    void persistAnnotation({ action: 'add', annotation: { target, text: source.slice(start, end), occurrence, style } });
  };
  const annotationProps = (target: string) => annotationMode === 'manual'
    ? { annotationTarget: target, onAnnotate: annotate, annotationDisabled: annotationActionDisabled }
    : {};

  useEffect(() => () => {
    traceUploadControllerRef.current?.abort();
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
  }, []);

  async function copyForReview() {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    try {
      await navigator.clipboard.writeText(buildEditorialReviewText(value, { ...qualityContext, date, mode }, quality));
      setCopyState('copied');
      copyTimerRef.current = setTimeout(() => setCopyState('idle'), 2_000);
    } catch {
      setCopyState('error');
    }
  }

  function emitRoot(field: 'autore_giorno' | 'tema_guida' | 'breve_descrizione' | 'keyword_arte_en', nextValue: string) {
    onChange({ section: 'root', field, value: nextValue });
  }

  function emitTrace(field: keyof DailyTrace, nextValue: string | boolean) {
    onChange({ section: 'traccia_giorno', field, value: nextValue });
  }

  async function uploadTraceImage(file: File) {
    const controller = new AbortController();
    traceUploadControllerRef.current = controller;
    setTraceUploadState('loading');
    setTraceUploadMessage('Caricamento…');
    try {
      const form = new FormData();
      form.set('file', file);
      form.set('data', date);
      const response = await fetch('/api/editor/daily-trace-media', { method: 'POST', body: form, signal: controller.signal });
      const result = await response.json() as { imageUrl?: unknown; message?: string };
      if (!response.ok || typeof result.imageUrl !== 'string' || !result.imageUrl) {
        throw new Error(result.message || 'Upload immagine non riuscito.');
      }
      emitTrace('imageUrl', result.imageUrl);
      setTraceUploadState('success');
      setTraceUploadMessage('Immagine caricata. Salva i contenuti per pubblicare la nuova Traccia.');
    } catch (error) {
      if (controller.signal.aborted) return;
      setTraceUploadState('error');
      setTraceUploadMessage(error instanceof Error ? error.message : 'Upload immagine non riuscito.');
    } finally {
      if (traceUploadControllerRef.current === controller) traceUploadControllerRef.current = null;
    }
  }

  function emitGroup<Section extends 'citazione' | 'parola_giorno' | 'bibbia' | 'poesia' | 'musica'>(
    section: Section,
    field: keyof ManualDayContent[Section],
    nextValue: string,
  ) {
    onChange({ section, field, value: nextValue } as EditorContentChange);
  }

  function renderSection(section: SectionId) {
    switch (section) {
      case 'author':
        return (
          <div className={styles.grid}>
            <Field label="Figura del giorno">
              <input value={value.autore_giorno} disabled={!manual} onChange={(event) => emitRoot('autore_giorno', event.target.value)} />
            </Field>
            <Field label="Tema guida">
              <textarea rows={2} maxLength={MAX_GUIDING_THEME_LENGTH} value={value.tema_guida ?? ''} onChange={(event) => emitRoot('tema_guida', event.target.value)} />
            </Field>
            <Field label="Breve descrizione" {...annotationProps('breve_descrizione')}>
              <textarea rows={5} value={value.breve_descrizione} onChange={(event) => emitRoot('breve_descrizione', event.target.value)} />
            </Field>
            {!manual ? <p className={styles.hint}>Il nome della figura resta legato alla generazione; la descrizione continua a usare l’override editoriale esistente.</p> : null}
            <AuthorWorksEditor
              key={value.autore_giorno}
              authorName={value.autore_giorno}
              onSaved={onAuthorWorksSaved}
            />
          </div>
        );
      case 'quote':
        return (
          <div className={styles.grid}>
            <Field label="Testo" {...annotationProps('citazione.testo')}><textarea rows={6} value={value.citazione.testo} onChange={(event) => emitGroup('citazione', 'testo', event.target.value)} /></Field>
            <div className={styles.twoColumns}>
              <Field label="Autore"><input value={value.citazione.autore} onChange={(event) => emitGroup('citazione', 'autore', event.target.value)} /></Field>
              <Field label="Fonte"><input value={value.citazione.fonte} onChange={(event) => emitGroup('citazione', 'fonte', event.target.value)} /></Field>
            </div>
          </div>
        );
      case 'events':
        return (
          <div className={styles.dynamicList}>
            {events.map((eventValue, index) => (
              <div className={styles.dynamicRow} key={`event-${index}`}>
                <Field label={`Avvenimento ${index + 1}`} {...annotationProps(`avvenimenti.${index}`)}>
                  <textarea
                    rows={2}
                    value={eventValue}
                    onChange={(event) => {
                      const next = [...events];
                      next[index] = event.target.value;
                      onChange({ section: 'avvenimenti', value: next });
                    }}
                  />
                </Field>
                <button type="button" aria-label={`Rimuovi avvenimento ${index + 1}`} onClick={() => onChange({ section: 'avvenimenti', value: events.filter((_, eventIndex) => eventIndex !== index) })}>
                  <Trash2 aria-hidden="true" />
                </button>
              </div>
            ))}
            <button type="button" className={styles.secondaryButton} disabled={events.length >= 12} onClick={() => onChange({ section: 'avvenimenti', value: [...events, ''] })}>
              <Plus aria-hidden="true" /> Aggiungi avvenimento
            </button>
          </div>
        );
      case 'word':
        return (
          <div className={styles.grid}>
            <div className={styles.twoColumns}>
              <Field label="Parola"><input value={value.parola_giorno.parola} onChange={(event) => emitGroup('parola_giorno', 'parola', event.target.value)} /></Field>
              <Field label="Etimologia" {...annotationProps('parola_giorno.etimologia')}><input value={value.parola_giorno.etimologia} onChange={(event) => emitGroup('parola_giorno', 'etimologia', event.target.value)} /></Field>
            </div>
            <Field label="Definizione" {...annotationProps('parola_giorno.definizione')}><textarea rows={4} value={value.parola_giorno.definizione} onChange={(event) => emitGroup('parola_giorno', 'definizione', event.target.value)} /></Field>
            <Field label="Esempio" {...annotationProps('parola_giorno.esempio')}><textarea rows={3} value={value.parola_giorno.esempio} onChange={(event) => emitGroup('parola_giorno', 'esempio', event.target.value)} /></Field>
            <Field label="Nota" {...annotationProps('parola_giorno.nota')}><textarea rows={3} value={value.parola_giorno.nota} onChange={(event) => emitGroup('parola_giorno', 'nota', event.target.value)} /></Field>
          </div>
        );
      case 'saints':
        return (
          <div className={styles.dynamicList}>
            {value.santi.map((saint, index) => (
              <div className={styles.listCard} key={`saint-${index}`}>
                <div className={styles.twoColumns}>
                  <Field label="Nome"><input value={saint.nome} onChange={(event) => {
                    onChange({ section: 'santi', value: updateEditorialSaint(value.santi, index, 'nome', event.target.value) });
                  }} /></Field>
                  <Field label="Ruolo"><input value={saint.ruolo} onChange={(event) => {
                    onChange({ section: 'santi', value: updateEditorialSaint(value.santi, index, 'ruolo', event.target.value) });
                  }} /></Field>
                </div>
                <Field label="Anni"><input value={saint.anni} onChange={(event) => {
                  onChange({ section: 'santi', value: updateEditorialSaint(value.santi, index, 'anni', event.target.value) });
                }} /></Field>
                <Field label="Biografia" {...annotationProps(`santi.${index}.biografia`)}><textarea rows={4} value={saint.biografia} onChange={(event) => {
                  onChange({ section: 'santi', value: updateEditorialSaint(value.santi, index, 'biografia', event.target.value) });
                }} /></Field>
                <button type="button" className={styles.secondaryButton} onClick={() => onChange({ section: 'santi', value: removeEditorialSaint(value.santi, index) })}>
                  <Trash2 aria-hidden="true" /> Rimuovi santo
                </button>
              </div>
            ))}
            <button type="button" className={styles.secondaryButton} disabled={value.santi.length >= 4} onClick={() => onChange({ section: 'santi', value: addEditorialSaint(value.santi) })}>
              <Plus aria-hidden="true" /> Aggiungi santo
            </button>
          </div>
        );
      case 'bible':
        return (
          <div className={styles.grid}>
            <Field label="Testo" {...annotationProps('bibbia.testo')}><textarea rows={7} value={value.bibbia.testo} onChange={(event) => emitGroup('bibbia', 'testo', event.target.value)} /></Field>
            <div className={styles.twoColumns}>
              <Field label="Fonte"><input value={value.bibbia.fonte} onChange={(event) => emitGroup('bibbia', 'fonte', event.target.value)} /></Field>
              <Field label="Nota" {...annotationProps('bibbia.nota')}><textarea rows={3} value={value.bibbia.nota} onChange={(event) => emitGroup('bibbia', 'nota', event.target.value)} /></Field>
            </div>
          </div>
        );
      case 'poem':
        return (
          <div className={styles.grid}>
            <Field label="Testo" {...annotationProps('poesia.testo')}><textarea rows={9} value={value.poesia.testo} onChange={(event) => emitGroup('poesia', 'testo', event.target.value)} /></Field>
            <div className={styles.twoColumns}>
              <Field label="Autore"><input value={value.poesia.autore} onChange={(event) => emitGroup('poesia', 'autore', event.target.value)} /></Field>
              <Field label="Fonte"><input value={value.poesia.fonte} onChange={(event) => emitGroup('poesia', 'fonte', event.target.value)} /></Field>
            </div>
            <Field label="Nota" {...annotationProps('poesia.nota')}><textarea rows={4} value={value.poesia.nota} onChange={(event) => emitGroup('poesia', 'nota', event.target.value)} /></Field>
          </div>
        );
      case 'music':
        return (
          <div className={styles.grid}>
            <div className={styles.twoColumns}>
              <Field label="Brano"><input disabled={!manual} value={value.musica.brano} onChange={(event) => emitGroup('musica', 'brano', event.target.value)} /></Field>
              <Field label="Autore"><input disabled={!manual} value={value.musica.autore} onChange={(event) => emitGroup('musica', 'autore', event.target.value)} /></Field>
            </div>
            <Field label="Genere"><input disabled={!manual} value={value.musica.genere} onChange={(event) => emitGroup('musica', 'genere', event.target.value)} /></Field>
            <Field label="Motivo" {...annotationProps('musica.motivo')}><textarea readOnly={!manual} rows={4} value={value.musica.motivo} onChange={(event) => emitGroup('musica', 'motivo', event.target.value)} /></Field>
            <Field label="Chiave di ricerca"><input disabled={!manual} value={value.musica.chiave_ricerca} onChange={(event) => emitGroup('musica', 'chiave_ricerca', event.target.value)} /></Field>
            {!manual ? <p className={styles.hint}>Questi campi diventano modificabili quando la giornata passa in modalità manuale.</p> : null}
            {musicMoments}
          </div>
        );
      case 'art':
        return (
          <div className={styles.grid}>
            <Field label="Keyword arte (inglese)"><input disabled={!manual} value={value.keyword_arte_en ?? ''} onChange={(event) => emitRoot('keyword_arte_en', event.target.value)} /></Field>
            {!manual ? <p className={styles.hint}>La keyword resta legata alla generazione finché la giornata è automatica.</p> : null}
          </div>
        );
      case 'trace': {
        const trace = value.traccia_giorno ?? { enabled: false, title: '' };
        return (
          <div className={styles.grid}>
            <label className={styles.checkboxField}>
              <input type="checkbox" checked={trace.enabled === true} disabled={!manual} onChange={(event) => emitTrace('enabled', event.target.checked)} />
              <span>Attiva Traccia del giorno</span>
            </label>
            <div className={styles.twoColumns}>
              <Field label="Titolo"><input disabled={!manual} value={trace.title} onChange={(event) => emitTrace('title', event.target.value)} /></Field>
              <Field label="Tipo"><input disabled={!manual} value={trace.type ?? ''} placeholder="Prima pagina, manoscritto…" onChange={(event) => emitTrace('type', event.target.value)} /></Field>
            </div>
            <div className={styles.twoColumns}>
              <Field label="Data / etichetta data"><input disabled={!manual} value={trace.dateLabel ?? ''} placeholder="12 aprile 1945" onChange={(event) => emitTrace('dateLabel', event.target.value)} /></Field>
              <Field label="Fonte / provenienza"><input disabled={!manual} value={trace.source ?? ''} onChange={(event) => emitTrace('source', event.target.value)} /></Field>
            </div>
            <Field label="Descrizione breve" {...annotationProps('traccia_giorno.description')}><textarea readOnly={!manual} rows={4} value={trace.description ?? ''} onChange={(event) => emitTrace('description', event.target.value)} /></Field>
            <Field label="URL immagine"><input disabled={!manual} type="url" value={trace.imageUrl ?? ''} placeholder="https://…" onChange={(event) => {
              emitTrace('imageUrl', event.target.value);
              setTraceUploadState('idle');
              setTraceUploadMessage('');
            }} /></Field>
            <div className={styles.traceUpload}>
              <span className={styles.hint}>oppure carica dal Mac · JPEG, PNG o WebP · massimo 4 MB</span>
              <input
                ref={traceFileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className={styles.visuallyHidden}
                disabled={!manual || traceUploadState === 'loading'}
                aria-label="Carica immagine della Traccia"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) void uploadTraceImage(file);
                }}
              />
              <button
                type="button"
                className={styles.secondaryButton}
                disabled={!manual || traceUploadState === 'loading'}
                onClick={() => traceFileInputRef.current?.click()}
              >
                <Upload aria-hidden="true" />
                <span>{traceUploadState === 'loading' ? 'Caricamento…' : 'Carica immagine'}</span>
              </button>
              {traceUploadMessage ? <p className={traceUploadState === 'error' ? styles.error : styles.success} role="status">{traceUploadMessage}</p> : null}
              {trace.imageUrl ? <img className={styles.tracePreview} src={getRenderableImageUrl(trace.imageUrl)} alt="Anteprima immagine della Traccia" /> : null}
            </div>
            <div className={styles.twoColumns}>
              <Field label="Link esterno (facoltativo)"><input disabled={!manual} type="url" value={trace.linkUrl ?? ''} placeholder="https://…" onChange={(event) => emitTrace('linkUrl', event.target.value)} /></Field>
              <Field label="Etichetta link (facoltativa)"><input disabled={!manual} value={trace.linkLabel ?? ''} placeholder="Apri il documento" onChange={(event) => emitTrace('linkLabel', event.target.value)} /></Field>
            </div>
            <Field label="Credit (facoltativo)"><input disabled={!manual} value={trace.credit ?? ''} onChange={(event) => emitTrace('credit', event.target.value)} /></Field>
            {!manual ? <p className={styles.hint}>La Traccia del giorno V1 è editoriale/manuale: crea o riapri la giornata manuale per modificarla.</p> : null}
            <DailyTraceSuggestions
              key={[date, value.autore_giorno, value.avvenimenti.join('|'), value.parola_giorno.parola].join('::')}
              date={date}
              trace={value.traccia_giorno}
              manual={manual}
              onUse={onUseTrace}
              onInsertManually={onInsertTraceManually}
            />
          </div>
        );
      }
    }
  }

  return (
    <div>
      <EditorPanelHeader
        title="Contenuti"
        description={manual
          ? 'Compila direttamente la giornata. Una sola sezione resta aperta alla volta.'
          : 'Le correzioni continuano a essere salvate come override, senza cambiare la generazione di base.'}
        aside={unsaved ? <span className={styles.unsaved}>Modifiche non salvate</span> : null}
      />

      <section className={styles.annotationPanel} aria-label="Annotazioni">
        <div className={styles.annotationHeading}>
          <strong>ANNOTAZIONI</strong>
          <div className={styles.annotationModes} role="group" aria-label="Modalità annotazioni">
            {([['off', 'Off'], ['auto', 'Automatiche'], ['manual', 'Manuali']] as const).map(([choice, label]) => (
              <button
                key={choice}
                type="button"
                aria-pressed={annotationMode === choice}
                disabled={annotationBusy || !dayExists}
                onClick={() => void persistAnnotation({ action: 'mode', mode: choice })}
              >{label}</button>
            ))}
          </div>
        </div>
        {annotationMode === 'auto' ? (
          <button className={styles.secondaryButton} type="button" disabled={annotationBusy || !dayExists || unsaved} onClick={() => void persistAnnotation({}, true)}>
            {annotationBusy ? 'Generazione…' : 'Genera annotazioni'}
          </button>
        ) : null}
        {annotationMode === 'manual' ? <p className={styles.hint}>Seleziona fino a {MAX_ANNOTATION_TEXT} caratteri in un campo salvato, poi scegli il gesto accanto al campo.</p> : null}
        {unsaved && annotationMode !== 'off' ? <p className={styles.hint}>Salva prima le modifiche ai contenuti per annotare il testo aggiornato.</p> : null}
        {annotationMessage ? <p className={styles.hint} role="status">{annotationMessage}</p> : null}
        <div className={styles.annotationList}>
          {(['manual', 'auto'] as const).flatMap((kind) => annotationSets[kind].map((item: DailyAnnotation) => {
            const target = annotationTarget(value, item.target);
            const found = Boolean(target && occurrenceStart(target.text, item.text, item.occurrence) >= 0);
            return (
              <div className={styles.annotationRow} key={`${kind}:${annotationKey(item)}`}>
                <span>{target?.label ?? item.target} · {kind === 'auto' ? 'auto' : 'manuale'}</span>
                <q>{item.text}</q>
                <span>{item.style === 'underline' ? 'Sottolineatura' : 'Evidenziazione'}{found ? '' : ' · non trovata'}</span>
                <button type="button" disabled={annotationBusy} aria-label={`Rimuovi annotazione ${item.text}`} onClick={() => void persistAnnotation({ action: 'remove', kind, key: annotationKey(item) })}>Rimuovi</button>
              </div>
            );
          }))}
        </div>
      </section>

      <section className={styles.qualitySummary} aria-label="Revisione editoriale">
        <div className={styles.qualityHeading}>
          <strong>Revisione editoriale</strong>
          <button type="button" className={styles.secondaryButton} onClick={() => void copyForReview()}>
            {copyState === 'copied' ? 'Copiato' : 'Copia per revisione'}
          </button>
        </div>
        <p>{[quality.totals.ok ? `${quality.totals.ok} OK` : '', quality.totals.warning ? `${quality.totals.warning} da controllare` : '', quality.totals.error ? `${quality.totals.error} con errori` : '', quality.totals.incomplete ? `${quality.totals.incomplete} incomplete` : '', quality.totals.suggestion ? `${quality.totals.suggestion} con suggerimenti` : ''].filter(Boolean).join(' · ')}</p>
        {Object.values(quality.categoryTotals).some(Boolean) ? <small className={styles.qualityCategories}>{Object.entries(quality.categoryTotals).filter(([, count]) => count > 0).map(([category, count]) => `${count} ${EDITORIAL_QUALITY_CATEGORY_LABELS[category as keyof typeof EDITORIAL_QUALITY_CATEGORY_LABELS]}`).join(' · ')}</small> : null}
        {historyStatus === 'loading' ? <small>Controllo dello storico editoriale in corso…</small> : null}
        {historyStatus === 'unavailable' ? <small>Storico non disponibile: i controlli locali restano attivi.</small> : null}
        <span className={styles.copyStatus} role="status">{copyState === 'copied' ? 'Copiato' : copyState === 'error' ? 'Copia non riuscita: verifica l’accesso agli appunti nel browser.' : ''}</span>
      </section>

      <div className={styles.accordion}>
        {EDITORIAL_SECTIONS.map(({ id, label }, index) => {
          const open = openSection === id;
          const sectionQuality = quality.sections[index];
          return (
            <section className={styles.section} key={id}>
              <button
                type="button"
                className={styles.sectionButton}
                aria-expanded={open}
                aria-controls={`editor-content-${id}`}
                onClick={() => setOpenSection(id)}
              >
                <span>{label}</span>
                <span className={styles.sectionState} data-quality={sectionQuality.status}>{editorialQualityStateLabel(sectionQuality)}</span>
                <ChevronDown className={open ? styles.chevronOpen : styles.chevron} aria-hidden="true" />
              </button>
              {open || id === 'music' ? <div className={styles.sectionBody} id={`editor-content-${id}`} hidden={!open}>
                {sectionQuality.issues.length ? <aside className={styles.qualityDetails} aria-label="Controllo editoriale">
                  <strong>Controllo editoriale</strong>
                  <ul>{sectionQuality.issues.map((issue, issueIndex) => <li key={`${issue.code}:${issue.field ?? issueIndex}`} data-quality={issue.severity}>
                    <b className={styles.qualityIssueLabel}>{editorialQualitySeverityLabel(issue.severity)}{issue.category ? ` · ${EDITORIAL_QUALITY_CATEGORY_LABELS[issue.category]}` : ''}</b>
                    <span>{issue.message}</span>
                  </li>)}</ul>
                </aside> : null}
                {renderSection(id)}
              </div> : null}
            </section>
          );
        })}
      </div>

      <div className={styles.actions}>
        <div>
          {message ? <p className={message.tone === 'error' ? styles.error : styles.success} role="status">{message.text}</p> : null}
        </div>
        <div className={styles.actionButtons}>
          {!manual && onResetAutomatic ? <button type="button" className={styles.secondaryButton} disabled={saving} onClick={onResetAutomatic}>Ripristina automatico</button> : null}
          <button type="button" className={styles.primaryButton} disabled={saving || !unsaved} onClick={onSave}>
            <Save aria-hidden="true" /> {saving ? 'Salvataggio…' : 'Salva'}
          </button>
        </div>
      </div>
    </div>
  );
}
