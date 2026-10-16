import { fetchPublicArchive } from '../../lib/archive-utils.ts';
import { getRomeDateIso } from '../../lib/date-utils.ts';
import type { ArchivioItem } from '../../lib/types';

// Prototype-only memory cache: keep the existing loader/API and revalidate
// quietly after five minutes. Closing the sheet does not cancel its request.
export function createPrototypeArchiveCache(
  loader: () => Promise<ArchivioItem[]> = fetchPublicArchive,
  now: () => number = Date.now,
  today: () => string = getRomeDateIso,
) {
  let snapshot: { day: string; rows: ArchivioItem[]; loadedAt: number } | null = null;
  let pending: { day: string; promise: Promise<ArchivioItem[]> } | null = null;
  return {
    peek: () => snapshot?.day === today() ? snapshot.rows : null,
    load(): Promise<ArchivioItem[]> {
      const day = today();
      if (snapshot?.day === day && now() - snapshot.loadedAt < 5 * 60_000) return Promise.resolve(snapshot.rows);
      if (pending?.day === day) return pending.promise;
      const request = { day, promise: Promise.resolve().then(loader).then(rows => {
        if (today() === day) snapshot = { day, rows, loadedAt: now() };
        return rows;
      }).finally(() => {
        if (pending === request) pending = null;
      }) };
      pending = request;
      return request.promise;
    },
  };
}

export const prototypeArchiveCache = createPrototypeArchiveCache();
