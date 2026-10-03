import { createClient } from '@supabase/supabase-js';
import { unstable_cache } from 'next/cache';
import { getRomeDateIso } from '@/lib/date-utils';
import { getAuthorMetadata } from '@/lib/author-metadata';
import { getEditorialAuthorImage, sanitizeEditorialMediaOverrides } from '@/lib/editorial-media';
import { archivePortraitHash, archivePortraitVersion, ARCHIVE_PORTRAIT_KEY, createArchivePortraitVariant, readArchivePortraitVariant } from '@/lib/archive-portrait-image';
import { rateLimit } from '@/lib/request-guard';

export const runtime = 'nodejs';
export const maxDuration = 30;

// Legacy portraits are converted once in Next's persistent data cache.
// New editor saves already contain the variant, so need no conversion here.
const getPortrait = unstable_cache(async (date: string, version: string) => {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  const [{ data: day, error: dayError }, { data: media, error: mediaError }] = await Promise.all([
    supabase.from('contenuti_giornalieri').select('autore_giorno').eq('data', date).maybeSingle(),
    supabase.from('editorial_media_overrides').select(`updated_at, thumbnail:overrides->${ARCHIVE_PORTRAIT_KEY}`).eq('data', date).maybeSingle(),
  ]);
  if (dayError || mediaError) throw new Error('Archive unavailable');
  if (!day) throw new Error('Unknown archive day');
  if (archivePortraitVersion(day.autore_giorno, media?.updated_at) !== version) throw new Error('Outdated portrait revision');
  const saved = readArchivePortraitVariant(media?.thumbnail);
  if (saved) return saved.dataUrl;
  const { data: fullMedia, error } = await supabase.from('editorial_media_overrides')
    .select('overrides').eq('data', date).maybeSingle();
  if (error) throw new Error('Portrait unavailable');
  const overrides = sanitizeEditorialMediaOverrides(fullMedia?.overrides);
  const manual = getEditorialAuthorImage(overrides, null);
  const source = manual || getEditorialAuthorImage(overrides, (await getAuthorMetadata(day.autore_giorno)).imageUrl);
  if (!source) throw new Error('Portrait unavailable');
  return (await createArchivePortraitVariant(source)).dataUrl;
}, ['archive-portrait-v1-attention'], { revalidate: 86_400 });

export async function GET(request: Request) {
  const limited = rateLimit(request, 'archive-portrait', { limit: 240, windowMs: 60_000 });
  if (limited) return limited;
  const params = new URL(request.url).searchParams;
  const date = params.get('date') ?? '';
  const version = params.get('v') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > getRomeDateIso() || !/^[a-f0-9]{16}$/.test(version)) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  try {
    const dataUrl = await getPortrait(date, version);
    const bytes = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
    return new Response(new Uint8Array(bytes), { headers: {
      'Content-Type': 'image/webp', 'Content-Length': String(bytes.length),
      'Cache-Control': 'public, max-age=86400, s-maxage=86400',
      ETag: `"${archivePortraitHash(dataUrl)}"`,
    } });
  } catch {
    // Do not cache a failed provider lookup; keep the row's paper fallback.
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
}
