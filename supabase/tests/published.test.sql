-- 0017: published documents. Re-runnable, and still owner-only.
insert into auth.users values ('bbbbbbbb-0000-0000-0000-000000000001', 'cenmarf@gmail.com') on conflict do nothing;
set role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000001', false);
insert into public.documents (title, content_text) values ('Your Attention Is the New Wealth', 'x'), ('Still a draft', 'y');
update public.documents set published_at = now(), published_url = 'https://example.substack.com/p/attention', substack_post_id = 123
  where title = 'Your Attention Is the New Wealth';
do $$ begin
  if (select count(*) from public.documents where published_at is null) <> 1 then raise exception 'drafts count wrong'; end if;
  if (select substack_post_id from public.documents where published_at is not null) <> 123 then raise exception 'post id not saved'; end if;
end $$;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000002', false);
do $$ begin
  if (select count(*) from public.documents) <> 0 then raise exception 'documents leaked'; end if;
end $$;
reset role;
select 'published SQL tests passed';
