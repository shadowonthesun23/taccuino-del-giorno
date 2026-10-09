import { isValidIsoDate, sanitizeManualDayContent, type ManualDayContent } from './manual-day.ts';
import { evaluateDailyEditorialQuality, editorialQualitySeverityLabel, type DailyEditorialQuality, type EditorialQualityContext } from './editorial-quality.ts';
import { EDITORIAL_SECTIONS } from './editorial-order.ts';
import { normalizeGuidingTheme } from './guiding-theme.ts';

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
    theme: normalizeGuidingTheme(record.theme) ?? '',
    content: sanitizeManualDayContent({ ...record.content, tema_guida: normalizeGuidingTheme(record.theme) }),
  };
}

export function exportEditorialDossier(date: string, content: ManualDayContent): string {
  if (!isValidIsoDate(date)) throw new Error('Data non valida.');
  // V1 has one wire location for the title: top-level theme, not content.tema_guida.
  const { tema_guida, ...dossierContent } = sanitizeManualDayContent(content);
  return JSON.stringify({ schemaVersion: 1, date, theme: tema_guida ?? '', content: dossierContent }, null, 2);
}

// Explicit editorial fields only. This is printable prose for manual review,
// not the JSON export or a serialization of context, media or internal state.
export function buildEditorialReviewText(content: ManualDayContent, context: EditorialQualityContext, quality: DailyEditorialQuality = evaluateDailyEditorialQuality(content, context)): string {
  const readable = (value: unknown) => typeof value === 'string' ? value.trim()
    .replace(/\bhttps?:\/\/\S+/giu, '[link omesso]')
    .replace(/\bdata:(?:image|audio|video|application|text)\/[^\s]+/giu, '[dato omesso]') || '(non compilato)' : '(non compilato)';
  const field = (label: string, value: unknown) => `${label}: ${readable(value)}`;
  const blocks = [
    `DAY ATLAS — REVISIONE EDITORIALE\nData: ${readable(context.date)}${context.theme ? `\nTema: ${readable(context.theme)}` : ''}`,
    `FIGURA DEL GIORNO\n${readable(content.autore_giorno)}\n${readable(content.breve_descrizione)}`,
    `CITAZIONE\n${readable(content.citazione?.testo)}\n${field('Autore', content.citazione?.autore)}\n${field('Fonte', content.citazione?.fonte)}`,
    `PAROLA\n${readable(content.parola_giorno?.parola)}\n${field('Definizione', content.parola_giorno?.definizione)}\n${field('Etimologia', content.parola_giorno?.etimologia)}\n${field('Esempio', content.parola_giorno?.esempio)}\n${field('Nota', content.parola_giorno?.nota)}`,
    `POESIA\n${field('Titolo/fonte', content.poesia?.fonte)}\n${field('Autore', content.poesia?.autore)}\nTesto:\n${readable(content.poesia?.testo)}\n${field('Nota', content.poesia?.nota)}`,
    `BIBBIA\n${field('Riferimento', content.bibbia?.fonte)}\nTesto:\n${readable(content.bibbia?.testo)}\n${field('Nota', content.bibbia?.nota)}`,
    `SANTO\n${content.santi?.length ? content.santi.map((saint) => `${readable(saint.nome)}\n${field('Ruolo', saint.ruolo)}\n${field('Anni', saint.anni)}\n${field('Biografia', saint.biografia)}`).join('\n\n') : '(non compilato)'}`,
    `ACCADDE OGGI\n${content.avvenimenti?.length ? content.avvenimenti.map((event) => `- ${readable(event)}`).join('\n') : '(non compilato)'}`,
    `TRACCIA DEL GIORNO\n${content.traccia_giorno?.enabled ? [readable(content.traccia_giorno.title), field('Tipo', content.traccia_giorno.type), field('Data', content.traccia_giorno.dateLabel), field('Fonte', content.traccia_giorno.source), field('Descrizione', content.traccia_giorno.description), field('Credit', content.traccia_giorno.credit)].join('\n') : 'Non attiva.'}`,
    `MUSICA\n${field('Brano', content.musica?.brano)}\n${field('Autore/compositore', content.musica?.autore)}\n${field('Genere dichiarato', content.musica?.genere)}\n${field('Motivo', content.musica?.motivo)}`,
    `ARTE\n${field('Indicazione visiva', content.keyword_arte_en)}`,
  ];
  const findings = quality.sections.flatMap((section) => section.issues.map((issue) => {
    const label = EDITORIAL_SECTIONS.find(({ id }) => id === section.section)?.label ?? section.section;
    return `- ${label} — ${editorialQualitySeverityLabel(issue.severity)}: ${readable(issue.message)}`;
  }));
  const historyStatus = context.historyStatus ?? context.musicHistoryStatus;
  if (historyStatus === 'unavailable') findings.push('- Storico non disponibile: i controlli locali restano attivi; le ripetizioni non sono state verificate.');
  if (historyStatus === 'loading') findings.push('- Controllo dello storico ancora in corso.');
  blocks.push(`CONTROLLI AUTOMATICI\n${findings.length ? findings.join('\n') : 'Nessun rilievo nei controlli disponibili.'}`);
  return blocks.join('\n\n');
}

// Protection is invoked only by the explicit activation action; saving stays separate.
export async function activateEditorialDossier(dossier: EditorialDossier, date: string, isManual: boolean, protect: () => Promise<boolean>, apply: (content: ManualDayContent) => void): Promise<boolean> {
  const validated = parseEditorialDossier(JSON.stringify(dossier), date);
  if (!isManual && !await protect()) return false;
  apply(validated.content);
  return true;
}
