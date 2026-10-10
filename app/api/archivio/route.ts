import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { getRomeDateIso } from '@/lib/date-utils';
import { getEditorialAuthorImage, sanitizeEditorialMediaOverrides } from '@/lib/editorial-media';
import { getAuthorMetadata } from '@/lib/author-metadata';
import { archivePortraitVersion } from '@/lib/archive-portrait-image';
import { sanitizeArchivePortraitPosition } from '@/lib/archive-portrait-position';

export async function GET(request: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL as string;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string;
    const supabase = createClient(supabaseUrl, supabaseAnonKey);
    const portraitDate = new URL(request.url).searchParams.get('portrait');
    if (portraitDate) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(portraitDate) || portraitDate > getRomeDateIso()) {
        return NextResponse.json({ foto_autore_url: null }, { status: 404 });
      }
      const { data: day } = await supabase.from('contenuti_giornalieri')
        .select('autore_giorno').eq('data', portraitDate).maybeSingle();
      if (!day) return NextResponse.json({ foto_autore_url: null }, { status: 404 });
      const [{ data: media }, metadata] = await Promise.all([
        supabase.from('editorial_media_overrides').select('overrides').eq('data', portraitDate).maybeSingle(),
        getAuthorMetadata(day.autore_giorno),
      ]);
      return NextResponse.json({ foto_autore_url: getEditorialAuthorImage(
        sanitizeEditorialMediaOverrides(media?.overrides), metadata.imageUrl,
      ) || null }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const { data, error } = await supabase
      .from('contenuti_giornalieri')
      .select('data, autore_giorno, tema_guida')
      .lte('data', getRomeDateIso())
      .order('data', { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Complete search index, without embedded full-size portraits.
    const { data: mediaRows, error: mediaError } = await supabase
      .from('editorial_media_overrides')
      .select('data, updated_at, archive_position:crops->autore_archivio')
      .lte('data', getRomeDateIso())
      .order('data', { ascending: false });
    if (mediaError) return NextResponse.json({ error: mediaError.message }, { status: 500 });
    const mediaByDate = new Map((mediaRows ?? []).map((row) => [row.data, row]));
    const items = (data ?? []).map((item) => ({
      ...item,
      foto_autore_url: `/api/archivio/portrait?date=${item.data}&v=${archivePortraitVersion(item.autore_giorno, mediaByDate.get(item.data)?.updated_at)}`,
      authorArchivePosition: sanitizeArchivePortraitPosition(mediaByDate.get(item.data)?.archive_position),
    }));

    return NextResponse.json(items, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error: unknown) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Errore inatteso' }, { status: 500 });
  }
}
