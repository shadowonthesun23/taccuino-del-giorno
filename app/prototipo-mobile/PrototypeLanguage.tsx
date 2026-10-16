'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import { useLanguagePreference } from '@/app/components/useLanguagePreference';
import { loadDailyTranslation } from '@/lib/daily-translation-client';
import type { LanguageCode } from '@/lib/types';
import type { InstagramDay } from '@/lib/social/instagram';
import MobileAtlasPrototype from './MobileAtlasPrototype';
import { prototypeText } from './prototype-copy';
import styles from './prototype.module.css';

type Locale = { language: LanguageCode; p: (text: string) => string; selectLanguage: (language: LanguageCode) => void; loading: boolean; source: InstagramDay['data'] };
const Context = createContext<Locale | null>(null);
export function usePrototypeLanguage() { const locale = useContext(Context); if (!locale) throw new Error('PrototypeLanguage is required'); return locale; }

export default function PrototypeLanguage({ day, atmosphere }: { day: InstagramDay; atmosphere: 'originale' | 'colore' | 'schizzi' }) {
  const [requested, requestLanguage] = useLanguagePreference();
  const [snapshot, setSnapshot] = useState({ language: 'IT' as LanguageCode, data: day.data });
  const loading = requested !== snapshot.language;
  const [error, setError] = useState(false);
  useEffect(() => {
    let current = true;
    loadDailyTranslation(day.data, requested).then(data => {
      if (current) setSnapshot({ language: requested, data });
    }).catch(() => {
      if (current) { setError(true); requestLanguage(snapshot.language); }
    });
    return () => { current = false; };
    // snapshot is the outgoing readable edition, not a new translation request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day.data, requested, requestLanguage]);
  const p = (text: string) => prototypeText(text, snapshot.language);
  return <Context.Provider value={{ language: snapshot.language, p, source: day.data, loading,
    selectLanguage: language => { setError(false); requestLanguage(language); } }}>
    <div lang={snapshot.language.toLowerCase()} aria-busy={loading}>
      <MobileAtlasPrototype day={{ ...day, data: snapshot.data }} atmosphere={atmosphere} />
      {loading || error ? <p className={styles.translationNotice} role={error ? 'alert' : 'status'}>{p(error ? 'Traduzione non disponibile.' : 'Traduzione in corso…')}</p> : null}
    </div>
  </Context.Provider>;
}
