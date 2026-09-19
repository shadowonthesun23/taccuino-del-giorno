'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, BookOpen, RefreshCw, Search, Trash2, Upload, X } from 'lucide-react';
import {
  normalizeAuthorWorksName,
  sanitizeAuthorWorksCollection,
  type AuthorWork,
  type AuthorWorksCollection,
} from '@/lib/author-works';
import type { BibliographicWorkCandidate } from '@/lib/author-works-bibliography';
import { getRenderableImageUrl } from '@/lib/editorial-media';
import styles from './AuthorWorksEditor.module.css';

const COVER_UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const COVER_UPLOAD_MAX_BYTES = 8 * 1024 * 1024;
const COVER_DATA_URL_MAX_LENGTH = 700_000;

type SearchResponse = {
  works?: BibliographicWorkCandidate[];
  warnings?: string[];
};

type CollectionResponse = {
  collection?: unknown;
};

type DescriptionResponse = {
  descriptions?: Array<{ id?: string; description?: string }>;
  warnings?: string[];
};

const pendingCollectionRequests = new Map<string, Promise<CollectionResponse>>();
const pendingSuggestionRequests = new Map<string, Promise<SearchResponse>>();

function sharePendingRequest<T>(
  requests: Map<string, Promise<T>>,
  key: string,
  request: () => Promise<T>,
) {
  const pending = requests.get(key);
  if (pending) return pending;

  const next = request().finally(() => {
    if (requests.get(key) === next) requests.delete(key);
  });
  requests.set(key, next);
  return next;
}

function requestSavedCollection(authorName: string) {
  const authorKey = normalizeAuthorWorksName(authorName);
  return sharePendingRequest(pendingCollectionRequests, authorKey, async () => {
    const response = await fetch(`/api/editor/author-works?author=${encodeURIComponent(authorName)}`, {
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(await response.text() || 'Impossibile leggere le opere.');
    return response.json() as Promise<CollectionResponse>;
  });
}

function requestSuggestions(authorName: string) {
  const authorKey = normalizeAuthorWorksName(authorName);
  return sharePendingRequest(pendingSuggestionRequests, authorKey, async () => {
    const response = await fetch('/api/editor/author-works/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ authorName }),
    });
    if (!response.ok) throw new Error(await response.text() || 'Ricerca non riuscita.');
    return response.json() as Promise<SearchResponse>;
  });
}

function requestDescriptions(works: AuthorWork[]) {
  return fetch('/api/editor/author-works/descriptions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ works: works.map(({ id, title, originalTitle, year, type, sourceDescription, openLibraryWorkId }) => ({ id, title, originalTitle, year, type, sourceDescription, openLibraryWorkId })) }),
  }).then(async (response) => {
    if (!response.ok) throw new Error(await response.text() || 'Preparazione non riuscita.');
    return response.json() as Promise<DescriptionResponse>;
  });
}

function sameWork(left: AuthorWork, right: AuthorWork) {
  if (left.openLibraryWorkId && left.openLibraryWorkId === right.openLibraryWorkId) return true;
  if (left.googleBooksId && left.googleBooksId === right.googleBooksId) return true;
  return normalizeAuthorWorksName(left.title) === normalizeAuthorWorksName(right.title);
}

function CoverPreview({ work, compact = false }: { work: AuthorWork; compact?: boolean }) {
  const [failed, setFailed] = useState(false);
  const cover = failed ? '' : getRenderableImageUrl(work.cover);

  return cover ? (
    // eslint-disable-next-line @next/next/no-img-element -- editor preview uses the existing trusted proxy
    <img
      className={compact ? styles.compactCover : styles.cover}
      src={cover}
      alt={`Copertina di ${work.title}`}
      onError={() => setFailed(true)}
    />
  ) : (
    <span className={compact ? styles.compactFallback : styles.coverFallback}>Nessuna copertina</span>
  );
}

