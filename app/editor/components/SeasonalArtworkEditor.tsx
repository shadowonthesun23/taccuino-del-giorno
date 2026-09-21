'use client';

import { useEffect, useMemo, useState } from 'react';
import { CalendarRange, Check, CircleOff, ExternalLink, Eye, Image as ImageIcon, Link2, Save } from 'lucide-react';
import { PostcardFront } from '@/app/components/DailyPostcard';
import { formatBookmarkDate, getDayOfYearInfo } from '@/lib/date-utils';
import {
  EMPTY_SEASONAL_ARTWORK_CONFIG,
  getSeasonalArtworkById,
  getSeasonalArtworkCollection,
  sanitizeSeasonalArtworkConfig,
  type SeasonId,
  type SeasonalArtwork,
  type SeasonalArtworkConfig,
  type SeasonalArtworkMetadataOverride,
  type SeasonalArtworkPeriodOverride,
} from '@/lib/seasonal-artwork';
import { EditorPanelHeader } from './EditorShell';
import styles from './SeasonalArtworkEditor.module.css';

const SEASONS: Array<{ id: SeasonId; label: string; note: string }> = [
  { id: 'spring', label: 'Primavera', note: '21 marzo — 20 giugno' },
  { id: 'summer', label: 'Estate', note: '21 giugno — 22 settembre' },
  { id: 'autumn', label: 'Autunno', note: '23 settembre — 20 dicembre' },
  { id: 'winter', label: 'Inverno', note: '21 dicembre — 20 marzo' },
];

const MONTH_NAMES = [
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre',
];

function todayInRome() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function monthDayLabel(value: string | null) {
  if (!value) return 'Non configurato';
  const [month, day] = value.split('-').map(Number);
  return Number.isInteger(month) && Number.isInteger(day)
    ? `${day} ${MONTH_NAMES[month - 1]}`
    : 'Non configurato';
}

function rangeLabel(start: string | null, end: string | null) {
  if (!start && !end) return 'Intervallo non configurato';
  if (!start) return `Fino al ${monthDayLabel(end)}`;
  if (!end) return `Dal ${monthDayLabel(start)}`;
  return `${monthDayLabel(start)} → ${monthDayLabel(end)}`;
}

function dateInputValue(value: string | null) {
  return value ? `2028-${value}` : '';
}

function monthDayFromDateInput(value: string) {
  return value ? value.slice(5) : null;
}

function imageSourceLabel(artwork: SeasonalArtwork) {
  return artwork.imageSourceUrl || (artwork.linkKind === 'source' ? artwork.sourceUrl : '');
}

function updateArtworkConfig(
  current: SeasonalArtworkConfig,
  id: string,
  patch: Partial<SeasonalArtworkMetadataOverride>,
): SeasonalArtworkConfig {
  return {
    ...current,
    artworks: {
      ...current.artworks,
      [id]: { ...current.artworks[id], ...patch },
    },
  };
}

function updatePeriodConfig(
  current: SeasonalArtworkConfig,
  season: SeasonId,
  id: string,
  field: 'start' | 'end',
  value: string | null,
): SeasonalArtworkConfig {
  const periods = current.periods[season] ?? [];
  const existing = periods.find((period) => period.id === id);
  const nextPeriod: SeasonalArtworkPeriodOverride = { ...(existing ?? { id }), [field]: value };
  const nextPeriods = existing
    ? periods.map((period) => period.id === id ? nextPeriod : period)
    : [...periods, nextPeriod];

  return {
    ...current,
    periods: { ...current.periods, [season]: nextPeriods },
  };
}

function ArtworkLink({ href, label }: { href: string; label: string }) {
  if (!href) return <span className={styles.missingLink}>{label}: non configurato</span>;
  return (
    <a className={styles.artworkLink} href={href} target="_blank" rel="noopener noreferrer">
      <Link2 aria-hidden="true" />
      <span>{label}</span>
      <ExternalLink aria-hidden="true" />
    </a>
  );
}

