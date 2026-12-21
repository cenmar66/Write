-- Re-running older updates after 0018 must not add a looser "owner only" policy back.
do $$ begin
  if exists (select 1 from pg_policies where schemaname = 'public' and policyname = 'owner only'
             and tablename in ('documents', 'posts', 'prompt_packs', 'social_items', 'social_comments', 'social_account_stats')) then
    raise exception 'a looser owner-only policy came back';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'owner uploads') then
    raise exception 'the old media upload policy came back';
  end if;
end $$;
select 'members re-run SQL tests passed';
