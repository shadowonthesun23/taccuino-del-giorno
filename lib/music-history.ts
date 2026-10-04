export type RecentMusicHistoryEntry = {
  date: string;
  title: string;
  author: string;
  genre?: string;
};

export type DailyMusicProposal = {
  brano: string;
  autore: string;
  genere: string;
  motivo: string;
  chiave_ricerca: string;
};

export type MusicHistoryIssue = {
  code: 'music_missing_track' | 'music_missing_author' | 'music_missing_genre' | 'music_missing_reason'
    | 'music_missing_search_key' | 'music_invalid_shape' | 'music_recent_track' | 'music_recent_composer'
    | 'music_frequent_composer';
  message: string;
  daysAgo?: number;
};

const DAY_MS = 86_400_000;
export const MAX_DAILY_MUSIC_REPAIR_ATTEMPTS = 2;
const MUSIC_FIELDS: Array<[keyof DailyMusicProposal, MusicHistoryIssue['code'], string]> = [
  ['brano', 'music_missing_track', 'brano'],
  ['autore', 'music_missing_author', 'autore'],
  ['genere', 'music_missing_genre', 'genere'],
  ['motivo', 'music_missing_reason', 'motivo'],
  ['chiave_ricerca', 'music_missing_search_key', 'chiave_ricerca'],
];

function dateMilliseconds(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return null;
  const milliseconds = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(milliseconds) && new Date(milliseconds).toISOString().slice(0, 10) === value
    ? milliseconds
    : null;
}

export function normalizeEditorialMusicIdentity(value: string): string {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('it')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function musicHistoryWindowStart(date: string): string {
  const milliseconds = dateMilliseconds(date);
  if (milliseconds === null) throw new Error('Data non valida per lo storico musicale.');
  const start = new Date(milliseconds);
  start.setUTCDate(start.getUTCDate() - 90);
  return start.toISOString().slice(0, 10);
}

export function getRecentMusicHistory(history: RecentMusicHistoryEntry[], date: string): RecentMusicHistoryEntry[] {
  const today = dateMilliseconds(date);
  if (today === null) return [];
  return history.filter((entry) => {
    const recordDate = dateMilliseconds(entry.date);
    if (recordDate === null) return false;
    const days = (today - recordDate) / DAY_MS;
    return Number.isInteger(days) && days > 0 && days <= 90;
  });
}

export function evaluateMusicHistory(
  proposal: Pick<DailyMusicProposal, 'brano' | 'autore'>,
  history: RecentMusicHistoryEntry[],
  date: string,
): MusicHistoryIssue[] {
  const title = normalizeEditorialMusicIdentity(proposal.brano);
  const author = normalizeEditorialMusicIdentity(proposal.autore);
  if (!title || !author) return [];

  const recent = getRecentMusicHistory(history, date);
  const sameAuthor = recent.filter((entry) => normalizeEditorialMusicIdentity(entry.author) === author);
  const daysAgo = (entry: RecentMusicHistoryEntry) => (dateMilliseconds(date)! - dateMilliseconds(entry.date)!) / DAY_MS;
  const sameTrack = sameAuthor.filter((entry) => normalizeEditorialMusicIdentity(entry.title) === title)
    .sort((left, right) => daysAgo(left) - daysAgo(right));
  const within30Days = sameAuthor.filter((entry) => daysAgo(entry) <= 30).length;
  const issues: MusicHistoryIssue[] = [];
  if (sameTrack.length) {
    const days = daysAgo(sameTrack[0]);
    issues.push({ code: 'music_recent_track', daysAgo: days, message: `Questo brano dello stesso autore è già stato usato ${days} ${days === 1 ? 'giorno' : 'giorni'} fa.` });
  }
  if (within30Days > 0) issues.push({ code: 'music_recent_composer', message: `Lo stesso autore è comparso ${within30Days} ${within30Days === 1 ? 'volta' : 'volte'} negli ultimi 30 giorni.` });
  if (sameAuthor.length >= 4) issues.push({ code: 'music_frequent_composer', message: `Lo stesso autore è comparso ${sameAuthor.length} volte negli ultimi 90 giorni.` });
  return issues;
}

export function validateGeneratedMusic(
  value: unknown,
  history: RecentMusicHistoryEntry[],
  date: string,
): MusicHistoryIssue[] {
  const record = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
  if (!record) return [{ code: 'music_invalid_shape', message: 'La Musica generata non è un oggetto valido.' }];
  if (Object.keys(record).some((field) => !MUSIC_FIELDS.some(([expected]) => expected === field))) {
    return [{ code: 'music_invalid_shape', message: 'La proposta musicale contiene campi inattesi.' }];
  }
  const issues: MusicHistoryIssue[] = [];
  for (const [field, code, label] of MUSIC_FIELDS) {
    if (typeof record[field] !== 'string' || !record[field].trim()) {
      issues.push({ code, message: `Manca il campo Musica "${label}".` });
    }
  }
  if (issues.length) return issues;
  return evaluateMusicHistory(record as unknown as Pick<DailyMusicProposal, 'brano' | 'autore'>, history, date);
}

export type MusicRepairInput = {
  attempt: number;
  rejectedProposal: unknown;
  issues: MusicHistoryIssue[];
};

export async function repairMusicOnly<T extends Record<string, unknown>>(
  candidate: T,
  options: {
    date: string;
    history: RecentMusicHistoryEntry[];
    initialIssues?: MusicHistoryIssue[];
    generateProposal: (input: MusicRepairInput) => Promise<unknown>;
  },
): Promise<T & { musica: DailyMusicProposal }> {
  let current = candidate as T & { musica: unknown };
  let lastIssues: MusicHistoryIssue[] = options.initialIssues ?? [];
  for (let attempt = 1; attempt <= MAX_DAILY_MUSIC_REPAIR_ATTEMPTS; attempt += 1) {
    const proposal = await options.generateProposal({ attempt, rejectedProposal: current.musica, issues: lastIssues });
    const updated = { ...current, musica: proposal } as T & { musica: unknown };
    lastIssues = validateGeneratedMusic(proposal, options.history, options.date);
    if (lastIssues.length === 0) return updated as T & { musica: DailyMusicProposal };
    current = updated;
  }
  throw new Error(`Nessuna proposta musicale valida dopo ${MAX_DAILY_MUSIC_REPAIR_ATTEMPTS} tentativi: ${lastIssues.map(({ message }) => message).join('; ')}`);
}