export function AuthorWorksEditor({
  authorName,
  onSaved,
}: {
  authorName: string;
  onSaved?: (collection: AuthorWorksCollection | null) => void;
}) {
  const [collection, setCollection] = useState<AuthorWorksCollection | null>(null);
  const [draftWorks, setDraftWorks] = useState<AuthorWork[]>([]);
  const [suggestions, setSuggestions] = useState<BibliographicWorkCandidate[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [loading, setLoading] = useState(Boolean(authorName.trim()));
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preparingDescriptions, setPreparingDescriptions] = useState(false);
  const [uploadingCoverIndex, setUploadingCoverIndex] = useState<number | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const activeAuthorRef = useRef('');

  const loadSuggestions = useCallback(async (targetAuthor: string) => {
    setEditorOpen(true);
    setSearching(true);
    setMessage(null);

    try {
      const result = await requestSuggestions(targetAuthor);
      if (activeAuthorRef.current !== targetAuthor) return;
      setSuggestions(Array.isArray(result.works) ? result.works : []);
      setWarnings(Array.isArray(result.warnings) ? result.warnings : []);
      if (!result.works?.length) setMessage({ tone: 'error', text: 'Nessuna opera affidabile trovata.' });
    } catch (error) {
      if (activeAuthorRef.current !== targetAuthor) return;
      setMessage({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Ricerca non riuscita.',
      });
    } finally {
      if (activeAuthorRef.current === targetAuthor) setSearching(false);
    }
  }, []);

  useEffect(() => {
    const targetAuthor = authorName.trim();
    activeAuthorRef.current = targetAuthor;
    if (!targetAuthor) return;

    let cancelled = false;
    const preloadTimer = window.setTimeout(() => {
      void requestSavedCollection(targetAuthor)
        .then(async (result) => {
          if (cancelled || activeAuthorRef.current !== targetAuthor) return;
          const savedCollection = sanitizeAuthorWorksCollection(result.collection, targetAuthor);
          setCollection(savedCollection);
          setDraftWorks(savedCollection?.works ?? []);
          setLoading(false);

          if (!savedCollection) await loadSuggestions(targetAuthor);
        })
        .catch((error) => {
          if (cancelled || activeAuthorRef.current !== targetAuthor) return;
          setMessage({
            tone: 'error',
            text: error instanceof Error ? error.message : 'Impossibile leggere le opere.',
          });
          setLoading(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      if (activeAuthorRef.current === targetAuthor) activeAuthorRef.current = '';
      window.clearTimeout(preloadTimer);
    };
  }, [authorName, loadSuggestions]);

  async function searchWorks() {
    const targetAuthor = authorName.trim();
    if (!targetAuthor) return;
    await loadSuggestions(targetAuthor);
  }

  async function prepareDescriptions() {
    const targets = draftWorks.filter((work) => !work.description?.trim() && (work.sourceDescription?.trim() || work.openLibraryWorkId));
    if (!targets.length) {
      setMessage({ tone: 'error', text: 'Fonte insufficiente per preparare le descrizioni.' });
      return;
    }
    setPreparingDescriptions(true);
    setMessage(null);
    try {
      const result = await requestDescriptions(targets);
      const prepared = new Map((result.descriptions ?? []).filter((item) => item.id && item.description).map((item) => [item.id as string, item.description as string]));
      setDraftWorks((current) => current.map((work) => (
        prepared.has(work.id) && !work.description?.trim() ? { ...work, description: prepared.get(work.id) } : work
      )));
      const warning = result.warnings?.[0];
      setMessage({ tone: prepared.size ? 'success' : 'error', text: warning ?? (prepared.size ? `${prepared.size} descrizion${prepared.size === 1 ? 'e preparata' : 'i preparate'}. Controllale prima di salvare.` : 'Nessuna descrizione preparata.') });
    } catch (error) {
      setMessage({ tone: 'error', text: error instanceof Error ? error.message : 'Preparazione non riuscita.' });
    } finally {
      setPreparingDescriptions(false);
    }
  }

  function toggleSuggestion(suggestion: BibliographicWorkCandidate) {
    setDraftWorks((current) => {
      const selected = current.some((work) => sameWork(work, suggestion));
      return selected
        ? current.filter((work) => !sameWork(work, suggestion))
        : [...current, suggestion];
    });
    setMessage(null);
  }

  function updateWork(index: number, change: Partial<AuthorWork>) {
    setDraftWorks((current) => current.map((work, workIndex) => (
      workIndex === index ? { ...work, ...change } : work
    )));
    setMessage(null);
  }

  async function uploadCover(index: number, file: File) {
    if (!COVER_UPLOAD_TYPES.includes(file.type)) {
      setMessage({ tone: 'error', text: 'Sono ammessi JPG, PNG e WebP.' });
      return;
    }
    if (file.size > COVER_UPLOAD_MAX_BYTES) {
      setMessage({ tone: 'error', text: 'L’immagine deve essere inferiore a 8 MB.' });
      return;
    }

    setUploadingCoverIndex(index);
    setMessage(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Impossibile leggere l’immagine.'));
        reader.onload = () => {
          const image = new Image();
          image.onerror = () => reject(new Error('Impossibile preparare l’anteprima.'));
          image.onload = () => {
            const maxSide = 1400;
            const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
            const context = canvas.getContext('2d');
            if (!context) {
              reject(new Error('Il browser non permette di preparare questa immagine.'));
              return;
            }
            context.fillStyle = '#f8f6f0';
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.drawImage(image, 0, 0, canvas.width, canvas.height);
            const result = canvas.toDataURL('image/jpeg', 0.82);
            if (result.length > COVER_DATA_URL_MAX_LENGTH) {
              reject(new Error('L’immagine preparata è troppo grande. Scegline una più leggera.'));
              return;
            }
            resolve(result);
          };
          image.src = String(reader.result);
        };
        reader.readAsDataURL(file);
      });
      updateWork(index, { cover: dataUrl, source: 'manual' });
    } catch (error) {
      setMessage({ tone: 'error', text: error instanceof Error ? error.message : 'Upload non riuscito.' });
    } finally {
      setUploadingCoverIndex(null);
    }
  }

  function moveWork(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= draftWorks.length) return;
    setDraftWorks((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  async function saveCollection() {
    const nextCollection = sanitizeAuthorWorksCollection({
      authorName,
      subtitle: collection?.subtitle,
      quote: collection?.quote,
      featuredWorkId: draftWorks[0]?.id,
      works: draftWorks,
    }, authorName);
    if (!nextCollection) {
      setMessage({ tone: 'error', text: 'Seleziona almeno un’opera con titolo valido.' });
      return;
    }

    setSaving(true);
    setMessage(null);
    try {
      const response = await fetch('/api/editor/author-works', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ authorName, collection: nextCollection }),
      });
      if (!response.ok) throw new Error(await response.text() || 'Salvataggio non riuscito.');
      const result = await response.json() as { collection?: unknown };
      const savedCollection = sanitizeAuthorWorksCollection(result.collection, authorName);
      if (!savedCollection) throw new Error('La raccolta salvata non è valida.');
      setCollection(savedCollection);
      setDraftWorks(savedCollection.works);
      setEditorOpen(false);
      setMessage({ tone: 'success', text: 'Raccolta pubblicata nella home.' });
      onSaved?.(savedCollection);
    } catch (error) {
      setMessage({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Salvataggio non riuscito.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function removeCollection() {
    if (!window.confirm(`Rimuovere la raccolta di ${authorName}?`)) return;
    setSaving(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/editor/author-works?author=${encodeURIComponent(authorName)}`, {
        method: 'DELETE',
      });
      if (!response.ok) throw new Error(await response.text() || 'Rimozione non riuscita.');
      setCollection(null);
      setDraftWorks([]);
      setSuggestions([]);
      setEditorOpen(false);
      setMessage({ tone: 'success', text: 'Raccolta rimossa dalla home.' });
      onSaved?.(null);
    } catch (error) {
      setMessage({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Rimozione non riuscita.',
      });
    } finally {
      setSaving(false);
    }
  }

  if (!authorName.trim()) {
    return <p className={styles.empty}>Inserisci prima il nome dell’autore.</p>;
  }

  return (
    <section className={styles.panel} aria-labelledby="author-works-editor-title">
      <div className={styles.heading}>
        <div>
          <p className={styles.kicker}><BookOpen aria-hidden="true" /> Opere dell’autore</p>
          <h4 id="author-works-editor-title">
            {loading ? 'Lettura della raccolta…' : collection ? `${collection.works.length} opere selezionate` : 'Nessuna selezione di opere'}
          </h4>
        </div>
        <div className={styles.headingActions}>
          {collection ? (
            <button type="button" onClick={() => setEditorOpen(true)} disabled={loading || saving}>Modifica selezione</button>
          ) : null}
          <button type="button" onClick={() => void searchWorks()} disabled={loading || searching || saving}>
            {collection || suggestions.length > 0 ? <RefreshCw aria-hidden="true" /> : <Search aria-hidden="true" />}
            {searching ? 'Ricerca…' : collection || suggestions.length > 0 ? 'Aggiorna suggerimenti' : 'Cerca opere'}
          </button>
        </div>
      </div>

      {collection && !editorOpen ? (
        <div className={styles.summaryList}>
          {collection.works.map((work) => (
            <div className={styles.summaryItem} key={work.id}>
              <CoverPreview work={work} compact />
              <span>{work.title}</span>
              {work.year ? <small>{work.year}</small> : null}
            </div>
          ))}
        </div>
      ) : null}

      {editorOpen ? (
        <div className={styles.editor}>
          <div className={styles.editorHeader}>
            <div>
              <strong>Seleziona e cura le opere</strong>
              <p>La prima opera sarà quella mostrata all’apertura della modale.</p>
            </div>
            <button type="button" className={styles.iconButton} aria-label="Chiudi modifica opere" onClick={() => setEditorOpen(false)}>
              <X aria-hidden="true" />
            </button>
          </div>

          {searching ? <p className={styles.empty}>Cerco le opere di {authorName}…</p> : null}
          {!searching && suggestions.length > 0 ? (
            <div className={styles.suggestions}>
              {suggestions.map((suggestion) => {
                const selected = draftWorks.some((work) => sameWork(work, suggestion));
                return (
                  <label className={styles.suggestion} key={suggestion.id}>
                    <input type="checkbox" checked={selected} onChange={() => toggleSuggestion(suggestion)} />
                    <CoverPreview work={suggestion} compact />
                    <span>
                      <strong>{suggestion.title}</strong>
                      <small>{[
                        suggestion.originalTitle && normalizeAuthorWorksName(suggestion.originalTitle) !== normalizeAuthorWorksName(suggestion.title)
                          ? suggestion.originalTitle
                          : undefined,
                        suggestion.year,
                        suggestion.type,
                      ].filter(Boolean).join(' · ') || 'Anno non disponibile'}</small>
                      <em>{suggestion.source === 'openlibrary' ? 'Open Library' : 'Google Books'}</em>
                    </span>
                  </label>
                );
              })}
            </div>
          ) : null}
          {warnings.map((warning) => <p className={styles.warning} key={warning}>{warning}</p>)}

          {draftWorks.length > 0 ? (
            <div className={styles.selectedWorks}>
              {draftWorks.map((work, index) => (
                <article className={styles.workEditor} key={work.id}>
                  <div className={styles.workHeading}>
                    <CoverPreview key={work.cover ?? 'fallback'} work={work} />
                    <div>
                      <strong>Opera {index + 1}</strong>
                      <small>{work.source === 'openlibrary' ? 'Open Library' : work.source === 'googlebooks' ? 'Google Books' : 'Dato manuale'}</small>
                    </div>
                    <div className={styles.orderActions}>
                      <button type="button" aria-label={`Sposta ${work.title} su`} disabled={index === 0} onClick={() => moveWork(index, -1)}><ArrowUp aria-hidden="true" /></button>
                      <button type="button" aria-label={`Sposta ${work.title} giù`} disabled={index === draftWorks.length - 1} onClick={() => moveWork(index, 1)}><ArrowDown aria-hidden="true" /></button>
                      <button type="button" aria-label={`Rimuovi ${work.title}`} onClick={() => setDraftWorks((current) => current.filter((_, workIndex) => workIndex !== index))}><Trash2 aria-hidden="true" /></button>
                    </div>
                  </div>

                  <div className={styles.fields}>
                    <label><span>Titolo pubblico</span><input value={work.title} onChange={(event) => updateWork(index, { title: event.target.value })} /></label>
                    <div className={styles.twoColumns}>
                      <label><span>Anno</span><input value={work.year ?? ''} onChange={(event) => updateWork(index, { year: event.target.value })} /></label>
                      <label><span>Tipologia</span><input value={work.type ?? ''} onChange={(event) => updateWork(index, { type: event.target.value })} /></label>
                    </div>
                    <label><span>Descrizione Day Atlas</span><textarea rows={4} value={work.description ?? ''} onChange={(event) => updateWork(index, { description: event.target.value })} /></label>
                    <label><span>Nota</span><textarea rows={2} value={work.note ?? ''} onChange={(event) => updateWork(index, { note: event.target.value })} /></label>
                    <label><span>Copertina</span><input type="url" value={work.cover?.startsWith('data:') ? '' : work.cover ?? ''} placeholder="https://… oppure vuoto per il fallback" onChange={(event) => updateWork(index, { cover: event.target.value || undefined, source: event.target.value ? work.source : undefined })} /></label>
                    <div className={styles.coverActions}>
                      <label className={styles.uploadButton}>
                        <Upload aria-hidden="true" />
                        <span>{uploadingCoverIndex === index ? 'Caricamento…' : 'Carica immagine'}</span>
                        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingCoverIndex !== null || saving} onChange={(event) => { const file = event.target.files?.[0]; event.currentTarget.value = ''; if (file) void uploadCover(index, file); }} />
                      </label>
                    </div>
                    {work.cover ? <button type="button" className={styles.noCoverButton} onClick={() => updateWork(index, { cover: undefined })}>Nessuna copertina / fallback Day Atlas</button> : null}
                    {work.sourceDescription ? (
                      <details className={styles.sourceDescription}>
                        <summary>Descrizione sorgente, solo come riferimento</summary>
                        <p>{work.sourceDescription}</p>
                      </details>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          ) : <p className={styles.empty}>Seleziona almeno un’opera dai suggerimenti.</p>}

          <div className={styles.editorActions}>
            {collection ? <button type="button" className={styles.removeButton} disabled={saving} onClick={() => void removeCollection()}>Rimuovi selezione</button> : <span />}
            <button type="button" className={styles.noCoverButton} disabled={saving || preparingDescriptions || !draftWorks.some((work) => !work.description?.trim() && (work.sourceDescription?.trim() || work.openLibraryWorkId))} onClick={() => void prepareDescriptions()}>
              {preparingDescriptions ? 'Preparo descrizioni…' : 'Prepara descrizioni'}
            </button>
            <button type="button" className={styles.saveButton} disabled={saving || draftWorks.length === 0} onClick={() => void saveCollection()}>
              {saving ? 'Salvataggio…' : 'Salva raccolta'}
            </button>
          </div>
        </div>
      ) : null}

      {message ? <p className={message.tone === 'error' ? styles.error : styles.success} role="status">{message.text}</p> : null}
    </section>
  );
}
