-- Today's route is a separate, explicitly consented capability. Old clients and
-- already running location leases never start recording merely after deployment.
set local lock_timeout='5s';
do $guard$
begin
  if (select md5(prosrc) from pg_catalog.pg_proc where oid='doori_private.location_state(uuid,uuid)'::regprocedure)
       is distinct from '5b8666e6dde366023212a01dc821a269' then
    raise exception 'Doori location state changed; rebase location history migration.';
  end if;
  if (select md5(prosrc) from pg_catalog.pg_proc where oid='doori_private.spaces_dispatch(text,jsonb)'::regprocedure)
       is distinct from '8a2b2562eaf8545c1e2ba590b8eef9ab' then
    raise exception 'Doori spaces dispatcher changed; rebase location history migration.';
  end if;
end $guard$;

alter table doori_private.live_locations
  add column tracking_lease uuid,
  add column consent_lease uuid,
  add column consent_day date,
  add column consent_since timestamptz,
  add column consent_session uuid references auth.sessions(id) on delete set null;
create index doori_location_consent_session on doori_private.live_locations(consent_session) where consent_session is not null;

-- Ephemeral routes are unlogged, like the existing live positions. They do not
-- enter ordinary couple records, exports or WAL-based historical backups.
create unlogged table doori_private.location_history (
  pair_id uuid not null,
  user_id uuid not null,
  day date not null,
  sampled_at timestamptz not null,
  lat double precision not null check(lat between -90 and 90),
  lng double precision not null check(lng between -180 and 180),
  accuracy double precision not null check(accuracy between 0 and 150),
  segment uuid not null,
  own_lease uuid not null,
  peer_lease uuid not null,
  primary key(pair_id,user_id,day,sampled_at),
  foreign key(pair_id,user_id) references doori_private.memberships(pair_id,user_id) on delete cascade,
  check(day=(sampled_at at time zone 'Asia/Seoul')::date)
);
create index doori_location_history_day on doori_private.location_history(day);
alter table doori_private.location_history enable row level security;
revoke all on doori_private.location_history from public,anon,authenticated;

create function doori_private.location_peer(actor uuid,pid uuid)
returns uuid language sql stable set search_path='' as $$
  select theirs.user_id from doori_private.memberships mine
  join doori_private.memberships theirs on theirs.pair_id=mine.pair_id and theirs.user_id<>mine.user_id
  join doori_private.pairs p on p.id=mine.pair_id and p.archived_at is null
  where mine.user_id=actor and mine.pair_id=pid and actor=auth.uid()
    and doori_private.member_account_available(actor)
    and doori_private.member_peer_available(theirs.user_id)
$$;
revoke all on function doori_private.location_peer(uuid,uuid) from public,anon,authenticated;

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

create function doori_private.location_today_snapshot(actor uuid,pid uuid)
returns jsonb language sql stable set search_path='' as $$
  with context as (select doori_private.location_state(pid,actor) as state),
  visible as (
    select (state->>'day')::date as today,
      coalesce((state->>'mine')::boolean and (state->>'theirs')::boolean
        and (state->>'history_mine')::boolean and (state->>'history_theirs')::boolean,false) as shared,
      state->'shared_until' as shared_until
    from context
  )
  select jsonb_build_object('pair_id',pid,'day',v.today,'shared',v.shared,
    'shared_until',case when v.shared then v.shared_until else 'null'::jsonb end,
    'trails',case when v.shared then coalesce((select jsonb_agg(jsonb_build_object('user_id',route.user_id,'points',route.points)
      order by route.user_id) from (
      select h.user_id,jsonb_agg(jsonb_build_object('lat',h.lat,'lng',h.lng,'accuracy',h.accuracy,
        'updated',extract(epoch from h.sampled_at),'segment',h.segment) order by h.sampled_at) as points
      from doori_private.location_history h
      where h.pair_id=pid and h.day=v.today
        and h.user_id in(actor,doori_private.location_peer(actor,pid)) group by h.user_id
    ) route),'[]'::jsonb) else '[]'::jsonb end)
  from visible v
