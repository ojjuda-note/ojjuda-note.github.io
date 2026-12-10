-- Upgrade after schema.sql and push.sql. Preserve every existing pair id and record.
-- The legacy people.pair_id remains a fixed pointer used only by old app versions.
set local lock_timeout='5s';
lock table doori_private.pairs,doori_private.people in share row exclusive mode;
do $guard$
begin
  if (select md5(prosrc) from pg_proc where oid='doori_private.dispatch(text,jsonb)'::regprocedure)
      <> '22435d4d4fa52b12aa2e7be478b38bd6' or
     (select md5(prosrc) from pg_proc where oid='doori_private.sync_records(uuid,uuid,uuid,jsonb)'::regprocedure)
      <> 'f599d304036a8d67dd2c0f211e4c75e1' or
     (select md5(prosrc) from pg_proc where oid='public.doori_push_device(text,uuid,uuid,jsonb)'::regprocedure)
      <> 'ec6af6b25b135f9f445feac8f87aceba' then
    raise exception 'Doori source changed. Rebase this migration before applying it.';
  end if;
  if exists(select p.id from doori_private.pairs p left join doori_private.people m on m.pair_id=p.id
    group by p.id having count(m.user_id)<>2) then
    raise exception 'An existing DoorI pair needs membership review before migration.';
  end if;
end $guard$;

create table doori_private.memberships (
  pair_id uuid not null references doori_private.pairs(id) on delete cascade,
  user_id uuid not null references doori_private.people(user_id) on delete cascade,
  slot smallint not null check(slot in (1,2)),
  relation text check(relation in ('호감','지인','친구','썸','연인','부부')),
  private_version bigint not null default 1,
  joined_at timestamptz not null default clock_timestamp(),
  primary key(pair_id,user_id),
  unique(pair_id,slot)
);
create index doori_membership_user_idx on doori_private.memberships(user_id,pair_id);
alter table doori_private.memberships enable row level security;
revoke all on doori_private.memberships from public,anon,authenticated;
insert into doori_private.memberships(pair_id,user_id,slot,relation,private_version)
  select pair_id,user_id,row_number() over(partition by pair_id order by user_id)::smallint,
    '연인',private_version
  from doori_private.people where pair_id is not null;

create function doori_private.spaces_snapshot(actor uuid, selected_id uuid, small boolean)
returns jsonb language sql stable set search_path = '' as $$
  with rooms as (
    select p.id, p.version, mine.private_version, mine.relation, mine.joined_at,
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
      'relation',relation,'version',visible_version) order by joined_at,id),'[]'::jsonb) as spaces
    from rooms
  )
  select jsonb_build_object(
    'user',jsonb_build_object('id',me.user_id,'name',me.name),
    'spaces',room_list.spaces,
    'invite_version',case when me.invite_expires>statement_timestamp() then encode(me.invite_hash,'hex') else null end,
    'invite_expires_at',case when me.invite_expires>statement_timestamp() then me.invite_expires else null end,
    'pair_id',chosen.id,
    'pair',case when chosen.id is not null then jsonb_build_object('id',chosen.id,
      'partner',jsonb_build_object('id',chosen.partner_id,'name',chosen.partner_name)) else null end,
    'records_version',md5(jsonb_build_array(me.user_id,me.name,chosen.id,chosen.version,
      chosen.private_version,chosen.partner_name)::text),
    'version',md5(jsonb_build_array(me.user_id,me.name,chosen.id,chosen.version,
      chosen.private_version,room_list.spaces,location.state,
      case when me.invite_expires>statement_timestamp() then encode(me.invite_hash,'hex') else null end)::text),
    'location',location.state)
    || case when small and chosen.id is not null then '{}'::jsonb else jsonb_build_object(
      'records',coalesce((select jsonb_agg(jsonb_build_object('kind',r.kind,'id',r.id,'rev',r.rev,'data',r.data)
        order by r.kind,r.id) from doori_private.records r where r.pair_id=chosen.id
        and r.data is not null and (r.private_to is null or r.private_to=actor)),'[]'::jsonb),
      'hearts',coalesce((select jsonb_agg(jsonb_build_object('id',h.id,'user_id',h.user_id,
        'kind',h.kind,'text',h.message,'reply_to',h.reply_to,'created',extract(epoch from h.created))
        order by h.created desc,h.id)
        from (select * from doori_private.hearts where pair_id=chosen.id order by created desc,id limit 100) h),
        '[]'::jsonb)) end
    from doori_private.people me cross join room_list
    left join rooms chosen on chosen.id=selected_id
    cross join lateral (select doori_private.location_state(chosen.id,actor) as state) location
    where me.user_id=actor
$$;
revoke all on function doori_private.spaces_snapshot(uuid,uuid,boolean) from public,anon,authenticated;

-- Membership removal closes the corresponding 1:1 space. An AFTER trigger avoids
-- changing people.pair_id while that same person row is being deleted.
create function doori_private.remove_space_after_membership() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from doori_private.pairs where id=old.pair_id;
  return null;
end $$;
revoke all on function doori_private.remove_space_after_membership() from public,anon,authenticated;
create trigger remove_space_after_membership after delete on doori_private.memberships
for each row execute function doori_private.remove_space_after_membership();

-- The existing legacy AFTER DELETE trigger remains in place. Membership cascades
-- clean all other rooms, including members with no legacy pair_id.
create or replace function doori_private.sync_records(pid uuid, actor uuid, partner uuid, ops jsonb)
returns void language plpgsql set search_path = '' as $$
declare op jsonb; k text; rid text; d jsonb; expected bigint; deleting boolean;
  prev doori_private.records; audience uuid; shared_change boolean:=false;
  saw_change boolean:=false; usage_bytes bigint; row_count bigint;
