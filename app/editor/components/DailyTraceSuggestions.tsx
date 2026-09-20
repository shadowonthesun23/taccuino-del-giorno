'use client';

import { RefreshCw, Search } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getRenderableDailyTrace } from '@/lib/manual-day';
import type { DailyTrace, DailyTraceCandidate } from '@/lib/types';
import styles from '../editorContentPanel.module.css';

type SuggestionsResponse = {
  candidates?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown, maxLength = 1_000) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function normalizeCandidate(value: unknown): DailyTraceCandidate | null {
  if (!isRecord(value)) return null;
  const title = text(value.title, 240);
  const imageUrl = text(value.imageUrl, 2_000);
  const provider = value.provider === 'gallica' || value.provider === 'europeana' ? value.provider : null;
  if (!title || !imageUrl || !provider) return null;
  return {
    enabled: true,
    title,
    type: text(value.type, 120),
    dateLabel: text(value.dateLabel, 120),
    source: text(value.source, 240),
    description: text(value.description, 1_000),
    imageUrl,
    linkUrl: text(value.linkUrl, 2_000),
    linkLabel: text(value.linkLabel, 120),
    credit: text(value.credit, 240),
    id: text(value.id, 400),
    provider,
    rights: text(value.rights, 320),
    relevanceReason: text(value.relevanceReason, 320),
    provenance: text(value.provenance, 2_000),
  };
}

export function DailyTraceSuggestions({
  date,
  trace,
  manual,
  onUse,
  onInsertManually,
}: {
  date: string;
  trace: DailyTrace | null | undefined;
  manual: boolean;
  onUse: (candidate: DailyTraceCandidate) => void;
  onInsertManually: () => void;
}) {
  const requestedDateRef = useRef('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [candidates, setCandidates] = useState<DailyTraceCandidate[]>([]);
  const [message, setMessage] = useState('');
  const hasApprovedTrace = Boolean(getRenderableDailyTrace(trace));

  const loadSuggestions = useCallback(async (force = false) => {
    const dataIso = date.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dataIso)) return;
    if (!force && requestedDateRef.current === dataIso) return;
    requestedDateRef.current = dataIso;
    setCandidates([]);
    setStatus('loading');
    setMessage('');
    try {
      const response = await fetch(`/api/editor/daily-trace-suggestions?data=${encodeURIComponent(dataIso)}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(await response.text() || 'Impossibile cercare suggerimenti.');
      const result = await response.json() as SuggestionsResponse;
      const nextCandidates = Array.isArray(result.candidates)
        ? result.candidates.map(normalizeCandidate).filter((candidate): candidate is DailyTraceCandidate => Boolean(candidate)).slice(0, 10)
        : [];
      setCandidates(nextCandidates);
      setStatus('ready');
      if (nextCandidates.length === 0) setMessage('Nessuna traccia convincente trovata.');
    } catch (error) {
      setStatus('error');
      setCandidates([]);
      setMessage(error instanceof Error ? error.message : 'Nessuna traccia convincente trovata.');
    }
  }, [date]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the selected date starts one bounded remote search
    if (!hasApprovedTrace) void loadSuggestions();
  }, [date, hasApprovedTrace, loadSuggestions]);

  if (hasApprovedTrace) return null;

  return (
    <div className={styles.suggestionPanel}>
      <div className={styles.suggestionHeader}>
        <div>
          <p className={styles.suggestionKicker}>Suggerimenti</p>
          <h4 className={styles.suggestionTitle}>Possibili tracce per questa giornata</h4>
        </div>
        <button type="button" className={styles.secondaryButton} onClick={() => void loadSuggestions(true)} disabled={status === 'loading'}>
          {status === 'loading' ? <Search aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}
          {status === 'loading' ? 'Cerco tracce…' : 'Aggiorna suggerimenti'}
        </button>
      </div>

      {!manual ? <p className={styles.hint}>Puoi scegliere una proposta ora; per modificarla e pubblicarla, proteggi prima la giornata come manuale.</p> : null}
      {status === 'loading' && candidates.length === 0 ? <p className={styles.hint}>Cerco tracce…</p> : null}
      {status !== 'loading' && message ? <p className={status === 'error' ? styles.error : styles.hint} role="status">{message}</p> : null}

      {candidates.length > 0 ? (
        <div className={styles.suggestionGrid}>
          {candidates.map((candidate) => (
            <article className={styles.suggestionCard} key={candidate.id}>
              <div className={styles.suggestionImageWrap}>
                {/* eslint-disable-next-line @next/next/no-img-element -- candidate previews are server-sanitized external archival media */}
                <img src={candidate.imageUrl} alt="" loading="lazy" onError={(event) => { event.currentTarget.closest('article')?.classList.add(styles.suggestionImageFailed); }} />
              </div>
              <div className={styles.suggestionCardBody}>
                <span className={styles.suggestionProvider}>{candidate.provider === 'gallica' ? 'Gallica · BnF' : 'Europeana'}</span>
                <h5>{candidate.title}</h5>
                <p className={styles.suggestionMeta}>{[candidate.type, candidate.dateLabel, candidate.source].filter(Boolean).join(' · ')}</p>
                {candidate.relevanceReason ? <p className={styles.suggestionReason}>{candidate.relevanceReason}</p> : null}
                {candidate.rights ? <small className={styles.suggestionRights}>{candidate.rights}</small> : null}
                <button type="button" className={styles.primaryButton} onClick={() => onUse(candidate)}>Usa questa traccia</button>
              </div>
            </article>
          ))}
        </div>
      ) : null}

      <button type="button" className={styles.secondaryButton} onClick={onInsertManually}>Inserisci manualmente</button>
    </div>
  );
}
