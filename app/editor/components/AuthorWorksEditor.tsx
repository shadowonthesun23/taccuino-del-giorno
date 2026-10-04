'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, BookOpen, Plus, RefreshCw, Search, Trash2, Upload, X } from 'lucide-react';
import {
  AUTHOR_WORKS_MAX_WORKS,
  AUTHOR_WORK_RESOURCES_MAX,
  createManualAuthorWork,
  mergeLocalizedAuthorWorkSuggestions,
  normalizeAuthorWorksName,
  sanitizeAuthorWorksCollection,
  sanitizeAuthorWorkResources,
  type AuthorWork,
  type AuthorWorkResource,
  type AuthorWorkResourceKind,
  type AuthorWorkResourceProvider,
  type AuthorWorksCollection,
} from '@/lib/author-works';
import { hasInvalidAuthorWorkIsbn, normalizeAuthorWorkIsbn } from '@/lib/author-work-isbn';
import { canCompleteAuthorWork, mergeAuthorWorkCatalogCompletion } from '@/lib/author-work-catalog-completion';
import { sanitizeAuthorWork } from '@/lib/author-works';
import type { BibliographicWorkCandidate } from '@/lib/author-works-bibliography';
import type { MediumItalianEditionSuggestion } from '@/lib/server/author-work-medium';
import { acceptAuthorWorkResource } from '@/lib/author-work-access';
import { getRenderableImageUrl } from '@/lib/editorial-media';
import { parseAuthorLibraryDossier, exportAuthorLibraryDossier } from '@/lib/author-library-dossier';
import { authorWorkCoverTargets, mergeRecoveredAuthorWorkCovers, type AuthorWorkCoverRecoveryResult } from '@/lib/author-work-cover-recovery';
import styles from './AuthorWorksEditor.module.css';

const COVER_UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const COVER_UPLOAD_MAX_BYTES = 8 * 1024 * 1024;
const COVER_DATA_URL_MAX_LENGTH = 700_000;

type SearchResponse = {
  works?: BibliographicWorkCandidate[];
  mediumSuggestions?: MediumItalianEditionSuggestion[];
  warnings?: string[];
};

type CollectionResponse = {
  collection?: unknown;
};

type DescriptionResponse = {
  descriptions?: Array<{ id?: string; description?: string }>;
  warnings?: string[];
};

type AccessResponse = {
  resources?: AuthorWorkResource[];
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

async function requestWorkAccess(authorName: string, work: AuthorWork) {
  const { title, originalTitle, localizedTitle, isbn10, isbn13, openLibraryWorkId, googleBooksId } = work;
  const response = await fetch('/api/editor/author-works/access', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      authorName,
      work: { title, originalTitle, localizedTitle, isbn10, isbn13, openLibraryWorkId, googleBooksId },
    }),
  });
  if (!response.ok) throw new Error(await response.text() || 'Ricerca accessi non riuscita.');
  return response.json() as Promise<AccessResponse>;
}

