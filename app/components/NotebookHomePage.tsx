import NotebookHome from './NotebookHome';
import MaintenanceScreen from './MaintenanceScreen';
import { getMaintenanceEnabled } from '@/lib/maintenance-server';
import { getPublishedHomeScene } from '@/lib/scene-published-server';
import { getSeasonalArtworkConfig } from '@/lib/seasonal-artwork-server';
import type { PublicDayLocation } from '@/lib/public-urls';
import { headers } from 'next/headers';
import { getRomeDateIso } from '@/lib/date-utils';
import MobileDayExperience, { loadMobileDay } from './MobileDayExperience';

/** The root and dated routes use exactly the same Home and server configuration. */
export default async function NotebookHomePage({ day }: { day?: PublicDayLocation }) {
  if (await getMaintenanceEnabled()) return <MaintenanceScreen locale="IT" />;

  // Presentazione mobile ufficiale; desktop e Museo restano invariati.
  const agent = (await headers()).get('user-agent') ?? '';
  const isPhone = /iPhone|iPod|Android.*Mobile/i.test(agent);

  if (isPhone && day?.section !== 'museo') {
    const mobileDay = await loadMobileDay(day?.date ?? getRomeDateIso());
    if (mobileDay) return <MobileDayExperience day={mobileDay} />;
  }

  const [sceneDraft, seasonalArtworkConfig] = await Promise.all([
    getPublishedHomeScene(), getSeasonalArtworkConfig(),
  ]);
  return <NotebookHome key={day ? `${day.date}:${day.section ?? ''}` : 'home'}
    initialDay={day} sceneDraft={sceneDraft ?? undefined} seasonalArtworkConfig={seasonalArtworkConfig} />;
}
