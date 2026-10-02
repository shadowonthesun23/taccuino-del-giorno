import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { getRomeDateIso } from '@/lib/date-utils';
import { getEditorialAuthorImage, sanitizeEditorialMediaOverrides } from '@/lib/editorial-media';
import { getAuthorMetadata } from '@/lib/author-metadata';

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
      .select('data, autore_giorno')
      .lte('data', getRomeDateIso())
      .order('data', { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Read the same dated editorial portraits as /api/oggi in one batch.
    const { data: mediaRows } = await supabase
      .from('editorial_media_overrides')
      .select('data, overrides')
      .lte('data', getRomeDateIso())
      .order('data', { ascending: false });
    const mediaByDate = new Map((mediaRows ?? []).map((row) => [row.data, row.overrides]));
    const items = (data ?? []).map((item) => ({
      ...item,
      foto_autore_url: getEditorialAuthorImage(
        sanitizeEditorialMediaOverrides(mediaByDate.get(item.data)),
        null,
      ) || null,
    }));

    return NextResponse.json(items, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error: unknown) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Errore inatteso' }, { status: 500 });
  }
}
