-- Agit child accounts have their own guardian receipt and a narrow application role.
create role agit_junior nologin noinherit;
grant agit_junior to authenticator;
grant usage on schema public, auth to agit_junior;
grant execute on function auth.uid(),auth.role() to agit_junior;

create table ojjuda_account_internal.agit_guardian_consents (
  id uuid primary key default gen_random_uuid(),
  token_digest bytea not null unique,
  child_email text not null,
  birth_date date not null,
  guardian_email text not null check (guardian_email <> child_email),
  evidence_id text not null unique,
  reviewed_by uuid not null,
  notice_version text not null default 'agit-guardian-v1' check (notice_version='agit-guardian-v1'),
  verified_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default (clock_timestamp() + interval '48 hours'),
  child_user_id uuid unique references auth.users(id) on delete cascade,
  consumed_at timestamptz,
  revoked_at timestamptz,
  withdrawal_evidence_id text unique,
  withdrawn_by uuid,
  upgraded_at timestamptz,
  upgrade_terms text,
  check ((child_user_id is null)=(consumed_at is null)),
  check ((upgraded_at is null)=(upgrade_terms is null))
);
create index agit_guardian_child_email on ojjuda_account_internal.agit_guardian_consents(child_email);

create table ojjuda_account_internal.agit_junior_hidden_groups (
  child_id uuid not null references auth.users(id) on delete cascade,
  group_id uuid not null references ojjuda_groups_internal.rooms(id) on delete cascade,
  primary key(child_id,group_id)
);
create table ojjuda_account_internal.agit_junior_group_reports (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references auth.users(id) on delete cascade,
  group_id uuid not null references ojjuda_groups_internal.rooms(id) on delete cascade,
  reason text not null check (reason in ('unsafe','personal_info','other')),
  created_at timestamptz not null default clock_timestamp(),
  resolved_at timestamptz,
  resolved_by uuid,
  unique(child_id,group_id)
);
alter table ojjuda_account_internal.agit_guardian_consents enable row level security;
alter table ojjuda_account_internal.agit_junior_hidden_groups enable row level security;
alter table ojjuda_account_internal.agit_junior_group_reports enable row level security;
revoke all on ojjuda_account_internal.agit_guardian_consents,ojjuda_account_internal.agit_junior_hidden_groups,
  ojjuda_account_internal.agit_junior_group_reports from public,anon,authenticated,agit_junior,park_junior;

create function public.agit_guardian_signup_open() returns boolean
language sql stable set search_path='' as $$
  select now() >= timestamptz '2027-01-05 00:00:00+09'
$$;

create function public.agit_guardian_record_reply(p_child_email text,p_birth date,p_guardian_email text,p_evidence_id text)
returns text language plpgsql security definer set search_path='' as $$
declare
  child text:=lower(btrim(p_child_email)); guardian text:=lower(btrim(p_guardian_email));
  evidence text:=btrim(p_evidence_id); token text;
  years integer:=ojjuda_account_internal.age_on(p_birth,(now() at time zone 'Asia/Seoul')::date);
begin
  if auth.uid() is null or public.is_admin() is not true then raise exception 'not_admin' using errcode='42501'; end if;
  if not public.agit_guardian_signup_open() then raise exception 'agit_signup_not_open'; end if;
  if years is null or years not in (12,13) or ojjuda_account_internal.signup_email_valid(child) is not true
     or coalesce(guardian,'') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or length(guardian)>254
     or guardian=child or coalesce(length(evidence),0) not between 4 and 240 then
    raise exception 'invalid_guardian_reply' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(child,1742));
  if exists(select from auth.users where lower(email)=child) then raise exception 'account_already_exists'; end if;
  update ojjuda_account_internal.agit_guardian_consents set revoked_at=clock_timestamp()
    where child_email=child and consumed_at is null and revoked_at is null;
  token:=encode(extensions.gen_random_bytes(32),'hex');
  insert into ojjuda_account_internal.agit_guardian_consents(token_digest,child_email,birth_date,guardian_email,evidence_id,reviewed_by)
    values(sha256(convert_to(token,'UTF8')),child,p_birth,guardian,evidence,auth.uid());
  return token;
