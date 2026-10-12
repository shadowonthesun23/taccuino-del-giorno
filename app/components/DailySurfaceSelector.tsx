'use client';

import type { LanguageCode } from '@/lib/types';
import { garamond } from '@/lib/fonts';

type SurfaceMode = 'postcard' | 'ticket';

const COPY: Record<LanguageCode, { label: string; postcard: string; ticket: string }> = {
  IT: { label: 'Vista del giorno', postcard: 'Cartolina', ticket: 'Biglietto' },
  EN: { label: 'Day view', postcard: 'Postcard', ticket: 'Ticket' },
  FR: { label: 'Vue du jour', postcard: 'Carte', ticket: 'Billet' },
  DE: { label: 'Tagesansicht', postcard: 'Postkarte', ticket: 'Ticket' },
  ES: { label: 'Vista del día', postcard: 'Postal', ticket: 'Billete' },
  PT: { label: 'Vista do dia', postcard: 'Postal', ticket: 'Bilhete' },
};

export default function DailySurfaceSelector({ mode, language, onChange }: {
  mode: SurfaceMode;
  language: LanguageCode;
  onChange: (mode: SurfaceMode) => void;
}) {
  const copy = COPY[language];
  return (
    <div className={`daily-surface-switch ${mode === 'ticket' ? 'is-ticket' : 'is-postcard'} ${garamond.className}`}
      role="group" aria-label={copy.label}>
      <span className="daily-surface-switch-thumb" aria-hidden="true" />
      <button type="button" className={`daily-surface-switch-option ${mode === 'postcard' ? 'is-selected' : ''}`}
        aria-pressed={mode === 'postcard'} onClick={() => onChange('postcard')}>{copy.postcard}</button>
      <button type="button" className={`daily-surface-switch-option ${mode === 'ticket' ? 'is-selected' : ''}`}
        aria-pressed={mode === 'ticket'} onClick={() => onChange('ticket')}>{copy.ticket}</button>
    </div>
  );
}
