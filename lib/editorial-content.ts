import type { DatiTaccuino } from './types';
import { normalizeEditorialQuoteText } from './editorial-quote-text.ts';
import { normalizeGuidingTheme } from './guiding-theme.ts';

type TextField = 'testo' | 'autore' | 'fonte' | 'breve_descrizione' | 'parola' | 'definizione' | 'etimologia' | 'esempio' | 'nota';
type TextOverrides = Partial<Record<TextField, string>>;

export interface EditorialContentOverrides {
  tema_guida?: string;
  breve_descrizione?: string;
  citazione?: Pick<TextOverrides, 'testo' | 'autore' | 'fonte'>;
  parola_giorno?: Pick<TextOverrides, 'parola' | 'definizione' | 'etimologia' | 'esempio' | 'nota'>;
  avvenimenti?: string[];
  santi?: Array<{ nome: string; ruolo: string; anni: string; biografia: string }>;
  poesia?: Pick<TextOverrides, 'testo' | 'autore' | 'fonte' | 'nota'>;
  bibbia?: Pick<TextOverrides, 'testo' | 'fonte' | 'nota'>;
}

const MAX_TEXT_LENGTHS: Record<TextField, number> = {
  testo: 12_000,
  autore: 240,
  fonte: 240,
  breve_descrizione: 4_000,
  parola: 160,
  definizione: 4_000,
  etimologia: 1_000,
  esempio: 4_000,
  nota: 4_000,
};
const MAX_EVENTS = 12;
const MAX_SAINTS = 4;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeText(value: unknown, field: TextField, allowEmpty = false): string | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim().slice(0, MAX_TEXT_LENGTHS[field]);
  if (normalized || allowEmpty) return normalized;
  return undefined;
}

function sanitizeTextGroup(value: unknown, fields: readonly TextField[]) {
  if (!isRecord(value)) return undefined;
  const entries = fields.flatMap((field) => {
    const normalized = normalizeText(value[field], field, true);
    return normalized !== undefined ? [[field, normalized] as const] : [];
  });
  return entries.length ? Object.fromEntries(entries) : undefined;
}

export function sanitizeEditorialContentOverrides(value: unknown): EditorialContentOverrides {
  if (!isRecord(value)) return {};

  const result: EditorialContentOverrides = {};
  // Empty is intentional: hide the generated title while preserving the base day.
  if (typeof value.tema_guida === 'string') result.tema_guida = normalizeGuidingTheme(value.tema_guida) ?? '';
  const breveDescrizione = normalizeText(value.breve_descrizione, 'breve_descrizione', true);
  const citazione = sanitizeTextGroup(value.citazione, ['testo', 'autore', 'fonte']);
  const parola = sanitizeTextGroup(value.parola_giorno, ['parola', 'definizione', 'etimologia', 'esempio', 'nota']);
  const poesia = sanitizeTextGroup(value.poesia, ['testo', 'autore', 'fonte', 'nota']);
  const bibbia = sanitizeTextGroup(value.bibbia, ['testo', 'fonte', 'nota']);
  const saints = Array.isArray(value.santi)
    ? value.santi.map((saint) => {
      if (!isRecord(saint)) return undefined;
      const normalized = {
        nome: normalizeText(saint.nome, 'autore', true) ?? '',
        ruolo: normalizeText(saint.ruolo, 'fonte', true) ?? '',
        anni: normalizeText(saint.anni, 'fonte', true) ?? '',
        biografia: normalizeText(saint.biografia, 'breve_descrizione', true) ?? '',
      };
      return Object.values(normalized).some(Boolean) ? normalized : undefined;
    }).filter((saint): saint is NonNullable<typeof saint> => Boolean(saint)).slice(0, MAX_SAINTS)
    : undefined;

  if (breveDescrizione !== undefined) result.breve_descrizione = breveDescrizione;
  if (citazione) {
    const citationOverride = { ...citazione };
    if (typeof citationOverride.testo === 'string') {
      citationOverride.testo = normalizeEditorialQuoteText(citationOverride.testo);
    }
    const changesQuote = Object.hasOwn(citationOverride, 'testo') || Object.hasOwn(citationOverride, 'autore');
    // Never keep attributing a manually changed quote to the automatic source.
    // A non-empty replacement can still be supplied explicitly in `fonte`.
    if (changesQuote && !Object.hasOwn(citationOverride, 'fonte')) {
      citationOverride.fonte = '';
    }
    result.citazione = citationOverride as EditorialContentOverrides['citazione'];
  }
  if (parola) result.parola_giorno = parola as EditorialContentOverrides['parola_giorno'];
  if (poesia) result.poesia = poesia as EditorialContentOverrides['poesia'];
  if (bibbia) result.bibbia = bibbia as EditorialContentOverrides['bibbia'];
  if (saints?.length) result.santi = saints;

  if (Array.isArray(value.avvenimenti)) {
    const events = value.avvenimenti
      .map((event) => normalizeText(event, 'testo'))
      .filter((event): event is string => Boolean(event))
      .slice(0, MAX_EVENTS);
    // An explicitly empty list is meaningful: it lets the Editor hide the
    // automatically generated events without deleting the whole override row.
    result.avvenimenti = events;
  }

  return result;
}

export function applyEditorialContentOverrides(
  data: DatiTaccuino,
  overrides: EditorialContentOverrides,
): DatiTaccuino {
  return {
    ...data,
    ...(Object.hasOwn(overrides, 'tema_guida') ? { tema_guida: normalizeGuidingTheme(overrides.tema_guida) } : {}),
    ...(Object.hasOwn(overrides, 'breve_descrizione') ? { breve_descrizione: overrides.breve_descrizione ?? '' } : {}),
    ...(overrides.citazione ? { citazione: { ...data.citazione, ...overrides.citazione } } : {}),
    ...(overrides.parola_giorno ? { parola_giorno: { ...data.parola_giorno, ...overrides.parola_giorno } } : {}),
    ...(overrides.avvenimenti ? { avvenimenti: overrides.avvenimenti } : {}),
    ...(overrides.santi ? { santi: overrides.santi } : {}),
    ...(overrides.poesia ? { poesia: { ...data.poesia, ...overrides.poesia } } : {}),
    ...(overrides.bibbia ? { bibbia: { ...data.bibbia, ...overrides.bibbia } } : {}),
  };
}
