create table if not exists public.author_work_localizations (
  open_library_work_id text primary key,
  original_title text not null,
  localized_title text not null,
  language text not null default 'it',
  author_name text,
  wikidata_id text,
  google_books_id text,
  isbn10 text,
  isbn13 text,
  source text not null,
  confidence text not null,
  verified_at timestamptz not null,
  updated_at timestamptz not null default now(),
  evidence jsonb not null default '{}'::jsonb,
  constraint author_work_localizations_language check (language in ('it', 'ita')),
  constraint author_work_localizations_titles check (
    char_length(original_title) between 1 and 300
    and char_length(localized_title) between 1 and 300
  ),
  constraint author_work_localizations_evidence_object check (jsonb_typeof(evidence) = 'object')
);

comment on table public.author_work_localizations is
  'Verified bibliographic Italian titles keyed by canonical Open Library work ID.';

alter table public.author_work_localizations enable row level security;

revoke all on table public.author_work_localizations from public, anon, authenticated;
grant select, insert on table public.author_work_localizations to service_role;

insert into public.author_work_localizations (
  open_library_work_id,
  original_title,
  localized_title,
  language,
  author_name,
  wikidata_id,
  google_books_id,
  isbn13,
  source,
  confidence,
  verified_at,
  evidence
)
values
  (
    'OL41059468W',
    'North and South',
    'Nord e Sud',
    'it',
    'Elizabeth Gaskell',
    'Q1853142',
    'RoTPDwAAQBAJ',
    '9788869939716',
    'wikidata_google_books',
    'verified',
    now(),
    '{"wikidataWorkId":"Q1853142","googleBooksId":"RoTPDwAAQBAJ","isbn13":"9788869939716"}'::jsonb
  ),
  (
    'OL1103198W',
    'Cousin Phillis',
    'La cugina Phillis',
    'it',
    'Elizabeth Gaskell',
    'Q3821985',
    'rTFlEQAAQBAJ',
    '9788854984608',
    'wikidata_google_books',
    'verified',
    now(),
    '{"wikidataWorkId":"Q3821985","googleBooksId":"rTFlEQAAQBAJ","isbn13":"9788854984608"}'::jsonb
  )
on conflict (open_library_work_id) do nothing;
