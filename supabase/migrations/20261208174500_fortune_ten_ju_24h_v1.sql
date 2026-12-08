-- Separate 10-ju daily fortune access for a member for 24 hours.
-- Only a member-bound SHA-256 day fingerprint is transmitted; raw birthday
-- and calculated fortune text never enter this schema or the ledger.
create schema if not exists ojjuda_fortune_internal;
revoke all on schema ojjuda_fortune_internal from public,anon,authenticated,service_role;
grant usage on schema ojjuda_fortune_internal to authenticated;

create table if not exists ojjuda_fortune_internal.entitlements (
  user_id uuid not null references auth.users(id) on delete cascade,
  day_key text not null check (day_key ~ '^[0-9a-f]{64}$'),
  request_id uuid not null unique references ojjuda_note_internal.spend_requests(request_id) on delete cascade,
  price integer not null default 10 check (price=10),
  purchased_at timestamptz not null default now(),
  primary key (user_id,day_key)
);
alter table ojjuda_fortune_internal.entitlements enable row level security;
revoke all on table ojjuda_fortune_internal.entitlements from public,anon,authenticated,service_role;

create or replace function ojjuda_fortune_internal.receipt_v1(
  p_user uuid,p_day_key text,p_coins integer,p_now timestamptz,
  p_replayed boolean,p_entitlement_replayed boolean,p_charged integer
) returns jsonb language sql stable security invoker set search_path='' as $function$
  select pg_catalog.jsonb_build_object(
    'ok',true,'entitled',true,'request_id',e.request_id,'day_key',e.day_key,
    'product','fortune','topic','daily','title','오늘의 운세','price',10,
    'coins',p_coins,'charged',p_charged,'replayed',p_replayed,
    'entitlement_replayed',p_entitlement_replayed,
    'paid_at',e.purchased_at,'expires_at',e.purchased_at+interval '24 hours',
    'server_now',p_now,'access_hours',24,'access_version',1,'entitlement_version',1
  )
  from ojjuda_fortune_internal.entitlements e
  join ojjuda_note_internal.spend_requests s on s.request_id=e.request_id
  where e.user_id=p_user and e.day_key=p_day_key
    and s.user_id=e.user_id and s.kind='fortune_reading_v1' and s.coins=10
    and s.created_at=e.purchased_at
    and s.result->'ok'='true'::jsonb and s.result->'entitled'='true'::jsonb
    and s.result->>'request_id'=e.request_id::text and s.result->>'day_key'=e.day_key
    and s.result->>'product'='fortune' and s.result->>'topic'='daily'
    and s.result->>'price'='10' and s.result->>'charged'='10'
    and s.result->>'access_version'='1' and s.result->>'access_hours'='24'
    and s.result->>'entitlement_version'='1';
$function$;
revoke all on function ojjuda_fortune_internal.receipt_v1(uuid,text,integer,timestamptz,boolean,boolean,integer)
  from public,anon,authenticated,service_role;

create or replace function ojjuda_fortune_internal.status_v1(p_day_key text default null)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare
  v_user uuid:=auth.uid();
  v_day_key text:=pg_catalog.lower(p_day_key);
  v_coins integer;
  v_now timestamptz;
  v_item jsonb;
