-- One narrowly scoped RPC. No client can access its underlying tables directly.
create schema doori_private;
revoke all on schema doori_private from public, anon, authenticated;
grant usage on schema doori_private to authenticated;
alter default privileges in schema doori_private revoke execute on functions from public;
alter default privileges in schema doori_private revoke all on tables from public, anon, authenticated;

create table doori_private.pairs (
  id uuid primary key default gen_random_uuid(),
  version bigint not null default 1
);
create table doori_private.people (
  user_id uuid primary key references auth.users(id) on delete cascade,
  private_version bigint not null default 1,
  name text not null check (char_length(name) between 1 and 16),
  pair_id uuid references doori_private.pairs(id) on delete set null,
  invite_hash bytea unique,
  invite_expires timestamptz
);
create index on doori_private.people(pair_id) where pair_id is not null;
create table doori_private.records (
  pair_id uuid not null references doori_private.pairs(id) on delete cascade,
  kind text not null, id text not null,
  rev bigint not null,
  private_to uuid,
  data jsonb,
  primary key (pair_id, kind, id)
);
create table doori_private.hearts (
  pair_id uuid not null references doori_private.pairs(id) on delete cascade,
  id text not null, user_id uuid not null, kind text not null, message text not null,
  reply_to text, created timestamptz not null default clock_timestamp(),
  primary key(pair_id,id)
);
create index on doori_private.hearts(pair_id, created desc);
-- Only the latest sample is retained. Unlogged rows are never replicated into WAL.
create unlogged table doori_private.live_locations (
  pair_id uuid not null references doori_private.pairs(id) on delete cascade,
  user_id uuid not null,
  consent_until timestamptz not null, since timestamptz not null, lease uuid not null,
  lat numeric, lng numeric, accuracy numeric, sampled timestamptz,
  primary key(pair_id,user_id)
);
alter table doori_private.pairs enable row level security;
alter table doori_private.people enable row level security;
alter table doori_private.records enable row level security;
alter table doori_private.hearts enable row level security;
alter table doori_private.live_locations enable row level security;
revoke all on all tables in schema doori_private from public,anon,authenticated;

create function doori_private.on_person_deleted() returns trigger
language plpgsql set search_path = '' security definer as $$
begin
  delete from doori_private.pairs where id=old.pair_id;
  return null;
end $$;
create trigger remove_couple_after_account_deletion after delete on doori_private.people
for each row when (old.pair_id is not null) execute function doori_private.on_person_deleted();

create function doori_private.location_state(pid uuid, actor uuid) returns jsonb
language sql stable set search_path = '' as $$
  with active as (
    select * from doori_private.live_locations where pair_id=pid and consent_until > statement_timestamp()
  )
  select jsonb_build_object(
    'mine', exists(select 1 from active where user_id=actor),
    'theirs', exists(select 1 from active where user_id<>actor),
    'points', case when (select count(*) from active)=2 then
      coalesce((select jsonb_agg(jsonb_build_object('user_id',user_id,'lat',lat,'lng',lng,
        'accuracy',accuracy,'updated',extract(epoch from sampled)) order by user_id)
        from active where sampled > statement_timestamp()-interval '2 minutes'), '[]'::jsonb)
      else '[]'::jsonb end)
$$;

create function doori_private.snapshot(actor uuid, small boolean) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('pair_id',me.pair_id,'records_version',md5(jsonb_build_array(me.user_id,me.name,me.private_version,me.pair_id,p.version)::text),
    'location',location.state,'version', md5(jsonb_build_array(me.user_id,me.name,me.private_version,me.pair_id,
              p.version, location.state)::text)) ||
    case when small then '{}'::jsonb else jsonb_build_object(
      'user',jsonb_build_object('id',me.user_id,'name',me.name),
      'pair',case when partner.user_id is not null then jsonb_build_object('id',p.id,
        'partner',jsonb_build_object('id',partner.user_id,'name',partner.name)) else null end,
      'records',coalesce((select jsonb_agg(jsonb_build_object('kind',r.kind,'id',r.id,
        'rev',r.rev,'data',r.data) order by r.kind,r.id) from doori_private.records r
        where r.pair_id=p.id and r.data is not null and (r.private_to is null or r.private_to=actor)), '[]'::jsonb),
      'hearts',coalesce((select jsonb_agg(jsonb_build_object('id',h.id,'user_id',h.user_id,'kind',h.kind,
        'text',h.message,'reply_to',h.reply_to,'created',extract(epoch from h.created))
        order by h.created desc,h.id) from (select * from doori_private.hearts where pair_id=p.id
        order by created desc,id limit 100) h),'[]'::jsonb)) end
  from doori_private.people me left join doori_private.pairs p on p.id=me.pair_id
  left join doori_private.people partner on partner.pair_id=p.id and partner.user_id<>actor
  cross join lateral (select doori_private.location_state(p.id,actor) as state) location
  where me.user_id=actor
