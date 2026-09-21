import NotebookHome from './components/NotebookHome';
import MaintenanceScreen from './components/MaintenanceScreen';
import { getMaintenanceEnabled } from '@/lib/maintenance-server';
import { getPublishedHomeScene } from '@/lib/scene-published-server';
import { getSeasonalArtworkConfig } from '@/lib/seasonal-artwork-server';

export const revalidate = 300;

export default async function Page() {
  if (await getMaintenanceEnabled()) return <MaintenanceScreen locale="IT" />;
  const [sceneDraft, seasonalArtworkConfig] = await Promise.all([
    getPublishedHomeScene(),
    getSeasonalArtworkConfig(),
  ]);
  return <NotebookHome sceneDraft={sceneDraft ?? undefined} seasonalArtworkConfig={seasonalArtworkConfig} />;
}