end $$;

create function public.agit_guardian_code_valid(p_code text) returns boolean
language sql stable security definer set search_path='' as $$
  select public.agit_guardian_signup_open() and coalesce(p_code ~ '^[0-9a-f]{64}$',false) and exists(
    select from ojjuda_account_internal.agit_guardian_consents where token_digest=sha256(convert_to(p_code,'UTF8'))
      and consumed_at is null and revoked_at is null and expires_at>now())
$$;

create function public.agit_guardian_withdraw(p_child_email text,p_guardian_email text,p_evidence_id text)
returns void language plpgsql security definer set search_path='' as $$
declare consent ojjuda_account_internal.agit_guardian_consents; evidence text:=btrim(p_evidence_id);
begin
  if auth.uid() is null or public.is_admin() is not true then raise exception 'not_admin' using errcode='42501'; end if;
  if coalesce(length(evidence),0) not between 4 and 240 then raise exception 'invalid_guardian_reply'; end if;
  perform pg_advisory_xact_lock(hashtextextended(lower(btrim(p_child_email)),1742));
  select * into strict consent from ojjuda_account_internal.agit_guardian_consents
   where child_email=lower(btrim(p_child_email)) and guardian_email=lower(btrim(p_guardian_email))
     and upgraded_at is null and (consumed_at is not null or expires_at>now())
     and (revoked_at is null or withdrawal_evidence_id=evidence) for update;
  if consent.revoked_at is not null then return; end if;
  update ojjuda_account_internal.agit_guardian_consents set revoked_at=clock_timestamp(),withdrawn_by=auth.uid(),
    withdrawal_evidence_id=evidence where id=consent.id;
  if consent.child_user_id is not null then
    -- A revoked member has no upload entitlement. Ban and invalidate live sessions immediately.
    update auth.users set banned_until='infinity' where id=consent.child_user_id;
    delete from auth.sessions where user_id=consent.child_user_id;
  end if;
end $$;

-- Remove attribution before existing campaign/referral triggers see child signup metadata.
create function ojjuda_account_internal.exclude_agit_child_attribution() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.raw_user_meta_data->>'agit_signup'='true' or new.raw_user_meta_data ? 'agit_guardian_code'
     or new.role='agit_junior' or new.raw_app_meta_data->>'agit_guardian_account'='true' then
    new.raw_user_meta_data:=new.raw_user_meta_data-array['referrer_code','referrer_id','referrer_nickname','campaign_visit_token'];
  end if;
  return new;
end $$;
revoke all on function ojjuda_account_internal.exclude_agit_child_attribution() from public;
create trigger agit_child_exclude_attribution before insert or update of raw_user_meta_data on auth.users
 for each row execute function ojjuda_account_internal.exclude_agit_child_attribution();

