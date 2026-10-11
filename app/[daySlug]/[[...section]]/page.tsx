import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import NotebookHomePage from '@/app/components/NotebookHomePage';
import { getCanonicalDayUrl, getCanonicalMuseumUrl, parsePublicDayPath } from '@/lib/public-urls';
import { getSeason } from '@/lib/date-utils';
import { getSeasonalArtwork } from '@/lib/seasonal-artwork';
import { getSeasonalArtworkConfig } from '@/lib/seasonal-artwork-server';

export const revalidate = 300;
type Props = { params: Promise<{ daySlug: string; section?: string[] }> };

async function getDay(params: Props['params']) {
  const { daySlug, section = [] } = await params;
  const day = parsePublicDayPath(`/${daySlug}${section.length ? `/${section.join('/')}` : ''}`);
  if (!day) notFound();
  return day;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const day = await getDay(params);
  if (day.section === 'museo') {
    const artwork = getSeasonalArtwork(getSeason(day.date), day.date, await getSeasonalArtworkConfig());
    const title = artwork ? `${artwork.title} · Sala del giorno | Day Atlas` : `Sala del giorno | Day Atlas`;
    const description = artwork
      ? `${artwork.title}${artwork.artist ? `, ${artwork.artist}` : ''}. In mostra nella Sala del giorno di Day Atlas.`
      : 'La Sala del giorno di Day Atlas: un’opera da osservare con calma.';
    return {
      title,
      description,
      alternates: { canonical: getCanonicalMuseumUrl(day.date) },
      openGraph: { title, description, siteName: 'Day Atlas', type: 'website', ...(artwork?.imageUrl ? { images: [{ url: artwork.imageUrl, alt: artwork.title }] } : {}) },
      twitter: { card: 'summary_large_image', title, description, ...(artwork?.imageUrl ? { images: [artwork.imageUrl] } : {}) },
    };
  }
  // Other sections open the same complete day: one canonical document per date.
  return { alternates: { canonical: getCanonicalDayUrl(day.date) } };
}

export default async function PublicDayPage({ params }: Props) {
  return <NotebookHomePage day={await getDay(params)} />;
}
