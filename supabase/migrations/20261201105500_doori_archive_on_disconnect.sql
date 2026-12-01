-- Preserve existing Doori records on disconnect. Archived rooms cannot receive new records or live sharing.
set local lock_timeout='5s';
do $guard$
begin
  if (select md5(prosrc) from pg_catalog.pg_proc where oid='doori_private.spaces_snapshot(uuid,uuid,boolean)'::regprocedure) is distinct from '9fdecf91855431bdcf3b8e1a9c7a2bf5' then
    raise exception 'Doori function changed; rebase archive migration.';
  end if;
  if (select md5(prosrc) from pg_catalog.pg_proc where oid='doori_private.spaces_dispatch(text,jsonb)'::regprocedure) is distinct from '151330cae494a709ee737372ef19ede2' then
    raise exception 'Doori function changed; rebase archive migration.';
  end if;
  if (select md5(prosrc) from pg_catalog.pg_proc where oid='public.doori_push_device(text,uuid,uuid,jsonb)'::regprocedure) is distinct from '7129b17480a5b7a61948f21b00dc9ce3' then
    raise exception 'Doori function changed; rebase archive migration.';
  end if;
  if (select md5(prosrc) from pg_catalog.pg_proc where oid='doori_private.cycle_snapshot(uuid,uuid)'::regprocedure) is distinct from 'e35ee993f2647079fa6e251a3239acc5' then
    raise exception 'Doori cycle function changed; rebase archive migration.';
  end if;
  if (select md5(prosrc) from pg_catalog.pg_proc where oid='doori_private.cycle_dispatch(text,jsonb)'::regprocedure) is distinct from '32132b3cff3e80bfddf3ce605f00f766' then
    raise exception 'Doori cycle function changed; rebase archive migration.';
  end if;
end $guard$;

alter table doori_private.pairs add column archived_at timestamptz;

create or replace function doori_private.spaces_snapshot(actor uuid, selected_id uuid, small boolean)
returns jsonb language sql stable set search_path = '' as $$
  with rooms as (
    select p.id, p.version, p.archived_at, mine.private_version, mine.relation, mine.joined_at,
      other.user_id as partner_id, other.name as partner_name,
      md5(jsonb_build_array(p.id,p.version,mine.private_version,mine.relation,other.name)::text) as visible_version
    from doori_private.memberships mine
    join doori_private.pairs p on p.id=mine.pair_id
    join doori_private.memberships theirs on theirs.pair_id=p.id and theirs.user_id<>actor
    join doori_private.people other on other.user_id=theirs.user_id
    where mine.user_id=actor
  ), room_list as (
    select coalesce(jsonb_agg(jsonb_build_object('id',id,
      'partner',jsonb_build_object('id',partner_id,'name',partner_name),
      'relation',relation,'version',visible_version,'archived_at',archived_at) order by (archived_at is not null),joined_at,id),'[]'::jsonb) as spaces
    from rooms
  )
  select jsonb_build_object(
    'user',jsonb_build_object('id',me.user_id,'name',me.name),
    'spaces',room_list.spaces,
    'invite_version',case when me.invite_expires>statement_timestamp() then encode(me.invite_hash,'hex') else null end,
    'invite_expires_at',case when me.invite_expires>statement_timestamp() then me.invite_expires else null end,
    'pair_id',chosen.id,
    'pair',case when chosen.id is not null then jsonb_build_object('id',chosen.id,
      'partner',jsonb_build_object('id',chosen.partner_id,'name',chosen.partner_name),'archived_at',chosen.archived_at) else null end,
    'records_version',md5(jsonb_build_array(me.user_id,me.name,chosen.id,chosen.version,
      chosen.private_version,chosen.partner_name)::text),
    'version',md5(jsonb_build_array(me.user_id,me.name,chosen.id,chosen.version,
      chosen.private_version,room_list.spaces,location.state,
      case when me.invite_expires>statement_timestamp() then encode(me.invite_hash,'hex') else null end)::text),
    'location',location.state)
    || case when small and chosen.id is not null then '{}'::jsonb else jsonb_build_object(
      'records',coalesce((select jsonb_agg(jsonb_build_object('kind',r.kind,'id',r.id,'rev',r.rev,'data',r.data)
        order by r.kind,r.id) from doori_private.records r where r.pair_id=chosen.id
        and r.data is not null and (r.private_to is null or r.private_to=actor)
        and (chosen.archived_at is null or r.kind in ('diaries','albums','expenses','events','budget','settlement','settings','goal'))),'[]'::jsonb),
      'hearts',coalesce((select jsonb_agg(jsonb_build_object('id',h.id,'user_id',h.user_id,
        'kind',h.kind,'text',h.message,'reply_to',h.reply_to,'created',extract(epoch from h.created))
        order by h.created desc,h.id)
        from (select * from doori_private.hearts where pair_id=chosen.id order by created desc,id limit 100) h),
        '[]'::jsonb)) end
    from doori_private.people me cross join room_list
    left join rooms chosen on chosen.id=selected_id
    cross join lateral (select doori_private.location_state(case when chosen.archived_at is null then chosen.id end,actor) as state) location
    where me.user_id=actor
