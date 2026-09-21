import type { Metadata } from 'next';
import { getSeasonalArtworkConfig } from '@/lib/seasonal-artwork-server';
import SocialPreviewClient from './SocialPreviewClient';

export const metadata: Metadata = {
  title: 'Social Stories Preview · Il giorno da custodire',
  robots: { index: false, follow: false },
};

export default async function SocialPreviewPage() {
  const seasonalArtworkConfig = await getSeasonalArtworkConfig();
  return <SocialPreviewClient seasonalArtworkConfig={seasonalArtworkConfig} />;
}
