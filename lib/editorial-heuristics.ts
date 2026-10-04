import { normalizeEditorialMusicIdentity } from './music-history.ts';
import { GENERIC_DAILY_WORDS } from './editorial-rules.ts';
import { isValidIsoDate } from './manual-day.ts';

// Typography only: no stemming, phonetics, synonyms or guessed author aliases.
export const normalizeEditorialIdentity = normalizeEditorialMusicIdentity;
export const editorialWordCount = (value: string) => value.match(/\S+/gu)?.length ?? 0;

const STOPWORDS = new Set(`a ad al allo alla ai agli alle anche che chi ci cio con come da dal dallo dalla dai dagli dalle degli dei del della delle dello di e ed era essere fa fra ha hai hanno ho i il in io la le lei li lo loro lui ma mi ne nei nel nello nella nelle negli non o per piu quale quali quando quanto quella quelle quello quelli questa queste questo questi se senza si sia siamo siete sono su sul sulla sui sulle tra tu un una uno vi voi d l all dall dell nell sull`.split(' '));
const PROSE_SCAFFOLD = new Set(`parola parole poesia poetica poema versi verso testo testi brano musica nota tema temi giorno giornata concetto concetti importante importanti importanza grande grandi autore scrittore scrittrice letteratura figura culturale famoso famosa celebre santo santa valore valori ci invita invitano invito invitare riflettere riflessione riflessioni ricorda ricordano ricordare insegna insegnano insegna mostra mostrano comprendere comprensione rappresenta rappresentano simboleggia simboleggiano richiama richiamano collega collegano collegamento offre offrono spunto spunti puo possono aiutarci aiuta aiutano capire significato significa fondamentale fondamentali universale universali profondo profonda profondamente umano umana umane umani nostro nostra nostri nostre ogni sempre tutti tutto molto semplice semplicemente capacita qualita stato atto carattere avere riflette riflettono`.split(' '));
const BOILERPLATE = [
  /\bci\s+(?:invita(?:no)?\s+a\s+riflettere|ricorda(?:no)?|insegna(?:no)?|mostra(?:no)?\s+come|fa(?:nno)?\s+comprendere)\b/u,
  /\b(?:e|sono)\s+(?:un|una)\s+invito\s+a\b/u,
  /\b(?:rappresenta(?:no)?|simboleggia(?:no)?|richiama(?:no)?\s+(?:il|un)\s+tema|si\s+collega(?:no)?\s+al\s+tema|offr(?:e|ono)\s+(?:uno|un)\s+spunto)\b/u,
  /\b(?:puo\s+aiutarci\s+a\s+comprendere|importante\s+nella\s+vita|concetto\s+(?:molto\s+)?importante)\b/u,
];
const EMPTY_WORDS: ReadonlySet<string> = new Set();
const HISTORY_DATE_FORMAT = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export function significantEditorialWords(value: string, excluded: ReadonlySet<string> = EMPTY_WORDS): string[] {
  return normalizeEditorialIdentity(value).split(' ')
    .filter((token) => token.length >= 5 && !/\d/u.test(token) && !STOPWORDS.has(token) && !excluded.has(token));
}

function specificProseWords(value: string) {
  return significantEditorialWords(value)
    .filter((token) => !PROSE_SCAFFOLD.has(token) && !GENERIC_DAILY_WORDS.has(token));
}

export function isGenericEditorialProse(value: string): boolean {
  const normalized = normalizeEditorialIdentity(value);
  const count = editorialWordCount(normalized);
  if (count < 3 || count > 65) return false;
  const formula = BOILERPLATE.some((pattern) => pattern.test(normalized));
  const specific = specificProseWords(normalized);
  const unique = new Set(specific).size;
  // A formula alone proves nothing. Concrete images, names and arguments keep
  // a note out of this detector, including prose with a generic introduction.
  return formula ? unique <= 1 && specific.length <= 2
    : count <= 24 && unique === 0 && /\b(?:concetto|importante|scrittore|scrittrice|figura)\b/u.test(normalized);
}

