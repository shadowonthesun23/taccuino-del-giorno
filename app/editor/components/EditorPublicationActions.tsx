'use client';

import { RotateCcw, Save } from 'lucide-react';
import styles from '../editorMediaShare.module.css';

export function EditorPublicationActions({ scope, busy, unsaved, message, onSave, onReset }: {
  scope: 'media' | 'share'; busy: boolean; unsaved: boolean;
  message: { tone: 'success' | 'error'; text: string } | null;
  onSave: () => void; onReset: () => void;
}) {
  const media = scope === 'media';
  return <div className={styles.publication}>
    {unsaved ? <p className={styles.unsaved} role="status">Modifiche non salvate · {media ? 'Media' : 'Condivisioni'}</p> : null}
    <p>{media ? 'Pubblica immagini, crediti e inquadrature per questa data.' : 'Pubblica le configurazioni delle tre card per questa data.'}</p>
    <div className="editor-media-actions">
      <div>
        <button type="button" className="editor-media-clear" disabled={busy} onClick={onReset}>
          <RotateCcw aria-hidden="true" /><span>{media ? 'Ripristina impostazioni Media' : 'Ripristina configurazioni Condivisioni'}</span>
        </button>
        <button type="button" className="editor-media-save" disabled={busy} onClick={onSave}>
          <Save aria-hidden="true" /><span>{busy ? 'Attendi…' : media ? 'Pubblica immagini e inquadrature' : 'Pubblica configurazioni di condivisione'}</span>
        </button>
      </div>
    </div>
    {message ? <p className={`editor-media-message ${message.tone === 'error' ? 'is-error' : 'is-success'}`} role="status">{message.text}</p> : null}
  </div>;
}
