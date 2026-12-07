begin;
-- Personal period history, with separate opt-in sharing for each 1:1 space.
-- These rows never enter ordinary records, notifications or notebook backups.
set local lock_timeout='5s';
create table doori_private.cycle_settings (
  owner_id uuid primary key references doori_private.people(user_id) on delete cascade,
  cycle_days smallint not null check(cycle_days between 15 and 90),
  period_days smallint not null check(period_days between 1 and 30),
  prediction_enabled boolean not null default false,
  rev bigint not null check(rev>0)
);
create table doori_private.cycle_periods (
  owner_id uuid not null references doori_private.people(user_id) on delete cascade,
  id uuid not null,
  start_date date,
  end_date date,
  deleted boolean not null default false,
  rev bigint not null check(rev>0),
  primary key(owner_id,id),
  check((deleted and start_date is null and end_date is null)
     or (not deleted and start_date is not null and (end_date is null or end_date>=start_date)))
);
create unique index doori_cycle_period_date_idx on doori_private.cycle_periods(owner_id,start_date) where not deleted;
create table doori_private.cycle_intimacy (
  pair_id uuid not null,
  owner_id uuid not null,
  id uuid not null,
  on_date date,
  deleted boolean not null default false,
  rev bigint not null check(rev>0),
  primary key(pair_id,owner_id,id),
  foreign key(pair_id,owner_id) references doori_private.memberships(pair_id,user_id) on delete cascade,
  check((deleted and on_date is null) or (not deleted and on_date is not null))
);
create unique index doori_cycle_intimacy_date_idx on doori_private.cycle_intimacy(pair_id,owner_id,on_date) where not deleted;
create table doori_private.cycle_sharing (
  pair_id uuid not null,
  owner_id uuid not null,
  periods boolean not null default false,
  intimacy boolean not null default false,
  rev bigint not null check(rev>0),
  primary key(pair_id,owner_id),
  foreign key(pair_id,owner_id) references doori_private.memberships(pair_id,user_id) on delete cascade
);
alter table doori_private.cycle_settings enable row level security;
alter table doori_private.cycle_periods enable row level security;
alter table doori_private.cycle_intimacy enable row level security;
alter table doori_private.cycle_sharing enable row level security;
revoke all on doori_private.cycle_settings,doori_private.cycle_periods,doori_private.cycle_intimacy,doori_private.cycle_sharing
  from public,anon,authenticated;

create function doori_private.cycle_snapshot(actor uuid,pid uuid) returns jsonb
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
  join doori_private.memberships theirs on theirs.pair_id=mine.pair_id and theirs.user_id<>actor
  join doori_private.people other on other.user_id=theirs.user_id
  left join doori_private.cycle_settings ms on ms.owner_id=actor
  left join doori_private.cycle_settings os on os.owner_id=other.user_id
  left join doori_private.cycle_sharing my_share on my_share.pair_id=pid and my_share.owner_id=actor
  left join doori_private.cycle_sharing their_share on their_share.pair_id=pid and their_share.owner_id=other.user_id
  where mine.pair_id=pid and mine.user_id=actor
$$;
revoke all on function doori_private.cycle_snapshot(uuid,uuid) from public,anon,authenticated;

create function doori_private.cycle_dispatch(action text,payload jsonb) returns jsonb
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
    where p.id=pid for update of p;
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
revoke all on function doori_private.cycle_dispatch(text,jsonb) from public,anon,authenticated;
grant execute on function doori_private.cycle_dispatch(text,jsonb) to authenticated;

create function public.doori_cycle(action text,payload jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path = ''
as $$ select doori_private.cycle_dispatch(action,payload) $$;
revoke all on function public.doori_cycle(text,jsonb) from public,anon,authenticated;
grant execute on function public.doori_cycle(text,jsonb) to authenticated;

notify pgrst,'reload schema';

commit;