$$;

create or replace function doori_private.spaces_dispatch(action text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid:=auth.uid(); pid uuid; requested_id uuid; partner uuid; inviter uuid; archived timestamptz;
  code text; hashed bytea; reused boolean:=false; relation_value text;
  now_at timestamptz:=clock_timestamp(); name_value text; loc_mode text; rid text; kind_value text;
  lease_id uuid; old_lease uuid; start_at timestamptz; sample_at timestamptz; my_expiry timestamptz;
  lat_value numeric; lng_value numeric; acc_value numeric; heart_text text; reply text;
  prior_heart doori_private.hearts;
  first_day text:=(now_at at time zone 'Asia/Seoul')::date::text;
begin
  if actor is null or not exists(select from auth.users where id=actor and not is_anonymous
    and deleted_at is null and (banned_until is null or banned_until<=now_at)) then
    raise exception using errcode='42501',message='로그인이 필요해요.';
  end if;
  if not exists(select from auth.sessions where id=(auth.jwt()->>'session_id')::uuid and user_id=actor
    and (not_after is null or not_after>now_at)) then
    raise exception using errcode='42501',message='다시 로그인해 주세요.';
  end if;
  if jsonb_typeof(payload) is distinct from 'object' or action is null then raise exception '요청을 확인해 주세요.'; end if;
  if not exists(select from doori_private.people where user_id=actor) then
    insert into doori_private.people(user_id,name)
      select id,coalesce(nullif(left(btrim(raw_user_meta_data->>'name'),16),''),
        nullif(left(btrim(raw_user_meta_data->>'nickname'),16),''),'나') from auth.users where id=actor
      on conflict(user_id) do nothing;
  end if;
  begin
    requested_id:=nullif(payload->>'pair_id','')::uuid;
  exception when invalid_text_representation then raise exception '공간을 다시 선택해 주세요.';
  end;
  if action in ('state','status') then
    return doori_private.spaces_snapshot(actor,requested_id,action='status');
  end if;
  if action='profile' then
    if requested_id is not null and not exists(select from doori_private.memberships where pair_id=requested_id and user_id=actor) then
      raise exception using errcode='42501',message='공간 연결을 다시 확인해 주세요.';
    end if;
    name_value:=btrim(payload->>'name');
    if name_value is null or length(name_value) not between 1 and 16 then raise exception '이름은 1~16자로 입력해 주세요.'; end if;
    update doori_private.people set name=name_value where user_id=actor;
    return doori_private.spaces_snapshot(actor,requested_id,false);
  end if;
  if action='invite' then
    perform 1 from doori_private.people where user_id=actor for update;
    code:=replace(gen_random_uuid()::text,'-','');
    now_at:=clock_timestamp();
    update doori_private.people set invite_hash=sha256(convert_to(code,'UTF8')),invite_expires=now_at+interval '15 minutes'
      where user_id=actor;
    return jsonb_build_object('code',code,'expires_at',now_at+interval '15 minutes','invite_version',encode(sha256(convert_to(code,'UTF8')),'hex'));
  end if;
  if action='join' then
    code:=lower(btrim(payload->>'code'));
    if code is null or code !~ '^[a-f0-9]{32}$' then raise exception '초대 코드가 틀렸거나 만료됐어요.'; end if;
    hashed:=sha256(convert_to(code,'UTF8'));
    select user_id into inviter from doori_private.people where invite_hash=hashed and invite_expires>now_at;
    if inviter is null or inviter=actor then raise exception '초대 코드가 틀렸거나 만료됐어요.'; end if;
    -- Every room mutation acquires the two people in UUID order, then its room.
    -- This also serializes competing joins so the same two people cannot create duplicates.
    perform 1 from doori_private.people where user_id in(actor,inviter) order by user_id for update;
    if not exists(select from doori_private.people m join auth.users u on u.id=m.user_id
      where m.user_id=inviter and m.invite_hash=hashed and m.invite_expires>clock_timestamp()
      and not u.is_anonymous and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp())) then
      raise exception '이미 사용했거나 만료된 초대 코드예요.';
    end if;
    select a.pair_id into pid from doori_private.memberships a
      join doori_private.memberships b on b.pair_id=a.pair_id
      join doori_private.pairs p on p.id=a.pair_id and p.archived_at is null
      where a.user_id=actor and b.user_id=inviter;
    reused:=pid is not null;
    if reused then
      perform 1 from doori_private.pairs where id=pid for update;
    else
      insert into doori_private.pairs default values returning id into pid;
      insert into doori_private.memberships(pair_id,user_id,slot) values
        (pid,least(actor,inviter),1),(pid,greatest(actor,inviter),2);
      insert into doori_private.records(pair_id,kind,id,rev,data) values
        (pid,'settings','settings',1,jsonb_build_object('start',first_day,'motto','우리 둘만의 이야기 ♡')),
        (pid,'goal','goal',1,jsonb_build_object('title','우리의 목표','target',100000,'saved',0));
    end if;
    update doori_private.people set invite_hash=null,invite_expires=null where user_id=inviter;
    return doori_private.spaces_snapshot(actor,pid,false)||jsonb_build_object('reused',reused);
  end if;
  select other.user_id into partner from doori_private.memberships mine
    join doori_private.memberships other on other.pair_id=mine.pair_id and other.user_id<>actor
    where mine.user_id=actor and mine.pair_id=requested_id;
  if partner is null then
    raise exception using errcode='42501',message='공간 연결을 다시 확인해 주세요.';
  end if;
  perform 1 from doori_private.people where user_id in(actor,partner) order by user_id for update;
  -- Membership can disappear while waiting on the person locks. Check it again.
  select p.id,p.archived_at into pid,archived from doori_private.pairs p
    join doori_private.memberships mine on mine.pair_id=p.id and mine.user_id=actor
    join doori_private.memberships theirs on theirs.pair_id=p.id and theirs.user_id=partner
    where p.id=requested_id for update of p;
  if pid is null then raise exception using errcode='42501',message='공간 연결을 다시 확인해 주세요.'; end if;
  if archived is not null then
    if action='unpair' then return doori_private.spaces_snapshot(actor,null,false); end if;
    raise exception using errcode='42501',message='보관된 공간에서는 기록을 읽기만 할 수 있어요.';
  end if;
  case action
    when 'relation' then
      if not(payload ? 'relation') or jsonb_typeof(payload->'relation') not in ('string','null') then
        raise exception '관계 분류를 확인해 주세요.';
      end if;
      relation_value:=payload->>'relation';
      if relation_value is not null and relation_value not in ('호감','지인','친구','썸','연인','부부') then
        raise exception '관계 분류를 확인해 주세요.';
      end if;
      update doori_private.memberships set relation=relation_value
        where pair_id=pid and user_id=actor and relation is distinct from relation_value;
    when 'unpair' then
      -- Preserve ordinary records in place, including member-scoped expenses.
      update doori_private.pairs set archived_at=clock_timestamp(),version=version+1 where id=pid;
      delete from doori_private.live_locations where pair_id=pid;
      update doori_private.cycle_sharing set periods=false,intimacy=false,rev=rev+1
        where pair_id=pid and (periods or intimacy);
      pid:=null;
    when 'sync' then
      perform doori_private.sync_records(pid,actor,partner,payload->'ops');
    when 'heart' then
      rid:=payload->>'id'; kind_value:=payload->>'kind'; heart_text:=coalesce(payload->>'text',''); reply:=payload->>'reply_to';
      if rid is null or rid !~ '^[a-zA-Z0-9_-]{1,80}$' or kind_value is null or kind_value not in
        ('love','miss','hug','kiss','thanks','sorry','help','cheer','tired','morning','night','think','custom')
        or length(heart_text)>200 or (kind_value='custom' and length(btrim(heart_text))=0) then
        raise exception '보낼 마음을 확인해 주세요.'; end if;
      select * into prior_heart from doori_private.hearts where pair_id=pid and id=rid;
      if found then
        if prior_heart.user_id<>actor or prior_heart.kind<>kind_value or prior_heart.message<>heart_text or prior_heart.reply_to is distinct from reply then
          raise exception '다시 전송해 주세요.'; end if;
      else
        if reply is not null and not exists(select 1 from doori_private.hearts where pair_id=pid and id=reply and user_id=partner) then
          raise exception '답장할 마음을 찾을 수 없어요.'; end if;
        insert into doori_private.hearts(pair_id,id,user_id,kind,message,reply_to) values(pid,rid,actor,kind_value,heart_text,reply);
        delete from doori_private.hearts where pair_id=pid and id in
          (select id from doori_private.hearts where pair_id=pid order by created desc,id offset 100);
        update doori_private.pairs set version=version+1 where id=pid;
      end if;
    when 'location' then
      loc_mode:=payload->>'mode';
      select lease,consent_until into old_lease,my_expiry from doori_private.live_locations where pair_id=pid and user_id=actor;
      if loc_mode='on' then
        lease_id:=gen_random_uuid();
        update doori_private.live_locations set lat=null,lng=null,accuracy=null,sampled=null where pair_id=pid;
        insert into doori_private.live_locations(pair_id,user_id,since,consent_until,lease)
          values(pid,actor,now_at,now_at+interval '2 minutes',lease_id)
          on conflict(pair_id,user_id) do update set since=excluded.since,consent_until=excluded.consent_until,lease=excluded.lease;
        return jsonb_build_object('lease',lease_id,'location',doori_private.location_state(pid,actor));
      elsif loc_mode='off' then
        if not(payload ? 'lease') or old_lease::text=payload->>'lease' then
          delete from doori_private.live_locations where pair_id=pid and user_id=actor;
          update doori_private.live_locations set lat=null,lng=null,accuracy=null,sampled=null where pair_id=pid;
        end if;
      elsif loc_mode='point' then
        if old_lease is null or old_lease::text is distinct from (payload->>'lease') or my_expiry<=now_at then
          raise exception '위치 공유 시간이 끝났어요. 다시 켜 주세요.'; end if;
        if jsonb_typeof(payload->'lat') is distinct from 'number' or jsonb_typeof(payload->'lng') is distinct from 'number'
          or jsonb_typeof(payload->'accuracy') is distinct from 'number' or jsonb_typeof(payload->'sampled_at') is distinct from 'number' then
          raise exception '위치를 다시 확인해 주세요.'; end if;
        lat_value:=(payload->>'lat')::numeric; lng_value:=(payload->>'lng')::numeric; acc_value:=(payload->>'accuracy')::numeric;
        if lat_value not between -90 and 90 or lng_value not between -180 and 180 or acc_value not between 0 and 10000000 then
          raise exception '위치를 다시 확인해 주세요.'; end if;
        sample_at:=least(to_timestamp((payload->>'sampled_at')::double precision/1000), now_at);
        update doori_private.live_locations set consent_until=now_at+interval '2 minutes' where pair_id=pid and user_id=actor;
        select max(since) into start_at from doori_private.live_locations where pair_id=pid and consent_until>now_at having count(*)=2;
        if start_at is not null and sample_at>=start_at and sample_at>now_at-interval '2 minutes' then
          update doori_private.live_locations set lat=lat_value,lng=lng_value,accuracy=acc_value,sampled=sample_at
            where pair_id=pid and user_id=actor and (sampled is null or sampled<sample_at);
        else
          update doori_private.live_locations set lat=null,lng=null,accuracy=null,sampled=null
            where pair_id=pid and (start_at is null or sampled<=now_at-interval '2 minutes');
        end if;
      else raise exception '위치 공유 요청을 확인해 주세요.';
      end if;
      return jsonb_build_object('location',doori_private.location_state(pid,actor));
    else raise exception '지원하지 않는 요청이에요.';
  end case;
  return doori_private.spaces_snapshot(actor,pid,false);
