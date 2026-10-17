'use client';

import { useSyncExternalStore } from 'react';
import { SKY_REGION_STORAGE_KEY } from '@/lib/constants';
import type { SkyRegion } from '@/lib/visible-planets';

const changeEvent = 'taccuino:sky-region-change';

function readRegion(): SkyRegion {
  const saved = window.localStorage.getItem(SKY_REGION_STORAGE_KEY);
  return saved === 'north' || saved === 'south' ? saved : 'center';
}

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === SKY_REGION_STORAGE_KEY) onChange();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(changeEvent, onChange);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(changeEvent, onChange);
  };
}

function selectRegion(region: SkyRegion) {
  window.localStorage.setItem(SKY_REGION_STORAGE_KEY, region);
  window.dispatchEvent(new Event(changeEvent));
}

/** The existing ticket preference, shared live within this tab and across tabs. */
export function useSkyRegion(): readonly [SkyRegion, (region: SkyRegion) => void] {
  const region = useSyncExternalStore(subscribe, readRegion, () => 'center' as const);
  return [region, selectRegion];
}
