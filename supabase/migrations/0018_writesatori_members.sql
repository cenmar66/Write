-- 0018: WriteSatori is for its members only, even though the database (and its sign-in)
-- is shared with InboxSatori, which lets other people sign up.
--
-- Before: every WriteSatori table let any signed-in person keep their own rows, so an
-- InboxSatori user could store documents or upload media straight through Supabase's API.
-- Now: WriteSatori's tables and its media uploads also require a WriteSatori membership.
-- InboxSatori's own tables (ip_*) are not touched, nor are The Daily Canvas and
-- PromptSatori tables (InboxSatori hands tasks to canvas_tasks).
--
-- Safe to run more than once. Never deletes data. Doesn't change who can sign up.

-- Who may use WriteSatori. Managed with the SQL editor (service role), never by the app.
create table if not exists public.write_members (
  user_id uuid primary key references auth.users on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.write_members enable row level security;
drop policy if exists "see own membership" on public.write_members;
create policy "see own membership" on public.write_members for select to authenticated
  using (user_id = (select auth.uid()));
-- No insert/update/delete policy: signed-in people can't add themselves.

-- The owner is a member. If the owner's account doesn't exist yet, the trigger below
-- adds it the moment it's created.
insert into public.write_members (user_id)
select id from auth.users where lower(email) = 'cenmarf@gmail.com'
on conflict (user_id) do nothing;

create or replace function public.add_write_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if lower(new.email) = 'cenmarf@gmail.com' then
    insert into public.write_members (user_id) values (new.id) on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;
drop trigger if exists add_write_owner on auth.users;
create trigger add_write_owner after insert on auth.users
  for each row execute function public.add_write_owner();

-- True when the signed-in person is a WriteSatori member. Runs as its owner so it can
-- read the member list, and only ever answers about the caller.
create or replace function public.is_write_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.write_members where user_id = (select auth.uid()));
$$;
revoke all on function public.is_write_member() from public;
grant execute on function public.is_write_member() to authenticated;

-- Every WriteSatori table: your own rows, and only if you're a member.
do $$
declare t text;
begin
  foreach t in array array['folders', 'documents', 'document_versions', 'chat_messages', 'user_settings',
                           'voice_samples', 'post_templates', 'posts', 'connected_accounts', 'writing_styles',
                           'access_tokens', 'prompt_packs', 'social_items', 'social_comments', 'social_account_stats'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "owner only" on public.%I', t);
    execute format('drop policy if exists "members only" on public.%I', t);
    execute format(
      'create policy "members only" on public.%I for all to authenticated
         using (user_id = (select auth.uid()) and (select public.is_write_member()))
         with check (user_id = (select auth.uid()) and (select public.is_write_member()))', t);
  end loop;
end $$;

-- Media uploads (post images and videos): members only, in their own folder. The bucket
-- stays public to read, so published posts keep their images.
do $$
begin
  if to_regclass('storage.objects') is null then return; end if;
  drop policy if exists "owner uploads" on storage.objects;
  drop policy if exists "owner updates" on storage.objects;
  drop policy if exists "owner deletes" on storage.objects;
  drop policy if exists "writesatori media uploads" on storage.objects;
  drop policy if exists "writesatori media updates" on storage.objects;
  drop policy if exists "writesatori media deletes" on storage.objects;
  create policy "writesatori media uploads" on storage.objects for insert to authenticated
    with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.is_write_member()));
  create policy "writesatori media updates" on storage.objects for update to authenticated
    using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.is_write_member()));
  create policy "writesatori media deletes" on storage.objects for delete to authenticated
    using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.is_write_member()));
end $$;
