import NotebookHome from './NotebookHome';
import MaintenanceScreen from './MaintenanceScreen';
import { getMaintenanceEnabled } from '@/lib/maintenance-server';
import { getPublishedHomeScene } from '@/lib/scene-published-server';
import { getSeasonalArtworkConfig } from '@/lib/seasonal-artwork-server';
import { getPublicDayPath, type PublicDayLocation } from '@/lib/public-urls';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getRomeDateIso, getSeason } from '@/lib/date-utils';
import MobileDayExperience, { loadMobileDay } from './MobileDayExperience';
import MobileMuseumExperience from './MobileMuseumExperience';
import MobileMuseumArrival from './MobileMuseumArrival';
import { getSeasonalArtwork } from '@/lib/seasonal-artwork';

/** The root and dated routes use exactly the same Home and server configuration. */
export default async function NotebookHomePage({ day }: { day?: PublicDayLocation }) {
  if (await getMaintenanceEnabled()) return <MaintenanceScreen locale="IT" />;

  // Keep the mobile Home and its room on the same dated route family.
  const agent = (await headers()).get('user-agent') ?? '';
  const isPhone = /iPhone|iPod|Android.*Mobile/i.test(agent);

  if (isPhone && day?.section !== 'museo') {
    const mobileDay = await loadMobileDay(day?.date ?? getRomeDateIso());
    if (mobileDay) return <MobileMuseumArrival date={mobileDay.date}>
      <MobileDayExperience day={mobileDay} />
    </MobileMuseumArrival>;
  }

  const [sceneDraft, seasonalArtworkConfig] = await Promise.all([
    getPublishedHomeScene(), getSeasonalArtworkConfig(),
  ]);
  if (isPhone && day?.section === 'museo') {
    const season = getSeason(day.date);
    const artwork = getSeasonalArtwork(season, day.date, seasonalArtworkConfig);
    if (artwork) return <MobileMuseumArrival date={day.date} museum>
      <MobileMuseumExperience date={day.date} season={season}
        artwork={artwork} sceneDraft={sceneDraft ?? undefined} />
    </MobileMuseumArrival>;
    redirect(getPublicDayPath(day.date));
  }
  return <NotebookHome key={day ? `${day.date}:${day.section ?? ''}` : 'home'}
    initialDay={day} sceneDraft={sceneDraft ?? undefined} seasonalArtworkConfig={seasonalArtworkConfig} />;
}
