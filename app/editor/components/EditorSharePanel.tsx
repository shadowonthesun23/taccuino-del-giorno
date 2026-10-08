'use client';

import { useState, type Dispatch, type SetStateAction, type ComponentProps } from 'react';
import type { EditorialShareReveals, ShareRevealConfig } from '@/lib/share/reveal';
import type { EditorialShareStyles, ShareCardStyleConfig } from '@/lib/share/card-style';
import type { QuotePortraitConfig } from '@/lib/share/quote-portrait';
import { ShareRevealEditor } from './ShareRevealEditor';
import { QuotePortraitEditor } from './QuotePortraitEditor';
import { EditorPanelHeader } from './EditorShell';
import { EditorPublicationActions } from './EditorPublicationActions';
import styles from '../editorMediaShare.module.css';

export function EditorSharePanel({ date, shareReveals, quotePortrait, saintStyleConfig, poemStyleConfig,
  saintPreviewPayload, poemPreviewPayload, quotePreviewPayload, busy, unsaved, message,
  onStylesChange, onRevealsChange, onPortraitChange, onEdited, onSave, onReset,
}: {
  date: string; shareReveals: EditorialShareReveals; quotePortrait: QuotePortraitConfig;
  saintStyleConfig: ShareCardStyleConfig; poemStyleConfig: ShareCardStyleConfig;
  saintPreviewPayload: ComponentProps<typeof ShareRevealEditor>['previewPayload'];
  poemPreviewPayload: ComponentProps<typeof ShareRevealEditor>['previewPayload'];
  quotePreviewPayload: ComponentProps<typeof QuotePortraitEditor>['previewPayload'];
  busy: boolean; unsaved: boolean; message: { tone: 'success' | 'error'; text: string } | null;
  onStylesChange: Dispatch<SetStateAction<EditorialShareStyles>>;
  onRevealsChange: Dispatch<SetStateAction<EditorialShareReveals>>;
  onPortraitChange: (value: QuotePortraitConfig) => void;
  onEdited: () => void; onSave: () => void; onReset: () => void;
}) {
  const [selected, setSelected] = useState('quote');
  const [visited, setVisited] = useState(['quote']);
  const tabs = [{ id: 'quote', label: 'Citazione' }, { id: 'poem', label: 'Poesia' }, { id: 'saint', label: 'Santo' }];
  function select(id: string) { setSelected(id); setVisited(current => current.includes(id) ? current : [...current, id]); }
  return <section id="editor-section-share" className={styles.sharePanel} aria-label="Condivisioni">
    <EditorPanelHeader title="Condivisioni" description="Composizioni e anteprime delle card Citazione, Poesia e Santo."
      aside={unsaved ? <span>Modifiche non salvate · Condivisioni</span> : null} />
    <div className={styles.tabs} role="tablist" aria-label="Card da condividere">
      {tabs.map(({ id, label }, index) => <button key={id} type="button" role="tab" id={`editor-share-tab-${id}`}
        aria-selected={selected === id} aria-controls={`editor-share-${id}`} tabIndex={selected === id ? 0 : -1}
        onClick={() => select(id)} onKeyDown={event => {
          const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length
            : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
          if (next < 0) return;
          event.preventDefault(); select(tabs[next].id); document.getElementById(`editor-share-tab-${tabs[next].id}`)?.focus();
        }}>{label}</button>)}
    </div>
    {visited.includes('quote') ? <div role="tabpanel" id="editor-share-quote" aria-labelledby="editor-share-tab-quote" hidden={selected !== 'quote'}>
          <QuotePortraitEditor value={quotePortrait}
            previewPayload={quotePreviewPayload?.type === 'quote' ? quotePreviewPayload : undefined}
            disabled={busy}
            onChange={value => { onPortraitChange(value); onEdited(); }} />

    </div> : null}
    {visited.includes('poem') ? <div role="tabpanel" id="editor-share-poem" aria-labelledby="editor-share-tab-poem" hidden={selected !== 'poem'}>
          <ShareRevealEditor title="Condividi · Poesia" contentType="poem" date={date} value={shareReveals.poem}
            styleConfig={poemStyleConfig} onStylesChange={value => {
              onStylesChange(current => ({ ...current, poem: value })); onEdited();
            }}
            previewPayload={poemPreviewPayload} hasImage={!!poemPreviewPayload?.artwork}
            disabled={busy}
            onChange={(shareReveal: ShareRevealConfig) => {
              onRevealsChange(current => ({ ...current, poem: shareReveal }));
              onEdited();
            }}
            onReset={() => {
              onRevealsChange(current => { const next = { ...current }; delete next.poem; return next; });
              onEdited();
            }} />

    </div> : null}
    {visited.includes('saint') ? <div role="tabpanel" id="editor-share-saint" aria-labelledby="editor-share-tab-saint" hidden={selected !== 'saint'}>
          <ShareRevealEditor title="Condividi · Santo" date={date} value={shareReveals.saint}
            styleConfig={saintStyleConfig} onStylesChange={value => {
              onStylesChange(current => ({ ...current, saint: value })); onEdited();
            }}
            previewPayload={saintPreviewPayload} hasImage={!!saintPreviewPayload?.artwork}
            disabled={busy}
            onChange={(shareReveal: ShareRevealConfig) => {
              onRevealsChange(current => ({ ...current, saint: shareReveal }));
              onEdited();
            }}
            onReset={() => {
              onRevealsChange(current => { const next = { ...current }; delete next.saint; return next; });
              onEdited();
            }} />

    </div> : null}
    <EditorPublicationActions scope="share" busy={busy} unsaved={unsaved} message={message} onSave={onSave} onReset={onReset} />
  </section>;
}
