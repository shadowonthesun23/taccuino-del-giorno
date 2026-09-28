'use client';

import { RefreshCw, Search } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeDailyTraceCandidate } from '@/lib/daily-trace-candidate';
import { getRenderableDailyTrace } from '@/lib/manual-day';
import type { DailyTrace, DailyTraceCandidate, DailyTraceRelevanceLevel } from '@/lib/types';
import styles from '../editorContentPanel.module.css';

type ProviderStatus = 'ok' | 'partial' | 'failed' | 'not-configured' | 'not-searched';

type SuggestionsResponse = {
  candidates?: unknown;
  providers?: Partial<Record<'gallica' | 'europeana' | 'commons', ProviderStatus>>;
};

const RELEVANCE_LABELS: Record<DailyTraceRelevanceLevel, string> = {
  'exact-date': 'DATA ESATTA',
  event: 'COLLEGATO ALL’EVENTO',
  year: 'STESSO ANNO DELL’EVENTO',
  person: 'FIGURA COLLEGATA',
  theme: 'TEMA COLLEGATO',
};

function providerDiagnostic(provider: string, status: ProviderStatus | undefined, count: number): string {
  const label = provider === 'gallica' ? 'Gallica' : provider === 'europeana' ? 'Europeana' : 'Wikimedia Commons';
  if (status === 'ok') return `${label}: disponibile`;
  if (status === 'partial') return `${label}: risultati parziali`;
  if (status === 'failed') return `${label}: temporaneamente non disponibile`;
  if (status === 'not-configured') return `${label}: non configurata`;
  if (status === 'not-searched') return `${label}: ricerca non completata`;
  if (count === 0) return `${label}: nessun risultato`;
  return `${label}: ${count} ${count === 1 ? 'proposta' : 'proposte'}`;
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
  const [providers, setProviders] = useState<SuggestionsResponse['providers']>({});
  const [alternativesDate, setAlternativesDate] = useState('');
  const hasApprovedTrace = Boolean(getRenderableDailyTrace(trace));

  const loadSuggestions = useCallback(async (force = false, includeApproved = hasApprovedTrace) => {
    const dataIso = date.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dataIso)) return;
    if (!force && requestedDateRef.current === dataIso) return;
    requestedDateRef.current = dataIso;
    setCandidates([]);
    setStatus('loading');
    setMessage('');
    setProviders({});
    try {
      const query = new URLSearchParams({ data: dataIso });
      if (includeApproved) query.set('includeApproved', '1');
      const response = await fetch(`/api/editor/daily-trace-suggestions?${query.toString()}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('Impossibile cercare suggerimenti.');
      const result = await response.json() as SuggestionsResponse;
      const normalized = Array.isArray(result.candidates) ? result.candidates.map(normalizeDailyTraceCandidate) : [];
      const rejectedReasons = [...new Set(normalized.filter((item) => !item.candidate).map((item) => item.rejectionReason))];
      if (process.env.NODE_ENV !== 'production' && rejectedReasons.length) {
        console.debug('Daily Trace preview candidates skipped:', rejectedReasons.join(', '));
      }
      const nextCandidates = normalized.flatMap((item) => item.candidate ? [item.candidate] : []).slice(0, 10);
      const nextProviders = result.providers ?? {};
      setCandidates(nextCandidates);
      setProviders(nextProviders);
      setStatus('ready');
      if (nextCandidates.length === 0) setMessage('Nessuna traccia convincente trovata.');
    } catch {
      setStatus('error');
      setCandidates([]);
      setMessage('Suggerimenti non disponibili al momento.');
    }
  }, [date, hasApprovedTrace]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the selected date starts one bounded remote search
    if (!hasApprovedTrace) void loadSuggestions();
  }, [date, hasApprovedTrace, loadSuggestions]);

  let refreshLabel = hasApprovedTrace ? 'Aggiorna alternative' : 'Aggiorna suggerimenti';
  if (status === 'loading') refreshLabel = hasApprovedTrace ? 'Cerco alternative…' : 'Cerco tracce…';

  if (hasApprovedTrace && alternativesDate !== date) {
    return (
      <div className={styles.suggestionPanel}>
        <div className={styles.approvedTraceNotice}>
          <p>Hai già una Traccia per questa giornata.</p>
          <button type="button" className={styles.secondaryButton} onClick={() => {
            setAlternativesDate(date);
            void loadSuggestions(true, true);
          }} disabled={status === 'loading'}>
            {status === 'loading' ? <Search aria-hidden="true" /> : null}
            {status === 'loading' ? 'Cerco alternative…' : 'Cerca alternative'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.suggestionPanel}>
      <div className={styles.suggestionHeader}>
        <div>
          <p className={styles.suggestionKicker}>Suggerimenti</p>
          <h4 className={styles.suggestionTitle}>Possibili tracce per questa giornata</h4>
        </div>
        <button type="button" className={styles.secondaryButton} onClick={() => void loadSuggestions(true)} disabled={status === 'loading'}>
          {status === 'loading' ? <Search aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}
          {refreshLabel}
        </button>
      </div>

      {!manual ? <p className={styles.hint}>Puoi scegliere una proposta ora; per modificarla e pubblicarla, proteggi prima la giornata come manuale.</p> : null}
      <p className={styles.suggestionRelevanceNote}>Solo “DATA ESATTA” indica una corrispondenza con giorno, mese e anno dell’avvenimento; gli altri badge segnalano legami progressivamente meno diretti.</p>
      {status === 'loading' && candidates.length === 0 ? <p className={styles.hint}>Cerco tracce…</p> : null}
      {status !== 'loading' && message ? <p className={status === 'error' ? styles.error : styles.hint} role="status">{message}</p> : null}
      {status !== 'loading' && providers && Object.keys(providers).length > 0 ? (
        <p className={styles.hint} role="status">
          {Object.entries({ gallica: 'Gallica', europeana: 'Europeana', commons: 'Wikimedia Commons' }).map(([provider]) => {
            const count = candidates.filter((candidate) => candidate.provider === provider).length;
            return providerDiagnostic(provider, providers[provider as keyof NonNullable<SuggestionsResponse['providers']>], count);
          }).join(' · ')}
        </p>
      ) : null}

      {candidates.length > 0 ? (
        <div className={styles.suggestionGrid}>
          {candidates.map((candidate) => (
            <article className={styles.suggestionCard} key={candidate.id}>
              <div className={styles.suggestionImageWrap}>
                {/* eslint-disable-next-line @next/next/no-img-element -- candidate previews are server-sanitized external archival media */}
                <img src={candidate.imageUrl} alt="" loading="lazy" onError={(event) => {
                  event.currentTarget.closest('article')?.classList.add(styles.suggestionImageFailed);
                  if (process.env.NODE_ENV !== 'production') console.debug('Daily Trace preview image failed to render.');
                }} />
              </div>
              <div className={styles.suggestionCardBody}>
                <span className={styles.suggestionProvider}>{candidate.provider === 'gallica' ? 'Gallica · BnF' : candidate.provider === 'commons' ? 'Wikimedia Commons' : 'Europeana'}</span>
                {candidate.relevanceLevel ? (
                  <span className={`${styles.suggestionRelevanceBadge} ${candidate.relevanceLevel === 'exact-date' ? styles.suggestionRelevanceExact : ''}`}>
                    {RELEVANCE_LABELS[candidate.relevanceLevel]}
                  </span>
                ) : null}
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
