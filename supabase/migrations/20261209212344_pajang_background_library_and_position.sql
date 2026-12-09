-- Background uploads and private chat photos have separate inventories and limits.
-- Immutable Storage paths stay unchanged; only the explicit card selection moves.
alter table pajang_private.exchange_photo_slots
  add column purpose text not null default 'exchange'
    check(purpose in ('exchange','background'));
alter table pajang_private.exchange_photo_slots drop constraint exchange_photo_slots_pkey;
alter table pajang_private.exchange_photo_slots add primary key(person,purpose,slot);

update pajang_private.exchange_photo_slots s set purpose='background'
  where exists(select from pajang_private.card_backgrounds b where b.person=s.person and b.photo=s.photo);

alter table pajang_private.card_backgrounds
  add column position_x double precision not null default 50 check(position_x between 0 and 100),
  add column position_y double precision not null default 50 check(position_y between 0 and 100);

create function pajang_private.photo_library(p_action text,p_peer uuid,p_photo uuid,p_purpose text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid := pajang_private.exchange_actor();
  target uuid := coalesce(p_peer,me);
  reservation pajang_private.exchange_photo_slots;
  result jsonb;
begin
  if auth.uid() is null or me is null then
    raise exception '파장 회원만 사진을 이용할 수 있어요.' using errcode='42501';
  end if;
  if p_purpose is null or p_purpose not in ('exchange','background') then
    raise exception '사진의 사용 목적을 확인해 주세요.' using errcode='22023';
  end if;
  if p_action='list' then
    if target<>me and (p_purpose<>'exchange'
      or not coalesce(pajang_private.exchange_can_view(me,target,'photos'),false)) then
      raise exception '사진 교환 권한을 다시 확인해 주세요.' using errcode='42501';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('id',s.photo,'slot',s.slot,'path',o.name) order by s.slot),'[]'::jsonb)
      into result from pajang_private.exchange_photo_slots s
      join pajang_private.people p on p.id=s.person
      join storage.objects o on o.bucket_id='pajang-exchange-photos'
        and o.name=s.person::text||'/'||s.photo::text||'.jpg' and o.owner_id=p.owner_id::text
      where s.person=target and s.purpose=p_purpose;
    return result;
  end if;
  if target<>me or p_photo is null or p_action is null or p_action not in ('reserve','release') then
    raise exception '사진 요청을 확인해 주세요.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text,214));
  if exists(select from pajang_private.exchange_photo_slots s where s.photo=p_photo
    and (s.person<>me or s.purpose<>p_purpose)) then
    raise exception '사진의 사용 목적과 계정을 다시 확인해 주세요.' using errcode='42501';
  end if;
  if p_action='release' then
    if exists(select from storage.objects where bucket_id='pajang-exchange-photos' and name=me::text||'/'||p_photo::text||'.jpg') then
      raise exception '사진 파일을 먼저 삭제해 주세요.' using errcode='PT409';
    end if;
    delete from pajang_private.exchange_photo_slots where person=me and photo=p_photo and purpose=p_purpose;
    return '{}'::jsonb;
  end if;
  delete from pajang_private.exchange_photo_slots s
    where s.person=me and s.purpose=p_purpose and s.reserved_at<clock_timestamp()-interval '20 minutes'
      and not exists(select from storage.objects o where o.bucket_id='pajang-exchange-photos' and o.name=me::text||'/'||s.photo::text||'.jpg');
  select * into reservation from pajang_private.exchange_photo_slots
    where person=me and photo=p_photo and purpose=p_purpose;
  if not found then
    insert into pajang_private.exchange_photo_slots(person,purpose,slot,photo)
      select me,p_purpose,n,p_photo from generate_series(1,10) n
      where not exists(select from pajang_private.exchange_photo_slots s
        where s.person=me and s.purpose=p_purpose and s.slot=n)
      order by n limit 1 returning * into reservation;
    if not found then
      raise exception '사진은 용도별로 최대 10장까지 등록할 수 있어요.' using errcode='PT409';
    end if;
  end if;
  return jsonb_build_object('id',reservation.photo,'slot',reservation.slot,'path',me::text||'/'||reservation.photo::text||'.jpg');
end;
$$;
revoke all on function pajang_private.photo_library(text,uuid,uuid,text) from public,anon,authenticated;

create or replace function public.pajang_photos(p_action text default 'list',p_peer uuid default null,p_photo uuid default null)
returns jsonb language sql security definer set search_path='' as $$
  select pajang_private.photo_library(p_action,p_peer,p_photo,'exchange');
$$;

create function public.pajang_background_photos(p_action text default 'list',p_photo uuid default null)
returns jsonb language sql security definer set search_path='' as $$
  select pajang_private.photo_library(p_action,null,p_photo,'background');
$$;
revoke all on function public.pajang_background_photos(text,uuid) from public,anon,authenticated;
grant execute on function public.pajang_background_photos(text,uuid) to authenticated;