-- Keep the production signup trigger intact for all existing apps. Extend its age branch at the point
-- where the common identity parser already validated the password, email, DOB and phone.
do $migration$
declare original text:=pg_get_functiondef('ojjuda_account_internal.capture_signup_identity()'::regprocedure); revised text;
begin
  if strpos(original,'elsif years<14 then')=0 or strpos(original,'park_guardian_code_valid')=0 then
    raise exception 'Unexpected signup identity trigger'; end if;
  revised:=replace(original,'elsif years<14 then',$branch$
  elsif meta->>'agit_signup'='true' or meta ? 'agit_guardian_code' or meta->>'terms_version'='agit-guardian-v1' then
    code:=meta->>'agit_guardian_code';
    if years not in (12,13) or meta->>'agit_signup' is distinct from 'true'
       or meta ? 'park_guardian_code' or meta->>'park_signup'='true'
       or meta->>'terms_version' is distinct from 'agit-guardian-v1' or public.agit_guardian_code_valid(code) is not true then
      raise exception 'agit_guardian_consent_required' using errcode='42501'; end if;
    perform pg_advisory_xact_lock(hashtextextended(lower(btrim(new.email)),1742));
    update ojjuda_account_internal.agit_guardian_consents set consumed_at=clock_timestamp(),child_user_id=new.id
      where token_digest=sha256(convert_to(code,'UTF8')) and child_email=lower(btrim(new.email)) and birth_date=member_birth
        and revoked_at is null and consumed_at is null and expires_at>clock_timestamp()
        and notice_version=meta->>'terms_version' returning id into consent_id;
    if consent_id is null then raise exception 'agit_guardian_consent_required' using errcode='42501'; end if;
    update auth.users set role='agit_junior',raw_app_meta_data=coalesce(raw_app_meta_data,'{}'::jsonb)
      || jsonb_build_object('agit_guardian_account',true) where id=new.id;
    if coalesce(char_length(replace(btrim(meta->>'nickname'),'❤️❤️','♥')),0) not between 1 and 12 then
      raise exception 'nickname_required'; end if;
    -- Keep the nickname private in Auth. An ordinary profile and wallet are created by the normal
    -- Agit setup only after personal acceptance of ordinary membership at age fourteen.
  elsif years<14 then$branch$);
  execute replace(revised,'''park_guardian_code'',''park_signup'']','''park_guardian_code'',''park_signup'',''agit_guardian_code'',''agit_signup'']');
  original:=pg_get_functiondef('ojjuda_account_internal.strip_captured_signup_fields()'::regprocedure);
  revised:=replace(original,'''park_guardian_code'',''park_signup'']','''park_guardian_code'',''park_signup'',''agit_guardian_code'',''agit_signup'']');
  if revised=original then raise exception 'Unexpected Auth identity cleanup'; end if;
  execute revised;
end $migration$;

-- GoTrue may restore its default role after INSERT or on subsequent refreshes.
create function ojjuda_account_internal.keep_agit_junior_role() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if (old.role='agit_junior' or new.role='agit_junior' or old.raw_app_meta_data->>'agit_guardian_account'='true'
      or new.raw_app_meta_data->>'agit_guardian_account'='true') and exists (
      select from ojjuda_account_internal.agit_guardian_consents where child_user_id=new.id and upgraded_at is null) then
    new.role:='agit_junior';
    new.raw_app_meta_data:=coalesce(new.raw_app_meta_data,'{}'::jsonb)||'{"agit_guardian_account":true}'::jsonb;
  end if;
  return new;
end $$;
revoke all on function ojjuda_account_internal.keep_agit_junior_role() from public;
create trigger keep_agit_junior_role before update of role,raw_app_meta_data on auth.users
  for each row execute function ojjuda_account_internal.keep_agit_junior_role();

create function ojjuda_account_internal.require_agit_junior() returns uuid
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if auth.role() is distinct from 'agit_junior' or not exists(
    select from auth.users u join ojjuda_account_internal.agit_guardian_consents c on c.child_user_id=u.id
    where u.id=actor and u.role='agit_junior' and u.raw_app_meta_data->>'agit_guardian_account'='true'
      and not coalesce(u.is_anonymous,false) and u.deleted_at is null and u.email_confirmed_at is not null
      and (u.banned_until is null or u.banned_until<=now()) and c.revoked_at is null and c.upgraded_at is null
  ) or public.is_banned(actor) then raise exception 'agit_membership_unavailable' using errcode='42501'; end if;
  return actor;
end $$;
revoke all on function ojjuda_account_internal.require_agit_junior() from public;

