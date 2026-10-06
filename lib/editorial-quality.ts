import { EDITORIAL_SECTIONS, type EditorialSectionId } from './editorial-order.ts';
import { isEligiblePoemIdentity } from './poem-eligibility.ts';
import { parseCei2008Reference } from './cei2008-reference.ts';
import { getRenderableDailyTrace, sanitizeDailyTrace, type ManualDayContent } from './manual-day.ts';
import { isValidResolvedSaintList } from './editorial-saint-guards.ts';
import { getAuthorAnniversary, validateAuthorAnniversaryDescription, type AuthorMetadata } from './author-metadata.ts';
import type { GenerationMode } from './generation-control';
import { evaluateMusicHistory, musicHistoryWindowStart, type RecentMusicHistoryEntry } from './music-history.ts';
import { normalizePoemText } from './poem-history.ts';
import { GENERIC_DAILY_WORDS } from './editorial-rules.ts';
import { editorialDaysAgo, formatEditorialHistoryDate, isEditorialPlaceholder, isGenericEditorialProse, isGenericEtymology, isTautologicalDefinition, normalizeEditorialIdentity, parseEditorialTraceDates, repeatsDefinition, significantEditorialWords } from './editorial-heuristics.ts';
import type { EditorialQualityHistory } from './editorial-quality-history.ts';
export { normalizeEditorialMusicIdentity } from './music-history.ts';

export type EditorialQualitySeverity = 'ok' | 'warning' | 'error' | 'incomplete' | 'suggestion';
export type EditorialQualityCategory = 'integrity' | 'editorial' | 'history' | 'coherence';
export type EditorialQualityIssue = {
  section: EditorialSectionId;
  code: string;
  severity: Exclude<EditorialQualitySeverity, 'ok'>;
  message: string;
  field?: string;
  origin?: 'deterministic' | 'semantic';
  category?: EditorialQualityCategory;
};
export type EditorialSectionQuality = {
  section: EditorialSectionId;
  status: EditorialQualitySeverity;
  issues: EditorialQualityIssue[];
  signals?: { dateLinked: boolean };
};
export type DailyEditorialQuality = {
  sections: EditorialSectionQuality[];
  totals: Record<EditorialQualitySeverity, number>;
  categoryTotals: Record<EditorialQualityCategory, number>;
};
export type RecentEditorialMusic = RecentMusicHistoryEntry;
export type EditorialQualityContext = Partial<Omit<EditorialQualityHistory, 'date' | 'recentMusic'>> & {
  date: string;
  mode?: GenerationMode;
  recentMusic?: RecentEditorialMusic[];
  musicHistoryStatus?: 'loading' | 'available' | 'unavailable';
  historyStatus?: 'loading' | 'available' | 'unavailable';
  theme?: string;
  authorMetadata?: AuthorMetadata;
};

const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const words = (value: string) => value.match(/\S+/gu)?.length ?? 0;
const lines = (value: string) => value.split(/\r?\n/u).filter((line) => line.trim()).length;

export function editorialQualityWindowStart(date: string) {
  return musicHistoryWindowStart(date);
}

export function editorialQualityStatus(issues: EditorialQualityIssue[]): EditorialQualitySeverity {
  if (issues.some((issue) => issue.severity === 'error')) return 'error';
  if (issues.some((issue) => issue.severity === 'warning')) return 'warning';
  if (issues.some((issue) => issue.severity === 'incomplete')) return 'incomplete';
  if (issues.some((issue) => issue.severity === 'suggestion')) return 'suggestion';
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
  if (quality.status === 'suggestion') return '◇ suggerimento';
  return '✓ OK';
}

export function editorialQualitySeverityLabel(severity: EditorialQualityIssue['severity']) {
  return { error: 'Errore', warning: 'Da controllare', incomplete: 'Incompleto', suggestion: 'Suggerimento editoriale' }[severity];
}

export const EDITORIAL_QUALITY_CATEGORY_LABELS: Record<EditorialQualityCategory, string> = {
  integrity: 'integrità', editorial: 'qualità', history: 'storico', coherence: 'coerenza',
};

