import { NextResponse } from 'next/server';
import { getEditorAuthorization } from '@/lib/editor-auth';
import {
  isExplicitGenerationAutomationEnabled,
  generationAutomationSettingsWrite,
  generationModeWrite,
  isGenerationAutomationPayload,
  isGenerationMode,
  isGenerationModePayload,
} from '@/lib/generation-control';
import { isValidIsoDate } from '@/lib/manual-day';
import { createAdminClient } from '@/lib/supabase/admin';

async function requireEditor(request: Request) {
  const authorization = await getEditorAuthorization(request);
  if (!authorization.ok) return new Response(authorization.message, { status: authorization.status });
  return authorization;
}

export async function GET(request: Request) {
  const authorization = await requireEditor(request);
  if (authorization instanceof Response) return authorization;

  const dataIso = new URL(request.url).searchParams.get('data')?.trim() ?? '';
  if (!isValidIsoDate(dataIso)) return new Response('Data non valida.', { status: 400 });

  const supabase = createAdminClient();
  const [settingsResult, dayResult] = await Promise.all([
    supabase
      .from('site_settings')
      .select('generation_automation_enabled')
      .eq('id', 'global')
      .maybeSingle(),
    supabase
      .from('contenuti_giornalieri')
      .select('generation_mode, autore_giorno')
      .eq('data', dataIso)
      .maybeSingle(),
  ]);

  if (settingsResult.error || dayResult.error) {
    return new Response('Impossibile leggere i controlli di generazione.', { status: 500 });
  }

  return NextResponse.json({
    generation_automation_enabled: isExplicitGenerationAutomationEnabled(
      settingsResult.data?.generation_automation_enabled,
    ),
    day_exists: Boolean(dayResult.data),
    generation_mode: isGenerationMode(dayResult.data?.generation_mode)
      ? dayResult.data.generation_mode
      : 'automatic',
    autore_giorno: typeof dayResult.data?.autore_giorno === 'string'
      ? dayResult.data.autore_giorno
      : '',
  });
}

export async function PUT(request: Request) {
  const authorization = await requireEditor(request);
  if (authorization instanceof Response) return authorization;

  const payload = await request.json().catch(() => null);
  const supabase = createAdminClient();

  if (isGenerationAutomationPayload(payload)) {
    const { data, error } = await supabase
      .from('site_settings')
      .upsert(generationAutomationSettingsWrite(payload.enabled), { onConflict: 'id' })
      .select('generation_automation_enabled')
      .single();

    if (error) return new Response('Impossibile aggiornare la generazione automatica.', { status: 500 });
    return NextResponse.json({
      generation_automation_enabled: isExplicitGenerationAutomationEnabled(
        data.generation_automation_enabled,
      ),
    });
  }

  if (isGenerationModePayload(payload)) {
    const dataIso = payload.data.trim();
    if (!isValidIsoDate(dataIso)) return new Response('Data non valida.', { status: 400 });

    const { data, error } = await supabase
      .from('contenuti_giornalieri')
      .update(generationModeWrite(payload.mode))
      .eq('data', dataIso)
      .select('data, generation_mode, autore_giorno')
      .maybeSingle();

    if (error) return new Response('Impossibile aggiornare la modalità della giornata.', { status: 500 });
    if (!data) return new Response('Giornata non trovata.', { status: 404 });

    return NextResponse.json({
      data: data.data,
      generation_mode: data.generation_mode,
      autore_giorno: typeof data.autore_giorno === 'string' ? data.autore_giorno : '',
    });
  }

  return new Response('Payload non valido.', { status: 400 });
}