function ArtworkCard({
  artwork,
  selected,
  outsideRotation = false,
  onSelect,
  onToggle,
  onChange,
}: {
  artwork: SeasonalArtwork;
  selected: boolean;
  outsideRotation?: boolean;
  onSelect: () => void;
  onToggle: () => void;
  onChange: (patch: Partial<SeasonalArtworkMetadataOverride>) => void;
}) {
  const imageSource = imageSourceLabel(artwork);
  const isExcluded = artwork.active === false;

  return (
    <article className={`${styles.artworkCard} ${isExcluded ? styles.excludedCard : ''} ${outsideRotation ? styles.outsideRotationCard : ''} ${selected ? styles.selectedCard : ''}`}>
      <button
        type="button"
        className={styles.artworkImageButton}
        onClick={onSelect}
        aria-label={`Seleziona ${artwork.title} per l’anteprima`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- catalogo locale WebP */}
        <img src={artwork.imageUrl} alt="" className={styles.artworkImage} loading="lazy" />
        <span className={`${styles.statusPill} ${isExcluded || outsideRotation ? styles.statusExcluded : ''}`}>
          {isExcluded || outsideRotation ? <CircleOff aria-hidden="true" /> : <Check aria-hidden="true" />}
          {isExcluded ? 'Escluso dalla rotazione' : outsideRotation ? 'Fuori rotazione' : 'Attivo'}
        </span>
        <span className={styles.imageHint}><Eye aria-hidden="true" /> Anteprima</span>
      </button>

      <div className={styles.artworkBody}>
        <div className={styles.artworkHeading}>
          <div>
            <h4>{artwork.title}</h4>
            <p>{artwork.artist}</p>
          </div>
          <span className={styles.artworkYear}>{artwork.year || '—'}</span>
        </div>

        <label className={styles.rotationToggle}>
          <input
            type="checkbox"
            checked={artwork.active !== false}
            onChange={onToggle}
          />
          <span className={styles.toggleTrack} aria-hidden="true"><span /></span>
          <span>{isExcluded ? 'Riattiva opera' : outsideRotation ? 'Catalogata · fuori periodo' : 'In rotazione'}</span>
        </label>

        <dl className={styles.metadataList}>
          <div>
            <dt>Museo / collocazione</dt>
            <dd>{artwork.collection || 'Non indicato'}</dd>
          </div>
          <div>
            <dt>museumUrl</dt>
            <dd><ArtworkLink href={artwork.museumUrl ?? ''} label="Apri" /></dd>
          </div>
          <div>
            <dt>imageSourceUrl</dt>
            <dd><ArtworkLink href={imageSource} label="Apri" /></dd>
          </div>
          <div>
            <dt>File WebP</dt>
            <dd><code>{artwork.imageUrl}</code></dd>
          </div>
        </dl>

        <details className={styles.editDetails}>
          <summary>Modifica metadati</summary>
          <div className={styles.editGrid}>
            <label><span>Titolo</span><input value={artwork.title} onChange={(event) => onChange({ title: event.target.value })} /></label>
            <label><span>Autore</span><input value={artwork.artist} onChange={(event) => onChange({ artist: event.target.value })} /></label>
            <label><span>Anno</span><input value={artwork.year} onChange={(event) => onChange({ year: event.target.value })} /></label>
            <label><span>Museo / collocazione</span><input value={artwork.collection} onChange={(event) => onChange({ collection: event.target.value })} /></label>
            <label><span>Tecnica</span><input value={artwork.medium} onChange={(event) => onChange({ medium: event.target.value })} /></label>
            <label><span>museumUrl</span><input type="url" value={artwork.museumUrl ?? ''} onChange={(event) => onChange({ museumUrl: event.target.value || null })} placeholder="https://…" /></label>
            <label className={styles.fullField}><span>imageSourceUrl</span><input type="url" value={imageSource} onChange={(event) => onChange({ imageSourceUrl: event.target.value || null })} placeholder="https://…" /></label>
          </div>
        </details>
      </div>
    </article>
  );
}

