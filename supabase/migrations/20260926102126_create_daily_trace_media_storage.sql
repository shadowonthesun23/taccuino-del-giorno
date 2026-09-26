-- Public reads are provided by the bucket; only the authenticated Editor's
-- server-side service role can upload new objects.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('daily-trace-media', 'daily-trace-media', true, 4194304, array['image/webp'])
on conflict (id) do nothing;