export function evaluateDailyEditorialQuality(content: ManualDayContent, context: EditorialQualityContext): DailyEditorialQuality {
  const issues: EditorialQualityIssue[] = [];
  const add = (section: EditorialSectionId, code: string, severity: EditorialQualityIssue['severity'], message: string, field?: string, category: EditorialQualityCategory = 'integrity') => {
    issues.push({ section, code, severity, message, ...(field ? { field } : {}), origin: 'deterministic', category });
  };
  const required = (section: EditorialSectionId, code: string, value: unknown, message: string, field: string, severity: EditorialQualityIssue['severity'] = 'incomplete') => {
    if (!text(value)) add(section, code, severity, message, field);
  };
  const recent = <T extends { date: string }>(entries: T[] | undefined, window = 90) => (entries ?? [])
    .filter((entry) => { const days = editorialDaysAgo(context.date, entry.date); return days !== null && days <= window; })
    .sort((left, right) => right.date.localeCompare(left.date));
  const checkNote = (section: EditorialSectionId, code: string, value: unknown, field: string) => {
    if (isGenericEditorialProse(text(value))) add(section, code, 'warning', 'La nota usa formule molto generiche: verifica che aggiunga un’immagine, un dettaglio o un collegamento concreto.', field, 'editorial');
  };

  required('author', 'author_missing_name', content.autore_giorno, 'Manca il nome della figura.', 'autore_giorno');
  required('author', 'author_missing_description', content.breve_descrizione, 'Manca la breve descrizione.', 'breve_descrizione');
  const description = text(content.breve_descrizione);
  if (description && words(description) < 15) add('author', 'author_description_too_short', 'warning', 'La descrizione è molto breve: verifica che presenti adeguatamente la figura.', 'breve_descrizione', 'editorial');
  else if (isGenericEditorialProse(description)) add('author', 'author_description_generic', 'warning', 'La descrizione presenta la figura con formule generiche: verifica che contenga opere, luoghi o tratti riconoscibili.', 'breve_descrizione', 'editorial');
  if (words(description) > 120 || description.length > 900) add('author', 'author_description_too_long', 'suggestion', 'La descrizione è molto lunga per il formato della card.', 'breve_descrizione', 'editorial');
  const authorKey = normalizeEditorialIdentity(text(content.autore_giorno));
  const previousAuthor = authorKey ? recent(context.recentAuthors, 14).find((entry) => normalizeEditorialIdentity(entry.author) === authorKey) : undefined;
  if (previousAuthor) add('author', 'author_recent_repeat', 'warning', `L’autore è già apparso il ${formatEditorialHistoryDate(previousAuthor.date)}. La ripetizione può essere intenzionale.`, 'autore_giorno', 'history');
  if (context.mode === 'automatic' && context.authorMetadata && /^(?:Nato|Nata|Scomparso|Scomparsa)\b/iu.test(description)) {
    const anniversary = getAuthorAnniversary(context.date, context.authorMetadata);
    if (anniversary && validateAuthorAnniversaryDescription(description, anniversary, context.authorMetadata.gender).length) {
      add('author', 'author_anniversary_mismatch', 'warning', 'La formula dell’anniversario non coincide con i metadati della figura già disponibili.', 'breve_descrizione');
    }
  }

  required('quote', 'quote_missing_text', content.citazione?.testo, 'Manca il testo della citazione.', 'citazione.testo');
  required('quote', 'quote_missing_author', content.citazione?.autore, 'Manca l’autore della citazione.', 'citazione.autore');
  required('quote', 'quote_missing_source', content.citazione?.fonte, 'Manca la fonte della citazione.', 'citazione.fonte');
  const quoteWords = words(text(content.citazione?.testo));
  if (quoteWords > 45) add('quote', 'quote_too_long', 'suggestion', `La citazione contiene ${quoteWords} parole; circa 45 è un riferimento di impaginazione: verifica la resa della card preservando il testo autentico.`, 'citazione.testo', 'editorial');
  const source = text(content.citazione?.fonte);
  if (/[{}]|<\/?[a-z][^>]*>|(?:"(?:title|source|author)"\s*:)|\b(?:undefined|NaN|object Object)\b/iu.test(source)
    || /^(?:ISBN(?:-1[03])?\s*[:=]?\s*)?[\dXx\s-]{10,}$/u.test(source)) {
    add('quote', 'quote_dirty_source', 'warning', 'La fonte contiene markup, dati tecnici o un ISBN privo di contesto bibliografico.', 'citazione.fonte');
  }
  const sourceKey = normalizeEditorialIdentity(source);
  if (/^(?:opera|scritti|aforismi|internet|web|citazione|raccolta)$/u.test(sourceKey)) add('quote', 'quote_vague_source', 'warning', 'La fonte è troppo vaga: indica un titolo o un riferimento bibliografico più preciso.', 'citazione.fonte', 'editorial');
  const quoteAuthorKey = normalizeEditorialIdentity(text(content.citazione?.autore));
  if (authorKey && quoteAuthorKey && authorKey !== quoteAuthorKey) add('quote', 'quote_author_mismatch', 'warning', 'L’autore della citazione è diverso dalla figura del giorno: verifica che la scelta sia intenzionale.', 'citazione.autore', 'coherence');
  const quoteKey = normalizeEditorialIdentity(text(content.citazione?.testo));
  const previousQuote = quoteKey ? recent(context.recentQuotes).find((entry) => entry.textKey === quoteKey) : undefined;
  if (previousQuote) add('quote', 'quote_recent_repeat', 'warning', `La citazione è già comparsa il ${formatEditorialHistoryDate(previousQuote.date)} (confronto dopo normalizzazione tipografica).`, 'citazione.testo', 'history');

  const word = content.parola_giorno;
  required('word', 'word_missing_text', word?.parola, 'Manca la parola del giorno.', 'parola_giorno.parola');
  required('word', 'word_missing_definition', word?.definizione, 'Manca la definizione.', 'parola_giorno.definizione');
  for (const [field, label] of [['etimologia', 'l’etimologia'], ['esempio', 'l’esempio'], ['nota', 'la nota']] as const) {
    required('word', `word_missing_${field}`, word?.[field], `Manca ${label}.`, `parola_giorno.${field}`, 'warning');
  }
  if (isEditorialPlaceholder(text(word?.parola)) || /[{}<>]/u.test(text(word?.parola))) {
    add('word', 'word_placeholder', 'warning', 'La parola sembra un placeholder o un valore tecnico.', 'parola_giorno.parola');
  } else {
    const wordKey = normalizeEditorialIdentity(text(word?.parola));
    if (GENERIC_DAILY_WORDS.has(wordKey)) add('word', 'word_generic', 'warning', 'La parola è molto ampia e frequente: verifica che sia la scelta più precisa disponibile.', 'parola_giorno.parola', 'editorial');
    const themeKey = normalizeEditorialIdentity(text(context.theme)).split(' ').filter((token) => !['il', 'lo', 'la', 'l', 'un', 'una', 'di', 'del', 'della'].includes(token)).join(' ');
    if (wordKey && themeKey && wordKey === themeKey) add('word', 'word_matches_theme', 'warning', 'La parola coincide quasi esattamente con il tema: verifica che introduca una sfumatura più precisa.', 'parola_giorno.parola', 'coherence');
    const previousWord = wordKey ? recent(context.recentWords).find((entry) => normalizeEditorialIdentity(entry.word) === wordKey) : undefined;
    if (previousWord) add('word', 'word_recent_repeat', 'warning', `La parola «${text(word?.parola)}» è già comparsa il ${formatEditorialHistoryDate(previousWord.date)}.`, 'parola_giorno.parola', 'history');
    if (isTautologicalDefinition(text(word?.parola), text(word?.definizione))) add('word', 'word_tautological_definition', 'warning', 'La definizione ripete il lemma senza aggiungere una spiegazione riconoscibile.', 'parola_giorno.definizione', 'editorial');
  }
  if (isGenericEtymology(text(word?.etimologia))) add('word', 'word_generic_etymology', 'warning', 'L’etimologia indica solo un’origine generica: verifica il lemma di partenza e il passaggio linguistico.', 'parola_giorno.etimologia', 'editorial');
  if (repeatsDefinition(text(word?.definizione), text(word?.esempio))) add('word', 'word_example_repeats_definition', 'warning', 'L’esempio ripete quasi soltanto la definizione: verifica che mostri la parola in uso.', 'parola_giorno.esempio', 'editorial');
  checkNote('word', 'word_generic_note', word?.nota, 'parola_giorno.nota');

  const poem = content.poesia;
  required('poem', 'poem_missing_text', poem?.testo, 'Manca il testo della poesia.', 'poesia.testo', 'error');
  required('poem', 'poem_missing_author', poem?.autore, 'Manca l’autore della poesia.', 'poesia.autore', 'error');
  required('poem', 'poem_missing_source', poem?.fonte, 'Manca la fonte bibliografica della poesia.', 'poesia.fonte', 'error');
  if (text(poem?.autore) && !isEligiblePoemIdentity(poem.autore, '')) add('poem', 'poem_anonymous', 'error', 'L’identità dell’autore è anonima o non ammessa dalle guardie poesia.', 'poesia.autore');
  else if (text(poem?.autore) && !isEligiblePoemIdentity(poem.autore, poem.fonte)) add('poem', 'poem_liturgical', 'error', 'La fonte identifica una preghiera o un testo liturgico escluso dalla sezione Poesia.', 'poesia.fonte');
  const poemText = text(poem?.testo);
  const poemLines = lines(poemText);
  if (poemText && poemLines < 4 && words(poemText) < 12) add('poem', 'poem_text_too_short', 'warning', 'Il testo della poesia è estremamente corto: verifica che l’estratto sia completo.', 'poesia.testo', 'editorial');
  else if (poemText && poemLines < 4) add('poem', 'poem_line_breaks_uncertain', 'suggestion', 'Il testo ha pochi a capo: il numero di versi non è affidabile. Verifica la formattazione e la continuità dell’estratto.', 'poesia.testo', 'editorial');
  // Four lines can be a natural stanza. Longer selections are layout advice,
  // not evidence that an authentic poem is editorially wrong.
  if (poemLines > 10) add('poem', 'poem_too_long', 'warning', `L’estratto contiene ${poemLines} versi; 5–10 è il riferimento preferito, senza essere un limite assoluto: verifica la resa della card.`, 'poesia.testo', 'editorial');
  const poetKey = normalizePoemText(poem?.autore);
  const poemSourceKey = normalizePoemText(poem?.fonte);
  const samePoet = poetKey ? recent(context.recentPoems).filter((entry) => normalizePoemText(entry.author) === poetKey) : [];
  const sameWork = poemSourceKey ? samePoet.find((entry) => normalizePoemText(entry.source) === poemSourceKey) : undefined;
  if (sameWork) add('poem', 'poem_recent_work', 'warning', `La stessa poesia/fonte di ${text(poem?.autore)} è già stata usata il ${formatEditorialHistoryDate(sameWork.date)}.`, 'poesia.fonte', 'history');
  const samePoet30 = samePoet.filter((entry) => editorialDaysAgo(context.date, entry.date)! <= 30);
  if (samePoet30.length >= 2) add('poem', 'poem_frequent_author', 'warning', `È la ${samePoet30.length === 2 ? 'terza' : `${samePoet30.length + 1}ª`} presenza di ${text(poem?.autore)} negli ultimi 30 giorni.${editorialDaysAgo(context.date, samePoet30[0].date)! <= 7 ? ` Lo stesso autore è già comparso il ${formatEditorialHistoryDate(samePoet30[0].date)}.` : ''} Un’opera diversa può essere una scelta intenzionale.`, 'poesia.autore', 'history');
  else if (samePoet[0] && editorialDaysAgo(context.date, samePoet[0].date)! <= 7) add('poem', 'poem_recent_author', 'warning', `Lo stesso autore è già comparso il ${formatEditorialHistoryDate(samePoet[0].date)}. Un’opera diversa può essere una scelta intenzionale.`, 'poesia.autore', 'history');
  checkNote('poem', 'poem_generic_note', poem?.nota, 'poesia.nota');

  const bible = content.bibbia;
  required('bible', 'bible_missing_text', bible?.testo, 'Manca il testo del passaggio biblico.', 'bibbia.testo');
  required('bible', 'bible_missing_source', bible?.fonte, 'Manca il riferimento biblico.', 'bibbia.fonte');
  const bibleText = text(bible?.testo);
  const bibleLines = lines(bibleText);
  const bibleWords = words(bibleText);
  const bibleSentences = bibleText.split(/[.!?]+/u).filter((sentence) => /\p{L}/u.test(sentence)).length;
  const bibleReference = parseCei2008Reference(text(bible?.fonte));
  const verseSpan = bibleReference ? bibleReference.verseEnd - bibleReference.verseStart + 1 : null;
  if (bibleText && (bibleWords < 12 || (bibleLines < 6 && bibleWords < 35 && bibleSentences < 3 && (verseSpan === null || verseSpan >= 3)))) {
    add('bible', 'bible_too_short', 'warning', `Il passaggio è molto breve (${bibleWords} parole)${verseSpan !== null && verseSpan >= 3 ? ` rispetto ai ${verseSpan} versetti del riferimento` : ''}: verifica che sia completo e significativo.`, 'bibbia.testo', 'editorial');
  }
  if (bibleLines > 16 && bibleWords > 300) add('bible', 'bible_too_long', 'suggestion', 'Il passaggio è esteso: verifica la resa della card preservando il testo completo.', 'bibbia.testo', 'editorial');
  if (text(bible?.fonte) && !bibleReference) add('bible', 'bible_invalid_reference', 'warning', 'Il riferimento non è normalizzabile dal parser CEI 2008 esistente.', 'bibbia.fonte');
  checkNote('bible', 'bible_generic_note', bible?.nota, 'bibbia.nota');

  if (!isValidResolvedSaintList(content.santi, true)) add('saints', 'saint_missing', 'incomplete', 'Manca il santo del giorno.', 'santi');
  const saintKeys = new Set<string>();
  if (Array.isArray(content.santi)) content.santi.forEach((saint, index) => {
    const prefix = content.santi.length > 1 ? `Santo ${index + 1}: ` : '';
    required('saints', 'saint_missing_name', saint.nome, `${prefix}manca il nome.`, `santi.${index}.nome`);
    required('saints', 'saint_missing_biography', saint.biografia, `${prefix}manca la biografia.`, `santi.${index}.biografia`);
    required('saints', 'saint_missing_role', saint.ruolo, `${prefix}manca il ruolo.`, `santi.${index}.ruolo`, 'warning');
    if (!/\barcangel[oi]\b/iu.test(`${text(saint.ruolo)} ${text(saint.nome)}`)) required('saints', 'saint_missing_years', saint.anni, `${prefix}mancano le indicazioni cronologiche.`, `santi.${index}.anni`, 'warning');
    const nameKey = normalizeEditorialIdentity(text(saint.nome));
    if (nameKey && saintKeys.has(nameKey)) add('saints', 'saint_duplicate', 'warning', `${prefix}il santo è duplicato nello stesso elenco.`, `santi.${index}.nome`);
    if (nameKey) saintKeys.add(nameKey);
    const biography = text(saint.biografia);
    const roleKey = normalizeEditorialIdentity(text(saint.ruolo));
    const biographyKey = normalizeEditorialIdentity(biography);
    const biographyWithoutName = nameKey && biographyKey.startsWith(`${nameKey} `) ? biographyKey.slice(nameKey.length + 1).replace(/^e /u, '') : biographyKey;
    if (roleKey && biographyWithoutName === roleKey) add('saints', 'saint_biography_repeats_role', 'warning', `${prefix}la biografia coincide con il ruolo e non aggiunge elementi biografici.`, `santi.${index}.biografia`, 'editorial');
    else if (biography && !isEditorialPlaceholder(biography) && (words(biography) < 6 || isGenericEditorialProse(biography))) add('saints', 'saint_biography_generic', 'warning', `${prefix}la biografia è molto breve o generica: verifica che presenti fatti riconoscibili.`, `santi.${index}.biografia`, 'editorial');
    const years = text(saint.anni).match(/\b(\d{3,4})(?:\/\d{3,4})?\s*[–—-]\s*(\d{3,4})\b/u);
    if (years && Number(years[1]) > Number(years[2]) && !/a\.?\s*c\.?/iu.test(text(saint.anni))) add('saints', 'saint_inverted_years', 'warning', `${prefix}le indicazioni cronologiche sembrano invertite.`, `santi.${index}.anni`);
  });

  const events = (content.avvenimenti ?? []).map(text).filter(Boolean);
  if (!events.length) add('events', 'event_missing', 'incomplete', 'Non ci sono avvenimenti compilati.', 'avvenimenti');
  const eventKeys = new Set<string>();
  const historicalEvents = recent(context.recentEvents, 30);
  (content.avvenimenti ?? []).forEach((event, index) => {
    if (!text(event)) return;
    const field = `avvenimenti.${index}`;
    const leadingYear = text(event).match(/^(\d{1,4})\s*(a\.?\s*c\.?)?\s*[:—–-]/iu);
    if (!leadingYear && !/\b\d{4}\b/u.test(event)) add('events', 'event_missing_year', 'warning', `Avvenimento ${index + 1}: manca un anno riconoscibile.`, field);
    if (leadingYear && !leadingYear[2] && Number(leadingYear[1]) > Number(context.date.slice(0, 4))) add('events', 'event_future_year', 'warning', `Avvenimento ${index + 1}: l’anno ${leadingYear[1]} è futuro rispetto alla giornata.`, field);
    const key = normalizeEditorialIdentity(event);
    if (eventKeys.has(key)) add('events', 'event_duplicate', 'warning', `Avvenimento ${index + 1}: il testo è duplicato.`, field);
    eventKeys.add(key);
    if (words(event) < 6) add('events', 'event_too_short', 'warning', `Avvenimento ${index + 1}: il testo è molto breve o generico.`, field, 'editorial');
    const previousEvent = historicalEvents.find((entry) => entry.textKeys.includes(key));
    if (key && previousEvent) add('events', 'event_recent_repeat', 'warning', `Avvenimento ${index + 1}: lo stesso testo, anche normalizzando la tipografia, è già comparso il ${formatEditorialHistoryDate(previousEvent.date)}.`, field, 'history');
  });
  if (events.length > 6) add('events', 'event_too_many', 'warning', `${events.length} avvenimenti: verifica che la selezione resti leggibile.`, 'avvenimenti', 'editorial');

  const trace = content.traccia_giorno;
  let dateLinked = false;
  if (trace?.enabled) {
    required('trace', 'trace_missing_title', trace.title, 'Manca il titolo della Traccia.', 'traccia_giorno.title', 'error');
    if (!getRenderableDailyTrace({ ...trace, title: text(trace.title) || 'Traccia' })) add('trace', 'trace_missing_image', 'error', 'L’immagine della Traccia manca o non è renderizzabile secondo il validator esistente.', 'traccia_giorno.imageUrl');
    for (const [field, label] of [['source', 'la fonte'], ['type', 'il tipo'], ['dateLabel', 'la data esposta']] as const) {
      required('trace', `trace_missing_${field === 'dateLabel' ? 'date_label' : field}`, trace[field], `Manca ${label} della Traccia.`, `traccia_giorno.${field}`, 'warning');
    }
    if (/\b(?:gallica|europeana|commons|wikimedia)\b/iu.test(text(trace.source)) && !sanitizeDailyTrace(trace).linkUrl) add('trace', 'trace_missing_source_link', 'warning', 'Manca un link valido alla scheda del provider esterno.', 'traccia_giorno.linkUrl');
    const traceDates = parseEditorialTraceDates(text(trace.dateLabel));
    dateLinked = traceDates.some(({ day, month }) => day === Number(context.date.slice(8, 10)) && month === Number(context.date.slice(5, 7)));
    if (traceDates.length && !dateLinked) add('trace', 'trace_date_mismatch', 'warning', 'La data indicata nella Traccia non coincide con il giorno/mese della giornata: verifica il legame con un evento o con la figura.', 'traccia_giorno.dateLabel', 'coherence');
    else if (text(trace.dateLabel) && !dateLinked) add('trace', 'trace_date_link_unclear', 'suggestion', 'Il collegamento diretto alla data non emerge dalla dateLabel; verifica che la Traccia sia legata a un evento o alla figura.', 'traccia_giorno.dateLabel', 'coherence');
    const providerFromSource = /\bgallica\b/iu.test(text(trace.source)) ? 'gallica'
      : /\beuropeana\b/iu.test(text(trace.source)) ? 'europeana'
        : /\b(?:wikimedia|commons)\b/iu.test(text(trace.source)) ? 'commons' : '';
    const declaredProvider = (trace as typeof trace & { provider?: unknown }).provider;
    const provider = declaredProvider === 'gallica' || declaredProvider === 'europeana' || declaredProvider === 'commons' ? declaredProvider : providerFromSource;
    if (text(trace.linkUrl) && !sanitizeDailyTrace(trace).linkUrl) add('trace', 'trace_invalid_source_link', 'warning', 'Il link esterno della Traccia non ha un formato sicuro o valido.', 'traccia_giorno.linkUrl');
    let host = '';
    try { host = new URL(text(trace.linkUrl)).hostname; } catch { /* Missing/local links carry no provider evidence. */ }
    const linkProvider = host === 'gallica.bnf.fr' ? 'gallica'
      : host === 'europeana.eu' || host.endsWith('.europeana.eu') ? 'europeana'
        : host === 'commons.wikimedia.org' ? 'commons' : '';
    if (provider && linkProvider && provider !== linkProvider) add('trace', 'trace_provider_mismatch', 'warning', 'Il provider dichiarato e il dominio del link esterno indicano archivi diversi.', 'traccia_giorno.linkUrl', 'coherence');
  }

  required('music', 'music_missing_track', content.musica?.brano, 'Manca il brano musicale.', 'musica.brano');
  required('music', 'music_missing_author', content.musica?.autore, 'Manca l’autore o compositore.', 'musica.autore');
  const recentMusic = recent(context.recentMusic);
  for (const issue of evaluateMusicHistory({
    brano: text(content.musica?.brano),
    autore: text(content.musica?.autore),
  }, recentMusic, context.date)) {
    const lastArtist = recentMusic.find((entry) => normalizeEditorialIdentity(entry.author) === normalizeEditorialIdentity(text(content.musica?.autore)));
    const message = issue.code === 'music_recent_composer' && lastArtist && editorialDaysAgo(context.date, lastArtist.date)! <= 7
      ? `${issue.message} Ultima presenza il ${formatEditorialHistoryDate(lastArtist.date)}.` : issue.message;
    add('music', issue.code, 'warning', message, issue.code === 'music_recent_track' ? 'musica.brano' : 'musica.autore', 'history');
  }
  const genre = normalizeEditorialIdentity(text(content.musica?.genere));
  if (/\btrap\b/u.test(genre) && !/\b(?:non|no|senza) trap\b/u.test(genre)) add('music', 'music_trap_genre', 'warning', 'Il genere dichiarato contiene “trap”: verifica la preferenza editoriale della giornata.', 'musica.genere', 'editorial');
  const latestMusic = recentMusic.filter((entry) => editorialDaysAgo(context.date, entry.date)! <= 10).slice(0, 5);
  if (genre && latestMusic.length === 5 && latestMusic.every((entry) => normalizeEditorialIdentity(entry.genre ?? '') === genre)) add('music', 'music_repeated_genre', 'suggestion', 'Lo stesso genere dichiarato compare in tutte le ultime cinque scelte musicali: valuta se una prospettiva diversa arricchirebbe la giornata.', 'musica.genere', 'history');
  checkNote('music', 'music_generic_reason', content.musica?.motivo, 'musica.motivo');

  if (context.mode === 'manual') required('art', 'art_missing_keyword', content.keyword_arte_en, 'Manca la keyword richiesta per cercare l’opera del giorno nella giornata manuale.', 'keyword_arte_en');

  const placeholderFields: Array<[EditorialSectionId, string, unknown]> = [
    ['author', 'autore_giorno', content.autore_giorno], ['author', 'breve_descrizione', content.breve_descrizione],
    ...(['testo', 'autore', 'fonte'] as const).map((field): [EditorialSectionId, string, unknown] => ['quote', `citazione.${field}`, content.citazione?.[field]]),
    ...(['definizione', 'etimologia', 'esempio', 'nota'] as const).map((field): [EditorialSectionId, string, unknown] => ['word', `parola_giorno.${field}`, word?.[field]]),
    ...(['testo', 'autore', 'fonte', 'nota'] as const).map((field): [EditorialSectionId, string, unknown] => ['poem', `poesia.${field}`, poem?.[field]]),
    ...(['testo', 'fonte', 'nota'] as const).map((field): [EditorialSectionId, string, unknown] => ['bible', `bibbia.${field}`, bible?.[field]]),
    ...(content.santi ?? []).flatMap((saint, index) => (['nome', 'ruolo', 'anni', 'biografia'] as const).map((field): [EditorialSectionId, string, unknown] => ['saints', `santi.${index}.${field}`, saint[field]])),
    ...(content.avvenimenti ?? []).map((value, index): [EditorialSectionId, string, unknown] => ['events', `avvenimenti.${index}`, value.replace(/^\s*\d{1,4}\s*[:—–-]\s*/u, '')]),
    ...(trace?.enabled ? (['title', 'source', 'type', 'description', 'dateLabel'] as const).map((field): [EditorialSectionId, string, unknown] => ['trace', `traccia_giorno.${field}`, trace[field]]) : []),
    ...(['brano', 'autore', 'genere', 'motivo'] as const).map((field): [EditorialSectionId, string, unknown] => ['music', `musica.${field}`, content.musica?.[field]]),
  ];
  for (const [section, field, value] of placeholderFields) {
    if (isEditorialPlaceholder(text(value))) add(section, `${section}_placeholder`, 'error', 'Il campo contiene un placeholder: sostituiscilo con il contenuto editoriale.', field);
  }

  const excludedLexicon = new Set([
    ...normalizeEditorialIdentity([content.autore_giorno, content.citazione?.autore, poem?.autore, content.musica?.autore, ...(content.santi ?? []).map((saint) => saint.nome)].map(text).join(' ')).split(' '),
    'parola', 'parole', 'poesia', 'poetica', 'bibbia', 'citazione', 'musica', 'brano', 'versi', 'testo', 'autore', 'autrice', 'definizione', 'etimologia', 'compositore', 'concetto', 'giornata',
  ]);
  const noteGroups = [content.citazione?.testo, `${text(word?.definizione)} ${text(word?.nota)}`, poem?.nota, bible?.nota, content.musica?.motivo]
    .map((value) => significantEditorialWords(text(value), excludedLexicon)).filter((tokens) => tokens.length >= 3);
  if (noteGroups.length >= 4) {
    const counts = new Map<string, { total: number; groups: number; repeatedGroups: number }>();
    const totalWords = noteGroups.reduce((count, tokens) => count + tokens.length, 0);
    for (const tokens of noteGroups) {
      const groupCounts = new Map<string, number>();
      tokens.forEach((token) => groupCounts.set(token, (groupCounts.get(token) ?? 0) + 1));
      for (const [token, count] of groupCounts) {
        const previous = counts.get(token) ?? { total: 0, groups: 0, repeatedGroups: 0 };
        counts.set(token, { total: previous.total + count, groups: previous.groups + 1, repeatedGroups: previous.repeatedGroups + (count >= 2 ? 1 : 0) });
      }
    }
    const redundant = [...counts].filter(([, count]) => count.groups === noteGroups.length && count.total >= 12 && count.repeatedGroups >= 3 && count.total / totalWords >= 0.2)
      .sort((left, right) => right[1].total - left[1].total)[0];
    if (redundant) add('word', 'daily_lexical_redundancy', 'warning', `Il lessico della giornata ruota molto frequentemente attorno a «${redundant[0]}»: verifica che le sezioni aggiungano prospettive diverse.`, undefined, 'coherence');
  }

  const sections = EDITORIAL_SECTIONS.map(({ id }): EditorialSectionQuality => {
    const sectionIssues = issues.filter((issue) => issue.section === id);
    return { section: id, status: editorialQualityStatus(sectionIssues), issues: sectionIssues, ...(id === 'trace' && trace?.enabled ? { signals: { dateLinked } } : {}) };
  });
  const totals = { ok: 0, warning: 0, error: 0, incomplete: 0, suggestion: 0 };
  const categoryTotals = { integrity: 0, editorial: 0, history: 0, coherence: 0 };
  issues.forEach((issue) => { categoryTotals[issue.category ?? 'integrity'] += 1; });
  sections.forEach((section) => { totals[section.status] += 1; });
  return { sections, totals, categoryTotals };
}