end $$;

create or replace function public.doori_push_device(
  operation text,actor uuid,login_id uuid,payload jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  pid uuid; partner uuid; heart text:=payload->>'heart_id'; url text:=payload->>'endpoint';
  device uuid; sub doori_private.push_devices; sent_at timestamptz; devices jsonb;
begin
  if actor is null or login_id is null or not exists(
    select from auth.sessions s join auth.users u on u.id=s.user_id
    where s.id=login_id and s.user_id=actor and (s.not_after is null or s.not_after>clock_timestamp())
      and u.deleted_at is null and not u.is_anonymous and (u.banned_until is null or u.banned_until<=clock_timestamp())
  ) then raise exception using errcode='42501',message='Login required'; end if;
  if operation='unsubscribe' then
    delete from doori_private.push_devices where user_id=actor and session_id=login_id and endpoint=url;
    return jsonb_build_object('ok',true);
  end if;
  if operation='subscribe' then
    if url is null or url !~ '^https://' or octet_length(url) not between 20 and 2048 then raise exception 'Invalid endpoint'; end if;
    perform 1 from doori_private.people where user_id=actor for update;
    if not found then raise exception using errcode='42501',message='Open DoorI first'; end if;
    if payload->>'pair_id' is not null and not exists(
      select from doori_private.memberships where user_id=actor and pair_id::text=payload->>'pair_id'
    ) then raise exception using errcode='42501',message='Connection required'; end if;
    -- Serialize registration for an endpoint, including competing accounts.
    perform pg_advisory_xact_lock(hashtextextended(url,178921));
    select * into sub from doori_private.push_devices where endpoint=url for update;
    if found then
      if sub.user_id<>actor then raise exception 'Resubscribe this device'; end if;
      if sub.session_id<>login_id or sub.pair_id is not null then
        update doori_private.push_devices set session_id=login_id,pair_id=null,subscribed=clock_timestamp()
          where id=sub.id;
      end if;
    else
      if (select count(*) from doori_private.push_devices where user_id=actor)>=12 then raise exception 'Device limit reached'; end if;
      insert into doori_private.push_devices(user_id,pair_id,session_id,endpoint) values(actor,null,login_id,url);
    end if;
    return jsonb_build_object('ok',true);
  end if;
  if operation not in ('plan','take','gone') then raise exception 'Invalid operation'; end if;
  select p.id into pid from doori_private.pairs p join doori_private.memberships m on m.pair_id=p.id
    where m.user_id=actor and p.id::text=payload->>'pair_id' and p.archived_at is null for update of p;
  if pid is null then raise exception using errcode='42501',message='Connection required'; end if;
  select m.user_id into partner from doori_private.memberships m join auth.users u on u.id=m.user_id
    where m.pair_id=pid and m.user_id<>actor and u.deleted_at is null and not u.is_anonymous
      and (u.banned_until is null or u.banned_until<=clock_timestamp());
  select h.created into sent_at from doori_private.hearts h where h.pair_id=pid and h.id=heart and h.user_id=actor
    and h.created>=clock_timestamp()-interval '90 seconds';
  if sent_at is null or partner is null then
    return case when operation='plan' then '[]'::jsonb else 'null'::jsonb end;
  end if;
  if operation='plan' then
    select coalesce(jsonb_agg(d.id),'[]'::jsonb) into devices from doori_private.push_devices d
      join auth.sessions s on s.id=d.session_id and s.user_id=d.user_id
      where (d.pair_id is null or d.pair_id=pid) and d.user_id=partner and d.subscribed<=sent_at
        and (s.not_after is null or s.not_after>clock_timestamp());
    return devices;
  end if;
  device:=(payload->>'device_id')::uuid;
  select d.* into sub from doori_private.push_devices d join auth.sessions s on s.id=d.session_id
    join auth.users u on u.id=s.user_id
    where d.id=device and (d.pair_id is null or d.pair_id=pid) and d.user_id=partner and d.subscribed<=sent_at
      and s.user_id=partner and (s.not_after is null or s.not_after>clock_timestamp())
      and u.deleted_at is null and not u.is_anonymous and (u.banned_until is null or u.banned_until<=clock_timestamp())
      for update of d;
  if not found then return 'null'::jsonb; end if;
  if operation='gone' then
    if exists(select from doori_private.push_claims c where c.pair_id=pid and c.device_id=device and c.heart_id=heart) then
      delete from doori_private.push_devices where id=device;
    end if;
    return 'null'::jsonb;
  end if;
  if sub.rate_start>clock_timestamp()-interval '1 minute' and sub.rate_count>=6 then return 'null'::jsonb; end if;
  insert into doori_private.push_claims(pair_id,heart_id,device_id) values(pid,heart,device) on conflict do nothing;
  if not found then return 'null'::jsonb; end if;
  update doori_private.push_devices set
    rate_count=case when rate_start>clock_timestamp()-interval '1 minute' then rate_count+1 else 1 end,
    rate_start=case when rate_start>clock_timestamp()-interval '1 minute' then rate_start else clock_timestamp() end
    where id=device;
  return to_jsonb(sub.endpoint);
end $$;
create or replace function doori_private.cycle_snapshot(actor uuid,pid uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'pair_id',pid,
    'mine',jsonb_build_object(
      'settings',jsonb_build_object('cycle_days',coalesce(ms.cycle_days,28),'period_days',coalesce(ms.period_days,5),
        'prediction_enabled',coalesce(ms.prediction_enabled,false),'rev',coalesce(ms.rev,0)),
      'periods',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'start',r.start_date,'end',r.end_date,'rev',r.rev)
        order by r.start_date desc,r.id) from doori_private.cycle_periods r where r.owner_id=actor and not r.deleted),'[]'::jsonb),
      'intimacy',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'date',r.on_date,'rev',r.rev)
        order by r.on_date desc,r.id) from doori_private.cycle_intimacy r
        where r.owner_id=actor and r.pair_id=pid and not r.deleted),'[]'::jsonb),
      'sharing',jsonb_build_object('periods',coalesce(my_share.periods,false),'intimacy',coalesce(my_share.intimacy,false),
        'rev',coalesce(my_share.rev,0))),
    'partner',jsonb_build_object(
      'id',other.user_id,'name',other.name,
      'sharing',jsonb_build_object('periods',coalesce(their_share.periods,false),'intimacy',coalesce(their_share.intimacy,false)),
      'settings',case when their_share.periods then jsonb_build_object(
        'cycle_days',coalesce(os.cycle_days,28),'period_days',coalesce(os.period_days,5),
        'prediction_enabled',coalesce(os.prediction_enabled,false)) else null end,
      'periods',case when their_share.periods then coalesce((select jsonb_agg(
        jsonb_build_object('start',r.start_date,'end',r.end_date) order by r.start_date desc,r.id)
        from doori_private.cycle_periods r where r.owner_id=other.user_id and not r.deleted),'[]'::jsonb) else '[]'::jsonb end,
      'intimacy',case when their_share.intimacy then coalesce((select jsonb_agg(
        jsonb_build_object('date',r.on_date) order by r.on_date desc,r.id) from doori_private.cycle_intimacy r
        where r.owner_id=other.user_id and r.pair_id=pid and not r.deleted),'[]'::jsonb) else '[]'::jsonb end))
  from doori_private.memberships mine
  join doori_private.pairs room on room.id=mine.pair_id
  join doori_private.memberships theirs on theirs.pair_id=mine.pair_id and theirs.user_id<>actor
  join doori_private.people other on other.user_id=theirs.user_id
  left join doori_private.cycle_settings ms on ms.owner_id=actor
  left join doori_private.cycle_settings os on os.owner_id=other.user_id
  left join doori_private.cycle_sharing my_share on my_share.pair_id=pid and my_share.owner_id=actor and room.archived_at is null
  left join doori_private.cycle_sharing their_share on their_share.pair_id=pid and their_share.owner_id=other.user_id and room.archived_at is null
  where mine.pair_id=pid and mine.user_id=actor