-- Chain with Park's live pre-request guard without touching its implementation. No normal-role JWT
-- may be used for a restricted account. Only these paths are served even if future RPCs grant PUBLIC.
create function public.check_agit_and_park_session() returns void
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); route text:=current_setting('request.path',true);
begin
  if auth.role()='agit_junior' or exists(select from ojjuda_account_internal.agit_guardian_consents
                                       where child_user_id=actor and upgraded_at is null) then
    perform ojjuda_account_internal.require_agit_junior();
    if coalesce(route,'') not in ('/rpc/agit_junior_group_directory','/rpc/agit_junior_hide_group',
       '/rpc/agit_junior_report_group','/rpc/agit_junior_delete_account','/rpc/agit_junior_upgrade') then
      raise exception 'agit_junior_service_only' using errcode='42501'; end if;
    return;
  end if;
  perform public.check_park_junior_session();
end $$;
revoke all on function public.check_agit_and_park_session() from public;
grant execute on function public.check_agit_and_park_session() to anon,authenticated,park_junior,agit_junior,service_role;
do $$ begin
  if exists(select from pg_db_role_setting s cross join lateral unnest(s.setconfig) x
     where s.setrole='authenticator'::regrole and s.setdatabase in (0,(select oid from pg_database where datname=current_database()))
       and x like 'pgrst.db_pre_request=%' and x<>'pgrst.db_pre_request=public.check_park_junior_session') then
    raise exception 'An existing PostgREST request hook must be preserved'; end if;
end $$;
alter role authenticator set pgrst.db_pre_request='public.check_agit_and_park_session';

-- Service-role game relays use this existing guard when deriving their actor from a bearer token.
do $$
declare original text:=pg_get_functiondef('public.park_require_shared_relay_actor(uuid)'::regprocedure); revised text;
begin
  revised:=replace(original,'begin',E'begin\n  if exists(select from ojjuda_account_internal.agit_guardian_consents where child_user_id=p_actor and upgraded_at is null) then raise exception ''agit_junior_service_only'' using errcode=''42501''; end if;');
  if revised=original then raise exception 'Unrecognized relay actor guard'; end if;
  execute revised;
end $$;

-- Reuse the existing room directory's all-ages public metadata; omit contact details and moderated text.
create view ojjuda_account_internal.agit_junior_discoverable_groups with (security_barrier=true,security_invoker=true) as
 select r.id,r.name,r.description from ojjuda_groups_internal.rooms r
 where not r.deleting and r.age_policy='all' and public.has_banned(r.name||' '||r.description) is not true
   and (r.name||' '||r.description) !~* '(https?://|www[.]|[[:alnum:]._%+-]+@[[:alnum:].-]+[.][[:alpha:]]{2,}|01[016789][- .]?[0-9]{3,4}[- .]?[0-9]{4})';
revoke all on ojjuda_account_internal.agit_junior_discoverable_groups from public,anon,authenticated,agit_junior,park_junior;

create function public.agit_junior_group_directory() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=ojjuda_account_internal.require_agit_junior();
begin
  -- The existing directory lists room names/descriptions. Keep those columns only, for all-ages rooms.
  return (select coalesce(jsonb_agg(to_jsonb(listed) order by listed.name,listed.id),'[]'::jsonb) from (
    select r.id,r.name,r.description from ojjuda_account_internal.agit_junior_discoverable_groups r
     where not exists(select from ojjuda_account_internal.agit_junior_hidden_groups h
       where h.child_id=actor and h.group_id=r.id) order by r.name,r.id limit 100
  ) listed);
end $$;

