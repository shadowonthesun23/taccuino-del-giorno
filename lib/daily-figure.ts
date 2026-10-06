export type DailyFigureIdentity = {
  name: string;
  wikidataId?: string | null;
  aliases?: readonly string[];
};

export type DailyFigureHistoryEntry = DailyFigureIdentity & { date: string };

// Identity hints live in the generation pipeline, never in a new DB contract.
const TITLES = new Set('lord lady sir dame baron barone baronessa count conte contessa comte comtesse earl viscount visconte duke duchess duca duchessa marchese marchesa marquis marquess dr prof'.split(' '));

export function normalizeFigureName(name: string): string {
  return name.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('it-IT')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/u)
    .filter(token => !TITLES.has(token)).join(' ');
}

function sameName(left: string, right: string): boolean {
  if (!left || !right) return false;
  if (left === right) return true;
  const a = left.split(' '), b = right.split(' ');
  // Abbreviated given names require an exact surname and matching initials.
  // A surname alone never identifies a person without a documented alias.
  return a.length >= 2 && a.length === b.length && a.at(-1) === b.at(-1)
    && a.slice(0, -1).every((token, index) => token === b[index]
      || (Math.min(token.length, b[index].length) === 1 && token[0] === b[index][0]));
}

export function isSameDailyFigure(left: DailyFigureIdentity, right: DailyFigureIdentity): boolean {
  if (left.wikidataId && right.wikidataId) return left.wikidataId === right.wikidataId;
  const a = [left.name, ...(left.aliases ?? [])].map(normalizeFigureName);
  const b = [right.name, ...(right.aliases ?? [])].map(normalizeFigureName);
  return a.some(name => b.some(other => sameName(name, other)));
}

export function findUsedDailyFigure(candidate: DailyFigureIdentity, history: readonly DailyFigureHistoryEntry[]) {
  return history.find(entry => isSameDailyFigure(candidate, entry));
}

export const FIGURE_HISTORY_PAGE_SIZE = 500;

/** Paginate the complete prior archive; the music/word window is insufficient. */
export async function loadDailyFigureHistory(
  date: string,
  readPage: (from: number, to: number) => Promise<readonly { data?: unknown; autore_giorno?: unknown }[]>,
): Promise<DailyFigureHistoryEntry[]> {
  const history: DailyFigureHistoryEntry[] = [];
  for (let from = 0; ; from += FIGURE_HISTORY_PAGE_SIZE) {
    const rows = await readPage(from, from + FIGURE_HISTORY_PAGE_SIZE - 1);
    for (const row of rows) {
      if (typeof row.data === 'string' && row.data < date && typeof row.autore_giorno === 'string' && row.autore_giorno.trim()) {
        history.push({ date: row.data, name: row.autore_giorno.trim() });
      }
    }
    if (rows.length < FIGURE_HISTORY_PAGE_SIZE) return history;
  }
}

export const DAILY_FIGURE_EDITORIAL_RULES = `La Figura del giorno deve essere una personalità di eccezionale rilievo culturale, artistico, letterario o intellettuale, legata alla data per nascita o morte e capace di offrire un lascito significativo attorno al quale costruire la giornata.
Sono candidati validi scrittori, poeti, pittori, scultori, compositori, musicisti di importanza storica, architetti, filosofi, pensatori, registi, drammaturghi, grandi figure delle arti performative e altre personalità intellettuali o culturali di rilievo eccezionale. Nessuna categoria ha una preferenza automatica. Non preferire uno scrittore mediocre a un pittore, compositore o filosofo molto più importante per comodità di reperimento delle citazioni.
Day Atlas non è un calendario di compleanni famosi: celebrità, influencer, personalità televisive, sportivi e politici sono ammissibili soltanto per un lascito culturale, intellettuale o artistico eccezionale, mai per la sola notorietà.
Confronta i migliori candidati della data prima di scegliere. Gerarchia vincolante, in ordine:
1. Importanza culturale, artistica, letteraria o intellettuale assoluta.
2. Legame certo con la data attraverso nascita o morte, senza preferenza automatica per la nascita.
3. Figura mai utilizzata prima nel Day Atlas: escludi tutte le identità già utilizzate, anche con nomi diversi.
4. Qualità e verificabilità delle fonti disponibili.
5. Citazione autentica o materiale utile per una giornata significativa.
6. Possibilità di un tema coerente con parola, poesia, Bibbia, arte e musica, senza riferimenti artificiali o didascalici.
Il tema non esiste ancora: non scegliere la figura per adattarla a un tema preconcetto.`;

export function buildDailyFigureSeedPrompt(
  date: string, dateLabel: string, forcedFigure = '',
  history: readonly DailyFigureHistoryEntry[] = [], rejected: readonly DailyFigureIdentity[] = [],
): string {
  const rule = forcedFigure
    ? `Usa ESATTAMENTE la figura imposta: ${forcedFigure}. Non sostituirla. Questo è un override editoriale manuale esplicito: è consentita l'eccezione al blocco dei duplicati e alla coincidenza con la data. Se nascita o morte coincidono, usa il relativo prefisso biografico; altrimenti scrivi una breve descrizione senza inventare ricorrenze.`
    : `${DAILY_FIGURE_EDITORIAL_RULES}
Nascita o morte devono cadere esattamente il ${dateLabel}.
FIGURE GIÀ USATE — ESCLUSIONE OBBLIGATORIA (alias, titoli nobiliari, iniziali e varianti indicano la stessa persona):
${history.map(entry => `- ${entry.date}: ${entry.name}`).join('\n') || '- Nessuna figura precedente.'}
FIGURE RIFIUTATE IN QUESTA GENERAZIONE — scegli la successiva figura migliore:
${rejected.map(entry => `- ${entry.name}${entry.wikidataId ? ` (${entry.wikidataId})` : ''}${entry.aliases?.length ? `; alias: ${entry.aliases.join(', ')}` : ''}`).join('\n') || '- Nessuna.'}`;
  return `Scegli soltanto la Figura del giorno per il ${dateLabel} (${date}).
${rule}
Per la generazione automatica, breve_descrizione deve iniziare con la ricorrenza verificata: nascita "Nato in questo giorno nel [anno]," o "Nata in questo giorno nel [anno],"; morte "Scomparso in questa data nel [anno]," o "Scomparsa in questa data nel [anno],". Rispetta il genere grammaticale noto; non dedurlo dal nome. Indica la professione reale e il lascito, senza chiamare scrittore chi non lo è.
Non generare tema, citazione, parola, poesia, Bibbia, musica, arte, santi o avvenimenti.
Mantieni le chiavi tecniche esistenti. Restituisci soltanto questo oggetto JSON:
{ "autore_giorno": "...", "breve_descrizione": "..." }`;
}
