import { isValidIsoDate, sanitizeManualDayContent, type ManualDayContent } from './manual-day.ts';

export type EditorialDossier = {
  schemaVersion: 1;
  date: string;
  theme: string;
  content: ManualDayContent;
};

export function parseEditorialDossier(json: string, selectedDate: string): EditorialDossier {
  let value: unknown;
  try { value = JSON.parse(json); } catch { throw new Error('JSON non valido.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Dossier non valido.');
  const record = value as Record<string, unknown>;
  if (record.schemaVersion !== 1) throw new Error('schemaVersion deve essere 1.');
  if (typeof record.date !== 'string' || !isValidIsoDate(record.date)) throw new Error('Data del dossier non valida.');
  if (record.date !== selectedDate) throw new Error('La data del dossier è diversa dalla data selezionata nell’Editor.');
  if (!record.content || typeof record.content !== 'object' || Array.isArray(record.content)) throw new Error('content mancante o non valido.');
  return {
    schemaVersion: 1, date: record.date,
    theme: typeof record.theme === 'string' ? record.theme.trim() : '',
    content: sanitizeManualDayContent(record.content),
  };
}

export function exportEditorialDossier(date: string, theme: string, content: ManualDayContent): string {
  if (!isValidIsoDate(date)) throw new Error('Data non valida.');
  return JSON.stringify({ schemaVersion: 1, date, theme, content: sanitizeManualDayContent(content) }, null, 2);
}

// Protection is invoked only by the explicit activation action; saving stays separate.
export async function activateEditorialDossier(dossier: EditorialDossier, date: string, isManual: boolean, protect: () => Promise<boolean>, apply: (content: ManualDayContent) => void): Promise<boolean> {
  const validated = parseEditorialDossier(exportEditorialDossier(dossier.date, dossier.theme, dossier.content), date);
  if (!isManual && !await protect()) return false;
  apply(validated.content);
  return true;
}
