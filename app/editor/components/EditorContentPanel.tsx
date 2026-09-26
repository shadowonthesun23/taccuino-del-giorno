'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Plus, Save, Trash2, Upload } from 'lucide-react';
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

export type EditorContentChange =
  | { section: 'root'; field: 'autore_giorno' | 'breve_descrizione' | 'keyword_arte_en'; value: string }
  | { section: 'citazione'; field: keyof ManualDayContent['citazione']; value: string }
  | { section: 'parola_giorno'; field: keyof ManualDayContent['parola_giorno']; value: string }
  | { section: 'bibbia'; field: keyof ManualDayContent['bibbia']; value: string }
  | { section: 'poesia'; field: keyof ManualDayContent['poesia']; value: string }
  | { section: 'musica'; field: keyof ManualDayContent['musica']; value: string }
  | { section: 'traccia_giorno'; field: keyof DailyTrace; value: string | boolean }
  | { section: 'avvenimenti'; value: string[] }
  | { section: 'santi'; value: ManualDayContent['santi'] };

type SectionId = 'author' | 'quote' | 'events' | 'word' | 'saints' | 'bible' | 'poem' | 'music' | 'art' | 'trace';

const SECTION_LABELS: Array<{ id: SectionId; label: string }> = [
  { id: 'author', label: 'Autore' },
  { id: 'quote', label: 'Citazione' },
  { id: 'events', label: 'Avvenimenti' },
  { id: 'word', label: 'Parola' },
  { id: 'saints', label: 'Santo' },
  { id: 'bible', label: 'Bibbia' },
  { id: 'poem', label: 'Poesia' },
  { id: 'music', label: 'Musica' },
  { id: 'art', label: 'Arte' },
  { id: 'trace', label: 'TRACCIA DEL GIORNO' },
];

function hasText(...values: string[]) {
  return values.every((value) => value.trim().length > 0);
}

