-- Audited production account functions, read-only capture on 2026-12-02.
-- This fixture retains the real profile/ban/deletion/age boundaries; no account data.

CREATE OR REPLACE FUNCTION public.check_banned_cols()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
declare col text; submitted text; previous text;
begin
  foreach col in array tg_argv loop
    execute format('select ($1).%I::text',col) into submitted using new;
    if tg_op='UPDATE' then
      execute format('select ($1).%I::text',col) into previous using old;
      if submitted is not distinct from previous then continue; end if;
    end if;
    if submitted is not null then
      new := jsonb_populate_record(new,jsonb_build_object(col,public.mask_banned(submitted)));
    end if;
  end loop;
  return new;
end;
$function$;

revoke all on function check_banned_cols() from public,anon,authenticated,service_role,park_junior;
grant execute on function check_banned_cols() to anon;
grant execute on function check_banned_cols() to authenticated;
grant execute on function check_banned_cols() to service_role;
grant execute on function check_banned_cols() to park_junior;

CREATE OR REPLACE FUNCTION public.ensure_member_for_note(p_nickname text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_name text;
begin
  if v_uid is null then
    raise exception 'sign_in_required' using errcode = '42501';
  end if;

  if not exists (select 1 from public.profiles where id = v_uid) then
    v_name := pg_catalog.btrim(p_nickname);
    if v_name is null or pg_catalog.char_length(replace(v_name,'❤️❤️','♥')) not between 1 and 12 then
      raise exception 'nickname_required' using errcode = '22023';
    end if;
    insert into public.profiles (id, nickname)
    values (v_uid, v_name)
    on conflict (id) do nothing;
  end if;

  insert into public.user_private (user_id)
  values (v_uid)
  on conflict (user_id) do nothing;
  return true;
end;
$function$;

revoke all on function ensure_member_for_note(text) from public,anon,authenticated,service_role,park_junior;
grant execute on function ensure_member_for_note(text) to authenticated;
grant execute on function ensure_member_for_note(text) to service_role;

CREATE OR REPLACE FUNCTION public.is_banned(u uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NOT (
    coalesce(auth.uid() = u, false)
    OR coalesce(nullif(pg_catalog.current_setting('role', true), 'none'), session_user)
       IN ('service_role', 'postgres', 'supabase_admin')
  ) THEN
    RAISE EXCEPTION 'helper_scope_denied' USING ERRCODE = '42501';
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.user_private p
    WHERE p.user_id = u AND p.banned_until IS NOT NULL AND p.banned_until > now()
  );
END;
$function$;

revoke all on function is_banned(uuid) from public,anon,authenticated,service_role,park_junior;
grant execute on function is_banned(uuid) to authenticated;
grant execute on function is_banned(uuid) to service_role;

CREATE OR REPLACE FUNCTION ojjuda_account_deletion.pending()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from ojjuda_account_deletion.requests where user_id=(select auth.uid()));
$function$;

revoke all on function ojjuda_account_deletion.pending() from public,anon,authenticated,service_role,park_junior;
grant execute on function ojjuda_account_deletion.pending() to authenticated;

CREATE OR REPLACE FUNCTION ojjuda_restaurants_internal.member_allowed()
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare u uuid := auth.uid();
begin
 if u is null then return false; end if;
 return exists(select 1 from auth.users a join public.profiles p on p.id=a.id
   where a.id=u and a.is_anonymous is not true and a.deleted_at is null
    and (a.banned_until is null or a.banned_until<=now()))
  and not coalesce(public.is_banned(u),false)
  and not ojjuda_account_deletion.pending();
end;
$function$;

revoke all on function ojjuda_restaurants_internal.member_allowed() from public,anon,authenticated,service_role,park_junior;

CREATE OR REPLACE FUNCTION ojjuda_restaurants_internal.require_member()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare u uuid := auth.uid();
begin
 if u is null then raise exception 'sign_in_required' using errcode='42501'; end if;
 if not ojjuda_restaurants_internal.member_allowed() then
  raise exception 'member_unavailable' using errcode='42501'; end if;
 return u;
end;
$function$;

revoke all on function ojjuda_restaurants_internal.require_member() from public,anon,authenticated,service_role,park_junior;

CREATE OR REPLACE FUNCTION ojjuda_rewards_internal.reserve_visit_gift()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  signup_amount integer := 0;
  launch_amount integer := 0;
  cutoff constant timestamptz := '2026-11-16 00:00:00+09';
  signed_in_at timestamptz;
  member_id uuid;
  new_member boolean;
begin
  -- Wallet INSERT and first sign-in can arrive in either order.
  if tg_table_schema='auth' then
    if new.is_anonymous is true or new.last_sign_in_at is null then return null; end if;
    signed_in_at := new.last_sign_in_at;
    member_id := new.id;
    new_member := not exists(select 1 from public.user_private w where w.user_id=member_id);
  else
    member_id := new.user_id;
    select u.last_sign_in_at into signed_in_at from auth.users u
      where u.id=member_id and not coalesce(u.is_anonymous,false);
    if not found then return null; end if;
    new_member := tg_op='INSERT';
    if tg_op='UPDATE' and statement_timestamp() >= cutoff then return null; end if;
  end if;
  if exists(select 1 from ojjuda_rewards_internal.visit_gifts where user_id=member_id) then return null; end if;
  if new_member then
    select (value::text)::integer into strict signup_amount from public.app_config where key='first_visit_ju';
  end if;
  if statement_timestamp() < cutoff or signed_in_at < cutoff then launch_amount := 10000; end if;
  if signup_amount + launch_amount > 0 then
    insert into ojjuda_rewards_internal.visit_gifts(user_id,first_visit_ju,launch_ju)
    values(member_id,signup_amount,launch_amount) on conflict(user_id) do nothing;
  end if;
  return null;
end;
$function$;

revoke all on function ojjuda_rewards_internal.reserve_visit_gift() from public,anon,authenticated,service_role,park_junior;

CREATE OR REPLACE FUNCTION public.pajang_age_group()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when auth.uid() is null
      or coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
      or not ojjuda_restaurants_internal.member_allowed()
      then 'blocked'
    else coalesce((
      select case
        when i.birth_date is null
          or i.birth_date > (now() at time zone 'Asia/Seoul')::date then 'blocked'
        when extract(year from age((now() at time zone 'Asia/Seoul')::date,i.birth_date)) >= 19 then 'adult'
        when extract(year from age((now() at time zone 'Asia/Seoul')::date,i.birth_date)) >= 14 then 'teen'
        else 'blocked'
      end
      from ojjuda_account_internal.member_identity i
      where i.user_id = auth.uid()
    ),'blocked')
  end;
$function$;

revoke all on function pajang_age_group() from public,anon,authenticated,service_role,park_junior;
grant execute on function pajang_age_group() to authenticated;

CREATE OR REPLACE FUNCTION public.pajang_art_allowed()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.pajang_age_group()='adult';
$function$;

revoke all on function pajang_art_allowed() from public,anon,authenticated,service_role,park_junior;
grant execute on function pajang_art_allowed() to authenticated;

CREATE OR REPLACE FUNCTION public.user_private_defaults()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  new.coins := 0;
  new.owned := '{}';
  new.last_checkin := null;
  return new;
end;
$function$;

revoke all on function user_private_defaults() from public,anon,authenticated,service_role,park_junior;
grant execute on function user_private_defaults() to service_role;
