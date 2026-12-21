-- 0018: WriteSatori is members-only on a database shared with InboxSatori.
-- The owner signs up AFTER the migration: the trigger must make them a member.
insert into auth.users values ('cccccccc-0000-0000-0000-000000000001', 'CenmarF@gmail.com');
insert into auth.users values ('cccccccc-0000-0000-0000-000000000002', 'someone@inbox.test');  -- an InboxSatori user
set role authenticated;

-- Owner: everything works as before.
select set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000001', false);
do $$ begin
  if not public.is_write_member() then raise exception 'owner is not a member'; end if;
end $$;
insert into public.documents (title, content_text) values ('Owner doc', 'x');
insert into public.posts (platform, content) values ('linkedin', 'Owner post');
insert into public.prompt_packs (name) values ('Owner pack');
insert into storage.objects (bucket_id, name) values ('media', 'cccccccc-0000-0000-0000-000000000001/photo.png');
do $$ begin
  if (select count(*) from public.documents where title = 'Owner doc') <> 1 then raise exception 'owner cannot read own doc'; end if;
end $$;

-- A signed-up stranger: can't write, can't read, can't upload, can't make themselves a member.
select set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000002', false);
do $$
declare blocked int := 0;
begin
  if public.is_write_member() then raise exception 'stranger counts as a member'; end if;
  begin insert into public.documents (title) values ('Sneaky'); exception when insufficient_privilege then blocked := blocked + 1; end;
  begin insert into public.posts (platform, content) values ('x', 'Sneaky'); exception when insufficient_privilege then blocked := blocked + 1; end;
  begin insert into public.prompt_packs (name) values ('Sneaky'); exception when insufficient_privilege then blocked := blocked + 1; end;
  begin insert into storage.objects (bucket_id, name) values ('media', 'cccccccc-0000-0000-0000-000000000002/x.png'); exception when insufficient_privilege then blocked := blocked + 1; end;
  begin insert into public.write_members (user_id) values ('cccccccc-0000-0000-0000-000000000002'); exception when insufficient_privilege then blocked := blocked + 1; end;
  if blocked <> 5 then raise exception 'stranger got through % of 5 doors', 5 - blocked; end if;
  if (select count(*) from public.documents) + (select count(*) from public.posts) <> 0 then raise exception 'stranger can read rows'; end if;
end $$;
reset role;
select 'members SQL tests passed';
