import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import NotebookHomePage from '@/app/components/NotebookHomePage';
import { getCanonicalDayUrl, parsePublicDayPath } from '@/lib/public-urls';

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
  // Every section opens the same complete day: one canonical document per date.
  return { alternates: { canonical: getCanonicalDayUrl(day.date) } };
}

export default async function PublicDayPage({ params }: Props) {
  return <NotebookHomePage day={await getDay(params)} />;
}