function isComplete(section: SectionId, value: ManualDayContent) {
  switch (section) {
    case 'author': return hasText(value.autore_giorno, value.breve_descrizione);
    case 'quote': return hasText(value.citazione.testo, value.citazione.autore, value.citazione.fonte);
    case 'events': return value.avvenimenti.some((event) => event.trim());
    case 'word': return hasText(value.parola_giorno.parola, value.parola_giorno.definizione);
    case 'saints': return value.santi.some((saint) => saint.nome.trim() && saint.biografia.trim());
    case 'bible': return hasText(value.bibbia.testo, value.bibbia.fonte);
    case 'poem': return hasText(value.poesia.testo, value.poesia.autore);
    case 'music': return hasText(value.musica.brano, value.musica.autore);
    case 'art': return Boolean(value.keyword_arte_en?.trim());
    case 'trace': return value.traccia_giorno?.enabled === true && Boolean(value.traccia_giorno.title.trim());
  }
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className={styles.field}><span>{label}</span>{children}</label>;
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
}) {
  const [openSection, setOpenSection] = useState<SectionId>(() => (
    getRenderableDailyTrace(value.traccia_giorno) ? 'author' : 'trace'
  ));
  const traceFileInputRef = useRef<HTMLInputElement>(null);
  const traceUploadControllerRef = useRef<AbortController | null>(null);
  const [traceUploadState, setTraceUploadState] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [traceUploadMessage, setTraceUploadMessage] = useState('');
  const manual = mode === 'manual';
  const events = value.avvenimenti.length ? value.avvenimenti : [''];

  useEffect(() => () => traceUploadControllerRef.current?.abort(), []);

  function emitRoot(field: 'autore_giorno' | 'breve_descrizione' | 'keyword_arte_en', nextValue: string) {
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
            <Field label="Autore del giorno">
              <input value={value.autore_giorno} disabled={!manual} onChange={(event) => emitRoot('autore_giorno', event.target.value)} />
            </Field>
            <Field label="Breve descrizione">
              <textarea rows={5} value={value.breve_descrizione} onChange={(event) => emitRoot('breve_descrizione', event.target.value)} />
            </Field>
            {!manual ? <p className={styles.hint}>Il nome dell’autore resta legato alla generazione; la descrizione continua a usare l’override editoriale esistente.</p> : null}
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
            <Field label="Testo"><textarea rows={6} value={value.citazione.testo} onChange={(event) => emitGroup('citazione', 'testo', event.target.value)} /></Field>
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
                <Field label={`Avvenimento ${index + 1}`}>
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
              <Field label="Etimologia"><input value={value.parola_giorno.etimologia} onChange={(event) => emitGroup('parola_giorno', 'etimologia', event.target.value)} /></Field>
            </div>
            <Field label="Definizione"><textarea rows={4} value={value.parola_giorno.definizione} onChange={(event) => emitGroup('parola_giorno', 'definizione', event.target.value)} /></Field>
            <Field label="Esempio"><textarea rows={3} value={value.parola_giorno.esempio} onChange={(event) => emitGroup('parola_giorno', 'esempio', event.target.value)} /></Field>
            <Field label="Nota"><textarea rows={3} value={value.parola_giorno.nota} onChange={(event) => emitGroup('parola_giorno', 'nota', event.target.value)} /></Field>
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
                <Field label="Biografia"><textarea rows={4} value={saint.biografia} onChange={(event) => {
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
            <Field label="Testo"><textarea rows={7} value={value.bibbia.testo} onChange={(event) => emitGroup('bibbia', 'testo', event.target.value)} /></Field>
            <div className={styles.twoColumns}>
              <Field label="Fonte"><input value={value.bibbia.fonte} onChange={(event) => emitGroup('bibbia', 'fonte', event.target.value)} /></Field>
              <Field label="Nota"><textarea rows={3} value={value.bibbia.nota} onChange={(event) => emitGroup('bibbia', 'nota', event.target.value)} /></Field>
            </div>
          </div>
        );
      case 'poem':
        return (
          <div className={styles.grid}>
            <Field label="Testo"><textarea rows={9} value={value.poesia.testo} onChange={(event) => emitGroup('poesia', 'testo', event.target.value)} /></Field>
            <div className={styles.twoColumns}>
              <Field label="Autore"><input value={value.poesia.autore} onChange={(event) => emitGroup('poesia', 'autore', event.target.value)} /></Field>
              <Field label="Fonte"><input value={value.poesia.fonte} onChange={(event) => emitGroup('poesia', 'fonte', event.target.value)} /></Field>
            </div>
            <Field label="Nota"><textarea rows={4} value={value.poesia.nota} onChange={(event) => emitGroup('poesia', 'nota', event.target.value)} /></Field>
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
            <Field label="Motivo"><textarea disabled={!manual} rows={4} value={value.musica.motivo} onChange={(event) => emitGroup('musica', 'motivo', event.target.value)} /></Field>
            <Field label="Chiave di ricerca"><input disabled={!manual} value={value.musica.chiave_ricerca} onChange={(event) => emitGroup('musica', 'chiave_ricerca', event.target.value)} /></Field>
            {!manual ? <p className={styles.hint}>Questi campi diventano modificabili quando la giornata passa in modalità manuale.</p> : null}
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
            <Field label="Descrizione breve"><textarea disabled={!manual} rows={4} value={trace.description ?? ''} onChange={(event) => emitTrace('description', event.target.value)} /></Field>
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

      <div className={styles.accordion}>
        {SECTION_LABELS.map(({ id, label }) => {
          const open = openSection === id;
          const complete = isComplete(id, value);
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
                <span className={styles.sectionState}>{complete ? '✓ completo' : '○ vuoto'}</span>
                <ChevronDown className={open ? styles.chevronOpen : styles.chevron} aria-hidden="true" />
              </button>
              {open ? <div className={styles.sectionBody} id={`editor-content-${id}`}>{renderSection(id)}</div> : null}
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
