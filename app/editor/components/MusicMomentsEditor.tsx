'use client';

import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from 'lucide-react';
import { MAX_MUSIC_TRACKS, moveMusicTrack, normalizeMusicTracks, serializeMusicTracks, type MusicTrack } from '@/lib/music-tracks';

const FIELDS = [
  { id: 'moment', label: 'Momento', placeholder: 'Stanza di lettura', limit: 120 },
  { id: 'title', label: 'Titolo', placeholder: 'Titolo del brano', limit: 200 },
  { id: 'artist', label: 'Autore / creator', placeholder: 'Autore o creator', limit: 200 },
  { id: 'audioUrl', label: 'Audio URL', placeholder: 'https://…/brano.mp3', limit: 2048 },
  { id: 'sourceName', label: 'Fonte', placeholder: 'Pixabay', limit: 80 },
  { id: 'sourceUrl', label: 'URL della fonte', placeholder: 'https://…', limit: 2048 },
] as const;

export default function MusicMomentsEditor({ date, initialTracks, available, onSaved, onDirtyChange, onBusyChange }: {
  date: string;
  initialTracks: unknown;
  available: boolean;
  onSaved: (tracks: MusicTrack[]) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [tracks, setTracks] = useState(() => normalizeMusicTracks(initialTracks));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [savedSignature, setSavedSignature] = useState(() => JSON.stringify(normalizeMusicTracks(initialTracks)));
  const dirty = JSON.stringify(tracks) !== savedSignature;
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  const update = (next: MusicTrack[]) => { setTracks(next); setMessage(''); };

  async function save() {
    setMessage('');
    let serialized: MusicTrack[];
    try { serialized = serializeMusicTracks(tracks); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Controlla le tracce.'); return; }
    setBusy(true);
    try {
      const response = await fetch('/api/music-tracks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: date, tracks: serialized }),
        signal: AbortSignal.timeout(25_000),
      });
      if (!response.ok) throw new Error(await response.text());
      const result = await response.json() as { tracks: unknown };
      const saved = serializeMusicTracks(result.tracks);
      setTracks(saved);
      setSavedSignature(JSON.stringify(saved));
      onSaved(saved);
      setMessage('Momenti musicali salvati per questa giornata.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Salvataggio non riuscito.');
    } finally { setBusy(false); }
  }

  return (
    <section className="editor-music-moments" aria-labelledby="editor-music-moments-title">
      <div className="editor-grid-section-heading">
        <p className="editor-grid-section-kicker">Ascolto nella Tavola</p>
        <h3 id="editor-music-moments-title">Momenti musicali</h3>
        <p>Una piccola raccolta per la data scelta. Il nome di ogni momento è libero; l’ordine indica la successione dell’ascolto.</p>
        <p>“Salva momenti musicali” pubblica soltanto le tracce, separatamente dal salvataggio dei contenuti.</p>
        {dirty ? <p className="editor-media-hint" role="status">Modifiche non salvate · Momenti musicali</p> : null}
      </div>
      <fieldset disabled={busy || !available} className="editor-music-fields">
        {!available ? <p className="editor-media-hint">Attendi la lettura della giornata o crea prima i suoi contenuti.</p> : null}
        {tracks.map((track, index) => (
          <fieldset key={track.id} className="editor-media-field">
            <legend>{String(index + 1).padStart(2, '0')} · {track.title || 'Nuovo momento'}</legend>
            <div className="editor-media-field-heading">
              <span>{track.moment || 'Momento senza etichetta'}</span>
              <div className="editor-music-order">
                <button type="button" className="notebook-action notebook-action-icon notebook-action-compact" disabled={index === 0} aria-label={`Sposta prima ${track.title || 'questo momento'}`} onClick={() => update(moveMusicTrack(tracks, track.id, -1))}><ArrowUp aria-hidden="true" /></button>
                <button type="button" className="notebook-action notebook-action-icon notebook-action-compact" disabled={index === tracks.length - 1} aria-label={`Sposta dopo ${track.title || 'questo momento'}`} onClick={() => update(moveMusicTrack(tracks, track.id, 1))}><ArrowDown aria-hidden="true" /></button>
                <button type="button" className="notebook-action notebook-action-icon notebook-action-compact" aria-label={`Rimuovi ${track.title || 'questo momento'}`} onClick={() => update(tracks.filter((item) => item.id !== track.id))}><Trash2 aria-hidden="true" /></button>
              </div>
            </div>
            <div className="editor-music-inputs">
              {FIELDS.map((field) => (
                <label key={field.id} htmlFor={`music-${track.id}-${field.id}`}>
                  <span>{field.label}</span>
                  <input
                    id={`music-${track.id}-${field.id}`}
                    className="editor-media-input"
                    type="text"
                    inputMode={field.id.endsWith('Url') ? 'url' : 'text'}
                    value={track[field.id]}
                    maxLength={field.limit}
                    placeholder={field.placeholder}
                    onChange={(event) => update(tracks.map((item) => item.id === track.id ? { ...item, [field.id]: event.target.value } : item))}
                  />
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <div className="editor-music-order">
          <button type="button" className="notebook-action notebook-action-secondary" disabled={tracks.length >= MAX_MUSIC_TRACKS} onClick={() => update([...tracks, { id: crypto.randomUUID(), title: '', artist: '', moment: '', audioUrl: '', sourceUrl: '', sourceName: '' }])}><Plus aria-hidden="true" /> Aggiungi momento</button>
          <button type="button" className="notebook-action notebook-action-primary" onClick={() => void save()}><Save aria-hidden="true" /> {busy ? 'Salvataggio…' : 'Salva momenti musicali'}</button>
        </div>
      </fieldset>
      <p className="editor-media-hint" role="status">{message}</p>
    </section>
  );
}