export default function SeasonalArtworkEditor() {
  const [season, setSeason] = useState<SeasonId>('autumn');
  const [config, setConfig] = useState<SeasonalArtworkConfig>(EMPTY_SEASONAL_ARTWORK_CONFIG);
  const [savedSignature, setSavedSignature] = useState(JSON.stringify(EMPTY_SEASONAL_ARTWORK_CONFIG));
  const [storageReady, setStorageReady] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<'success' | 'error' | 'info'>('info');
  const [selectedArtworkId, setSelectedArtworkId] = useState('');
  const [previewMode, setPreviewMode] = useState<'home' | 'postcard'>('home');
  const [previewDate, setPreviewDate] = useState(todayInRome);

  const collection = useMemo(() => getSeasonalArtworkCollection(season, config), [config, season]);
  const unassignedArtworks = useMemo(() => {
    const assignedIds = new Set(collection.periods.flatMap((period) => period.artworkIds));
    return collection.artworks.filter((artwork) => !assignedIds.has(artwork.id));
  }, [collection]);
  const selectedArtwork = useMemo(
    () => getSeasonalArtworkById(selectedArtworkId, config) ?? collection.artworks[0],
    [collection.artworks, config, selectedArtworkId],
  );
  const isDirty = JSON.stringify(config) !== savedSignature;

  useEffect(() => {
    let cancelled = false;

    async function loadConfig() {
      setLoading(true);
      try {
        const response = await fetch('/api/editor/seasonal-artwork', { cache: 'no-store' });
        const payload = await response.json().catch(() => null) as { config?: unknown; storage_ready?: boolean } | null;
        if (!response.ok) throw new Error('Impossibile leggere la configurazione stagionale.');
        const nextConfig = sanitizeSeasonalArtworkConfig(payload?.config);
        if (cancelled) return;
        setConfig(nextConfig);
        setSavedSignature(JSON.stringify(nextConfig));
        setStorageReady(payload?.storage_ready !== false);
        setMessage(payload?.storage_ready === false ? 'Vista in sola lettura: applica la migrazione locale prima di pubblicare modifiche.' : null);
        setMessageTone('info');
      } catch (error) {
        if (cancelled) return;
        setStorageReady(false);
        setMessage(error instanceof Error ? error.message : 'Impossibile leggere la configurazione stagionale.');
        setMessageTone('error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadConfig();
    return () => { cancelled = true; };
  }, []);

  const saveConfig = async () => {
    if (!isDirty || saving || storageReady === false) return;
    setSaving(true);
    setMessage(null);
    try {
      const response = await fetch('/api/editor/seasonal-artwork', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: sanitizeSeasonalArtworkConfig(config) }),
      });
      const payload = await response.json().catch(() => null) as { config?: unknown; message?: string } | null;
      if (!response.ok) throw new Error(payload?.message || 'Impossibile salvare la configurazione stagionale.');
      const nextConfig = sanitizeSeasonalArtworkConfig(payload?.config);
      setConfig(nextConfig);
      setSavedSignature(JSON.stringify(nextConfig));
      setStorageReady(true);
      setMessage('Configurazione stagionale pubblicata.');
      setMessageTone('success');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Impossibile salvare la configurazione stagionale.');
      setMessageTone('error');
    } finally {
      setSaving(false);
    }
  };

  const previewQuery = selectedArtwork
    ? `/?data=${encodeURIComponent(previewDate)}&editorSeasonalPreview=1&season=${season}&seasonalArtwork=${encodeURIComponent(selectedArtwork.id)}`
    : '/';
  const { day, total } = getDayOfYearInfo(previewDate);

  return (
    <div className={styles.root}>
      <EditorPanelHeader
        title="Stagioni"
        description="Una vista curatoriale del catalogo già presente nel progetto: immagini locali, metadati e rotazione giornaliera restano un unico sistema."
        aside={(
          <button type="button" className={styles.saveButton} disabled={!isDirty || saving || loading || storageReady === false} onClick={() => void saveConfig()}>
            <Save aria-hidden="true" />
            {saving ? 'Pubblicazione…' : 'Pubblica modifiche'}
          </button>
        )}
      />

      <div className={styles.introBar}>
        <div>
          <span className={styles.eyebrow}>COLLEZIONI ESISTENTI</span>
          <strong>{collection.artworks.length} opere · {collection.artworks.filter((artwork) => artwork.active !== false).length} attive</strong>
        </div>
        <div className={styles.storageState} data-state={storageReady === false ? 'readonly' : storageReady ? 'ready' : 'loading'}>
          <span aria-hidden="true" />
          {storageReady === false ? 'Sola lettura · migrazione da applicare' : storageReady ? 'Persistenza pronta' : 'Verifica persistenza…'}
        </div>
      </div>

      {message ? <p className={`${styles.message} ${messageTone === 'error' ? styles.errorMessage : ''} ${messageTone === 'success' ? styles.successMessage : ''}`} role="status">{message}</p> : null}

      <nav className={styles.seasonTabs} aria-label="Seleziona stagione">
        {SEASONS.map((item) => (
          <button key={item.id} type="button" className={season === item.id ? styles.seasonTabActive : styles.seasonTab} onClick={() => setSeason(item.id)}>
            <span>{item.label}</span>
            <small>{item.note}</small>
          </button>
        ))}
      </nav>

      <div className={styles.collectionLayout}>
        <div className={styles.catalogColumn}>
          {collection.periods.map((period) => (
            <section key={period.id} className={styles.periodSection}>
              <header className={styles.periodHeader}>
                <div>
                  <span className={styles.periodKicker}>{season === 'autumn' ? 'SOTTOPERIODO' : 'PERIODO'}</span>
                  <h3>{period.label}</h3>
                  <p><CalendarRange aria-hidden="true" /> {rangeLabel(period.start, period.end)}</p>
                </div>
                <span className={styles.periodCount}>{period.activeCount}/{period.artworks.length} attive</span>
              </header>

              {season === 'autumn' || period.id === season ? (
                <details className={styles.periodEditor}>
                  <summary>Modifica intervallo</summary>
                  <div className={styles.periodFields}>
                    <label><span>Dal</span><input type="date" value={dateInputValue(period.start)} onChange={(event) => setConfig((current) => updatePeriodConfig(current, season, period.id, 'start', monthDayFromDateInput(event.target.value)))} /></label>
                    <label><span>Al</span><input type="date" value={dateInputValue(period.end)} onChange={(event) => setConfig((current) => updatePeriodConfig(current, season, period.id, 'end', monthDayFromDateInput(event.target.value)))} /></label>
                  </div>
                  {period.id === 'late-autumn' ? <small>Questo sottoperiodo resta non configurato finché non vengono definite date e opere.</small> : null}
                </details>
              ) : null}

              {period.artworks.length ? (
                <div className={styles.artworkGrid}>
                  {period.artworks.map((artwork) => (
                    <ArtworkCard
                      key={artwork.id}
                      artwork={artwork}
                      selected={selectedArtwork?.id === artwork.id}
                      onSelect={() => setSelectedArtworkId(artwork.id)}
                      onToggle={() => setConfig((current) => updateArtworkConfig(current, artwork.id, { active: artwork.active === false }))}
                      onChange={(patch) => setConfig((current) => updateArtworkConfig(current, artwork.id, patch))}
                    />
                  ))}
                </div>
              ) : (
                <div className={styles.emptyPeriod}>
                  <ImageIcon aria-hidden="true" />
                  <strong>Nessuna opera configurata</strong>
                  <span>Il catalogo resta invariato: l’upload dei nuovi quadri è previsto per la Fase 2.</span>
                </div>
              )}
            </section>
          ))}

          {unassignedArtworks.length ? (
            <section className={`${styles.periodSection} ${styles.unassignedSection}`}>
              <header className={styles.periodHeader}>
                <div>
                  <span className={styles.periodKicker}>CATALOGO ESISTENTE</span>
                  <h3>Catalogo non assegnato</h3>
                  <p><CircleOff aria-hidden="true" /> Presente nel catalogo, senza una finestra della rotazione attuale.</p>
                </div>
                <span className={styles.periodCount}>{unassignedArtworks.length} fuori rotazione</span>
              </header>
              <div className={styles.artworkGrid}>
                {unassignedArtworks.map((artwork) => (
                  <ArtworkCard
                    key={artwork.id}
                    artwork={artwork}
                    outsideRotation
                    selected={selectedArtwork?.id === artwork.id}
                    onSelect={() => setSelectedArtworkId(artwork.id)}
                    onToggle={() => setConfig((current) => updateArtworkConfig(current, artwork.id, { active: artwork.active === false }))}
                    onChange={(patch) => setConfig((current) => updateArtworkConfig(current, artwork.id, patch))}
                  />
                ))}
              </div>
            </section>
          ) : null}
        </div>

        <aside className={styles.previewPanel} aria-label="Anteprima dell’opera selezionata">
          <div className={styles.previewPanelHeader}>
            <div>
              <span className={styles.eyebrow}>ANTEPRIMA REALE</span>
              <h3>{selectedArtwork?.title || 'Seleziona un’opera'}</h3>
              <p>{selectedArtwork ? `${selectedArtwork.artist} · ${selectedArtwork.year}` : 'Nessun quadro disponibile in questo periodo.'}</p>
            </div>
            {selectedArtwork ? <span className={styles.previewId}>{selectedArtwork.id}</span> : null}
          </div>

          <div className={styles.previewControls}>
            <div className={styles.previewTabs} role="tablist" aria-label="Superficie di anteprima">
              <button type="button" role="tab" aria-selected={previewMode === 'home'} className={previewMode === 'home' ? styles.previewTabActive : styles.previewTab} onClick={() => setPreviewMode('home')}>Tavola / home</button>
              <button type="button" role="tab" aria-selected={previewMode === 'postcard'} className={previewMode === 'postcard' ? styles.previewTabActive : styles.previewTab} onClick={() => setPreviewMode('postcard')}>Cartolina</button>
            </div>
            <label className={styles.previewDate}><span>Data di prova</span><input type="date" value={previewDate} onChange={(event) => setPreviewDate(event.target.value)} /></label>
          </div>

          {previewMode === 'home' ? (
            <div className={styles.homePreviewFrameWrap}>
              <iframe className={styles.homePreviewFrame} title="Anteprima reale della Tavola" src={previewQuery} />
              <a className={styles.openPreviewLink} href={previewQuery} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" /> Apri la Tavola in una scheda</a>
            </div>
          ) : selectedArtwork ? (
            <div className={`${styles.postcardPreviewStage} daily-postcard-stage`}>
              <div className="daily-postcard-card">
                <PostcardFront
                  artwork={selectedArtwork}
                  dateLabel={formatBookmarkDate(previewDate, 'IT')}
                  seasonLabel={SEASONS.find((item) => item.id === season)?.label ?? 'Stagione'}
                  day={day}
                  total={total}
                  dayToKeep="Il giorno da custodire"
                />
              </div>
            </div>
          ) : <div className={styles.emptyPreview}>Nessuna opera da mostrare.</div>}
        </aside>
      </div>
    </div>
  );
}