begin
  if jsonb_typeof(ops) is distinct from 'array' then raise exception '저장할 기록을 확인해 주세요.'; end if;
  if jsonb_array_length(ops)>50 or octet_length(ops::text)>16777216 then raise exception '한 번에 저장할 기록이 너무 많아요.'; end if;
  for op in select value from jsonb_array_elements(ops) loop
    k:=op->>'kind'; rid:=op->>'id'; deleting:=coalesce((op->>'delete')::boolean,false);
    if k is null or k not in ('diaries','albums','expenses','events','budget','settlement','settings','goal')
      or rid is null or rid !~ '^[a-zA-Z0-9_-]{1,80}$'
      or not doori_private.require_integer(op,'rev',0,9007199254740991) then
      raise exception '저장할 기록을 확인해 주세요.'; end if;
    if (k in ('settings','goal') and (rid<>k or deleting))
      or (k in ('budget','settlement') and rid !~ '^[0-9]{4}-(0[1-9]|1[012])$') then
      raise exception '설정 항목을 확인해 주세요.'; end if;
    expected:=(op->>'rev')::bigint;
    select * into prev from doori_private.records where pair_id=pid and kind=k and id=rid;
    if (prev.private_to is not null and prev.private_to<>actor) or
       (prev.rev is null and (expected<>0 or deleting)) or
       (prev.rev is not null and (prev.rev<>expected or prev.data is null)) then
       raise exception '기록이 바뀌었어요. 새로 확인하고 다시 저장해 주세요.'; end if;
    if deleting then
      update doori_private.records set data=null,rev=rev+1 where pair_id=pid and kind=k and id=rid;
      audience:=prev.private_to;
    else
      d:=op->'data';
      perform doori_private.validate_record(k,d,prev.data,actor,partner);
      audience:=case when k='expenses' and d->>'kind'='개인' then actor else null end;
      insert into doori_private.records as r(pair_id,kind,id,data,private_to,rev)
        values(pid,k,rid,d,audience,1)
        on conflict(pair_id,kind,id) do update set data=excluded.data,private_to=excluded.private_to,rev=r.rev+1;
    end if;
    saw_change:=true;
    if audience is null or (prev.rev is not null and prev.private_to is null) then shared_change:=true; end if;
  end loop;
  if saw_change then
    select coalesce(sum(octet_length(data::text)),0),count(*) into usage_bytes,row_count
      from doori_private.records where pair_id=pid;
    if usage_bytes>25165824 or row_count>15000 then raise exception '커플 공간의 저장 한도를 확인해 주세요.'; end if;
    if shared_change then update doori_private.pairs set version=version+1 where id=pid;
    else update doori_private.memberships set private_version=private_version+1 where pair_id=pid and user_id=actor; end if;
  end if;
end $$;

create function doori_private.spaces_dispatch(action text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid:=auth.uid(); pid uuid; requested_id uuid; partner uuid; inviter uuid;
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
  select p.id into pid from doori_private.pairs p
    join doori_private.memberships mine on mine.pair_id=p.id and mine.user_id=actor
    join doori_private.memberships theirs on theirs.pair_id=p.id and theirs.user_id=partner
    where p.id=requested_id for update of p;
  if pid is null then raise exception using errcode='42501',message='공간 연결을 다시 확인해 주세요.'; end if;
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
      delete from doori_private.pairs where id=pid;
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
revoke all on function doori_private.spaces_dispatch(text,jsonb) from public,anon,authenticated;
grant execute on function doori_private.spaces_dispatch(text,jsonb) to authenticated;

create function public.doori_spaces(action text,payload jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$ select doori_private.spaces_dispatch(action,payload) $$;
revoke all on function public.doori_spaces(text,jsonb) from public,anon,authenticated;
grant execute on function public.doori_spaces(text,jsonb) to authenticated;

-- Cached single-room clients can operate only on the unchanged legacy room.
-- Do not let a request with omitted state context select a different room.
create or replace function doori_private.dispatch(action text,payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare original_id uuid;
begin
  select pair_id into original_id from doori_private.people where user_id=auth.uid();
  if action in ('invite','join') then
    raise exception '화면을 새로고침한 뒤 새 공간을 연결해 주세요.';
  end if;
  if action in ('state','status','profile') then
    payload:=coalesce(payload,'{}'::jsonb)||jsonb_build_object('pair_id',original_id);
  elsif original_id is null or payload->>'pair_id' is distinct from original_id::text then
    raise exception using errcode='42501',message='화면을 새로고침하고 사용할 공간을 선택해 주세요.';
  end if;
  return doori_private.spaces_dispatch(action,payload);
end $$;

-- Old private callers retain the same fixed-room interpretation.
create or replace function doori_private.snapshot(actor uuid,small boolean) returns jsonb
language sql stable set search_path = '' as $$
  select doori_private.spaces_snapshot(actor,pair_id,small) from doori_private.people where user_id=actor
$$;

-- New registrations cover all spaces. Existing non-null pair_id subscriptions
-- keep their old room scope until their owner explicitly registers them again.
alter table doori_private.push_devices alter column pair_id drop not null;
create index doori_push_user_idx on doori_private.push_devices(user_id);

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
    where m.user_id=actor and p.id::text=payload->>'pair_id' for update of p;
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
revoke all on function public.doori_push_device(text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.doori_push_device(text,uuid,uuid,jsonb) to service_role;

create function public.doori_spaces_ready() returns integer language sql immutable security invoker
set search_path = '' as $$ select 1 $$;
revoke all on function public.doori_spaces_ready() from public;
grant execute on function public.doori_spaces_ready() to anon,authenticated;

notify pgrst,'reload schema';