export function isEditorialPlaceholder(value: string): boolean {
  const normalized = normalizeEditorialIdentity(value);
  return /^(?:null|undefined|placeholder|todo|tbd|n a|na|lorem ipsum(?: dolor sit amet)?|parola giorno|parola_giorno|testo da inserire|da compilare|da completare|inserire (?:qui )?(?:testo|nome|descrizione)|descrizione (?:evento|da inserire)|evento da inserire)$/u.test(normalized)
    || /^\s*(?:TODO|TBD|placeholder)\s*[:—–-]/iu.test(value)
    || /^lorem ipsum\b/u.test(normalized);
}

export function isTautologicalDefinition(lemma: string, definition: string): boolean {
  const key = normalizeEditorialIdentity(lemma);
  const normalized = normalizeEditorialIdentity(definition);
  if (!key || !normalized || editorialWordCount(normalized) > 24) return false;
  if (normalized === key) return true;
  if (!` ${normalized} `.includes(` ${key} `)) return false;
  const lemmaTokens = new Set(key.split(' '));
  const remainder = significantEditorialWords(normalized, lemmaTokens);
  return remainder.length === 0 || remainder.every((token) => PROSE_SCAFFOLD.has(token));
}

export function isGenericEtymology(value: string): boolean {
  const normalized = normalizeEditorialIdentity(value);
  // Only naked language labels or unsupported boilerplate; no judgement on
  // correctness of a stated etymon, which requires a human source check.
  return /^(?:dal|dalla|deriva dal|deriva dalla|di origine) (?:latino|greco|francese|inglese|italiano|lingua latina|lingua greca)(?: antico|tardo|antica)?$/u.test(normalized)
    || /^(?:origine antica|etimologia antica|ha origini antiche|deriva da una parola antica|deriva dal passato)$/u.test(normalized);
}

export function repeatsDefinition(definition: string, example: string): boolean {
  const left = normalizeEditorialIdentity(definition);
  const right = normalizeEditorialIdentity(example);
  if (!left || !right) return false;
  if (left === right) return true;
  const tokens = (value: string) => value.split(' ').filter((token) => !STOPWORDS.has(token));
  const a = tokens(left);
  const b = tokens(right);
  return a.length >= 4 && a.length === b.length && a.every((token, index) => token === b[index]);
}

export function editorialDaysAgo(date: string, previous: string): number | null {
  if (!isValidIsoDate(date) || !isValidIsoDate(previous)) return null;
  const days = (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${previous}T00:00:00Z`)) / 86_400_000;
  return days > 0 && days <= 90 ? days : null;
}

export function formatEditorialHistoryDate(date: string): string {
  return isValidIsoDate(date) ? HISTORY_DATE_FORMAT.format(new Date(`${date}T12:00:00Z`)) : date;
}

const MONTHS = ['gennaio january', 'febbraio february', 'marzo march', 'aprile april', 'maggio may', 'giugno june', 'luglio july', 'agosto august', 'settembre september', 'ottobre october', 'novembre november', 'dicembre december'];
const MONTH_NUMBER = new Map(MONTHS.flatMap((names, index) => names.split(' ').map((name) => [name, index + 1] as const)));

export function parseEditorialTraceDates(value: string): Array<{ day: number; month: number; year: number }> {
  const normalized = normalizeEditorialIdentity(value);
  const found: Array<{ day: number; month: number; year: number }> = [];
  const add = (day: number, month: number, year: number) => {
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (isValidIsoDate(iso)) found.push({ day, month, year });
  };
  for (const match of normalized.matchAll(/\b(\d{4}) (\d{1,2}) (\d{1,2})\b/gu)) add(+match[3], +match[2], +match[1]);
  for (const match of normalized.matchAll(/\b(\d{1,2}) (\d{1,2}) (\d{4})\b/gu)) add(+match[1], +match[2], +match[3]);
  for (const match of normalized.matchAll(/\b(\d{1,2}) ([a-z]+) (\d{4})\b/gu)) {
    const month = MONTH_NUMBER.get(match[2]);
    if (month) add(+match[1], month, +match[3]);
  }
  return found;
}
