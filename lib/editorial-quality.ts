import { EDITORIAL_SECTIONS, type EditorialSectionId } from './editorial-order.ts';
import { isEligiblePoemIdentity } from './poem-eligibility.ts';
import { parseCei2008Reference } from './cei2008-reference.ts';
import { getRenderableDailyTrace, sanitizeDailyTrace, type ManualDayContent } from './manual-day.ts';
import { isValidResolvedSaintList } from './editorial-saint-guards.ts';
import { getAuthorAnniversary, validateAuthorAnniversaryDescription, type AuthorMetadata } from './author-metadata.ts';
import type { GenerationMode } from './generation-control';

export type EditorialQualitySeverity = 'ok' | 'warning' | 'error' | 'incomplete';
export type EditorialQualityIssue = {
  section: EditorialSectionId;
  code: string;
  severity: Exclude<EditorialQualitySeverity, 'ok'>;
  message: string;
  field?: string;
  origin?: 'deterministic' | 'semantic';
};
export type EditorialSectionQuality = {
  section: EditorialSectionId;
  status: EditorialQualitySeverity;
  issues: EditorialQualityIssue[];
};
export type DailyEditorialQuality = {
  sections: EditorialSectionQuality[];
  totals: Record<EditorialQualitySeverity, number>;
};
export type RecentEditorialMusic = { date: string; title: string; author: string };
export type EditorialQualityContext = {
  date: string;
  mode?: GenerationMode;
  recentMusic?: RecentEditorialMusic[];
  musicHistoryStatus?: 'loading' | 'available' | 'unavailable';
  authorMetadata?: AuthorMetadata;
};

const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const words = (value: string) => value.match(/\S+/gu)?.length ?? 0;
const lines = (value: string) => value.split(/\r?\n/u).filter((line) => line.trim()).length;

// Exact identities only: punctuation/accents vary, initials and aliases stay distinct.
export function normalizeEditorialMusicIdentity(value: string) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('it')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function editorialQualityWindowStart(date: string) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 90);
  return day.toISOString().slice(0, 10);
}

export function editorialQualityStatus(issues: EditorialQualityIssue[]): EditorialQualitySeverity {
  if (issues.some((issue) => issue.severity === 'error')) return 'error';
  if (issues.some((issue) => issue.severity === 'warning')) return 'warning';
  if (issues.some((issue) => issue.severity === 'incomplete')) return 'incomplete';
  return 'ok';
}

export function editorialQualityStateLabel(quality: EditorialSectionQuality) {
  if (quality.status === 'error') {
    const count = quality.issues.filter((issue) => issue.severity === 'error').length;
    return `! ${count} ${count === 1 ? 'errore' : 'errori'}`;
  }
  if (quality.status === 'incomplete') return '○ incompleto';
  if (quality.status === 'warning') {
    const count = quality.issues.filter((issue) => issue.severity === 'warning').length;
    return `⚠ ${count} ${count === 1 ? 'controllo' : 'controlli'}`;
  }
  return '✓ OK';
}

