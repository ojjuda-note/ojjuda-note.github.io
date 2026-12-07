-- A native background collector receives only a temporary upload/stop capability.
-- Neither handoff URLs nor this API expose Supabase access or refresh tokens.
set local lock_timeout='5s';
do $guard$
begin
  if (select md5(prosrc) from pg_catalog.pg_proc where oid='doori_private.location_state(uuid,uuid)'::regprocedure)
       is distinct from '42e973d09e2dbaf920a9faffee5984ab' or
     (select md5(prosrc) from pg_catalog.pg_proc where oid='doori_private.location_dispatch(text,jsonb)'::regprocedure)
       is distinct from '72af3a198f2d8a9ce475e8b23328c06d' then
    raise exception 'Doori location history changed; rebase background capability migration.';
  end if;
end $guard$;

create unlogged table doori_private.location_handoffs (
  code_hash bytea primary key check(octet_length(code_hash)=32),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null references auth.sessions(id) on delete cascade,
  pair_id uuid not null,
  created_at timestamptz not null,
  expires_at timestamptz not null,
  foreign key(pair_id,user_id) references doori_private.memberships(pair_id,user_id) on delete cascade,
  unique(user_id,session_id,pair_id),
  check(expires_at>created_at and expires_at<=created_at+interval '90 seconds')
);
create index doori_location_handoff_expiry on doori_private.location_handoffs(expires_at);
create index doori_location_handoff_session on doori_private.location_handoffs(session_id);
create index doori_location_handoff_pair on doori_private.location_handoffs(pair_id,user_id);
create unlogged table doori_private.location_uploads (
  token_hash bytea primary key check(octet_length(token_hash)=32),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null references auth.sessions(id) on delete cascade,
  pair_id uuid not null,
  lease uuid,
  created_at timestamptz not null,
  expires_at timestamptz not null,
  foreign key(pair_id,user_id) references doori_private.memberships(pair_id,user_id) on delete cascade,
  check(expires_at>created_at)
);
create unique index doori_location_upload_active on doori_private.location_uploads(pair_id,user_id) where lease is not null;
create unique index doori_location_upload_pending on doori_private.location_uploads(pair_id,user_id) where lease is null;
create index doori_location_upload_expiry on doori_private.location_uploads(expires_at);
create index doori_location_upload_user on doori_private.location_uploads(user_id);
create index doori_location_upload_session on doori_private.location_uploads(session_id);
alter table doori_private.location_handoffs enable row level security;
alter table doori_private.location_uploads enable row level security;
revoke all on doori_private.location_handoffs,doori_private.location_uploads from public,anon,authenticated;

create function doori_private.location_capability_secret()
returns text language sql volatile set search_path='' as $$
  -- Three independent cryptographic UUIDs provide more than 256 random bits;
  -- SHA-256 produces the 32-byte secret without an extension dependency.
  select encode(sha256(convert_to(gen_random_uuid()::text||gen_random_uuid()::text||gen_random_uuid()::text,'UTF8')),'hex')
$$;
revoke all on function doori_private.location_capability_secret() from public,anon,authenticated;

create function doori_private.background_member_call(operation text,payload jsonb,actor uuid,login_id uuid)
returns jsonb language plpgsql set search_path='' as $$
declare old_claims text:=current_setting('request.jwt.claims',true);
  old_sub text:=current_setting('request.jwt.claim.sub',true); result jsonb; peer uuid;
begin
  -- This helper is not callable by clients. Its owner/session come only from a
  -- validated, unexpired capability row (or the authenticated issue operation).
  if not doori_private.member_account_available(actor) or not exists(select from auth.sessions s
    where s.id=login_id and s.user_id=actor and (s.not_after is null or s.not_after>clock_timestamp())) then
    raise exception using errcode='42501',message='background_unavailable';
  end if;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','session_id',login_id)::text,true);
  if operation='check' then
    peer:=doori_private.location_peer(actor,(payload->>'pair_id')::uuid);
    if peer is null then raise exception using errcode='42501',message='background_unavailable'; end if;
    result:=jsonb_build_object('peer',peer);
  elsif operation='location' then
    result:=doori_private.location_dispatch('location',payload);
  else raise exception using errcode='22023',message='background_invalid'; end if;
  perform set_config('request.jwt.claims',coalesce(old_claims,''),true);
  perform set_config('request.jwt.claim.sub',coalesce(old_sub,''),true);
  return result;
