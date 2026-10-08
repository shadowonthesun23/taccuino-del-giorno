'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { CalendarDays, Eye, FileText, Image, Palette, Settings, Share2 } from 'lucide-react';
import ThemeModeControl from '@/app/components/ThemeModeControl';
import type { GenerationMode } from '@/lib/generation-control';
import { garamond, janeAust } from '@/lib/fonts';
import { isValidIsoDate } from '@/lib/manual-day';
import styles from '../editorWorkspace.module.css';

export type EditorArea = 'day' | 'content' | 'media' | 'share' | 'seasons' | 'preview' | 'system';

const AREAS: Array<{ id: EditorArea; label: string; icon: typeof CalendarDays }> = [
  { id: 'day', label: 'Giornata', icon: CalendarDays },
  { id: 'content', label: 'Contenuti', icon: FileText },
  { id: 'media', label: 'Media', icon: Image },
  { id: 'share', label: 'Condivisioni', icon: Share2 },
  { id: 'seasons', label: 'Stagioni', icon: Palette },
  { id: 'preview', label: 'Anteprima', icon: Eye },
  { id: 'system', label: 'Sistema', icon: Settings },
];

function dayLabel(exists: boolean, mode: GenerationMode) {
  if (!exists) return 'NON CREATA';
  return mode === 'manual' ? 'MANUALE' : 'AUTOMATICA';
}

export function EditorShell({
  activeArea,
  onAreaChange,
  date,
  dayExists,
  generationMode,
  automationEnabled,
  onLogout,
  children,
}: {
  activeArea: EditorArea;
  onAreaChange: (area: EditorArea) => void;
  date: string;
  dayExists: boolean;
  generationMode: GenerationMode;
  automationEnabled: boolean | null;
  onLogout: () => void;
  children: ReactNode;
}) {
  const homeHref = isValidIsoDate(date) ? `/?data=${date}` : '/';
  return (
    <main className={`${styles.root} ${garamond.variable}`}>
      <header className={styles.header}>
        <div className={styles.titleGroup}>
          <h1><span className={`${styles.brandTitle} ${janeAust.className}`}>Day Atlas</span><span> · Editor</span></h1>
          <span className={styles.date}>{date || 'Data non selezionata'}</span>
          <span className={`${styles.badge} ${generationMode === 'manual' && dayExists ? styles.manualBadge : ''}`}>
            {dayLabel(dayExists, generationMode)}
          </span>
        </div>
        <div className={styles.headerActions}>
          <Link className={styles.logout} href={homeHref} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, textDecoration: 'none' }}>Home</Link>
          <Link className={styles.logout} href="/social" target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, textDecoration: 'none' }}>Social</Link>
          <Link className={styles.logout} href="/studio" target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, textDecoration: 'none' }}>Studio</Link>
          <span className={styles.automationState}>
            Automazione <span aria-hidden="true">{automationEnabled === false ? '○' : '●'}</span>{' '}
            {automationEnabled === null ? '—' : automationEnabled ? 'ON' : 'OFF'}
          </span>
          <ThemeModeControl />
          <button type="button" className={styles.logout} onClick={onLogout}>Esci</button>
        </div>
      </header>

      <div className={styles.workspace}>
        <nav className={styles.nav} aria-label="Aree dell’Editor">
          {AREAS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={activeArea === id ? styles.activeNavItem : styles.navItem}
              aria-current={activeArea === id ? 'page' : undefined}
              onClick={() => onAreaChange(id)}
            >
              <Icon aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <section className={`${styles.mainPanel} ${activeArea === 'seasons' ? styles.mainPanelSeasons : ''}`}>{children}</section>
      </div>
    </main>
  );
}

export function EditorPanelHeader({ title, description, aside }: { title: string; description?: string; aside?: ReactNode }) {
  return (
    <div className={styles.panelHeader}>
      <div>
        <h2>{title}</h2>
        {description ? <p>{description}</p> : null}
      </div>
      {aside ? <div className={styles.panelAside}>{aside}</div> : null}
    </div>
  );
}