export function evaluateDailyEditorialQuality(content: ManualDayContent, context: EditorialQualityContext): DailyEditorialQuality {
  const issues: EditorialQualityIssue[] = [];
  const add = (section: EditorialSectionId, code: string, severity: EditorialQualityIssue['severity'], message: string, field?: string) => {
    issues.push({ section, code, severity, message, ...(field ? { field } : {}), origin: 'deterministic' });
  };
  const required = (section: EditorialSectionId, code: string, value: unknown, message: string, field: string, severity: EditorialQualityIssue['severity'] = 'incomplete') => {
    if (!text(value)) add(section, code, severity, message, field);
  };

  required('author', 'author_missing_name', content.autore_giorno, 'Manca il nome dell’autore.', 'autore_giorno');
  required('author', 'author_missing_description', content.breve_descrizione, 'Manca la breve descrizione.', 'breve_descrizione');
  const description = text(content.breve_descrizione);
  if (description && words(description) < 15) add('author', 'author_description_too_short', 'warning', 'La descrizione è molto breve: verifica che presenti adeguatamente l’autore.', 'breve_descrizione');
  if (words(description) > 120 || description.length > 900) add('author', 'author_description_too_long', 'warning', 'La descrizione è molto lunga per il formato della card.', 'breve_descrizione');
  if (context.mode === 'automatic' && context.authorMetadata && /^(?:Nato|Nata|Scomparso|Scomparsa)\b/iu.test(description)) {
    const anniversary = getAuthorAnniversary(context.date, context.authorMetadata);
    if (anniversary && validateAuthorAnniversaryDescription(description, anniversary, context.authorMetadata.gender).length) {
      add('author', 'author_anniversary_mismatch', 'warning', 'La formula dell’anniversario non coincide con i metadati dell’autore già disponibili.', 'breve_descrizione');
    }
  }

  required('quote', 'quote_missing_text', content.citazione?.testo, 'Manca il testo della citazione.', 'citazione.testo');
  required('quote', 'quote_missing_author', content.citazione?.autore, 'Manca l’autore della citazione.', 'citazione.autore');
  required('quote', 'quote_missing_source', content.citazione?.fonte, 'Manca la fonte della citazione.', 'citazione.fonte');
  const quoteWords = words(text(content.citazione?.testo));
  if (quoteWords > 45) add('quote', 'quote_too_long', 'warning', `La citazione contiene ${quoteWords} parole; il riferimento editoriale è circa 45.`, 'citazione.testo');
  const source = text(content.citazione?.fonte);
  if (/[{}]|<\/?[a-z][^>]*>|(?:"(?:title|source|author)"\s*:)|\b(?:undefined|NaN|object Object)\b/iu.test(source)
    || /^(?:ISBN(?:-1[03])?\s*[:=]?\s*)?[\dXx\s-]{10,}$/u.test(source)) {
    add('quote', 'quote_dirty_source', 'warning', 'La fonte contiene markup, dati tecnici o un ISBN privo di contesto bibliografico.', 'citazione.fonte');
  }

  const word = content.parola_giorno;
  required('word', 'word_missing_text', word?.parola, 'Manca la parola del giorno.', 'parola_giorno.parola');
  required('word', 'word_missing_definition', word?.definizione, 'Manca la definizione.', 'parola_giorno.definizione');
  for (const [field, label] of [['etimologia', 'l’etimologia'], ['esempio', 'l’esempio'], ['nota', 'la nota']] as const) {
    required('word', `word_missing_${field}`, word?.[field], `Manca ${label}.`, `parola_giorno.${field}`, 'warning');
  }
  if (/^(?:null|undefined|placeholder|todo|tbd|n\/?a|lorem ipsum|parola_giorno)$/iu.test(text(word?.parola)) || /[{}<>]/u.test(text(word?.parola))) {
    add('word', 'word_placeholder', 'warning', 'La parola sembra un placeholder o un valore tecnico.', 'parola_giorno.parola');
  }

  const poem = content.poesia;
  required('poem', 'poem_missing_text', poem?.testo, 'Manca il testo della poesia.', 'poesia.testo', 'error');
  required('poem', 'poem_missing_author', poem?.autore, 'Manca l’autore della poesia.', 'poesia.autore', 'error');
  required('poem', 'poem_missing_source', poem?.fonte, 'Manca la fonte bibliografica della poesia.', 'poesia.fonte', 'error');
  if (text(poem?.autore) && !isEligiblePoemIdentity(poem.autore, '')) add('poem', 'poem_anonymous', 'error', 'L’identità dell’autore è anonima o non ammessa dalle guardie poesia.', 'poesia.autore');
  else if (text(poem?.autore) && !isEligiblePoemIdentity(poem.autore, poem.fonte)) add('poem', 'poem_liturgical', 'error', 'La fonte identifica una preghiera o un testo liturgico escluso dalla sezione Poesia.', 'poesia.fonte');
  const poemText = text(poem?.testo);
  const poemLines = lines(poemText);
  if (poemText && poemLines < 5) add('poem', 'poem_too_short', 'warning', poemLines === 4
    ? 'L’estratto contiene 4 versi: può essere valido se costituisce una strofa completa.'
    : `La poesia contiene solo ${poemLines} ${poemLines === 1 ? 'verso' : 'versi'}.`, 'poesia.testo');
  if (poemLines > 10) add('poem', 'poem_too_long', 'warning', `L’estratto contiene ${poemLines} versi; verifica la lunghezza per la card.`, 'poesia.testo');
  if (poemText && words(poemText) < 12) add('poem', 'poem_text_too_short', 'warning', 'Il testo della poesia è estremamente corto.', 'poesia.testo');

  const bible = content.bibbia;
  required('bible', 'bible_missing_text', bible?.testo, 'Manca il testo del passaggio biblico.', 'bibbia.testo');
  required('bible', 'bible_missing_source', bible?.fonte, 'Manca il riferimento biblico.', 'bibbia.fonte');
  const bibleLines = lines(text(bible?.testo));
  if (text(bible?.testo) && bibleLines < 6) add('bible', 'bible_too_short', 'warning', `Il passaggio contiene ${bibleLines} ${bibleLines === 1 ? 'riga esplicita' : 'righe esplicite'}; verifica che l’estratto sia sufficiente.`, 'bibbia.testo');
  if (bibleLines > 16) add('bible', 'bible_too_long', 'warning', `Il passaggio contiene ${bibleLines} righe esplicite; verifica la lunghezza per la card.`, 'bibbia.testo');
  if (text(bible?.fonte) && !parseCei2008Reference(bible.fonte)) add('bible', 'bible_invalid_reference', 'warning', 'Il riferimento non è normalizzabile dal parser CEI 2008 esistente.', 'bibbia.fonte');

  if (!isValidResolvedSaintList(content.santi, true)) add('saints', 'saint_missing', 'incomplete', 'Manca il santo del giorno.', 'santi');
  else content.santi.forEach((saint, index) => {
    const prefix = content.santi.length > 1 ? `Santo ${index + 1}: ` : '';
    required('saints', 'saint_missing_name', saint.nome, `${prefix}manca il nome.`, `santi.${index}.nome`);
    required('saints', 'saint_missing_biography', saint.biografia, `${prefix}manca la biografia.`, `santi.${index}.biografia`);
    required('saints', 'saint_missing_role', saint.ruolo, `${prefix}manca il ruolo.`, `santi.${index}.ruolo`, 'warning');
    if (!/\barcangel[oi]\b/iu.test(text(saint.ruolo))) required('saints', 'saint_missing_years', saint.anni, `${prefix}mancano le indicazioni cronologiche.`, `santi.${index}.anni`, 'warning');
  });

  const events = (content.avvenimenti ?? []).map(text).filter(Boolean);
  if (!events.length) add('events', 'event_missing', 'incomplete', 'Non ci sono avvenimenti compilati.', 'avvenimenti');
  const eventKeys = new Set<string>();
  (content.avvenimenti ?? []).forEach((event, index) => {
    if (!text(event)) return;
    const field = `avvenimenti.${index}`;
    if (!/\b\d{4}\b/u.test(event)) add('events', 'event_missing_year', 'warning', `Avvenimento ${index + 1}: manca un anno a quattro cifre.`, field);
    const key = normalizeEditorialMusicIdentity(event);
    if (eventKeys.has(key)) add('events', 'event_duplicate', 'warning', `Avvenimento ${index + 1}: il testo è duplicato.`, field);
    eventKeys.add(key);
    if (words(event) < 6) add('events', 'event_too_short', 'warning', `Avvenimento ${index + 1}: il testo è molto breve o generico.`, field);
  });
  if (events.length > 6) add('events', 'event_too_many', 'warning', `${events.length} avvenimenti: verifica che la selezione resti leggibile.`, 'avvenimenti');

  const trace = content.traccia_giorno;
  if (trace?.enabled) {
    required('trace', 'trace_missing_title', trace.title, 'Manca il titolo della Traccia.', 'traccia_giorno.title', 'error');
    if (!getRenderableDailyTrace({ ...trace, title: text(trace.title) || 'Traccia' })) add('trace', 'trace_missing_image', 'error', 'L’immagine della Traccia manca o non è renderizzabile secondo il validator esistente.', 'traccia_giorno.imageUrl');
    for (const [field, label] of [['source', 'la fonte'], ['type', 'il tipo'], ['dateLabel', 'la data esposta']] as const) {
      required('trace', `trace_missing_${field === 'dateLabel' ? 'date_label' : field}`, trace[field], `Manca ${label} della Traccia.`, `traccia_giorno.${field}`, 'warning');
    }
    if (/\b(?:gallica|europeana|commons|wikimedia)\b/iu.test(text(trace.source)) && !sanitizeDailyTrace(trace).linkUrl) add('trace', 'trace_missing_source_link', 'warning', 'Manca un link valido alla scheda del provider esterno.', 'traccia_giorno.linkUrl');
  }

  required('music', 'music_missing_track', content.musica?.brano, 'Manca il brano musicale.', 'musica.brano');
  required('music', 'music_missing_author', content.musica?.autore, 'Manca l’autore o compositore.', 'musica.autore');
  const musicTitle = normalizeEditorialMusicIdentity(text(content.musica?.brano));
  const musicAuthor = normalizeEditorialMusicIdentity(text(content.musica?.autore));
  if (context.musicHistoryStatus === 'unavailable') add('music', 'music_history_unavailable', 'warning', 'Lo storico musicale non è disponibile; il controllo delle ripetizioni non è stato eseguito.');
  const today = Date.parse(`${context.date}T00:00:00Z`);
  const history = (context.recentMusic ?? []).map((entry) => ({ ...entry, days: (today - Date.parse(`${entry.date}T00:00:00Z`)) / 86_400_000 }))
    .filter((entry) => Number.isInteger(entry.days) && entry.days > 0 && entry.days <= 90);
  if (musicAuthor) {
    const sameAuthor = history.filter((entry) => normalizeEditorialMusicIdentity(entry.author) === musicAuthor);
    const sameTrack = musicTitle ? sameAuthor.filter((entry) => normalizeEditorialMusicIdentity(entry.title) === musicTitle).sort((a, b) => a.days - b.days) : [];
    if (sameTrack.length) add('music', 'music_recent_track', 'warning', `Questo brano dello stesso autore è già stato usato ${sameTrack[0].days} ${sameTrack[0].days === 1 ? 'giorno' : 'giorni'} fa.`, 'musica.brano');
    const month = sameAuthor.filter((entry) => entry.days <= 30);
    if (month.length) add('music', 'music_recent_composer', 'warning', `Lo stesso compositore/autore è comparso ${month.length} ${month.length === 1 ? 'volta' : 'volte'} negli ultimi 30 giorni.`, 'musica.autore');
    if (sameAuthor.length >= 4) add('music', 'music_frequent_composer', 'warning', `Lo stesso compositore/autore ricorre ${sameAuthor.length} volte negli ultimi 90 giorni.`, 'musica.autore');
  }

  if (context.mode === 'manual') required('art', 'art_missing_keyword', content.keyword_arte_en, 'Manca la keyword richiesta per cercare l’opera del giorno nella giornata manuale.', 'keyword_arte_en');

  const sections = EDITORIAL_SECTIONS.map(({ id }): EditorialSectionQuality => {
    const sectionIssues = issues.filter((issue) => issue.section === id);
    return { section: id, status: editorialQualityStatus(sectionIssues), issues: sectionIssues };
  });
  const totals = { ok: 0, warning: 0, error: 0, incomplete: 0 };
  sections.forEach((section) => { totals[section.status] += 1; });
  return { sections, totals };
}