exception when others then
  perform set_config('request.jwt.claims',coalesce(old_claims,''),true);
  perform set_config('request.jwt.claim.sub',coalesce(old_sub,''),true);
  raise;
end $$;
revoke all on function doori_private.background_member_call(text,jsonb,uuid,uuid) from public,anon,authenticated;

create function doori_private.background_lock_scope(actor uuid,login_id uuid,pid uuid)
returns uuid language plpgsql set search_path='' as $$
declare peer uuid;
begin
  peer:=(doori_private.background_member_call('check',jsonb_build_object('pair_id',pid),actor,login_id)->>'peer')::uuid;
  -- Keep Auth revocation and FK creation outside the person -> room lock order.
  perform 1 from auth.users where id in(actor,peer) order by id for key share;
  perform 1 from auth.sessions where id=login_id and user_id=actor
    and (not_after is null or not_after>clock_timestamp()) for key share;
  if not found then raise exception using errcode='42501',message='background_unavailable'; end if;
  perform 1 from doori_private.people where user_id in(actor,peer) order by user_id for update;
  perform 1 from doori_private.pairs p
    join doori_private.memberships mine on mine.pair_id=p.id and mine.user_id=actor
    join doori_private.memberships theirs on theirs.pair_id=p.id and theirs.user_id=peer
    where p.id=pid and p.archived_at is null for update of p;
  if not found then raise exception using errcode='42501',message='background_unavailable'; end if;
  return (doori_private.background_member_call('check',jsonb_build_object('pair_id',pid),actor,login_id)->>'peer')::uuid;
end $$;
revoke all on function doori_private.background_lock_scope(uuid,uuid,uuid) from public,anon,authenticated;

