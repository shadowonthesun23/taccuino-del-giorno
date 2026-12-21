'use client';

import { useMemo, useRef, useState, type FormEvent } from 'react';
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

function formatDate(value: string) {
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

export default function NotionCitationPicker({ onSelect }: { onSelect: (citation: NotionCitation) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [tag, setTag] = useState('');
  const [items, setItems] = useState<NotionCitation[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const activeRequest = useRef<AbortController | null>(null);

  const tags = useMemo(
    () => [...new Set(items.flatMap(item => item.tags))].sort((a, b) => a.localeCompare(b, 'it')),
    [items],
  );
  const visibleItems = useMemo(
    () => (tag ? items.filter(item => item.tags.includes(tag)) : items),
    [items, tag],
  );
  const selected = items.find(item => item.id === selectedId);

  async function load(reset: boolean, search = query, favorites = favoritesOnly, cursor?: string | null) {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    if (reset) {
      setItems([]);
      setTag('');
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
    setSelectedId(citation.id);
    onSelect(citation);
  }

  return <div className={styles.notionImport}>
    <button type="button" className={styles.notionTrigger} aria-expanded={open} aria-controls={open ? 'notion-citation-picker' : undefined} onClick={toggleOpen}>
      {open ? 'Chiudi la raccolta Notion' : 'Scegli una citazione da Notion'}
    </button>
    {open ? <div className={styles.notionPicker} id="notion-citation-picker">
      <div className={styles.notionHead}>
        <div>
          <h3>Raccolta Citazioni</h3>
          <p className={styles.notionIntro}>Tocca una frase per inserirla nella card: titolo, autore, testo e fonte si compilano da soli e restano modificabili prima dell’export.</p>
        </div>
        {items.length ? <span className={styles.notionCount}>{visibleItems.length}{tag ? ` di ${items.length}` : ''} citazioni</span> : null}
      </div>
      <form className={styles.notionSearch} onSubmit={submitSearch}>
        <label className={styles.notionSearchLabel} htmlFor="notion-citation-search">Cerca nella raccolta</label>
        <input id="notion-citation-search" type="search" value={query} maxLength={100} placeholder="Titolo, autore esatto o una frase…"
          onChange={event => setQuery(event.target.value)} />
        <button type="submit" disabled={loading}>Cerca</button>
        <div className={styles.notionFilters}>
          <label className={styles.notionFavorites}><input type="checkbox" checked={favoritesOnly}
            onChange={event => { setFavoritesOnly(event.target.checked); void load(true, query, event.target.checked); }} />Solo preferite</label>
          {tags.length ? <label className={styles.notionTagFilter}>Tag
            <select value={tag} onChange={event => setTag(event.target.value)}>
              <option value="">Tutti</option>
              {tags.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
          </label> : null}
          {query || favoritesOnly || tag ? <button type="button" className={styles.notionClear} disabled={loading}
            onClick={() => { setQuery(''); setFavoritesOnly(false); setTag(''); void load(true, '', false); }}>Azzera filtri</button> : null}
        </div>
      </form>
      {selected ? <p className={styles.notionSelected} role="status">
        <span>«{selected.title || selected.author || 'Citazione'}» inserita nella card. Scorri in basso per l’anteprima e l’export, oppure scegli un’altra frase.</span>
        <button type="button" onClick={toggleOpen}>Chiudi e vai alla card</button>
      </p> : null}
      {loading && items.length === 0 ? <p className={styles.notionStatus} role="status">Apro la raccolta Citazioni…</p> : null}
      {error ? <p className={styles.notionError} role="alert">{error}</p> : null}
      {!loading && !error && visibleItems.length === 0 ? <p className={styles.notionStatus}>Nessuna citazione trovata con questi filtri.</p> : null}
      {visibleItems.length ? <ul className={styles.notionResults} aria-label="Citazioni disponibili">
        {visibleItems.map(item => {
          const isSelected = item.id === selectedId;
          return <li key={item.id} className={styles.notionResultItem}>
            <button type="button" className={`${styles.notionResult}${isSelected ? ` ${styles.notionResultSelected}` : ''}`}
              aria-pressed={isSelected} onClick={() => choose(item)}>
              <span className={styles.notionResultTop}>
                <span className={styles.notionResultTitle}>{item.title || 'Citazione senza titolo'}</span>
                {item.favorite ? <span className={styles.notionFavorite} aria-label="Preferita">★</span> : null}
                {isSelected ? <span className={styles.notionChosen}>Nella card ✓</span> : null}
              </span>
              <span className={styles.notionResultQuote}>«{item.quote}»</span>
              <span className={styles.notionResultMeta}>
                {item.author ? <strong>{item.author}</strong> : null}
                {item.source ? <span>{item.source}</span> : null}
                {item.date ? <span>{formatDate(item.date)}</span> : null}
              </span>
              {item.tags.length ? <span className={styles.notionTags}>
                {item.tags.map(name => <span key={name} className={styles.notionTag}>{name}</span>)}
              </span> : null}
            </button>
          </li>;
        })}
      </ul> : null}
      {hasMore && nextCursor ? <button type="button" className={styles.notionLoadMore} disabled={loading}
        onClick={() => void load(false, query, favoritesOnly, nextCursor)}>{loading ? 'Carico…' : 'Carica altre citazioni'}</button> : null}
      {loading && items.length > 0 ? <p className={styles.notionStatus} role="status">Carico citazioni…</p> : null}
    </div> : null}
  </div>;
}
