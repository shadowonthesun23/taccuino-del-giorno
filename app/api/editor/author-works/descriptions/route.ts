import { GoogleGenerativeAI } from '@google/generative-ai';
import { NextResponse } from 'next/server';
import { getEditorAuthorization } from '@/lib/editor-auth';
import { fetchOpenLibraryWorkDescriptions } from '@/lib/server/author-works-bibliography';

export const maxDuration = 45;

type DescriptionWork = { id: string; title: string; originalTitle?: string; year?: string; type?: string; sourceDescription?: string; openLibraryWorkId?: string };

function cleanText(value: unknown, max = 8000) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function parseJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/iu)?.[1] ?? text;
  return JSON.parse(fenced.trim());
}

function validDescription(value: unknown) {
  if (typeof value !== 'string') return '';
  const text = value
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/^(?:[^,.:]{1,120},?\s+un\s+(?:romanzo|racconto|saggio|libro|testo)\s+di\s+[^.]{1,120}|[^.]{1,120}\s+è\s+un\s+(?:romanzo|racconto|saggio|libro|testo)|nel\s+(?:romanzo|racconto|saggio|libro)\s+[^.]{1,120}|[^.]{1,120}\s+racconta\s+|(?:scritto\s+da|pubblicato\s+nel)\s+[^.]{1,120})[,:]?\s*/iu, '')
    .trim();
  const sentences = text.split(/[.!?]+(?=\s|$)/u).filter(Boolean);
  return text.length >= 220 && text.length <= 520 && sentences.length >= 2 && sentences.length <= 4 ? text : '';
}

export async function POST(request: Request) {
  const authorization = await getEditorAuthorization(request);
  if (!authorization.ok) return new Response(authorization.message, { status: authorization.status });

  const payload = await request.json().catch(() => null) as { works?: unknown } | null;
  const works = Array.isArray(payload?.works) ? payload.works.map((item): DescriptionWork | null => {
    if (!item || typeof item !== 'object') return null;
    const candidate = item as Record<string, unknown>;
    const id = cleanText(candidate.id, 160);
    const title = cleanText(candidate.title, 240);
    const sourceDescription = cleanText(candidate.sourceDescription);
    const openLibraryWorkId = cleanText(candidate.openLibraryWorkId, 100);
    return id && title ? {
      id,
      title,
      originalTitle: cleanText(candidate.originalTitle, 240) || undefined,
      year: cleanText(candidate.year, 20) || undefined,
      type: cleanText(candidate.type, 80) || undefined,
      sourceDescription: sourceDescription || undefined,
      openLibraryWorkId: openLibraryWorkId || undefined,
    } : null;
  }).filter((work): work is DescriptionWork => Boolean(work)).slice(0, 12) : [];

  if (!works.length) return NextResponse.json({ descriptions: [], warnings: ['Nessuna opera selezionata.'] });
  const missingSourceIds = works.filter((work) => !work.sourceDescription && work.openLibraryWorkId).map((work) => work.openLibraryWorkId as string);
  if (missingSourceIds.length) {
    const fetched = await fetchOpenLibraryWorkDescriptions(missingSourceIds);
    for (const work of works) {
      if (!work.sourceDescription && work.openLibraryWorkId) work.sourceDescription = fetched.get(work.openLibraryWorkId);
    }
  }
  const sourceWorks = works.filter((work) => work.sourceDescription);
  if (!sourceWorks.length) return NextResponse.json({ descriptions: [], warnings: ['Fonte insufficiente per preparare le descrizioni.'] });
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return NextResponse.json({ descriptions: [], warnings: ['Descrizioni automatiche non disponibili: manca GEMINI_API_KEY.'] });

  const prompt = `Sei un redattore di Day Atlas. Prepara una breve descrizione in italiano per ogni opera usando ESCLUSIVAMENTE il testo sorgente fornito. Non inventare personaggi, eventi, luoghi o interpretazioni e non aggiungere spoiler importanti. Scrivi 2-4 frasi, circa 250-450 caratteri, tono editoriale chiaro e non promozionale. Inizia direttamente dalla situazione narrativa, dall'ambientazione, da un personaggio, da un conflitto o dal tema centrale: titolo, autore, anno e tipologia sono già mostrati separatamente e non devono essere ripetuti. Non iniziare con formule come "un romanzo di", "è un romanzo", "nel romanzo", "racconta [titolo]", "pubblicato nel" o "scritto da". Se il testo non è sufficiente, restituisci null. Rispondi solo con JSON nel formato {"descriptions":[{"id":"...","description":"..."}]}.

Opere:
${JSON.stringify(sourceWorks)}`;

  try {
    const model = new GoogleGenerativeAI(apiKey).getGenerativeModel({
      model: 'gemini-2.5-flash',
      generationConfig: { responseMimeType: 'application/json' },
    });
    const result = await model.generateContent(prompt);
    const parsed = parseJson(result.response.text()) as { descriptions?: unknown };
    const descriptions = Array.isArray(parsed.descriptions) ? parsed.descriptions.flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const value = item as Record<string, unknown>;
      const id = cleanText(value.id, 160);
      const description = validDescription(value.description);
      return id && description ? [{ id, description }] : [];
    }) : [];
    return NextResponse.json({ descriptions });
  } catch {
    return NextResponse.json({ descriptions: [], warnings: ['Preparazione delle descrizioni non riuscita. Puoi inserirle manualmente.'] });
  }
}