function sameWork(left: AuthorWork, right: AuthorWork) {
  if (left.source === 'manual' || right.source === 'manual') return left.id === right.id;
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

const resourceKinds: Array<[AuthorWorkResourceKind, string]> = [
  ['read', 'Leggi online'], ['preview', 'Sfoglia un’anteprima'], ['borrow', 'Prendilo in prestito'],
  ['library', 'Trova in biblioteca'], ['audio', 'Ascolta'],
];
const resourceProviders: Array<[AuthorWorkResourceProvider, string]> = [
  ['googlebooks', 'Google Books'], ['openlibrary', 'Open Library'], ['sbn', 'SBN'],
  ['wikisource', 'Wikisource'], ['gutenberg', 'Project Gutenberg'], ['librivox', 'LibriVox'],
];

function WorkResourcesEditor({ authorName, work, onChange }: {
  authorName: string;
  work: AuthorWork;
  onChange: (resources: AuthorWorkResource[]) => void;
}) {
  const [kind, setKind] = useState<AuthorWorkResourceKind>('read');
  const [provider, setProvider] = useState<AuthorWorkResourceProvider>('wikisource');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [searchingAccess, setSearchingAccess] = useState(false);
  const [accessSuggestions, setAccessSuggestions] = useState<{
    identity: string;
    resources: AuthorWorkResource[];
    warnings: string[];
  } | null>(null);
  const [ignoredAccessUrls, setIgnoredAccessUrls] = useState<string[]>([]);
  const resources = work.resources ?? [];
  const accessIdentity = JSON.stringify([
    authorName, work.title, work.originalTitle, work.localizedTitle,
    work.isbn10, work.isbn13, work.openLibraryWorkId, work.googleBooksId,
  ]);
  const visibleSuggestions = accessSuggestions?.identity === accessIdentity
    ? accessSuggestions.resources.filter((resource) => !ignoredAccessUrls.includes(resource.url))
    : [];

  async function searchAccess() {
    const identity = accessIdentity;
    setSearchingAccess(true);
    setError('');
    setIgnoredAccessUrls([]);
    try {
      const result = await requestWorkAccess(authorName, work);
      setAccessSuggestions({
        identity,
        resources: sanitizeAuthorWorkResources(result.resources),
        warnings: Array.isArray(result.warnings) ? result.warnings : [],
      });
    } catch (cause) {
      setAccessSuggestions({ identity, resources: [], warnings: [] });
      setError(cause instanceof Error ? cause.message : 'Ricerca accessi non riuscita.');
    } finally {
      setSearchingAccess(false);
    }
  }

  function addResource() {
    const next = sanitizeAuthorWorkResources([{ kind, provider, url }]);
    if (!next.length) {
      setError('Inserisci un URL HTTPS valido.');
      return;
    }
    const combined = sanitizeAuthorWorkResources([...resources, ...next]);
    if (combined.length === resources.length) {
      setError(resources.length >= AUTHOR_WORK_RESOURCES_MAX ? 'Limite di 8 risorse raggiunto.' : 'Risorsa già presente.');
      return;
    }
    onChange(combined);
    setUrl('');
    setError('');
  }

  return (
    <div className={styles.resourcesEditor}>
      <strong>Risorse di lettura</strong>
      <button type="button" className={styles.accessButton} disabled={searchingAccess} onClick={() => void searchAccess()}>
        {searchingAccess ? 'Ricerca…' : 'Cerca accessi'}
      </button>
      {accessSuggestions?.identity === accessIdentity ? (
        <>
          {visibleSuggestions.length > 0 ? (
            <ul className={styles.resourceRows} aria-label="Accessi suggeriti">
              {visibleSuggestions.map((suggestion) => {
                const alreadyPresent = resources.some((resource) => (
                  resource.url === suggestion.url
                  || (resource.provider === suggestion.provider && resource.kind === suggestion.kind)
                ));
                return (
                  <li key={`${suggestion.provider}-${suggestion.kind}-${suggestion.url}`}>
                    <span>{suggestion.label} · <small>{resourceProviders.find(([providerName]) => providerName === suggestion.provider)?.[1]}</small></span>
                    <a href={suggestion.url} target="_blank" rel="noopener noreferrer">{suggestion.url}</a>
                    <button type="button" disabled={alreadyPresent || resources.length >= AUTHOR_WORK_RESOURCES_MAX} onClick={() => onChange(acceptAuthorWorkResource(resources, suggestion, new Date().toISOString()))}>
                      {alreadyPresent ? 'Già presente' : 'Aggiungi'}
                    </button>
                    <button type="button" onClick={() => setIgnoredAccessUrls((current) => [...current, suggestion.url])}>Ignora</button>
                  </li>
                );
              })}
            </ul>
          ) : <p className={styles.resourceError}>Nessun nuovo accesso suggerito.</p>}
          {accessSuggestions.warnings.map((warning) => <p className={styles.resourceError} key={warning}>{warning}</p>)}
        </>
      ) : null}
      {resources.length > 0 ? (
        <ul className={styles.resourceRows}>
          {resources.map((resource, index) => (
            <li key={`${resource.provider}-${resource.kind}-${resource.url}`}>
              <span>{resourceKinds.find(([value]) => value === resource.kind)?.[1]} · {resourceProviders.find(([value]) => value === resource.provider)?.[1]}</span>
              <a href={resource.url} target="_blank" rel="noopener noreferrer" aria-label={`Apri la risorsa ${index + 1} in una nuova scheda`}>{resource.url}</a>
              <button type="button" onClick={() => onChange(resources.filter((_, resourceIndex) => resourceIndex !== index))} aria-label={`Rimuovi la risorsa ${index + 1}`}>Rimuovi</button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className={styles.resourceForm}>
        <label><span>Tipo</span><select value={kind} onChange={(event) => setKind(event.target.value as AuthorWorkResourceKind)}>{resourceKinds.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label><span>Provider</span><select value={provider} onChange={(event) => setProvider(event.target.value as AuthorWorkResourceProvider)}>{resourceProviders.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className={styles.resourceUrl}><span>URL HTTPS</span><input type="url" value={url} placeholder="https://…" onChange={(event) => { setUrl(event.target.value); setError(''); }} /></label>
        <button type="button" disabled={resources.length >= AUTHOR_WORK_RESOURCES_MAX} onClick={addResource}>Aggiungi</button>
      </div>
      {error ? <p className={styles.resourceError} role="status">{error}</p> : null}
    </div>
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
  const [mediumSuggestions, setMediumSuggestions] = useState<MediumItalianEditionSuggestion[]>([]);
  const [ignoredMedium, setIgnoredMedium] = useState<string[]>([]);
  const [confirmingMedium, setConfirmingMedium] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [loading, setLoading] = useState(Boolean(authorName.trim()));
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preparingDescriptions, setPreparingDescriptions] = useState(false);
  const [completingWorkId, setCompletingWorkId] = useState<string | null>(null);
  const [completionMessages, setCompletionMessages] = useState<Record<string, string>>({});
  const [uploadingCoverIndex, setUploadingCoverIndex] = useState<number | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const activeAuthorRef = useRef('');
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const importGenerationRef = useRef(0);
  const draftWorksRef = useRef(draftWorks);
  const [importingLibrary, setImportingLibrary] = useState(false);
  const [recoveringCovers, setRecoveringCovers] = useState(false);
  const [draftMetadata, setDraftMetadata] = useState<Pick<AuthorWorksCollection, 'subtitle' | 'quote' | 'featuredWorkId'> | null>(null);

  useLayoutEffect(() => { draftWorksRef.current = draftWorks; }, [draftWorks]);

  function currentLibrary() {
    return {
      authorName,
      subtitle: draftMetadata ? draftMetadata.subtitle : collection?.subtitle,
      quote: draftMetadata ? draftMetadata.quote : collection?.quote,
      featuredWorkId: draftMetadata?.featuredWorkId ?? draftWorks[0]?.id,
      works: draftWorks,
    };
  }

  async function importLibrary(file: File) {
    const targetAuthor = authorName.trim();
    const generation = ++importGenerationRef.current;
    const isCurrent = () => activeAuthorRef.current === targetAuthor && importGenerationRef.current === generation;
    setImportingLibrary(true);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Il file JSON deve essere inferiore a 10 MB.');
      const imported = parseAuthorLibraryDossier(await file.text(), targetAuthor);
      if (!isCurrent()) return;
      if (draftWorksRef.current.length && !window.confirm('Sostituire il draft corrente con la biblioteca importata?')) return;
      setDraftWorks(imported.works);
      setDraftMetadata({ subtitle: imported.subtitle, quote: imported.quote, featuredWorkId: imported.featuredWorkId });
      setEditorOpen(true);
      const works = authorWorkCoverTargets(imported.works);
      const count = imported.works.length;
      if (!works.length) {
        setMessage({ tone: 'success', text: `${count} opere importate. Controlla e salva la raccolta.` });
        return;
      }
      setRecoveringCovers(true);
      setMessage({ tone: 'success', text: `${count} opere importate. Recupero copertine…` });
      let result: AuthorWorkCoverRecoveryResult = { covers: [], warnings: [] };
      try {
        const response = await fetch('/api/editor/author-works/covers', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ authorName: targetAuthor, works }),
          signal: AbortSignal.timeout(50_000),
        });
        if (response.ok) result = await response.json();
      } catch { /* Keep the imported draft and paper fallback on failure. */ }
      if (!isCurrent()) return;
      const covers = Array.isArray(result.covers) ? result.covers : [];
      const current = draftWorksRef.current;
      const merged = mergeRecoveredAuthorWorkCovers(current, imported.works, covers);
      const recovered = merged.filter((work, index) => work !== current[index]).length;
      const fallback = merged.filter(work => !work.cover).length;
      setDraftWorks(latest => isCurrent() ? mergeRecoveredAuthorWorkCovers(latest, imported.works, covers) : latest);
      setMessage({ tone: 'success', text: recovered
        ? `${count} opere importate · ${recovered} copertine recuperate · ${fallback} con fallback Day Atlas. Controlla e salva la raccolta.`
        : `${count} opere importate · nessuna copertina certa trovata.${fallback ? ' Verrà usato il fallback Day Atlas.' : ''} Controlla e salva la raccolta.` });
    } catch (error) {
      if (isCurrent()) setMessage({ tone: 'error', text: error instanceof Error ? error.message : 'Importazione JSON non riuscita.' });
    } finally {
      if (isCurrent()) { setImportingLibrary(false); setRecoveringCovers(false); }
    }
  }

  function exportLibrary() {
    try {
      const json = exportAuthorLibraryDossier(currentLibrary(), authorName);
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `day-atlas-library-${normalizeAuthorWorksName(authorName).replace(/ /gu, '-')}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch (error) {
      setMessage({ tone: 'error', text: error instanceof Error ? error.message : 'Esportazione JSON non riuscita.' });
    }
  }

  const loadSuggestions = useCallback(async (targetAuthor: string) => {
    setEditorOpen(true);
    setSearching(true);
    setMessage(null);

    try {
      const result = await requestSuggestions(targetAuthor);
      if (activeAuthorRef.current !== targetAuthor) return;
      const nextSuggestions = Array.isArray(result.works) ? result.works : [];
      setSuggestions(nextSuggestions);
      setMediumSuggestions(Array.isArray(result.mediumSuggestions) ? result.mediumSuggestions : []);
      setDraftWorks((current) => mergeLocalizedAuthorWorkSuggestions(current, nextSuggestions));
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
          setDraftMetadata(savedCollection ? { subtitle: savedCollection.subtitle, quote: savedCollection.quote, featuredWorkId: savedCollection.featuredWorkId } : null);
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
        : current.length < AUTHOR_WORKS_MAX_WORKS ? [...current, suggestion] : current;
    });
    setMessage(null);
  }

  function addManualWork() {
    if (draftWorks.length >= AUTHOR_WORKS_MAX_WORKS) return;
    setDraftWorks((current) => current.length < AUTHOR_WORKS_MAX_WORKS ? [...current, createManualAuthorWork()] : current);
    setEditorOpen(true);
    setMessage(null);
  }

  function updateWork(index: number, change: Partial<AuthorWork>) {
    setDraftWorks((current) => current.map((work, workIndex) => (
      workIndex === index ? { ...work, ...change } : work
    )));
    setMessage(null);
  }

  async function completeWork(work: AuthorWork) {
    const targetAuthor = authorName;
    setCompletingWorkId(work.id);
    setCompletionMessages(current => ({ ...current, [work.id]: '' }));
    try {
      const response = await fetch('/api/editor/author-works/complete', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ authorName: targetAuthor, work }),
      });
      if (!response.ok) throw new Error(await response.text() || 'Ricerca non riuscita.');
      const result = await response.json();
      if (activeAuthorRef.current !== targetAuthor) return;
      const completed = sanitizeAuthorWork(result.work, true);
      if (result.matchedProvider && completed?.id === work.id && completed.source === 'manual') {
        setDraftWorks(current => current.map(item => {
          if (item.id !== work.id) return item;
          if (['title', 'originalTitle', 'isbn10', 'isbn13'].some(key => item[key as keyof AuthorWork] !== work[key as keyof AuthorWork])) return item;
          return mergeAuthorWorkCatalogCompletion(item, completed);
        }));
      }
      setCompletionMessages(current => ({ ...current, [work.id]: result.matchedProvider
        ? `Cataloghi completati · ${result.matchedProvider}${result.warnings?.length ? ` · ${result.warnings.join(' ')}` : ''}`
        : 'Nessuna corrispondenza affidabile trovata.' }));
    } catch (error) {
      if (activeAuthorRef.current === targetAuthor) setCompletionMessages(current => ({ ...current, [work.id]: error instanceof Error ? error.message : 'Ricerca non riuscita.' }));
    } finally { setCompletingWorkId(null); }
  }

  async function confirmMedium(suggestion: MediumItalianEditionSuggestion) {
    const canonical = suggestions.find((work) => work.id === suggestion.workId
      && work.openLibraryWorkId === suggestion.openLibraryWorkId
      && normalizeAuthorWorksName(work.originalTitle ?? work.title) === normalizeAuthorWorksName(suggestion.originalTitle));
    if (!canonical || canonical.source !== 'openlibrary') {
      setMessage({ tone: 'error', text: 'L’opera canonica non è più disponibile fra i suggerimenti. Aggiorna la ricerca.' });
      return;
    }
    if (!draftWorks.some((work) => work.id === canonical.id) && draftWorks.length >= AUTHOR_WORKS_MAX_WORKS) {
      setMessage({ tone: 'error', text: 'Rimuovi un’opera prima di confermare questa edizione.' });
      return;
    }
    const isbn = suggestion.isbn13 ?? suggestion.isbn10;
    if (!window.confirm(`Confermi che “${suggestion.title}” (ISBN ${isbn}) è un’edizione italiana di “${suggestion.originalTitle}”? La relazione sarà salvata nella cache verificata.`)) return;
    const key = `${suggestion.workId}:${suggestion.googleBooksId}`;
    setConfirmingMedium(key);
    setMessage(null);
    try {
      const response = await fetch('/api/editor/author-works/confirm-localization', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ authorName, suggestion }),
      });
      if (!response.ok) throw new Error(await response.text() || 'Conferma non riuscita.');
      const confirmed = await response.json() as { workId: string; openLibraryWorkId: string; localizedTitle: string; googleBooksId?: string };
      if (confirmed.workId !== canonical.id || confirmed.openLibraryWorkId !== canonical.openLibraryWorkId) {
        throw new Error('La risposta non corrisponde all’opera selezionata.');
      }
      setDraftWorks((current) => {
        const next = current.some((work) => work.id === canonical.id) ? current : [...current, canonical];
        return next.map((work) => work.id === canonical.id && work.source !== 'manual'
          ? { ...work, title: confirmed.localizedTitle, localizedTitle: confirmed.localizedTitle, googleBooksId: confirmed.googleBooksId ?? work.googleBooksId }
          : work);
      });
      setMediumSuggestions((current) => current.filter((item) => item.workId !== canonical.id));
      setMessage({ tone: 'success', text: 'Edizione confermata e salvata nella cache. Salva la raccolta per pubblicarla.' });
    } catch (error) {
      setMessage({ tone: 'error', text: error instanceof Error ? error.message : 'Conferma non riuscita.' });
    } finally {
      setConfirmingMedium(null);
    }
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
    setDraftMetadata(current => current ? { ...current, featuredWorkId: undefined } : current);
    setDraftWorks((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  async function saveCollection() {
    if (draftWorks.some((work) => !work.title.trim())) {
      setMessage({ tone: 'error', text: 'Inserisci un titolo pubblico per ogni opera selezionata.' });
      return;
    }
    if (hasInvalidAuthorWorkIsbn(draftWorks)) {
      setMessage({ tone: 'error', text: 'Correggi gli ISBN non validi prima di salvare.' });
      return;
    }
    const nextCollection = sanitizeAuthorWorksCollection(currentLibrary(), authorName);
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
      importGenerationRef.current += 1;
      setDraftMetadata(null);
      setImportingLibrary(false);
      setRecoveringCovers(false);
      setDraftWorks([]);
      setSuggestions([]);
      setMediumSuggestions([]);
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
          <button type="button" onClick={addManualWork} disabled={loading || saving || draftWorks.length >= AUTHOR_WORKS_MAX_WORKS} title={draftWorks.length >= AUTHOR_WORKS_MAX_WORKS ? 'Rimuovi un’opera per aggiungerne una nuova.' : undefined}>
            <Plus aria-hidden="true" /> Aggiungi opera manualmente
          </button>
          {collection ? (
            <button type="button" onClick={() => void loadSuggestions(authorName.trim())} disabled={loading || saving}>Modifica selezione</button>
          ) : null}
          <button type="button" onClick={() => void searchWorks()} disabled={loading || searching || saving}>
            {collection || suggestions.length > 0 ? <RefreshCw aria-hidden="true" /> : <Search aria-hidden="true" />}
            {searching ? 'Ricerca…' : collection || suggestions.length > 0 ? 'Aggiorna suggerimenti' : 'Cerca opere'}
          </button>
        </div>
      </div>

      <details className={styles.libraryJson}>
        <summary>JSON biblioteca</summary>
        <div className={styles.headingActions}>
          <button type="button" disabled={loading || saving || importingLibrary} onClick={() => jsonInputRef.current?.click()}>Importa JSON</button>
          <button type="button" disabled={loading || saving || !draftWorks.length} onClick={exportLibrary}>Esporta JSON</button>
        </div>
        <input ref={jsonInputRef} type="file" hidden accept=".json,application/json" onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void importLibrary(file);
        }} />
      </details>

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
              <p>{draftMetadata?.featuredWorkId ? 'L’opera in evidenza del JSON sarà mostrata all’apertura della modale. Riordina per usare la prima.' : 'La prima opera sarà quella mostrata all’apertura della modale.'}</p>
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
                    <input type="checkbox" checked={selected} disabled={!selected && draftWorks.length >= AUTHOR_WORKS_MAX_WORKS} onChange={() => toggleSuggestion(suggestion)} />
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
          {!searching && mediumSuggestions.some((item) => !ignoredMedium.includes(`${item.workId}:${item.googleBooksId}`)) ? (
            <div className={styles.mediumSuggestions} aria-label="Possibili edizioni italiane">
              <strong>Possibili edizioni italiane da confermare</strong>
              <p>Controlla l’associazione con l’opera originale prima di confermare.</p>
              {mediumSuggestions.filter((item) => !ignoredMedium.includes(`${item.workId}:${item.googleBooksId}`)).map((item) => {
                const key = `${item.workId}:${item.googleBooksId}`;
                const canonical = suggestions.find((work) => work.id === item.workId && work.openLibraryWorkId === item.openLibraryWorkId);
                const full = draftWorks.length >= AUTHOR_WORKS_MAX_WORKS && !draftWorks.some((work) => work.id === item.workId);
                return <div className={styles.mediumItem} key={key}>
                  <div><small>Possibile edizione italiana di {item.originalTitle}</small><strong>{item.title}</strong><span>{[item.publisher, item.year].filter(Boolean).join(' · ') || 'Editore e anno non disponibili'}</span><span>ISBN {item.isbn13 ?? item.isbn10} · Google Books {item.googleBooksId}</span><em>Confidenza media · {item.reason}</em></div>
                  <div className={styles.mediumActions}>
                    <button type="button" disabled={!canonical || full || confirmingMedium !== null || saving} onClick={() => void confirmMedium(item)}>{confirmingMedium === key ? 'Confermo…' : 'Conferma'}</button>
                    <button type="button" disabled={confirmingMedium !== null} onClick={() => setIgnoredMedium((current) => [...current, key])}>Ignora</button>
                  </div>
                </div>;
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
                    {work.source === 'manual' ? <div>
                      <button type="button" className={styles.noCoverButton} disabled={!canCompleteAuthorWork(work) || completingWorkId !== null || saving || preparingDescriptions} onClick={() => void completeWork(work)}>
                        {completingWorkId === work.id ? 'Cerco nei cataloghi…' : 'Completa dai cataloghi'}
                      </button>
                      {completionMessages[work.id] ? <p className={styles.warning} role="status">{completionMessages[work.id]}</p> : null}
                    </div> : null}
                    <label><span>Titolo pubblico *</span><input value={work.title} disabled={completingWorkId === work.id} required maxLength={300} onChange={(event) => updateWork(index, { title: event.target.value })} /></label>
                    <label><span>Titolo originale</span><input value={work.originalTitle ?? ''} disabled={completingWorkId === work.id} maxLength={300} onChange={(event) => updateWork(index, { originalTitle: event.target.value })} /></label>
                    <div className={styles.twoColumns}>
                      <label><span>Anno</span><input value={work.year ?? ''} onChange={(event) => updateWork(index, { year: event.target.value })} /></label>
                      <label><span>Tipologia</span><input value={work.type ?? ''} onChange={(event) => updateWork(index, { type: event.target.value })} /></label>
                    </div>
                    <label><span>Descrizione Day Atlas</span><textarea rows={4} value={work.description ?? ''} onChange={(event) => updateWork(index, { description: event.target.value })} /></label>
                    <label><span>Nota</span><textarea rows={2} value={work.note ?? ''} onChange={(event) => updateWork(index, { note: event.target.value })} /></label>
                    <div className={styles.twoColumns}>
                      {(['isbn10', 'isbn13'] as const).map((kind) => {
                        const invalid = Boolean(work[kind]?.trim() && !normalizeAuthorWorkIsbn(work[kind], kind));
                        return <label key={kind}><span>{kind === 'isbn10' ? 'ISBN-10' : 'ISBN-13'}</span><input value={work[kind] ?? ''} disabled={completingWorkId === work.id} inputMode="text" aria-invalid={invalid} aria-describedby={invalid ? `${work.id}-${kind}-error` : undefined} onChange={(event) => updateWork(index, { [kind]: event.target.value })} />{invalid ? <small id={`${work.id}-${kind}-error`} className={styles.fieldError}>ISBN non valido: controlla cifre e checksum.</small> : null}</label>;
                      })}
                    </div>
                    <label><span>Copertina</span><input type="url" value={work.cover?.startsWith('data:') ? '' : work.cover ?? ''} placeholder="https://… oppure vuoto per il fallback" onChange={(event) => updateWork(index, { cover: event.target.value || undefined })} /></label>
                    <div className={styles.coverActions}>
                      <label className={styles.uploadButton}>
                        <Upload aria-hidden="true" />
                        <span>{uploadingCoverIndex === index ? 'Caricamento…' : 'Carica immagine'}</span>
                        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingCoverIndex !== null || saving} onChange={(event) => { const file = event.target.files?.[0]; event.currentTarget.value = ''; if (file) void uploadCover(index, file); }} />
                      </label>
                    </div>
                    {work.cover ? <button type="button" className={styles.noCoverButton} onClick={() => updateWork(index, { cover: undefined })}>Nessuna copertina / fallback Day Atlas</button> : null}
                    <WorkResourcesEditor key={work.id} authorName={authorName} work={work} onChange={(resources) => updateWork(index, { resources })} />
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
          ) : <p className={styles.empty}>Seleziona un’opera o aggiungila manualmente.</p>}

          {draftWorks.length >= AUTHOR_WORKS_MAX_WORKS ? <p className={styles.warning}>Limite di 12 opere: rimuovine una per aggiungerne un’altra.</p> : null}

          <div className={styles.editorActions}>
            {collection ? <button type="button" className={styles.removeButton} disabled={saving} onClick={() => void removeCollection()}>Rimuovi selezione</button> : <span />}
            <button type="button" className={styles.noCoverButton} disabled={saving || preparingDescriptions || completingWorkId !== null || !draftWorks.some((work) => !work.description?.trim() && (work.sourceDescription?.trim() || work.openLibraryWorkId))} onClick={() => void prepareDescriptions()}>
              {preparingDescriptions ? 'Preparo descrizioni…' : 'Prepara descrizioni'}
            </button>
            <button type="button" className={styles.saveButton} disabled={saving || importingLibrary || recoveringCovers || completingWorkId !== null || draftWorks.length === 0} onClick={() => void saveCollection()}>
              {saving ? 'Salvataggio…' : 'Salva raccolta'}
            </button>
          </div>
        </div>
      ) : null}

      {message ? <p className={message.tone === 'error' ? styles.error : styles.success} role="status">{message.text}</p> : null}
    </section>
  );
}