$$;

create or replace function doori_private.cycle_dispatch(action text,payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid:=auth.uid(); pid uuid; partner uuid; record_id uuid;
  expected bigint; existing_rev bigint; removed boolean; started date; ended date;
  allowed text[]; now_at timestamptz:=clock_timestamp();
  today date:=(now_at at time zone 'Asia/Seoul')::date;
begin
  if actor is null or not exists(select from auth.users where id=actor and not is_anonymous
    and deleted_at is null and (banned_until is null or banned_until<=now_at)) then
    raise exception using errcode='42501',message='로그인이 필요해요.';
  end if;
  if not exists(select from auth.sessions where id=(auth.jwt()->>'session_id')::uuid and user_id=actor
    and (not_after is null or not_after>now_at)) then
    raise exception using errcode='42501',message='다시 로그인해 주세요.';
  end if;
  if jsonb_typeof(payload) is distinct from 'object' or action is null then raise exception '요청을 확인해 주세요.'; end if;
  case action
    when 'state' then allowed:=array['pair_id'];
    when 'settings' then allowed:=array['pair_id','rev','cycle_days','period_days','prediction_enabled'];
    when 'sharing' then allowed:=array['pair_id','rev','periods','intimacy'];
    when 'period_save' then allowed:=array['pair_id','id','rev','start','end'];
    when 'period_delete' then allowed:=array['pair_id','id','rev'];
    when 'intimacy_save' then allowed:=array['pair_id','id','rev','date'];
    when 'intimacy_delete' then allowed:=array['pair_id','id','rev'];
    else raise exception '지원하지 않는 요청이에요.';
  end case;
  if (payload-allowed)<>'{}'::jsonb then raise exception '입력 항목을 확인해 주세요.'; end if;
  begin
    pid:=(payload->>'pair_id')::uuid;
  exception when invalid_text_representation then raise exception '공간을 다시 선택해 주세요.';
  end;
  select other.user_id into partner from doori_private.memberships mine
    join doori_private.memberships other on other.pair_id=mine.pair_id and other.user_id<>actor
    where mine.user_id=actor and mine.pair_id=pid;
  if partner is null then raise exception using errcode='42501',message='공간 연결을 다시 확인해 주세요.'; end if;
  if action='state' then
    -- Hold the room while taking this authorized snapshot. Revocation and unpair
    -- serialize with the snapshot instead of producing a partially visible response.
    perform 1 from doori_private.pairs p join doori_private.memberships m on m.pair_id=p.id and m.user_id=actor
      where p.id=pid for share of p;
    if not found then raise exception using errcode='42501',message='공간 연결을 다시 확인해 주세요.'; end if;
    return doori_private.cycle_snapshot(actor,pid);
  end if;
  -- Same people-before-room lock order as spaces_dispatch. Locking the person
  -- also serializes updates to their reusable period history from different rooms.
  perform 1 from doori_private.people where user_id in(actor,partner) order by user_id for update;
  perform 1 from doori_private.pairs p
    join doori_private.memberships mine on mine.pair_id=p.id and mine.user_id=actor
    join doori_private.memberships theirs on theirs.pair_id=p.id and theirs.user_id=partner
    where p.id=pid and p.archived_at is null for update of p;
  if not found then raise exception using errcode='42501',message='공간 연결을 다시 확인해 주세요.'; end if;
  if not doori_private.require_integer(payload,'rev',0,9007199254740991) then raise exception '기록을 다시 불러와 주세요.'; end if;
  expected:=(payload->>'rev')::bigint;

  if action='settings' then
    if not doori_private.require_integer(payload,'cycle_days',15,90)
      or not doori_private.require_integer(payload,'period_days',1,30)
      or jsonb_typeof(payload->'prediction_enabled') is distinct from 'boolean' then
      raise exception '주기는 15~90일, 기간은 1~30일로 입력해 주세요.';
    end if;
    select rev into existing_rev from doori_private.cycle_settings where owner_id=actor;
    if coalesce(existing_rev,0)<>expected then raise exception '설정이 바뀌었어요. 다시 확인하고 저장해 주세요.'; end if;
    insert into doori_private.cycle_settings(owner_id,cycle_days,period_days,prediction_enabled,rev)
      values(actor,(payload->>'cycle_days')::smallint,(payload->>'period_days')::smallint,
        (payload->>'prediction_enabled')::boolean,expected+1)
      on conflict(owner_id) do update set cycle_days=excluded.cycle_days,period_days=excluded.period_days,
        prediction_enabled=excluded.prediction_enabled,rev=excluded.rev;
  elsif action='sharing' then
    if jsonb_typeof(payload->'periods') is distinct from 'boolean' or jsonb_typeof(payload->'intimacy') is distinct from 'boolean' then
      raise exception '공유할 항목을 확인해 주세요.';
    end if;
    select rev into existing_rev from doori_private.cycle_sharing where pair_id=pid and owner_id=actor;
    if coalesce(existing_rev,0)<>expected then raise exception '공유 설정이 바뀌었어요. 다시 확인해 주세요.'; end if;
    insert into doori_private.cycle_sharing(pair_id,owner_id,periods,intimacy,rev)
      values(pid,actor,(payload->>'periods')::boolean,(payload->>'intimacy')::boolean,expected+1)
      on conflict(pair_id,owner_id) do update set periods=excluded.periods,intimacy=excluded.intimacy,rev=excluded.rev;
  else
    begin
      record_id:=(payload->>'id')::uuid;
    exception when invalid_text_representation then raise exception '기록을 다시 불러와 주세요.';
    end;
    if record_id is null then raise exception '기록을 다시 불러와 주세요.'; end if;
    if action in ('period_save','period_delete') then
      select rev,deleted into existing_rev,removed from doori_private.cycle_periods where owner_id=actor and id=record_id;
    else
      select rev,deleted into existing_rev,removed from doori_private.cycle_intimacy where pair_id=pid and owner_id=actor and id=record_id;
    end if;
    if coalesce(existing_rev,0)<>expected or coalesce(removed,false)
      or (existing_rev is null and action in ('period_delete','intimacy_delete')) then
      raise exception '기록이 바뀌었어요. 다시 확인하고 저장해 주세요.';
    end if;
    if action in ('period_save','intimacy_save') then
      if jsonb_typeof(payload->(case when action='period_save' then 'start' else 'date' end)) is distinct from 'string'
        or not doori_private.valid_day(case when action='period_save' then payload->>'start' else payload->>'date' end) then
        raise exception '날짜를 확인해 주세요.';
      end if;
      started:=(case when action='period_save' then payload->>'start' else payload->>'date' end)::date;
      if started>today then raise exception '오늘까지의 실제 날짜를 입력해 주세요.'; end if;
    end if;
    case action
      when 'period_save' then
        if payload->>'end' is not null then
          if jsonb_typeof(payload->'end') is distinct from 'string' or not doori_private.valid_day(payload->>'end') then raise exception '종료일을 확인해 주세요.'; end if;
          ended:=(payload->>'end')::date;
          if ended<started then raise exception '종료일은 시작일 이후로 입력해 주세요.'; end if;
          if ended>today then raise exception '종료일은 오늘까지의 실제 날짜로 입력해 주세요.'; end if;
        end if;
        if exists(select from doori_private.cycle_periods where owner_id=actor and id<>record_id and not deleted and start_date=started) then
          raise exception '이 시작일의 기록이 있어요. 기존 기록을 수정해 주세요.';
        end if;
        insert into doori_private.cycle_periods(owner_id,id,start_date,end_date,rev)
          values(actor,record_id,started,ended,expected+1)
          on conflict(owner_id,id) do update set start_date=excluded.start_date,end_date=excluded.end_date,rev=excluded.rev;
      when 'period_delete' then
        update doori_private.cycle_periods set start_date=null,end_date=null,deleted=true,rev=rev+1
          where owner_id=actor and id=record_id;
      when 'intimacy_save' then
        if exists(select from doori_private.cycle_intimacy where pair_id=pid and owner_id=actor and id<>record_id and not deleted and on_date=started) then
          raise exception '이 날짜의 기록이 있어요. 기존 기록을 수정해 주세요.';
        end if;
        insert into doori_private.cycle_intimacy(pair_id,owner_id,id,on_date,rev)
          values(pid,actor,record_id,started,expected+1)
          on conflict(pair_id,owner_id,id) do update set on_date=excluded.on_date,rev=excluded.rev;
      when 'intimacy_delete' then
        update doori_private.cycle_intimacy set on_date=null,deleted=true,rev=rev+1 where pair_id=pid and owner_id=actor and id=record_id;
    end case;
  end if;
  return doori_private.cycle_snapshot(actor,pid);
end $$;
notify pgrst,'reload schema';
