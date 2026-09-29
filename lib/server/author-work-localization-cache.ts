import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';

export type AuthorWorkLocalizationCacheRecord = {
  openLibraryWorkId: string;
  originalTitle: string;
  localizedTitle: string;
  language: string;
  authorName?: string | null;
  wikidataId?: string | null;
  googleBooksId?: string | null;
  isbn10?: string | null;
  isbn13?: string | null;
  source?: string | null;
  confidence?: string | null;
  verifiedAt?: string | null;
  evidence?: Record<string, unknown> | null;
};

export type AuthorWorkLocalizationCacheStore = {
  read: (openLibraryWorkIds: string[]) => Promise<AuthorWorkLocalizationCacheRecord[]>;
  saveOrGet: (record: AuthorWorkLocalizationCacheRecord) => Promise<{
    record: AuthorWorkLocalizationCacheRecord;
    inserted: boolean;
  }>;
};

const CACHE_COLUMNS = 'open_library_work_id, original_title, localized_title, language, author_name, wikidata_id, google_books_id, isbn10, isbn13, source, confidence, verified_at, evidence';

type CacheRow = {
  open_library_work_id: string;
  original_title: string;
  localized_title: string;
  language: string;
  author_name: string | null;
  wikidata_id: string | null;
  google_books_id: string | null;
  isbn10: string | null;
  isbn13: string | null;
  source: string | null;
  confidence: string | null;
  verified_at: string | null;
  evidence: Record<string, unknown> | null;
};

function toRecord(row: CacheRow): AuthorWorkLocalizationCacheRecord {
  return {
    openLibraryWorkId: row.open_library_work_id,
    originalTitle: row.original_title,
    localizedTitle: row.localized_title,
    language: row.language,
    authorName: row.author_name,
    wikidataId: row.wikidata_id,
    googleBooksId: row.google_books_id,
    isbn10: row.isbn10,
    isbn13: row.isbn13,
    source: row.source,
    confidence: row.confidence,
    verifiedAt: row.verified_at,
    evidence: row.evidence,
  };
}

export async function readAuthorWorkLocalizations(openLibraryWorkIds: string[]) {
  if (openLibraryWorkIds.length === 0) return [];
  const { data, error } = await createAdminClient()
    .from('author_work_localizations')
    .select(CACHE_COLUMNS)
    .in('open_library_work_id', openLibraryWorkIds);
  if (error) throw error;
  return ((data ?? []) as CacheRow[]).map(toRecord);
}

export async function saveOrGetAuthorWorkLocalization(record: AuthorWorkLocalizationCacheRecord) {
  const client = createAdminClient();
  const row = {
    open_library_work_id: record.openLibraryWorkId,
    original_title: record.originalTitle,
    localized_title: record.localizedTitle,
    language: record.language,
    author_name: record.authorName ?? null,
    wikidata_id: record.wikidataId ?? null,
    google_books_id: record.googleBooksId ?? null,
    isbn10: record.isbn10 ?? null,
    isbn13: record.isbn13 ?? null,
    source: record.source ?? null,
    confidence: record.confidence ?? null,
    verified_at: record.verifiedAt ?? new Date().toISOString(),
    evidence: record.evidence ?? {},
  };

  const { data, error } = await client
    .from('author_work_localizations')
    .upsert(row, { onConflict: 'open_library_work_id', ignoreDuplicates: true })
    .select(CACHE_COLUMNS)
    .maybeSingle();
  if (error) throw error;
  if (data) return { record: toRecord(data as CacheRow), inserted: true };

  const { data: existing, error: readError } = await client
    .from('author_work_localizations')
    .select(CACHE_COLUMNS)
    .eq('open_library_work_id', record.openLibraryWorkId)
    .single();
  if (readError || !existing) throw readError ?? new Error('Localizzazione bibliografica non disponibile dopo il conflitto.');
  return { record: toRecord(existing as CacheRow), inserted: false };
}
