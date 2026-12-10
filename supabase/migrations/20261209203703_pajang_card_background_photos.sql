-- A card background is an explicit, revocable choice of one existing photo.
-- The private bucket and every other exchange photo keep their existing grants.
create table pajang_private.card_backgrounds (
  person uuid primary key references pajang_private.people(id) on delete cascade,
  photo uuid not null references pajang_private.exchange_photo_slots(photo) on delete cascade,
  updated_at timestamptz not null default clock_timestamp()
);
alter table pajang_private.card_backgrounds enable row level security;
revoke all on pajang_private.card_backgrounds from public,anon,authenticated;

create function pajang_private.card_background_allowed(viewer uuid, target uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null
    and exists(select from pajang_private.people p where p.id=viewer and p.owner_id=auth.uid())
    and (viewer=target or coalesce(pajang_assessment_internal.peer_allowed(viewer,target),false));
$$;
revoke all on function pajang_private.card_background_allowed(uuid,uuid) from public,anon,authenticated;

create function public.pajang_card_background(
  p_photo uuid default null,
  p_clear boolean default false,
  p_expected_person uuid default null,
  p_publish boolean default false
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid := pajang_private.exchange_actor();
  selected jsonb;
begin
  if auth.uid() is null or me is null then
    raise exception '파장 회원만 배경 사진을 이용할 수 있어요.' using errcode='42501';
  end if;
  if p_clear is null or p_publish is null
    or (p_clear and (p_photo is not null or p_publish))
    or (p_publish and p_photo is null) then
    raise exception '배경 사진 요청을 확인해 주세요.' using errcode='22023';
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
        where s.person=me and s.photo=p_photo
      ) then
        raise exception '내가 올린 사진을 다시 선택해 주세요.' using errcode='42501';
      end if;
      insert into pajang_private.card_backgrounds(person,photo) values(me,p_photo)
        on conflict(person) do update set photo=excluded.photo,updated_at=clock_timestamp();
    end if;
  end if;
  select jsonb_build_object('id',s.photo,'slot',s.slot,'path',o.name) into selected
    from pajang_private.card_backgrounds b
    join pajang_private.exchange_photo_slots s on s.person=b.person and s.photo=b.photo
    join storage.objects o on o.bucket_id='pajang-exchange-photos'
      and o.name=s.person::text||'/'||s.photo::text||'.jpg' and o.owner_id=auth.uid()::text
    where b.person=me;
  return jsonb_build_object('person',me,'photo',selected);
end;
$$;
revoke all on function public.pajang_card_background(uuid,boolean,uuid,boolean) from public,anon,authenticated;
grant execute on function public.pajang_card_background(uuid,boolean,uuid,boolean) to authenticated;

create function public.pajang_card_backgrounds(p_people uuid[])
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
    'photo',jsonb_build_object('id',s.photo,'slot',s.slot,'path',o.name)) order by b.person),'[]'::jsonb)
    into result from pajang_private.card_backgrounds b
    join pajang_private.exchange_photo_slots s on s.person=b.person and s.photo=b.photo
    join pajang_private.people p on p.id=b.person
    join storage.objects o on o.bucket_id='pajang-exchange-photos'
      and o.name=s.person::text||'/'||s.photo::text||'.jpg' and o.owner_id=p.owner_id::text
    where b.person=any(p_people) and pajang_private.card_background_allowed(me,b.person);
  return result;
end;
$$;
revoke all on function public.pajang_card_backgrounds(uuid[]) from public,anon,authenticated;
grant execute on function public.pajang_card_backgrounds(uuid[]) to authenticated;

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
  if me<>target and not coalesce(pajang_private.exchange_can_view(me,target,'photos'),false)
    and not (action='read'
      and pajang_private.card_background_allowed(me,target)
      and exists(select from pajang_private.card_backgrounds b where b.person=target and b.photo=photo_id)) then
    return false;
  end if;
  return exists(select from pajang_private.exchange_photo_slots s join pajang_private.people p on p.id=s.person
    where s.person=target and s.photo=photo_id and p.owner_id::text=storage_owner);
end;
$$;

notify pgrst,'reload schema';