$$;

create function doori_private.valid_day(value text) returns boolean language plpgsql immutable
set search_path = '' as $$
begin
  if value is null or value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return false; end if;
  return value::date between date '0001-01-01' and date '9999-12-31';
exception when datetime_field_overflow or invalid_datetime_format then return false;
end $$;

create function doori_private.require_integer(d jsonb, field text, low numeric, high numeric) returns boolean
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(d->field)='number' then
    (d->>field)::numeric between low and high and (d->>field)::numeric=trunc((d->>field)::numeric)
    else false end
$$;

create function doori_private.validate_record(k text, d jsonb, prior jsonb, actor uuid, partner uuid)
returns void language plpgsql set search_path = '' as $$
declare
  allowed text[]; required text[]; field text; v jsonb; old_comments jsonb;
  new_comments jsonb; old_moods jsonb; moods jsonb; c jsonb; i integer; col text;
begin
  if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>1200000 then
    raise exception '기록 형식이나 사진 크기를 확인해 주세요.'; end if;
  case k
    when 'settings' then allowed:=array['start','motto']; required:=allowed;
    when 'goal' then allowed:=array['title','target','saved']; required:=allowed;
    when 'budget' then allowed:=array['amount']; required:=allowed;
    when 'settlement' then allowed:=array['ratio']; required:=allowed;
    when 'diaries' then allowed:=array['title','date','text','mood','moods','comments','photo']; required:=array['title','date','text','comments'];
    when 'albums' then allowed:=array['title','date','photo','category','favorite','memo']; required:=array['title','date','photo','category'];
    when 'events' then allowed:=array['title','date','time','category','place','memo','repeat','remind','done']; required:=array['title','date','category'];
    when 'expenses' then allowed:=array['title','date','category','amount','payer','kind','flow','memo']; required:=array['title','date','category','amount','payer','kind'];
    else raise exception '이 기록 형식은 사용할 수 없어요.';
  end case;
  if (d-allowed)<>'{}'::jsonb or not (d ?& required) then raise exception '기록 항목을 확인해 주세요.'; end if;
  for field,v in select key,value from jsonb_each(d) loop
    if field in ('moods','comments') then continue; end if;
    if field in ('amount','ratio','target','saved') then
      if not doori_private.require_integer(d,field,
        case when field='target' or (field='amount' and k='expenses') then 1 else 0 end,
        case when field='ratio' then 100 else 100000000000 end) then raise exception '금액 또는 비율을 확인해 주세요.'; end if;
    elsif field in ('done','favorite','repeat') then
      if jsonb_typeof(v)<>'boolean' then raise exception '기록 형식을 확인해 주세요.'; end if;
    else
      if jsonb_typeof(v)<>'string' then raise exception '기록 형식을 확인해 주세요.'; end if;
      col:=d->>field;
      if field in ('date','start') and not doori_private.valid_day(col) then raise exception '날짜를 확인해 주세요.'; end if;
      if field in ('title','text','motto','category') and length(btrim(col))=0 then raise exception '필수 항목을 입력해 주세요.'; end if;
      if field<>'photo' and char_length(col)>(case field when 'text' then 3000 when 'memo' then 500 else 160 end) then raise exception '내용이 너무 길어요.'; end if;
      if field='photo' and not ((k='diaries' and col='') or
        (left(col,32) ~ '^data:image/(jpeg|png|webp);base64,' and
         translate(split_part(col,',',2),'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=','')='' and
         length(split_part(col,',',2))>0 and length(col)-length(replace(col,',',''))=1)) then
        raise exception '사진 파일을 확인해 주세요.'; end if;
      if field='time' and col<>'' and col !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception '시간을 확인해 주세요.'; end if;
      if field='remind' and col not in ('off','0','1','3','7') then raise exception '알림 시간을 확인해 주세요.'; end if;
      if field='payer' and col not in (actor::text,partner::text) then raise exception '결제자를 확인해 주세요.'; end if;
      if field='kind' and col not in ('개인','공동') then raise exception '가계부 항목을 확인해 주세요.'; end if;
      if field='flow' and col not in ('수입','지출') then raise exception '가계부 항목을 확인해 주세요.'; end if;
      if field='category' and col in ('__proto__','constructor','prototype','toString','valueOf','hasOwnProperty') then raise exception '분류를 확인해 주세요.'; end if;
    end if;
  end loop;
  if k='expenses' and d->>'kind'='개인' and d->>'payer'<>actor::text then raise exception '개인 내역은 본인만 기록할 수 있어요.'; end if;
  if k='diaries' then
    old_comments:=coalesce(prior->'comments','[]'::jsonb); new_comments:=d->'comments';
    if jsonb_typeof(new_comments)<>'array' then raise exception '댓글 형식을 확인해 주세요.'; end if;
    if jsonb_array_length(new_comments)<jsonb_array_length(old_comments) or jsonb_array_length(new_comments)>500 then
      raise exception '댓글 기록을 확인해 주세요.'; end if;
    for i in 0..jsonb_array_length(new_comments)-1 loop
      c:=new_comments->i;
      if i<jsonb_array_length(old_comments) then
        if c<>old_comments->i then raise exception '등록된 댓글은 변경할 수 없어요.'; end if;
      elsif jsonb_typeof(c) is distinct from 'object' or not(c ?& array['user','text']) or
            (c-array['user','text'])<>'{}'::jsonb or c->>'user' is distinct from actor::text or
            jsonb_typeof(c->'text') is distinct from 'string' or length(trim(c->>'text'))=0 or length(c->>'text')>400 then
        raise exception '내 이름으로 댓글을 작성해 주세요.';
      end if;
    end loop;
    old_moods:=coalesce(prior->'moods','{}'::jsonb); moods:=coalesce(d->'moods','{}'::jsonb);
    if jsonb_typeof(moods)<>'object' then raise exception '기분 기록을 확인해 주세요.'; end if;
    if (moods-actor::text)<>(old_moods-actor::text) or
      (moods ? actor::text and (jsonb_typeof(moods->actor::text)<>'string' or length(moods->>actor::text)>40)) then
      raise exception '내 기분만 변경할 수 있어요.'; end if;
  end if;
