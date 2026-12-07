-- Endpoints belong to a specific recipient, logged-in session, and existing couple.
create table doori_private.push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references doori_private.people(user_id) on delete cascade,
  pair_id uuid not null references doori_private.pairs(id) on delete cascade,
  session_id uuid not null references auth.sessions(id) on delete cascade,
  endpoint text not null unique check (octet_length(endpoint) between 20 and 2048),
  subscribed timestamptz not null default clock_timestamp(),
  rate_start timestamptz,
  rate_count integer not null default 0
);
create index doori_push_recipient_idx on doori_private.push_devices(pair_id,user_id);
create table doori_private.push_claims (
  pair_id uuid not null,
  heart_id text not null,
  device_id uuid not null references doori_private.push_devices(id) on delete cascade,
  taken timestamptz not null default clock_timestamp(),
  primary key(pair_id,heart_id,device_id),
  foreign key(pair_id,heart_id) references doori_private.hearts(pair_id,id) on delete cascade
);
alter table doori_private.push_devices enable row level security;
alter table doori_private.push_claims enable row level security;
revoke all on doori_private.push_devices, doori_private.push_claims from public,anon,authenticated;

-- This RPC is reachable exclusively with the Edge service credential. The key is never
-- stored in the web application, sent to a user, or written to application logs.
create function public.doori_push_keys(candidate jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare value jsonb;
begin
  select decrypted_secret::jsonb into value from vault.decrypted_secrets where name='doori_vapid_pair_v1';
  if value is null and candidate is not null then
    perform pg_advisory_xact_lock(hashtextextended('doori_vapid_pair_v1',0));
    select decrypted_secret::jsonb into value from vault.decrypted_secrets where name='doori_vapid_pair_v1';
    if value is null then
      if candidate->>'publicKey' is null or candidate->>'publicKey' !~ '^[A-Za-z0-9_-]{87}$'
        or candidate #>> '{jwk,kty}' is distinct from 'EC'
        or candidate #>> '{jwk,crv}' is distinct from 'P-256'
        or candidate #>> '{jwk,d}' is null then raise exception 'Invalid application key'; end if;
      perform vault.create_secret(candidate::text,'doori_vapid_pair_v1','DOORI Web Push application server key');
      value:=candidate;
    end if;
  end if;
  return value;
end $$;
revoke all on function public.doori_push_keys(jsonb) from public,anon,authenticated;
grant execute on function public.doori_push_keys(jsonb) to service_role;

create function public.doori_push_device(
  operation text, actor uuid, login_id uuid, payload jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  pid uuid; partner uuid; heart text:=payload->>'heart_id'; url text:=payload->>'endpoint';
  device uuid; sub doori_private.push_devices; sent_at timestamptz; devices jsonb;
begin
  if actor is null or login_id is null or not exists (
    select 1 from auth.sessions s join auth.users u on u.id=s.user_id
    where s.id=login_id and s.user_id=actor and (s.not_after is null or s.not_after>clock_timestamp())
      and u.deleted_at is null and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=clock_timestamp())
  ) then raise exception using errcode='42501', message='Login required'; end if;
  if operation='unsubscribe' then
    delete from doori_private.push_devices where user_id=actor and session_id=login_id and endpoint=url;
    return jsonb_build_object('ok',true);
  end if;
  select p.id into pid from doori_private.pairs p join doori_private.people me on me.pair_id=p.id
    where me.user_id=actor and p.id::text=payload->>'pair_id' for update of p;
  if pid is null then raise exception using errcode='42501',message='Connection required'; end if;
  if operation='subscribe' then
    if url is null or url !~ '^https://' or octet_length(url)>2048 then raise exception 'Invalid endpoint'; end if;
    select * into sub from doori_private.push_devices where endpoint=url;
    if found then
      if (sub.user_id,sub.pair_id,sub.session_id) is distinct from (actor,pid,login_id) then
        raise exception 'Resubscribe this device'; end if;
    else
      if (select count(*) from doori_private.push_devices where user_id=actor)>=12 then raise exception 'Device limit reached'; end if;
      insert into doori_private.push_devices(user_id,pair_id,session_id,endpoint) values(actor,pid,login_id,url);
    end if;
    return jsonb_build_object('ok',true);
  end if;
  if operation not in ('plan','take','gone') then raise exception 'Invalid operation'; end if;
  select m.user_id into partner from doori_private.people m join auth.users u on u.id=m.user_id
    where m.pair_id=pid and m.user_id<>actor and u.deleted_at is null;
  select created into sent_at from doori_private.hearts h where h.pair_id=pid and h.id=heart and h.user_id=actor
    and h.created>=clock_timestamp()-interval '90 seconds';
  if sent_at is null then return case when operation='plan' then '[]'::jsonb else 'null'::jsonb end; end if;
  if operation='plan' then
    select coalesce(jsonb_agg(d.id),'[]'::jsonb) into devices from doori_private.push_devices d
      where d.pair_id=pid and d.user_id=partner and d.subscribed<=sent_at;
    return devices;
  end if;
  device:=(payload->>'device_id')::uuid;
  select d.* into sub from doori_private.push_devices d join auth.sessions s on s.id=d.session_id
    join auth.users u on u.id=s.user_id where d.id=device and d.pair_id=pid and d.user_id=partner
    and d.subscribed<=sent_at and s.user_id=partner and (s.not_after is null or s.not_after>clock_timestamp())
    and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp()) for update of d;
  if not found then return 'null'::jsonb; end if;
  if operation='gone' then
    if exists(select 1 from doori_private.push_claims c where c.pair_id=pid and c.device_id=device and c.heart_id=heart) then
      delete from doori_private.push_devices where id=device;
    end if;
    return 'null'::jsonb;
  end if;
  -- At most one provider request per device/heart. Do not resend an uncertain delivery.
  if sub.rate_start > clock_timestamp()-interval '1 minute' and sub.rate_count>=6 then
    return 'null'::jsonb; end if;
  insert into doori_private.push_claims(pair_id,heart_id,device_id) values(pid,heart,device)
    on conflict do nothing;
  if not found then return 'null'::jsonb; end if;
  update doori_private.push_devices set
    rate_count=case when rate_start>clock_timestamp()-interval '1 minute' then rate_count+1 else 1 end,
    rate_start=case when rate_start>clock_timestamp()-interval '1 minute' then rate_start else clock_timestamp() end
    where id=device;
  return to_jsonb(sub.endpoint);
end $$;
revoke all on function public.doori_push_device(text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.doori_push_device(text,uuid,uuid,jsonb) to service_role;