create function doori_private.location_background_dispatch(action text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid; login_id uuid; pid uuid; peer uuid; secret text; hash_value bytea;
  ticket doori_private.location_handoffs; capability doori_private.location_uploads;
  now_at timestamptz; expires timestamptz; lease_id uuid; previous_deadline timestamptz; new_deadline timestamptz;
  call_result jsonb; allowed_keys text[]; removed boolean;
begin
  if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>4096 or action is null
    or action not in ('issue','claim','start','status','point','stop') then
    raise exception using errcode='22023',message='background_invalid';
  end if;
  allowed_keys:=case action when 'issue' then array['pair_id'] when 'claim' then array['handoff_code']
    when 'point' then array['upload_token','lat','lng','accuracy','sampled_at'] else array['upload_token'] end;
  if (payload-allowed_keys)<>'{}'::jsonb then raise exception using errcode='22023',message='background_invalid'; end if;
  if action='issue' then
    actor:=auth.uid();
    begin login_id:=nullif(auth.jwt()->>'session_id','')::uuid; pid:=nullif(payload->>'pair_id','')::uuid;
    exception when invalid_text_representation then raise exception using errcode='22023',message='background_invalid'; end;
    peer:=doori_private.background_lock_scope(actor,login_id,pid);
    now_at:=clock_timestamp();secret:=doori_private.location_capability_secret();expires:=now_at+interval '90 seconds';
    insert into doori_private.location_handoffs(code_hash,user_id,session_id,pair_id,created_at,expires_at)
      values(sha256(convert_to(secret,'UTF8')),actor,login_id,pid,now_at,expires)
      on conflict(user_id,session_id,pair_id) do update set code_hash=excluded.code_hash,
        created_at=excluded.created_at,expires_at=excluded.expires_at;
    return jsonb_build_object('handoff_code',secret,'expires_at',extract(epoch from expires));
  end if;

  secret:=payload->>case when action='claim' then 'handoff_code' else 'upload_token' end;
  if secret is null or secret !~ '^[a-f0-9]{64}$' then
    if action='stop' then return jsonb_build_object('ok',true); end if;
    raise exception using errcode='42501',message='background_unavailable';
  end if;
  hash_value:=sha256(convert_to(secret,'UTF8'));
  if action='claim' then
    select * into ticket from doori_private.location_handoffs where code_hash=hash_value;
    if not found then raise exception using errcode='42501',message='background_unavailable'; end if;
    if ticket.expires_at<=clock_timestamp() then raise exception using errcode='42501',message='background_expired'; end if;
    peer:=doori_private.background_lock_scope(ticket.user_id,ticket.session_id,ticket.pair_id);
    -- The normal room locks precede ticket consumption, matching web on/off and
    -- account withdrawal. Competing claimers cannot consume the same ticket.
    delete from doori_private.location_handoffs where code_hash=hash_value and expires_at>clock_timestamp() returning * into ticket;
    if not found then raise exception using errcode='42501',message='background_expired'; end if;
    now_at:=clock_timestamp();expires:=((now_at at time zone 'Asia/Seoul')::date+1)::timestamp at time zone 'Asia/Seoul';
    secret:=doori_private.location_capability_secret();
    -- Opening the native confirmation screen must not enable location sharing
    -- or reveal a previously hidden route. Existing active sharing is untouched.
    delete from doori_private.location_uploads where pair_id=ticket.pair_id and user_id=ticket.user_id and lease is null;
    insert into doori_private.location_uploads(token_hash,user_id,session_id,pair_id,lease,created_at,expires_at)
      values(sha256(convert_to(secret,'UTF8')),ticket.user_id,ticket.session_id,ticket.pair_id,null,now_at,expires);
    return jsonb_build_object('upload_token',secret,'expires_at',extract(epoch from expires),'interval_seconds',600,
      'owner_name',(select name from doori_private.people where user_id=ticket.user_id),
      'partner_name',(select name from doori_private.people where user_id=peer));
  end if;

  select * into capability from doori_private.location_uploads where token_hash=hash_value;
  if action='stop' then
    if not found then return jsonb_build_object('ok',true); end if;
    -- A valid stop capability may revoke its own lease even after a ban, expiry
    -- or peer block. It cannot stop a replacement lease or touch another space.
    perform 1 from doori_private.people where user_id in(
      select user_id from doori_private.memberships where pair_id=capability.pair_id) order by user_id for update;
    perform 1 from doori_private.pairs where id=capability.pair_id for update;
    select * into capability from doori_private.location_uploads where token_hash=hash_value;
    if not found then return jsonb_build_object('ok',true); end if;
    delete from doori_private.live_locations where pair_id=capability.pair_id and user_id=capability.user_id and lease=capability.lease;
    removed:=found;
    if removed then update doori_private.live_locations set lat=null,lng=null,accuracy=null,sampled=null where pair_id=capability.pair_id; end if;
    delete from doori_private.location_uploads where token_hash=hash_value;
    return jsonb_build_object('ok',true);
  end if;
  if not found then raise exception using errcode='42501',message='background_unavailable'; end if;
  if capability.expires_at<=clock_timestamp() then raise exception using errcode='42501',message='background_expired'; end if;
  if action in ('point','start') then
    peer:=doori_private.background_lock_scope(capability.user_id,capability.session_id,capability.pair_id);
    select * into capability from doori_private.location_uploads where token_hash=hash_value;
    if not found then raise exception using errcode='42501',message='background_unavailable'; end if;
    if capability.expires_at<=clock_timestamp() then raise exception using errcode='42501',message='background_expired'; end if;
  else
    peer:=(doori_private.background_member_call('check',jsonb_build_object('pair_id',capability.pair_id),
      capability.user_id,capability.session_id)->>'peer')::uuid;
  end if;
  if action='start' and capability.lease is null then
    -- Only the native user's explicit Start action after permissions activates
    -- the pending capability. Lost-response retries do not rotate the lease.
    if not exists(select from doori_private.location_uploads where token_hash=hash_value and lease is null
      and expires_at>clock_timestamp()) then raise exception using errcode='42501',message='background_unavailable'; end if;
    call_result:=doori_private.background_member_call('location',jsonb_build_object(
      'pair_id',capability.pair_id,'mode','on','share_today',true),capability.user_id,capability.session_id);
    lease_id:=(call_result->>'lease')::uuid;
    delete from doori_private.location_uploads where pair_id=capability.pair_id and user_id=capability.user_id and lease is not null;
    update doori_private.location_uploads set lease=lease_id where token_hash=hash_value;
    return jsonb_build_object('ok',true,'expires_at',extract(epoch from capability.expires_at));
  end if;
  select l.consent_until into previous_deadline from doori_private.live_locations l
    where l.pair_id=capability.pair_id and l.user_id=capability.user_id and l.lease=capability.lease
      and l.tracking_lease=l.lease and l.consent_lease=l.lease and l.consent_session=capability.session_id
      and l.consent_day=(clock_timestamp() at time zone 'Asia/Seoul')::date and l.consent_until>clock_timestamp()
      and exists(select from doori_private.location_uploads u where u.token_hash=hash_value and u.expires_at>clock_timestamp());
  if previous_deadline is null then raise exception using errcode='42501',message='background_unavailable'; end if;
  if action in ('status','start') then
    return jsonb_build_object('ok',true,'expires_at',extract(epoch from capability.expires_at));
  end if;
  call_result:=doori_private.background_member_call('location',jsonb_build_object(
    'pair_id',capability.pair_id,'mode','point','lease',capability.lease,
    'lat',payload->'lat','lng',payload->'lng','accuracy',payload->'accuracy','sampled_at',payload->'sampled_at'),
    capability.user_id,capability.session_id);
  select consent_until into new_deadline from doori_private.live_locations
    where pair_id=capability.pair_id and user_id=capability.user_id and lease=capability.lease;
  -- No location state, route, user id, partner id or general credential escapes.
  return jsonb_build_object('ok',true,'accepted',coalesce(new_deadline>previous_deadline,false),
    'expires_at',extract(epoch from capability.expires_at));
end $$;
create function public.doori_location_background(action text,payload jsonb default '{}')
returns jsonb language sql volatile security invoker set search_path='' as $$
  select doori_private.location_background_dispatch(action,payload)
$$;
revoke all on function doori_private.location_background_dispatch(text,jsonb),public.doori_location_background(text,jsonb)
  from public,anon,authenticated;
grant usage on schema doori_private to anon;
grant execute on function doori_private.location_background_dispatch(text,jsonb),public.doori_location_background(text,jsonb) to anon,authenticated;

create or replace function doori_private.location_state(pid uuid,actor uuid)
returns jsonb language sql stable set search_path='' as $$
  with context as (
    select doori_private.location_peer(actor,pid) as peer,
      (statement_timestamp() at time zone 'Asia/Seoul')::date as today
  ), active as (
    select l.*,
      coalesce(l.consent_lease=l.lease and l.consent_day=c.today and l.consent_since is not null
        and exists(select from auth.sessions s where s.id=l.consent_session and s.user_id=l.user_id
          and (s.not_after is null or s.not_after>statement_timestamp())),false) as history_allowed
    from doori_private.live_locations l cross join context c
    where l.pair_id=pid and c.peer is not null and l.user_id in(actor,c.peer)
      and l.consent_until>statement_timestamp()
      and (l.tracking_lease is distinct from l.lease or exists(select from auth.sessions s
        where s.id=l.consent_session and s.user_id=l.user_id and (s.not_after is null or s.not_after>statement_timestamp())))
  )
  select jsonb_build_object(
    'day',(select today from context),
    'background_mine',exists(select from active l join doori_private.location_uploads u
      on u.pair_id=l.pair_id and u.user_id=l.user_id and u.lease=l.lease and u.session_id=l.consent_session
      where l.user_id=actor and l.history_allowed and u.expires_at>statement_timestamp()),
    'mine',exists(select from active where user_id=actor),
    'theirs',exists(select from active where user_id<>actor),
    'history_mine',exists(select from active where user_id=actor and history_allowed),
    'history_theirs',exists(select from active where user_id<>actor and history_allowed),
    'shared_until',case when (select count(*) from active)=2
      then (select extract(epoch from min(consent_until)) from active) else null end,
    'points',case when (select count(*) from active)=2 then
      coalesce((select jsonb_agg(jsonb_build_object('user_id',user_id,'lat',lat,'lng',lng,
        'accuracy',accuracy,'updated',extract(epoch from sampled)) order by user_id)
        from active where sampled>statement_timestamp()-case when tracking_lease=lease then interval '15 minutes' else interval '2 minutes' end
          and lat is not null and lng is not null),'[]'::jsonb)
      else '[]'::jsonb end)
$$;
revoke all on function doori_private.location_state(uuid,uuid) from public,anon,authenticated;

create or replace function doori_private.purge_location_history()
returns integer language plpgsql security definer set search_path='' as $$
declare removed integer;
begin
  delete from doori_private.location_history where day<(clock_timestamp() at time zone 'Asia/Seoul')::date;
  get diagnostics removed=row_count;
  delete from doori_private.location_handoffs where expires_at<=clock_timestamp();
  delete from doori_private.location_uploads u where u.expires_at<=clock_timestamp()
    or (u.lease is not null and not exists(select from doori_private.live_locations l where l.pair_id=u.pair_id and l.user_id=u.user_id
      and l.lease=u.lease and l.consent_until>clock_timestamp()));
  return removed;
end $$;
revoke all on function doori_private.purge_location_history() from public,anon,authenticated;

create function doori_private.revoke_stopped_location_uploads()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from doori_private.location_uploads where pair_id=old.pair_id and user_id=old.user_id;
  delete from doori_private.location_handoffs where pair_id=old.pair_id and user_id=old.user_id;
  return null;
end $$;
create trigger doori_revoke_stopped_location_uploads after delete on doori_private.live_locations
  for each row execute function doori_private.revoke_stopped_location_uploads();
revoke all on function doori_private.revoke_stopped_location_uploads() from public,anon,authenticated;

-- Explicit web Stop also cancels a native confirmation that has not started a
-- live row yet. A delayed off carrying an older lease remains harmless.
do $off_guard$
declare source text:=pg_get_functiondef('doori_private.location_dispatch(text,jsonb)'::regprocedure);
  needle text:='return doori_private.spaces_dispatch(''location'',payload);';
  replacement text:=$replacement$
    if payload->>'lease' is null or exists(select from doori_private.live_locations
      where pair_id=pid and user_id=actor and lease::text=payload->>'lease') then
      delete from doori_private.location_uploads where pair_id=pid and user_id=actor and lease is null;
      delete from doori_private.location_handoffs where pair_id=pid and user_id=actor;
    end if;
    return doori_private.spaces_dispatch('location',case when payload->>'lease' is null then payload-'lease' else payload end);
  $replacement$;
begin
  if strpos(source,needle)=0 then raise exception 'Doori location off branch changed; rebase background capability migration.'; end if;
  execute replace(source,needle,replacement);
end $off_guard$;

create function doori_private.erase_archived_location_handoffs()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from doori_private.location_handoffs where pair_id=new.id;
  delete from doori_private.location_uploads where pair_id=new.id;
  return null;
end $$;
create trigger doori_erase_archived_location_background after update of archived_at on doori_private.pairs
  for each row when (new.archived_at is not null and old.archived_at is null)
  execute function doori_private.erase_archived_location_handoffs();
create function doori_private.erase_withdrawn_location_handoffs()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  -- Match the location-history withdrawal trigger and activation lock order;
  -- do not hold a pending token row while waiting for a starting collector.
  perform 1 from doori_private.people p where p.user_id=new.user_id or p.user_id in(
    select peer.user_id from doori_private.memberships mine join doori_private.memberships peer on peer.pair_id=mine.pair_id
    where mine.user_id=new.user_id) order by p.user_id for update;
  perform 1 from doori_private.pairs p where p.id in(select pair_id from doori_private.memberships where user_id=new.user_id)
    order by p.id for update;
  delete from doori_private.location_handoffs where pair_id in(select pair_id from doori_private.memberships where user_id=new.user_id);
  delete from doori_private.location_uploads where pair_id in(select pair_id from doori_private.memberships where user_id=new.user_id);
  return null;
end $$;
create trigger doori_erase_withdrawn_location_background after insert on ojjuda_account_deletion.requests
  for each row execute function doori_private.erase_withdrawn_location_handoffs();
revoke all on function doori_private.erase_archived_location_handoffs(),doori_private.erase_withdrawn_location_handoffs()
  from public,anon,authenticated;
notify pgrst,'reload schema';
