'use client';

import dynamic from 'next/dynamic';
import { useCallback, useId, useRef, useState } from 'react';
import { Share2 } from 'lucide-react';
import type { DatiTaccuino, LanguageCode } from '@/lib/types';
import { t } from '@/lib/translation';
import { createHomeSharePayload, getHomeShareUrl, getSharePreferences, rememberSharePreferences, type HomeShareType, type SharePreferences } from '@/lib/share/home';
import type { SharePayload } from '@/lib/share/types';
import type { SaintShareMedia } from '@/lib/share/saint';
import type { PoemShareMedia } from '@/lib/share/poem';
import styles from './ShareDialog.module.css';

const ShareDialog = dynamic(() => import('./ShareDialog'), { ssr: false });

export function ShareButton({ type, data, date, isDark, lingua, saintMedia, poemMedia }: {
  type: HomeShareType; data: DatiTaccuino; date: string; isDark: boolean; lingua: LanguageCode;
  saintMedia?: SaintShareMedia;
  poemMedia?: PoemShareMedia;
}) {
  const [session, setSession] = useState<{ payload: SharePayload; preferences: SharePreferences } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  const close = useCallback(() => setSession(null), []);
  function open() {
    const theme = isDark ? 'dark' : 'light';
    const url = getHomeShareUrl(date, type);
    const preferences = getSharePreferences(theme);
    rememberSharePreferences(preferences);
    setSession({ payload: createHomeSharePayload(type, data, { date, url, saintMedia, poemMedia }), preferences });
  }
  return <>
    <button ref={triggerRef} type="button" data-export-ignore data-share-trigger={type}
      className={`card-save-button notebook-action notebook-action-compact notebook-action-icon ${isDark ? 'is-dark' : ''} ${styles.trigger}`}
      aria-label={t('share', lingua)} data-label={t('share', lingua)}
      aria-haspopup="dialog" aria-controls={session ? id : undefined} aria-expanded={!!session} onClick={open}>
      <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
    </button>
    {session && <ShareDialog id={id} payload={session.payload} initialPreferences={session.preferences}
      homeTheme={isDark ? 'dark' : 'light'} lingua={lingua} triggerRef={triggerRef} onClose={close} />}
  </>;
}