end $$;

create function doori_private.sync_records(pid uuid, actor uuid, partner uuid, ops jsonb)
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
    else update doori_private.people set private_version=private_version+1 where user_id=actor; end if;
  end if;
end $$;

create function doori_private.dispatch(action text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid:=auth.uid(); pid uuid; partner uuid; inviter uuid; code text; hashed bytea;
  now_at timestamptz:=clock_timestamp(); name_value text; loc_mode text; rid text; kind_value text;
  lease_id uuid; old_lease uuid; start_at timestamptz; sample_at timestamptz; my_expiry timestamptz;
  lat_value numeric; lng_value numeric; acc_value numeric; heart_text text; reply text; prior_heart doori_private.hearts;
  first_day text:=(now_at at time zone 'Asia/Seoul')::date::text;
begin
  if actor is null or not exists(select 1 from auth.users where id=actor and coalesce(is_anonymous,false)=false and deleted_at is null
    and (banned_until is null or banned_until<=now_at)) then
    raise exception using errcode='42501', message='로그인이 필요해요.'; end if;
  if not exists(
    select 1 from auth.sessions where id=(auth.jwt()->>'session_id')::uuid and user_id=actor
    and (not_after is null or not_after>now_at)) then
    raise exception using errcode='42501', message='다시 로그인해 주세요.'; end if;
  if jsonb_typeof(payload) is distinct from 'object' or action is null then raise exception '요청을 확인해 주세요.'; end if;
  if not exists(select 1 from doori_private.people where user_id=actor) then
    insert into doori_private.people(user_id,name)
      select id,coalesce(nullif(left(btrim(raw_user_meta_data->>'name'),16),''),
        nullif(left(btrim(raw_user_meta_data->>'nickname'),16),''),'나') from auth.users where id=actor
      on conflict(user_id) do nothing;
  end if;
  if action in ('state','status') then return doori_private.snapshot(actor,action='status'); end if;
  if action='profile' then
    name_value:=btrim(payload->>'name');
    if name_value is null or length(name_value) not between 1 and 16 then raise exception '이름은 1~16자로 입력해 주세요.'; end if;
    -- Same lock order as unpair: existing pair first, then person.
    perform 1 from doori_private.pairs p join doori_private.people m on m.pair_id=p.id
      where m.user_id=actor for update of p;
    update doori_private.people set name=name_value where user_id=actor returning pair_id into pid;
    update doori_private.pairs set version=version+1 where id=pid;
    return doori_private.snapshot(actor,false);
  end if;
  if action='invite' then
    select pair_id into pid from doori_private.people where user_id=actor for update;
    if pid is not null then raise exception '이미 연결된 커플이 있어요.'; end if;
    -- UUIDv4 carries 122 random bits. Store only the one-time token hash.
    code:=replace(gen_random_uuid()::text,'-','');
    update doori_private.people set invite_hash=sha256(convert_to(code,'UTF8')),invite_expires=now_at+interval '15 minutes'
      where user_id=actor;
    return jsonb_build_object('code',code,'expires_at',now_at+interval '15 minutes');
  end if;
  if action='join' then
    code:=lower(btrim(payload->>'code'));
    if code is null or code !~ '^[a-f0-9]{32}$' then raise exception '초대 코드가 틀렸거나 만료됐어요.'; end if;
    hashed:=sha256(convert_to(code,'UTF8'));
    select user_id into inviter from doori_private.people where invite_hash=hashed and invite_expires>now_at;
    if inviter is null or inviter=actor then raise exception '초대 코드가 틀렸거나 만료됐어요.'; end if;
    -- Serialize all competing joins for either person, always in the same order.
    perform 1 from doori_private.people where user_id in(actor,inviter) order by user_id for update;
    if exists(select 1 from doori_private.people where user_id in(actor,inviter) and pair_id is not null)
      or not exists(select 1 from doori_private.people where user_id=inviter and invite_hash=hashed and invite_expires>clock_timestamp())
      then raise exception '이미 사용했거나 만료된 초대 코드예요.'; end if;
    insert into doori_private.pairs default values returning id into pid;
    update doori_private.people set pair_id=pid,invite_hash=null,invite_expires=null where user_id in (inviter,actor);
    insert into doori_private.records(pair_id,kind,id,rev,data) values
      (pid,'settings','settings',1,jsonb_build_object('start',first_day,'motto','우리 둘만의 이야기 ♡')),
      (pid,'goal','goal',1,jsonb_build_object('title','우리의 목표','target',100000,'saved',0));
    return doori_private.snapshot(actor,false);
  end if;
  -- Never derive write authority from a client-supplied couple or user identifier.
  select p.id into pid from doori_private.pairs p join doori_private.people m on m.pair_id=p.id
    where m.user_id=actor and p.id::text=payload->>'pair_id' for update of p;
  if pid is null then raise exception using errcode='42501', message='연인 연결을 다시 확인해 주세요.'; end if;
  select user_id into strict partner from doori_private.people where pair_id=pid and user_id<>actor;
  case action
    when 'unpair' then
      delete from doori_private.pairs where id=pid;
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
  return doori_private.snapshot(actor,false);
end $$;
revoke all on all functions in schema doori_private from public,anon,authenticated;
grant execute on function doori_private.dispatch(text,jsonb) to authenticated;
create function public.doori_couple(action text, payload jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$ select doori_private.dispatch(action,payload) $$;
revoke all on function public.doori_couple(text,jsonb) from public,anon,authenticated;
grant execute on function public.doori_couple(text,jsonb) to authenticated;

-- Anonymous callers may check version availability before they enter account information.
create function public.doori_ready() returns integer language sql immutable security invoker
set search_path = '' as $$ select 5 $$;
revoke all on function public.doori_ready() from public;
grant execute on function public.doori_ready() to anon, authenticated;

notify pgrst,'reload schema';
