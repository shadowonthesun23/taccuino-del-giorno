'use client';
import { useCallback, useEffect, useState } from 'react';
import type { LanguageCode } from '@/lib/types';

export const LANGUAGE_STORAGE_KEY = 'day-atlas-language';
const changeEvent = 'day-atlas:language-change';
const languages = new Set(['IT', 'EN', 'FR', 'DE', 'ES', 'PT']);
export function readLanguagePreference(): LanguageCode | null {
  try { const value = window.localStorage.getItem(LANGUAGE_STORAGE_KEY); return value && languages.has(value) ? value as LanguageCode : null; }
  catch { return null; }
}
export function useLanguagePreference(initial: LanguageCode = 'IT') {
  const [language, setLanguage] = useState(initial);
  useEffect(() => {
    const update = () => { const stored = readLanguagePreference(); if (stored) setLanguage(stored); };
    if (!/^\/(?:en|fr|de|es|pt)(?:\/|$)/u.test(window.location.pathname)) update();
    const storage = (event: StorageEvent) => { if (event.key === LANGUAGE_STORAGE_KEY) update(); };
    window.addEventListener(changeEvent, update); window.addEventListener('storage', storage);
    return () => { window.removeEventListener(changeEvent, update); window.removeEventListener('storage', storage); };
  }, []);
  const select = useCallback((next: LanguageCode) => {
    setLanguage(next);
    try { window.localStorage.setItem(LANGUAGE_STORAGE_KEY, next); } catch { /* Keep the session preference. */ }
    window.dispatchEvent(new Event(changeEvent));
  }, []);
  return [language, select] as const;
}