$$;
revoke all on function doori_private.location_today_snapshot(uuid,uuid) from public,anon,authenticated;

create function doori_private.location_dispatch(action text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid(); login_id uuid; pid uuid; peer uuid; mode text;
  result jsonb; state jsonb; now_at timestamptz:=clock_timestamp(); today date;
  sample_at timestamptz; lat_value double precision; lng_value double precision; accuracy_value double precision;
  elapsed double precision; distance_m double precision; segment_id uuid;
  own doori_private.live_locations; other doori_private.live_locations;
  previous doori_private.location_history; store_today boolean:=false;
begin
  if not doori_private.member_account_available(actor) then
    raise exception using errcode='42501',message='로그인이 필요하거나 이용할 수 없는 계정이에요.';
  end if;
  begin
    login_id:=nullif(auth.jwt()->>'session_id','')::uuid;
    pid:=nullif(payload->>'pair_id','')::uuid;
  exception when invalid_text_representation then
    raise exception using errcode='42501',message='로그인과 공간 연결을 다시 확인해 주세요.';
  end;
  if not exists(select from auth.sessions s where s.id=login_id and s.user_id=actor
    and (s.not_after is null or s.not_after>now_at)) then
    raise exception using errcode='42501',message='다시 로그인해 주세요.';
  end if;
  if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>4096
    or action is null or action not in ('location','today','clear') then
    raise exception using errcode='22023',message='위치 요청을 확인해 주세요.';
  end if;
  select theirs.user_id into peer from doori_private.memberships mine
    join doori_private.memberships theirs on theirs.pair_id=mine.pair_id and theirs.user_id<>actor
    join doori_private.pairs p on p.id=mine.pair_id and p.archived_at is null
    where mine.user_id=actor and mine.pair_id=pid;
  if peer is null then raise exception using errcode='42501',message='공간 연결을 다시 확인해 주세요.'; end if;
  if action='today' then return doori_private.location_today_snapshot(actor,pid); end if;

  -- Use the same person -> room lock order as the existing sharing dispatcher.
  perform 1 from doori_private.people where user_id in(actor,peer) order by user_id for update;
  perform 1 from doori_private.pairs p
    join doori_private.memberships mine on mine.pair_id=p.id and mine.user_id=actor
    join doori_private.memberships theirs on theirs.pair_id=p.id and theirs.user_id=peer
    where p.id=pid and p.archived_at is null for update of p;
  if not found then raise exception using errcode='42501',message='공간 연결을 다시 확인해 주세요.'; end if;
  now_at:=clock_timestamp(); today:=(now_at at time zone 'Asia/Seoul')::date;
  if not doori_private.member_account_available(actor) or not exists(select from auth.sessions s
    where s.id=login_id and s.user_id=actor and (s.not_after is null or s.not_after>now_at)) then
    raise exception using errcode='42501',message='다시 로그인해 주세요.';
  end if;
  if action='clear' then
    delete from doori_private.location_history where pair_id=pid and user_id=actor and day=today;
    return doori_private.location_today_snapshot(actor,pid)||jsonb_build_object('ok',true);
  end if;
  mode:=payload->>'mode';
  if mode is null or mode not in ('on','off','point') then raise exception '위치 공유 요청을 확인해 주세요.'; end if;
  if mode<>'off' and not doori_private.member_peer_available(peer) then
    raise exception using errcode='42501',message='지금은 이 공간에서 위치를 공유할 수 없어요.';
  end if;
  if mode='on' then
    if payload ? 'share_today' and jsonb_typeof(payload->'share_today')<>'boolean' then
      raise exception '오늘 동선 공유 여부를 확인해 주세요.';
    end if;
    result:=doori_private.spaces_dispatch('location',payload-'share_today');
    store_today:=payload->'share_today'='true'::jsonb;
    update doori_private.live_locations set
      tracking_lease=lease,
      consent_until=clock_timestamp()+interval '15 minutes',
      consent_lease=case when store_today then lease else null end,
      consent_day=case when store_today then today else null end,
      consent_since=case when store_today then clock_timestamp() else null end,
      consent_session=login_id
      where pair_id=pid and user_id=actor and lease::text=result->>'lease';
    return result||jsonb_build_object('location',doori_private.location_state(pid,actor));
  elsif mode='off' then
    -- Stale off calls retain the legacy lease guard. Stopping hides the route;
    -- only clear, account withdrawal, room archival or day expiry erases it.
    return doori_private.spaces_dispatch('location',payload);
  end if;

  select * into own from doori_private.live_locations where pair_id=pid and user_id=actor;
  if own.lease is null or own.lease::text is distinct from payload->>'lease' or own.consent_until<=now_at then
    raise exception '위치 공유 시간이 끝났어요. 다시 켜 주세요.';
  end if;
  if own.tracking_lease=own.lease and own.consent_session is distinct from login_id then
    raise exception using errcode='42501',message='이 기기에서 위치 공유를 다시 켜 주세요.';
  end if;
  if jsonb_typeof(payload->'lat') is distinct from 'number' or jsonb_typeof(payload->'lng') is distinct from 'number'
    or jsonb_typeof(payload->'accuracy') is distinct from 'number' or jsonb_typeof(payload->'sampled_at') is distinct from 'number'
    or (payload->>'lat')::numeric not between -90 and 90 or (payload->>'lng')::numeric not between -180 and 180
    or (payload->>'accuracy')::numeric not between 0 and 10000000 then
    raise exception '위치를 다시 확인해 주세요.';
  end if;
  -- Poor, stale and repeated fixes do not terminate sharing, but cannot renew
  -- the short lease either. Only a fresh valid GPS update extends consent.
  -- Their coordinates never replace a reliable marker or enter a route.
  if (payload->>'sampled_at')::numeric not between extract(epoch from now_at-interval '90 seconds')*1000
        and extract(epoch from now_at+interval '15 seconds')*1000 or (payload->>'accuracy')::numeric>150 then
    return jsonb_build_object('location',doori_private.location_state(pid,actor),'recorded',false);
  end if;
  sample_at:=to_timestamp((payload->>'sampled_at')::double precision/1000);
  lat_value:=(payload->>'lat')::double precision; lng_value:=(payload->>'lng')::double precision;
  accuracy_value:=(payload->>'accuracy')::double precision;
  if own.sampled is not null and sample_at<=own.sampled then
    return jsonb_build_object('location',doori_private.location_state(pid,actor),'recorded',false);
  end if;
  if own.sampled is not null and own.lat is not null and own.lng is not null
    and sample_at-own.sampled<=interval '25 minutes' then
    elapsed:=extract(epoch from sample_at-own.sampled);
    distance_m:=12742000*asin(least(1.0,sqrt(power(sin(radians(lat_value-own.lat::double precision)/2),2)
      +cos(radians(own.lat::double precision))*cos(radians(lat_value))
      *power(sin(radians(lng_value-own.lng::double precision)/2),2))));
    if distance_m>100*elapsed+accuracy_value+coalesce(own.accuracy,0)+100 then
      return jsonb_build_object('location',doori_private.location_state(pid,actor),'recorded',false);
    end if;
  end if;

  result:=doori_private.spaces_dispatch('location',payload);
  -- The new client collects one fresh fix every ten minutes. Fifteen minutes
  -- allows bounded delivery drift; legacy leases keep their two-minute limit.
  update doori_private.live_locations set consent_until=clock_timestamp()+interval '15 minutes'
    where pair_id=pid and user_id=actor and tracking_lease=lease;
  result:=result||jsonb_build_object('location',doori_private.location_state(pid,actor));
  state:=result->'location';
  if coalesce((state->>'mine')::boolean and (state->>'theirs')::boolean
      and (state->>'history_mine')::boolean and (state->>'history_theirs')::boolean,false)
    and (sample_at at time zone 'Asia/Seoul')::date=today then
    select * into own from doori_private.live_locations where pair_id=pid and user_id=actor;
    select * into other from doori_private.live_locations where pair_id=pid and user_id=peer;
    -- Neither a cached GPS sample nor an older client's point can be backfilled.
    if own.sampled=sample_at and sample_at>=greatest(own.consent_since,other.consent_since) then
      select * into previous from doori_private.location_history
        where pair_id=pid and user_id=actor and day=today order by sampled_at desc limit 1;
      if (previous.sampled_at is null or sample_at>=previous.sampled_at+interval '30 seconds')
        and (select count(*) from doori_private.location_history where pair_id=pid and user_id=actor and day=today)<2880 then
        segment_id:=case when previous.sampled_at is not null and previous.own_lease=own.lease
          and previous.peer_lease=other.lease and sample_at<=previous.sampled_at+interval '25 minutes'
          then previous.segment else gen_random_uuid() end;
        insert into doori_private.location_history(pair_id,user_id,day,sampled_at,lat,lng,accuracy,segment,own_lease,peer_lease)
          values(pid,actor,today,sample_at,lat_value,lng_value,accuracy_value,segment_id,own.lease,other.lease);
        store_today:=true;
      end if;
    end if;
  end if;
  return result||jsonb_build_object('recorded',store_today);
end $$;
create function public.doori_location(action text,payload jsonb default '{}')
returns jsonb language sql volatile security invoker set search_path='' as $$
  select doori_private.location_dispatch(action,payload)
$$;
revoke all on function doori_private.location_dispatch(text,jsonb),public.doori_location(text,jsonb) from public,anon,authenticated;
grant execute on function doori_private.location_dispatch(text,jsonb),public.doori_location(text,jsonb) to authenticated;

create function doori_private.purge_location_history()
returns integer language plpgsql security definer set search_path='' as $$
declare removed integer;
begin
  delete from doori_private.location_history where day<(clock_timestamp() at time zone 'Asia/Seoul')::date;
  get diagnostics removed=row_count;
  return removed;
end $$;
revoke all on function doori_private.purge_location_history() from public,anon,authenticated;

create function doori_private.erase_archived_location_history()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from doori_private.location_history where pair_id=new.id;
  delete from doori_private.live_locations where pair_id=new.id;
  return null;
end $$;
create trigger doori_erase_archived_location_history after update of archived_at on doori_private.pairs
  for each row when (new.archived_at is not null and old.archived_at is null)
  execute function doori_private.erase_archived_location_history();

create function doori_private.erase_withdrawn_location_history()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  -- Serialize with in-flight updates before erasing every affected private space.
  perform 1 from doori_private.people p where p.user_id=new.user_id or p.user_id in(
    select peer.user_id from doori_private.memberships mine join doori_private.memberships peer on peer.pair_id=mine.pair_id
    where mine.user_id=new.user_id) order by p.user_id for update;
  perform 1 from doori_private.pairs p where p.id in(select pair_id from doori_private.memberships where user_id=new.user_id)
    order by p.id for update;
  delete from doori_private.location_history where pair_id in(select pair_id from doori_private.memberships where user_id=new.user_id);
  delete from doori_private.live_locations where pair_id in(select pair_id from doori_private.memberships where user_id=new.user_id);
  return null;
end $$;
create trigger doori_erase_withdrawn_location_history after insert on ojjuda_account_deletion.requests
  for each row execute function doori_private.erase_withdrawn_location_history();
revoke all on function doori_private.erase_archived_location_history(),doori_private.erase_withdrawn_location_history()
  from public,anon,authenticated;

-- Production has pg_cron; the conditional permits the same SQL in an isolated test.
-- The KST-day predicate also covers restart/catch-up without exposing yesterday.
do $schedule$
begin
  if exists(select from pg_catalog.pg_extension where extname='pg_cron') then
    perform cron.schedule('doori-location-today-cleanup','* * * * *','select doori_private.purge_location_history();');
  end if;
end $schedule$;
notify pgrst,'reload schema';
