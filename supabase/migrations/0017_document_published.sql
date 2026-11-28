-- 0017: mark documents as published (on Substack or anywhere else), so they stop showing as drafts.
-- Safe to run more than once. Never deletes data.

alter table public.documents add column if not exists published_at timestamptz;
alter table public.documents add column if not exists published_url text;
-- The Substack draft/post id: a draft keeps the same id when it's published.
alter table public.documents add column if not exists substack_post_id bigint;
create index if not exists documents_published on public.documents (user_id, published_at);
