import { loadInstagramDay } from '@/lib/social/load-instagram-day';
import { getRomeDateIso } from '@/lib/date-utils';
import { isValidIsoDay } from '@/lib/public-urls';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  normalizeAuthorWorksName,
  sanitizeAuthorWorksCollection,
} from '@/lib/author-works';
import PrototypeLanguage from '@/app/prototipo-mobile/PrototypeLanguage';

export async function loadMobileDay(date: string) {
  if (!isValidIsoDay(date) || date > getRomeDateIso()) return null;

  const day = await loadInstagramDay(date);
  if (!day) return null;

  const { data: library, error } = await createAdminClient()
    .from('author_works_collections')
    .select('collection')
    .eq('author_key', normalizeAuthorWorksName(day.data.autore_giorno))
    .maybeSingle();

  if (error) {
    console.error('Biblioteca mobile non disponibile:', error.message);
  }

  return {
    ...day,
    data: {
      ...day.data,
      author_works_collection: sanitizeAuthorWorksCollection(
        library?.collection,
        day.data.autore_giorno,
      ),
    },
  };
}

export default function MobileDayExperience({
  day,
}: {
  day: NonNullable<Awaited<ReturnType<typeof loadMobileDay>>>;
}) {
  return (
    <PrototypeLanguage
      key={day.date}
      day={day}
      atmosphere="colore"
    />
  );
}
