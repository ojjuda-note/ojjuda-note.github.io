begin;
set local lock_timeout='4s';
-- Keep legacy records in place, invisible to clients and excluded from grants.
create unique index friendships_app_pair on public.friendships
  (app,least(requester,addressee),greatest(requester,addressee));
drop index public.friendships_pair;
create policy friendships_active_app_only on public.friendships
  as restrictive for all to public
  using (app in ('agit','park')) with check (app in ('agit','park'));

-- Keep the live definitions and grants. Abort the transaction on missing or
-- ambiguous matches rather than silently retaining an unscoped check.
do $migration$
declare
  target record;
  routine oid;
  src text;
  predicate text;
  changed text;
begin
  for target in select * from (values
    ('public','is_friend',false),
    ('public','photo_is_friend',false),
    ('ojjuda_arcade_internal','drinking_room',false),
    ('ojjuda_note_internal','send_friend_message',true),
    ('ojjuda_note_internal','friend_message_thread',true)
  ) as inputs(ns,fn,per_app) loop
    select p.oid, pg_get_functiondef(p.oid) into strict routine,src
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname=target.ns and p.proname=target.fn and p.prosrc like '%public.friendships%';
    predicate:=case when target.per_app then 'f.app = p_app' else 'f.app = ''agit''' end;
    if (select count(*) from regexp_matches(src,'f[.]status *= *''accepted''','gi'))<>1 then
      raise exception 'Unexpected friendship predicate in %',routine::regprocedure;
    end if;
    changed:=regexp_replace(src,'f[.]status *= *''accepted''','('||predicate||' and f.status = ''accepted'')','i');
    execute changed;
  end loop;
end
$migration$;
commit;
