'use client';

import { useMemo, useSyncExternalStore } from 'react';
import { getSavedCards, persistSavedCards, toggleSavedCardItems } from '@/lib/archive-utils';
import type { SavedCardItem } from '@/lib/types';

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener('day-atlas:saved-cards-change', onChange);
  window.addEventListener('focus', onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener('day-atlas:saved-cards-change', onChange);
    window.removeEventListener('focus', onChange);
  };
}
const snapshot = () => JSON.stringify(getSavedCards());
const serverSnapshot = () => '[]';
export function useSavedCards() {
  const json = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const items = useMemo<SavedCardItem[]>(() => JSON.parse(json), [json]);
  return { items, toggle: toggleSavedCard, remove: removeSavedCard };
}
function toggleSavedCard(item: Omit<SavedCardItem, 'id' | 'savedAt'>) {
  persistSavedCards(toggleSavedCardItems(getSavedCards(), item));
}
function removeSavedCard(id: string) {
  persistSavedCards(getSavedCards().filter((item) => item.id !== id));
}