begin
  if v_user is null then raise exception 'not_signed_in' using errcode='42501'; end if;
  if not exists(select 1 from auth.users where id=v_user and coalesce(is_anonymous,false)=false) then
    return pg_catalog.jsonb_build_object('ok',false,'reason','member_required');
  end if;
  if v_day_key is not null and v_day_key !~ '^[0-9a-f]{64}$' then
    return pg_catalog.jsonb_build_object('ok',false,'reason','invalid');
  end if;
  if not exists(select 1 from public.profiles where id=v_user) then
    return pg_catalog.jsonb_build_object('ok',false,'reason','profile_unavailable');
  end if;
  if public.is_banned(v_user) then return pg_catalog.jsonb_build_object('ok',false,'reason','banned'); end if;
  select coins into v_coins from public.user_private where user_id=v_user;
  if not found then return pg_catalog.jsonb_build_object('ok',false,'reason','wallet_unavailable'); end if;
  v_now:=pg_catalog.clock_timestamp();
  if v_day_key is not null and exists(select 1 from ojjuda_fortune_internal.entitlements
    where user_id=v_user and day_key=v_day_key) then
    v_item:=ojjuda_fortune_internal.receipt_v1(v_user,v_day_key,v_coins,v_now,true,true,0);
    if v_item is null then return pg_catalog.jsonb_build_object('ok',false,'reason','receipt_unavailable'); end if;
    if (v_item->>'expires_at')::timestamptz<=v_now then v_item:=null; end if;
  end if;
  return pg_catalog.jsonb_build_object(
    'ok',true,'coins',v_coins,'day_key',v_day_key,'price',10,
    'server_now',v_now,'access_hours',24,'access_version',1,'entitlement_version',1,
    'entitlement',v_item
  );
end;
$function$;
revoke all on function ojjuda_fortune_internal.status_v1(text) from public,anon,authenticated,service_role;
grant execute on function ojjuda_fortune_internal.status_v1(text) to authenticated;

create or replace function ojjuda_fortune_internal.buy_v1(
  p_request_id uuid,p_day_key text,p_expected_user uuid,
  p_expected_charge integer,p_verify_only boolean default false
) returns jsonb language plpgsql security definer set search_path='' as $function$
declare
  v_user uuid:=auth.uid();
  v_day_key text:=pg_catalog.lower(p_day_key);
  v_coins integer;
  v_previous record;
  v_item jsonb;
  v_result jsonb;
  v_now timestamptz;
  v_required integer:=10;
