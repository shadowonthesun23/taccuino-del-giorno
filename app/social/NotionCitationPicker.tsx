'use client';

import { useRef, useState, type FormEvent } from 'react';
import styles from './social.module.css';

export interface NotionCitation {
  id: string;
  url: string;
  title: string;
  author: string;
  quote: string;
  source: string;
  date: string;
  favorite: boolean;
  tags: string[];
}

interface NotionCitationResponse {
  items: NotionCitation[];
  nextCursor: string | null;
  hasMore: boolean;
  error?: string;
}

export default function NotionCitationPicker({ onSelect }: { onSelect: (citation: NotionCitation) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [items, setItems] = useState<NotionCitation[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const activeRequest = useRef<AbortController | null>(null);

  async function load(reset: boolean, search = query, favorites = favoritesOnly, cursor?: string | null) {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    if (reset) {
      setItems([]);
      setNextCursor(null);
      setHasMore(false);
    }
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    if (search.trim()) params.set('q', search.trim());
    if (favorites) params.set('favorites', 'true');
    if (!reset && cursor) params.set('cursor', cursor);
    try {
      const response = await fetch(`/api/social/notion-citations?${params}`, { signal: controller.signal, cache: 'no-store' });
      const result = await response.json() as NotionCitationResponse;
      if (!response.ok) throw new Error(result.error || 'Non riesco a caricare le citazioni da Notion.');
      setItems(current => reset ? result.items : [...current, ...result.items]);
      setNextCursor(result.nextCursor);
      setHasMore(result.hasMore);
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return;
      setError(cause instanceof Error ? cause.message : 'Non riesco a caricare le citazioni da Notion.');
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setLoading(false);
      }
    }
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void load(true);
  }

  function toggleOpen() {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen && items.length === 0) void load(true);
    if (!nextOpen) activeRequest.current?.abort();
  }

  function choose(citation: NotionCitation) {
    onSelect(citation);
    setOpen(false);
    activeRequest.current?.abort();
  }

  return <div className={styles.notionImport}>
    <button type="button" className={styles.notionTrigger} aria-expanded={open} aria-controls={open ? 'notion-citation-picker' : undefined} onClick={toggleOpen}>
      {open ? 'Chiudi la raccolta Notion' : 'Scegli una citazione da Notion'}
    </button>
    {open ? <div className={styles.notionPicker} id="notion-citation-picker">
      <p className={styles.notionIntro}>Le citazioni selezionate compilano titolo, autore, testo e fonte. Puoi correggerli prima dell’export.</p>
      <form className={styles.notionSearch} onSubmit={submitSearch}>
        <label className={styles.notionSearchLabel} htmlFor="notion-citation-search">Cerca nella raccolta</label>
        <input id="notion-citation-search" type="search" value={query} maxLength={100} placeholder="Titolo, autore esatto o una frase…"
          onChange={event => setQuery(event.target.value)} />
        <label className={styles.notionFavorites}><input type="checkbox" checked={favoritesOnly} onChange={event => setFavoritesOnly(event.target.checked)} />Solo preferite</label>
        <button type="submit" disabled={loading}>Cerca</button>
      </form>
      {loading && items.length === 0 ? <p className={styles.notionStatus} role="status">Apro la raccolta Citazioni…</p> : null}
      {error ? <p className={styles.notionError} role="alert">{error}</p> : null}
      {!loading && !error && items.length === 0 ? <p className={styles.notionStatus}>Nessuna citazione trovata.</p> : null}
      {items.length ? <div className={styles.notionResults} aria-label="Citazioni disponibili">
        {items.map((item, index) => <button type="button" className={styles.notionResult} key={item.id} onClick={() => choose(item)}>
          <span className={styles.notionResultIndex}>{String(index + 1).padStart(2, '0')}</span>
          <span className={styles.notionResultCopy}>
            <strong>{item.title || item.author || 'Citazione senza titolo'}</strong>
            {item.author ? <span className={styles.notionResultMeta}>{item.author}{item.date ? ` · ${item.date}` : ''}{item.favorite ? ' · Preferita' : ''}</span> : null}
            <span className={styles.notionResultQuote}>{item.quote}</span>
          </span>
        </button>)}
      </div> : null}
      {hasMore && nextCursor ? <button type="button" className={styles.notionLoadMore} disabled={loading}
        onClick={() => void load(false, query, favoritesOnly, nextCursor)}>{loading ? 'Carico…' : 'Carica altre citazioni'}</button> : null}
      {loading && items.length > 0 ? <p className={styles.notionStatus} role="status">Carico citazioni…</p> : null}
    </div> : null}
  </div>;
}