-- There were no database dependants of the four-argument signature at review.
-- DROP without CASCADE also fails safely if another deployment adds one.
drop function public.pajang_card_background(uuid,boolean,uuid,boolean);
create function public.pajang_card_background(
  p_photo uuid default null,
  p_clear boolean default false,
  p_expected_person uuid default null,
  p_publish boolean default false,
  p_position_x double precision default null,
  p_position_y double precision default null
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid := pajang_private.exchange_actor();
  selected jsonb;
  selected_x double precision;
  selected_y double precision;
begin
  if auth.uid() is null or me is null then
    raise exception '파장 회원만 배경 사진을 이용할 수 있어요.' using errcode='42501';
  end if;
  if p_clear is null or p_publish is null
    or (p_clear and (p_photo is not null or p_publish))
    or (p_publish and p_photo is null)
    or (p_photo is null and (p_position_x is not null or p_position_y is not null))
    or (p_position_x is not null and not(p_position_x between 0 and 100))
    or (p_position_y is not null and not(p_position_y between 0 and 100)) then
    raise exception '배경 사진과 위치를 확인해 주세요.' using errcode='22023';
  end if;
  if (p_expected_person is not null and p_expected_person<>me)
    or ((p_photo is not null or p_clear) and p_expected_person is distinct from me) then
    raise exception '로그인 계정이 바뀌었어요. 배경 사진을 다시 선택해 주세요.' using errcode='42501';
  end if;
  if p_photo is not null or p_clear then
    perform pg_advisory_xact_lock(hashtextextended(me::text,214));
    if p_clear then
      delete from pajang_private.card_backgrounds where person=me;
    else
      if not p_publish then
        raise exception '다른 회원에게 보일 배경 사진을 확인해 주세요.' using errcode='22023';
      end if;
      if not exists(
        select from pajang_private.exchange_photo_slots s
        join storage.objects o on o.bucket_id='pajang-exchange-photos'
          and o.name=s.person::text||'/'||s.photo::text||'.jpg'
          and o.owner_id=auth.uid()::text
        where s.person=me and s.photo=p_photo and s.purpose='background'
      ) then
        raise exception '배경용으로 올린 사진을 다시 선택해 주세요.' using errcode='42501';
      end if;
      select b.position_x,b.position_y into selected_x,selected_y
        from pajang_private.card_backgrounds b where b.person=me and b.photo=p_photo;
      insert into pajang_private.card_backgrounds(person,photo,position_x,position_y)
        values(me,p_photo,coalesce(p_position_x,selected_x,50),coalesce(p_position_y,selected_y,50))
        on conflict(person) do update set photo=excluded.photo,
          position_x=excluded.position_x,position_y=excluded.position_y,updated_at=clock_timestamp();
    end if;
  end if;
  select jsonb_build_object('id',s.photo,'slot',s.slot,'path',o.name,
      'position',jsonb_build_object('x',b.position_x,'y',b.position_y)) into selected
    from pajang_private.card_backgrounds b
    join pajang_private.exchange_photo_slots s on s.person=b.person and s.photo=b.photo and s.purpose='background'
    join storage.objects o on o.bucket_id='pajang-exchange-photos'
      and o.name=s.person::text||'/'||s.photo::text||'.jpg' and o.owner_id=auth.uid()::text
    where b.person=me;
  return jsonb_build_object('person',me,'photo',selected);
end;
$$;
revoke all on function public.pajang_card_background(uuid,boolean,uuid,boolean,double precision,double precision) from public,anon,authenticated;
grant execute on function public.pajang_card_background(uuid,boolean,uuid,boolean,double precision,double precision) to authenticated;

create or replace function public.pajang_card_backgrounds(p_people uuid[])
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  me uuid := pajang_private.exchange_actor();
  result jsonb;
begin
  if auth.uid() is null or me is null then
    raise exception '파장 회원만 배경 사진을 이용할 수 있어요.' using errcode='42501';
  end if;
  if cardinality(p_people)>100 then
    raise exception '배경 사진은 한 번에 100명까지 확인할 수 있어요.' using errcode='22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('person',b.person,
    'photo',jsonb_build_object('id',s.photo,'slot',s.slot,'path',o.name,
      'position',jsonb_build_object('x',b.position_x,'y',b.position_y))) order by b.person),'[]'::jsonb)
    into result from pajang_private.card_backgrounds b
    join pajang_private.exchange_photo_slots s on s.person=b.person and s.photo=b.photo and s.purpose='background'
    join pajang_private.people p on p.id=b.person
    join storage.objects o on o.bucket_id='pajang-exchange-photos'
      and o.name=s.person::text||'/'||s.photo::text||'.jpg' and o.owner_id=p.owner_id::text
    where b.person=any(p_people) and pajang_private.card_background_allowed(me,b.person);
  return result;
end;
$$;

create or replace function pajang_private.exchange_photo_access(path text, storage_owner text, action text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  u uuid := auth.uid();
  target uuid;
  photo_id uuid;
  me uuid;
begin
  if u is null or path is null or not pajang_private.exchange_photo_path_ok(path) then return false; end if;
  target:=split_part(path,'/',1)::uuid;
  photo_id:=split_part(split_part(path,'/',2),'.',1)::uuid;
  if action='read' and storage.allow_any_operation(array['object.delete','object.delete_many']) then action:='delete'; end if;
  if action='delete' then
    if storage_owner is distinct from u::text then return false; end if;
    if ojjuda_account_deletion.pending() then return true; end if;
  elsif action='read' then
    if not storage.allow_any_operation(array['object.get_authenticated','object.get_authenticated_info']) then return false; end if;
  elsif action<>'upload' then return false; end if;
  me:=pajang_private.exchange_actor();
  if me is null then return false; end if;
  if action='upload' then
    if me<>target or storage_owner is distinct from u::text then return false; end if;
    perform pg_advisory_xact_lock(hashtextextended(target::text,214));
  end if;
  if action='delete' then return me=target; end if;
  return exists(select from pajang_private.exchange_photo_slots s join pajang_private.people p on p.id=s.person
    where s.person=target and s.photo=photo_id and p.owner_id::text=storage_owner
      and (me=target or (action='read' and (
        (s.purpose='exchange' and coalesce(pajang_private.exchange_can_view(me,target,'photos'),false))
        or (s.purpose='background' and pajang_private.card_background_allowed(me,target)
          and exists(select from pajang_private.card_backgrounds b where b.person=target and b.photo=photo_id))
      ))));
end;
$$;

notify pgrst,'reload schema';
