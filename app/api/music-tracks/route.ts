import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { getEditorAuthorization } from '@/lib/editor-auth';
import { isValidIsoDate } from '@/lib/manual-day';
import { serializeMusicTracks } from '@/lib/music-tracks';

export async function POST(request: Request) {
  const authorization = await getEditorAuthorization(request);
  if (!authorization.ok) return new Response(authorization.message, { status: authorization.status });

  let payload: Record<string, unknown>;
  try {
    const value: unknown = await request.json();
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    payload = value as Record<string, unknown>;
  } catch { return new Response('Payload non valido', { status: 400 }); }
  const date = typeof payload.data === 'string' ? payload.data.trim() : '';
  if (!isValidIsoDate(date)) return new Response('Data non valida', { status: 400 });

  let tracks;
  try { tracks = serializeMusicTracks(payload.tracks); }
  catch (error) { return new Response(error instanceof Error ? error.message : 'Tracce non valide', { status: 400 }); }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return new Response('Configurazione Supabase incompleta', { status: 500 });
  const supabase = createClient(url, key);
  try {
    // Update this column only: never overwrite the generated day or its recommendation.
    const { data, error } = await supabase.from('contenuti_giornalieri')
      .update({ music_tracks: tracks }).eq('data', date).select('data')
      .abortSignal(AbortSignal.timeout(15_000)).maybeSingle();
    if (error) {
      if (error.code === 'PGRST204' || error.code === '42703') {
        return new Response('La colonna music_tracks non è disponibile. Applica prima la migration dei momenti musicali.', { status: 503 });
      }
      console.error('Errore salvataggio momenti musicali:', error);
      return new Response('Impossibile salvare i momenti musicali.', { status: 500 });
    }
    if (!data) return new Response('Crea prima la giornata per questa data.', { status: 404 });
    return NextResponse.json({ ok: true, data: date, tracks });
  } catch {
    return new Response('Il salvataggio dei momenti musicali non ha risposto. Riprova.', { status: 504 });
  }
}