create function public.agit_junior_hide_group(p_group_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=ojjuda_account_internal.require_agit_junior();
begin
  if not exists(select from ojjuda_account_internal.agit_junior_discoverable_groups where id=p_group_id) then
    raise exception 'group_unavailable' using errcode='42501'; end if;
  insert into ojjuda_account_internal.agit_junior_hidden_groups(child_id,group_id) values(actor,p_group_id) on conflict do nothing;
end $$;

create function public.agit_junior_report_group(p_group_id uuid,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=ojjuda_account_internal.require_agit_junior();
begin
  if coalesce(p_reason,'') not in ('unsafe','personal_info','other') then raise exception 'invalid_report_reason'; end if;
  perform public.agit_junior_hide_group(p_group_id);
  insert into ojjuda_account_internal.agit_junior_group_reports(child_id,group_id,reason) values(actor,p_group_id,p_reason)
    on conflict(child_id,group_id) do nothing;
end $$;

create function public.agit_junior_group_reports() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or public.is_admin() is not true then raise exception 'not_admin' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at,q.id),'[]'::jsonb) from (
    select t.id,r.name as group_name,t.reason,t.created_at from ojjuda_account_internal.agit_junior_group_reports t
    join ojjuda_groups_internal.rooms r on r.id=t.group_id where t.resolved_at is null order by t.created_at,t.id limit 100
  ) q);
end $$;

create function public.agit_junior_resolve_group_report(p_report_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or public.is_admin() is not true then raise exception 'not_admin' using errcode='42501'; end if;
  update ojjuda_account_internal.agit_junior_group_reports set resolved_at=clock_timestamp(),resolved_by=auth.uid()
    where id=p_report_id and resolved_at is null;
end $$;

create function public.agit_junior_delete_account(p_expected_user_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if ojjuda_account_internal.require_agit_junior() is distinct from p_expected_user_id then
    raise exception 'account_changed' using errcode='42501'; end if;
  perform ojjuda_account_deletion.prepare(p_expected_user_id);
  perform ojjuda_account_deletion.finish(p_expected_user_id);
end $$;

-- A child who reaches fourteen can accept ordinary membership personally. Never auto-upgrade permissions on a birthday.
create function public.agit_junior_upgrade(p_terms_version text) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=ojjuda_account_internal.require_agit_junior(); birth date;
begin
  if p_terms_version is distinct from '2026-11-20' then raise exception 'signup_consent_required'; end if;
  select c.birth_date into strict birth from ojjuda_account_internal.agit_guardian_consents c
    where c.child_user_id=actor and c.upgraded_at is null and c.revoked_at is null for update;
  if ojjuda_account_internal.age_on(birth,(now() at time zone 'Asia/Seoul')::date)<14 then
    raise exception 'signup_age_14_or_older_required' using errcode='42501'; end if;
  update ojjuda_account_internal.agit_guardian_consents set upgraded_at=clock_timestamp(),upgrade_terms=p_terms_version where child_user_id=actor;
  update auth.users set role='authenticated',raw_app_meta_data=raw_app_meta_data-'agit_guardian_account' where id=actor;
end $$;

revoke all on function public.agit_guardian_signup_open(),public.agit_guardian_code_valid(text),
  public.agit_guardian_record_reply(text,date,text,text),public.agit_guardian_withdraw(text,text,text),
  public.agit_junior_group_reports(),public.agit_junior_resolve_group_report(uuid),public.agit_junior_group_directory(),
  public.agit_junior_hide_group(uuid),public.agit_junior_report_group(uuid,text),public.agit_junior_delete_account(uuid),
  public.agit_junior_upgrade(text) from public,anon,authenticated,park_junior,agit_junior;
grant execute on function public.agit_guardian_signup_open(),public.agit_guardian_code_valid(text) to anon,authenticated;
grant execute on function public.agit_guardian_record_reply(text,date,text,text),public.agit_guardian_withdraw(text,text,text),
  public.agit_junior_group_reports(),public.agit_junior_resolve_group_report(uuid) to authenticated;
grant execute on function public.agit_junior_group_directory(),public.agit_junior_hide_group(uuid),public.agit_junior_report_group(uuid,text),
  public.agit_junior_delete_account(uuid),public.agit_junior_upgrade(text) to agit_junior;

select cron.schedule('agit-guardian-expired-grants','31 * * * *',
  'delete from ojjuda_account_internal.agit_guardian_consents where child_user_id is null and (expires_at<now() or revoked_at is not null)');
notify pgrst,'reload config';
notify pgrst,'reload schema';
