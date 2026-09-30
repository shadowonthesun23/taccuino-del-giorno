import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { stripHtmlToPlainText } from '@/lib/server/apod-text';
import {
  buildNasaApodRequestUrl,
  isValidApodDate,
  mapNasaApodPayload,
  normalizeNasaApodPayload,
  type NasaApodPayload,
} from '@/lib/apod';

type ApodResponse = {
  date: string;
  media_type: string;
  url: string;
  hdurl?: string;
  thumbnail_url?: string;
  permalink?: string;
  alt?: string;
  copyright?: string;
  title_en: string;
  explanation_en: string;
  title_it: string;
  explanation_it: string;
};

type DeepLResponse = { translations?: Array<{ text?: string }> };
type GeminiTranslation = { title_it?: string; explanation_it?: string };

class TranslationTimeoutError extends Error {
  constructor() {
    super('Translation timed out');
    this.name = 'TranslationTimeoutError';
  }
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Errore inatteso';
}

function withTimeout<T>(task: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new TranslationTimeoutError()), timeoutMs);
    task.then(
      (value) => {
        clearTimeout(timeout);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timeout);
        reject(error);
      }
    );
  });
}

function getRomeDateIso(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

async function translateTexts(texts: string[], apiKey: string): Promise<string[]> {
  const baseUrl = apiKey.endsWith(':fx')
    ? 'https://api-free.deepl.com'
    : 'https://api.deepl.com';

  const body = new URLSearchParams();
  texts.forEach((t) => body.append('text', t));
  body.append('target_lang', 'IT');
  body.append('source_lang', 'EN');

  const res = await fetch(`${baseUrl}/v2/translate`, {
    method: 'POST',
    headers: {
      Authorization: `DeepL-Auth-Key ${apiKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
    signal: AbortSignal.timeout(4_000),
  });

  if (!res.ok) {
    throw new Error('DeepL translation failed');
  }

  const json = await res.json() as DeepLResponse;
  return (json.translations ?? []).map((translation) => translation.text ?? '');
}

async function translateWithGemini(title: string, explanation: string, apiKey: string): Promise<string[]> {
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: 'gemini-2.5-flash',
    generationConfig: {
      responseMimeType: "application/json",
    },
  });

  const prompt = `Translate the following NASA Astronomy Picture of the Day (APOD) metadata from English to Italian.
Make the translation sound elegant, poetic, and engaging, suitable for a cultural, high-quality editorial notebook.

Title: "${title}"
Explanation: "${explanation}"

Respond with a JSON object of this structure:
{
  "title_it": "titolo tradotto",
  "explanation_it": "descrizione tradotta"
}`;

  const res = await withTimeout(model.generateContent(prompt), 4_500);
  const text = res.response.text();
  const json = JSON.parse(text) as GeminiTranslation;
  return [json.title_it || '', json.explanation_it || ''];
}

async function processApod(payload: NasaApodPayload): Promise<ApodResponse> {
  const apodJson = mapNasaApodPayload(payload);
  const title_en = stripHtmlToPlainText(apodJson.title);
  const explanation_en = stripHtmlToPlainText(apodJson.explanation);
  if (!title_en || !explanation_en) throw new Error('Testo APOD incompleto dopo la pulizia HTML');
  let title_it = title_en;
  let explanation_it = explanation_en;

  const geminiKey = process.env.GEMINI_API_KEY;
  const deeplKey = process.env.DEEPL_API_KEY;

  if (geminiKey && (title_en || explanation_en)) {
    try {
      const translated = await translateWithGemini(title_en, explanation_en, geminiKey);
      if (translated[0]) title_it = translated[0];
      if (translated[1]) explanation_it = translated[1];
    } catch (error: unknown) {
      if (error instanceof TranslationTimeoutError) {
        console.warn('Traduzione APOD saltata: Gemini non ha risposto entro il limite.');
      } else {
        console.error('Errore traduzione APOD con Gemini:', error);
      }
      // A timeout should not keep this optional card in a loading state. A
      // quick Gemini failure can still use DeepL when it is configured.
      if (deeplKey && !(error instanceof TranslationTimeoutError)) {
        try {
          const translated = await translateTexts([title_en, explanation_en], deeplKey);
          if (translated[0]) title_it = translated[0];
          if (translated[1]) explanation_it = translated[1];
        } catch (deepLError: unknown) {
          console.error('Errore traduzione APOD con DeepL dopo fallimento Gemini:', deepLError);
        }
      }
    }
  } else if (deeplKey && (title_en || explanation_en)) {
    try {
      const translated = await translateTexts([title_en, explanation_en], deeplKey);
      if (translated[0]) title_it = translated[0];
      if (translated[1]) explanation_it = translated[1];
    } catch (error: unknown) {
      console.error('Errore traduzione APOD con DeepL:', error);
    }
  }

  return {
    date: apodJson.date ?? '',
    media_type: apodJson.media_type ?? 'image',
    url: apodJson.url ?? '',
    hdurl: apodJson.hdurl,
    thumbnail_url: apodJson.thumbnail_url,
    permalink: apodJson.permalink,
    alt: stripHtmlToPlainText(apodJson.alt),
    copyright: stripHtmlToPlainText(apodJson.copyright),
    title_en,
    explanation_en,
    title_it: stripHtmlToPlainText(title_it) || title_en,
    explanation_it: stripHtmlToPlainText(explanation_it) || explanation_en,
  };
}

const memoryCache = new Map<string, ApodResponse>();
const validApodCacheHeaders = { 'Cache-Control': 'public, max-age=86400, s-maxage=86400' };
const noApodCacheHeaders = { 'Cache-Control': 'no-store, max-age=0' };

async function fetchValidatedApod(date: string, apiKey?: string): Promise<NasaApodPayload | null> {
  const urls = [
    buildNasaApodRequestUrl(date, apiKey),
    buildNasaApodRequestUrl(date, apiKey, 'query'),
  ];

  for (const url of urls) {
    try {
      const response = await fetch(url, {
        cache: 'no-store',
        signal: AbortSignal.timeout(6_000),
      });
      if (!response.ok) continue;
      const payload: unknown = await response.json();
      const validPayload = normalizeNasaApodPayload(payload, date);
      if (validPayload) return validPayload;
    } catch {
      // A failed date-specific lookup can still be served by the query endpoint.
    }
  }

  return null;
}

function apodUnavailable() {
  return NextResponse.json(
    { error: 'NASA non ha restituito un APOD valido per questa data' },
    { status: 502, headers: noApodCacheHeaders },
  );
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const dateParam = searchParams.get('data');

    let dataIso: string;
    if (dateParam) {
      if (!isValidApodDate(dateParam)) {
        return NextResponse.json({ error: 'Data non valida' }, { status: 400, headers: noApodCacheHeaders });
      }
      dataIso = dateParam;
    } else {
      dataIso = getRomeDateIso();
    }

    // 1. Verifica cache in memoria (risposta istantanea)
    if (memoryCache.has(dataIso)) {
      return NextResponse.json(memoryCache.get(dataIso), { headers: validApodCacheHeaders });
    }

    const apiKey = process.env.NASA_API_KEY;
    const apodPayload = await fetchValidatedApod(dataIso, apiKey);
    if (!apodPayload) {
      // Se l'immagine per oggi non è ancora disponibile (fuso orario USA vs Roma),
      // o il payload è incompleto, proviamo ad ottenere quella di ieri come fallback.
      const todayIso = getRomeDateIso();
      if (dataIso === todayIso) {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayIso = getRomeDateIso(yesterday);

        // Verifica cache in memoria per ieri prima di fare fetch
        const cachedResult = memoryCache.get(yesterdayIso);
        if (cachedResult) {
          memoryCache.set(dataIso, cachedResult);
          return NextResponse.json(cachedResult, { headers: validApodCacheHeaders });
        }

        const fallbackPayload = await fetchValidatedApod(yesterdayIso, apiKey);
        if (fallbackPayload) {
          const result = await processApod(fallbackPayload);
          memoryCache.set(dataIso, result);
          memoryCache.set(yesterdayIso, result);
          return NextResponse.json(result, { headers: validApodCacheHeaders });
        }
      }

      return apodUnavailable();
    }

    const result = await processApod(apodPayload);
    memoryCache.set(dataIso, result);

    return NextResponse.json(result, { headers: validApodCacheHeaders });
  } catch (error: unknown) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 502, headers: noApodCacheHeaders });
  }
}
