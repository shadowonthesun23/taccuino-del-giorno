import type { Metadata } from 'next';
import NotebookHomePage from './components/NotebookHomePage';
import { getCanonicalBaseUrl, getCanonicalDayUrl, isValidIsoDay } from '@/lib/public-urls';

export const revalidate = 300;

export async function generateMetadata({ searchParams }: {
  searchParams: Promise<{ data?: string | string[] }>;
}): Promise<Metadata> {
  const { data } = await searchParams;
  return { alternates: { canonical: isValidIsoDay(data) ? getCanonicalDayUrl(data) : `${getCanonicalBaseUrl()}/` } };
}

export default function Page() {
  return <NotebookHomePage />;
}
