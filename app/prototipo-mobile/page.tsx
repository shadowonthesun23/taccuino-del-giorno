import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { loadInstagramDay } from '@/lib/social/load-instagram-day';
import PrototypeLanguage from './PrototypeLanguage';
import { isValidIsoDay } from '@/lib/public-urls';
import { getRomeDateIso } from '@/lib/date-utils';
import { createAdminClient } from '@/lib/supabase/admin';
import { normalizeAuthorWorksName, sanitizeAuthorWorksCollection } from '@/lib/author-works';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Day Atlas · Prototipo mobile',
  robots: { index: false, follow: false },
};

export default async function MobilePrototypePage({ searchParams }: { searchParams: Promise<{ date?: string; atmosfera?: string | string[] }> }) {
  // This experiment must never become an alternate public Home. Check before
  // reading data; the production build and production requests always get 404.
  if (process.env.NODE_ENV !== 'development') notFound();

  // Archive navigation reuses the same published-day loader and resolvers.
  const { date = '2026-10-15', atmosfera } = await searchParams;
  const atmosphere = atmosfera === 'colore' || atmosfera === 'schizzi' ? atmosfera : 'originale';
  if (!isValidIsoDay(date) || date > getRomeDateIso()) notFound();
  const day = await loadInstagramDay(date);
  if (!day) notFound();

  // Same persisted collection and author validation as /api/oggi; no discovery,
  // provider calls, writes or changes to the shared social/day loader.
  const { data: library, error: libraryError } = await createAdminClient()
    .from('author_works_collections').select('collection')
    .eq('author_key', normalizeAuthorWorksName(day.data.autore_giorno)).maybeSingle();
  if (libraryError) console.error('Biblioteca del prototipo non disponibile:', libraryError.message);
  day.data = { ...day.data, author_works_collection: sanitizeAuthorWorksCollection(library?.collection, day.data.autore_giorno) };

  return <PrototypeLanguage key={day.date} day={day} atmosphere={atmosphere} />;
}
