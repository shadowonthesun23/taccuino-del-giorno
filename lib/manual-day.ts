import type { DatiTaccuino } from './types';

export type ManualDayContent = Pick<
  DatiTaccuino,
  | 'autore_giorno'
  | 'breve_descrizione'
  | 'citazione'
  | 'avvenimenti'
  | 'parola_giorno'
  | 'santi'
  | 'bibbia'
  | 'poesia'
  | 'musica'
  | 'keyword_arte_en'
>;

export const MANUAL_DAY_SELECT_FIELDS = [
  'data',
  'data_odierna',
  'generation_mode',
  'autore_giorno',
  'breve_descrizione',
  'citazione',
  'avvenimenti',
  'parola_giorno',
  'santi',
  'bibbia',
  'poesia',
  'musica',
  'keyword_arte_en',
].join(', ');

export const MANUAL_DAY_MUTABLE_FIELDS = [
  'data_odierna',
  'autore_giorno',
  'breve_descrizione',
  'citazione',
  'avvenimenti',
  'parola_giorno',
  'santi',
  'bibbia',
  'poesia',
  'musica',
  'keyword_arte_en',
] as const;

const MAX = {
  short: 240,
  medium: 1_000,
  long: 4_000,
  text: 12_000,
  keyword: 120,
  events: 12,
  saints: 4,
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function group(value: unknown, fields: Record<string, number>) {
  const record = isRecord(value) ? value : {};
  return Object.fromEntries(
    Object.entries(fields).map(([field, maxLength]) => [field, text(record[field], maxLength)]),
  );
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

export function formatManualDayDate(dataIso: string): string {
  if (!isValidIsoDate(dataIso)) throw new Error('Data non valida');
  const [year, month, day] = dataIso.split('-').map(Number);
  return new Intl.DateTimeFormat('it-IT', {
    timeZone: 'Europe/Rome',
    day: 'numeric',
    month: 'long',
  }).format(new Date(Date.UTC(year, month - 1, day, 12)));
}

export function sanitizeManualDayContent(value: unknown): ManualDayContent {
  const record = isRecord(value) ? value : {};
  const saints = Array.isArray(record.santi)
    ? record.santi.slice(0, MAX.saints).map((saint) => {
      const normalized = group(saint, {
        nome: MAX.short,
        ruolo: MAX.short,
        anni: MAX.short,
        biografia: MAX.long,
      });
      return {
        nome: normalized.nome,
        ruolo: normalized.ruolo,
        anni: normalized.anni,
        biografia: normalized.biografia,
      };
    }).filter((saint) => Object.values(saint).some(Boolean))
    : [];

  const citation = group(record.citazione, { testo: MAX.text, autore: MAX.short, fonte: MAX.short });
  const word = group(record.parola_giorno, {
    parola: MAX.short,
    definizione: MAX.long,
    etimologia: MAX.medium,
    esempio: MAX.long,
    nota: MAX.long,
  });
  const bible = group(record.bibbia, { testo: MAX.text, fonte: MAX.short, nota: MAX.long });
  const poem = group(record.poesia, { testo: MAX.text, autore: MAX.short, fonte: MAX.short, nota: MAX.long });
  const music = group(record.musica, {
    brano: MAX.short,
    autore: MAX.short,
    genere: MAX.short,
    motivo: MAX.long,
    chiave_ricerca: MAX.medium,
  });

  return {
    autore_giorno: text(record.autore_giorno, MAX.short),
    breve_descrizione: text(record.breve_descrizione, MAX.long),
    citazione: { testo: citation.testo, autore: citation.autore, fonte: citation.fonte },
    avvenimenti: Array.isArray(record.avvenimenti)
      ? record.avvenimenti
        .map((event) => text(event, MAX.long))
        .filter(Boolean)
        .slice(0, MAX.events)
      : [],
    parola_giorno: {
      parola: word.parola,
      definizione: word.definizione,
      etimologia: word.etimologia,
      esempio: word.esempio,
      nota: word.nota,
    },
    santi: saints,
    bibbia: { testo: bible.testo, fonte: bible.fonte, nota: bible.nota },
    poesia: { testo: poem.testo, autore: poem.autore, fonte: poem.fonte, nota: poem.nota },
    musica: {
      brano: music.brano,
      autore: music.autore,
      genere: music.genere,
      motivo: music.motivo,
      chiave_ricerca: music.chiave_ricerca,
    },
    keyword_arte_en: text(record.keyword_arte_en, MAX.keyword),
  };
}

export function createManualDaySkeleton(dataIso: string) {
  return {
    data: dataIso,
    data_odierna: formatManualDayDate(dataIso),
    generation_mode: 'manual' as const,
    ...sanitizeManualDayContent({}),
  };
}

export function buildManualDayUpdate(dataIso: string, value: unknown, currentKeyword?: unknown) {
  const content = sanitizeManualDayContent(value);
  const update = {
    data_odierna: formatManualDayDate(dataIso),
    generation_mode: 'manual' as const,
    ...content,
  };

  if (currentKeyword !== undefined && content.keyword_arte_en !== text(currentKeyword, MAX.keyword)) {
    return { ...update, opera_giorno: null };
  }

  return update;
}