begin
  if v_user is null then raise exception 'not_signed_in' using errcode='42501'; end if;
  if p_expected_user is distinct from v_user then
    return pg_catalog.jsonb_build_object('ok',false,'reason','account_changed');
  end if;
  if not exists(select 1 from auth.users where id=v_user and coalesce(is_anonymous,false)=false) then
    return pg_catalog.jsonb_build_object('ok',false,'reason','member_required');
  end if;
  if p_request_id is null or v_day_key is null or v_day_key !~ '^[0-9a-f]{64}$'
    or p_expected_charge is null or p_expected_charge not in (0,10) or p_verify_only is null then
    return pg_catalog.jsonb_build_object('ok',false,'reason','invalid');
  end if;
  if p_verify_only then
    select coins into v_coins from public.user_private where user_id=v_user;
  else
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request_id::text,0));
    select coins into v_coins from public.user_private where user_id=v_user for update;
  end if;
  if not found then return pg_catalog.jsonb_build_object('ok',false,'reason','wallet_unavailable'); end if;
  if not exists(select 1 from public.profiles where id=v_user) then
    return pg_catalog.jsonb_build_object('ok',false,'reason','profile_unavailable');
  end if;
  if public.is_banned(v_user) then return pg_catalog.jsonb_build_object('ok',false,'reason','banned'); end if;
  v_now:=pg_catalog.clock_timestamp();

  select user_id,kind,result into v_previous from ojjuda_note_internal.spend_requests where request_id=p_request_id;
  if found and (v_previous.user_id<>v_user or v_previous.kind<>'fortune_reading_v1'
    or v_previous.result->>'day_key' is distinct from v_day_key) then
    return pg_catalog.jsonb_build_object('ok',false,'reason','request_conflict');
  end if;

  if exists(select 1 from ojjuda_fortune_internal.entitlements where user_id=v_user and day_key=v_day_key) then
    v_item:=ojjuda_fortune_internal.receipt_v1(v_user,v_day_key,v_coins,v_now,true,true,0);
    if v_item is null then return pg_catalog.jsonb_build_object('ok',false,'reason','receipt_unavailable'); end if;
  end if;

  if v_previous.user_id is not null then
    if v_item is null then return pg_catalog.jsonb_build_object('ok',false,'reason','receipt_unavailable'); end if;
    if v_item->>'request_id' is distinct from p_request_id::text or (v_item->>'expires_at')::timestamptz<=v_now then
      return pg_catalog.jsonb_build_object('ok',false,'reason','access_expired','coins',v_coins,'price',10,'server_now',v_now);
    end if;
    return v_item||pg_catalog.jsonb_build_object('entitlement_replayed',false);
  end if;
  if v_item is not null and (v_item->>'expires_at')::timestamptz>v_now then
    v_result:=v_item;v_required:=0;
  end if;
  if not p_verify_only and p_expected_charge<>v_required then
    return pg_catalog.jsonb_build_object('ok',false,'reason','price_changed','coins',v_coins,'price',10,'required',v_required,'server_now',v_now);
  end if;
  if v_result is not null then return v_result; end if;
  if p_verify_only then
    return pg_catalog.jsonb_build_object('ok',false,'reason','not_found','coins',v_coins,'price',10,'required',10,'server_now',v_now);
  end if;
  if v_coins<10 then
    return pg_catalog.jsonb_build_object('ok',false,'reason','coins','coins',v_coins,'price',10,'required',10,'server_now',v_now);
  end if;

  update public.user_private set coins=coins-10 where user_id=v_user and coins>=10 returning coins into v_coins;
  if not found then return pg_catalog.jsonb_build_object('ok',false,'reason','coins'); end if;
  v_result:=pg_catalog.jsonb_build_object(
    'ok',true,'entitled',true,'request_id',p_request_id,'day_key',v_day_key,
    'product','fortune','topic','daily','title','오늘의 운세','price',10,
    'coins',v_coins,'charged',10,'replayed',false,'entitlement_replayed',false,
    'paid_at',v_now,'expires_at',v_now+interval '24 hours','server_now',v_now,
    'access_hours',24,'access_version',1,'entitlement_version',1
  );
  insert into ojjuda_note_internal.spend_requests(request_id,user_id,kind,coins,result,created_at)
    values(p_request_id,v_user,'fortune_reading_v1',10,v_result,v_now);
  insert into ojjuda_fortune_internal.entitlements(user_id,day_key,request_id,price,purchased_at)
    values(v_user,v_day_key,p_request_id,10,v_now)
    on conflict(user_id,day_key) do update set request_id=excluded.request_id,purchased_at=excluded.purchased_at;
  return v_result;
end;
$function$;
revoke all on function ojjuda_fortune_internal.buy_v1(uuid,text,uuid,integer,boolean)
  from public,anon,authenticated,service_role;
grant execute on function ojjuda_fortune_internal.buy_v1(uuid,text,uuid,integer,boolean) to authenticated;

create or replace function public.fortune_status_v1(p_day_key text default null)
returns jsonb language sql security invoker set search_path='' as $function$
  select ojjuda_fortune_internal.status_v1(p_day_key);
$function$;
create or replace function public.fortune_buy_v1(
  p_request_id uuid,p_day_key text,p_expected_user uuid,
  p_expected_charge integer,p_verify_only boolean default false
) returns jsonb language sql security invoker set search_path='' as $function$
  select ojjuda_fortune_internal.buy_v1(p_request_id,p_day_key,p_expected_user,p_expected_charge,p_verify_only);
$function$;
revoke all on function public.fortune_status_v1(text) from public,anon,authenticated,service_role;
revoke all on function public.fortune_buy_v1(uuid,text,uuid,integer,boolean) from public,anon,authenticated,service_role;
grant execute on function public.fortune_status_v1(text) to authenticated;
grant execute on function public.fortune_buy_v1(uuid,text,uuid,integer,boolean) to authenticated;

notify pgrst,'reload schema';
