-- Read-only production function snapshot, 2026-12-02. Synthetic fixtures only; no account data.
-- Captures the existing owner/adult/consent/Storage boundary before the minimal guard fix.

CREATE OR REPLACE FUNCTION ojjuda_restaurants_internal.author_visible(p_owner uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
 select auth.uid() is not null and exists(select 1 from auth.users a
  join public.profiles p on p.id=a.id
  where a.id=p_owner and a.is_anonymous is not true and a.deleted_at is null)
  and not exists(select 1 from ojjuda_account_deletion.requests r where r.user_id=p_owner);
$function$;

revoke all on function ojjuda_restaurants_internal.author_visible(uuid) from public,anon,authenticated,service_role,park_junior;

CREATE OR REPLACE FUNCTION pajang_private.balance_actor()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  account uuid:=ojjuda_restaurants_internal.require_member();
  actor uuid;
begin
  if coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
    raise exception '회원 로그인이 필요해요.' using errcode='42501';
  end if;
  if exists(select from ojjuda_account_internal.member_identity i
      where i.user_id=account and i.birth_date is not null
        and extract(year from age((now() at time zone 'Asia/Seoul')::date,i.birth_date))<19) then
    raise exception '가치관 밸런스는 만 19세 이상 회원만 열 수 있어요.' using errcode='42501';
  end if;
  select p.id into actor from pajang_private.people p where p.owner_id=account;
  if actor is null then
    raise exception '먼저 파장에 참여해 주세요.' using errcode='42501';
  end if;
  return actor;
end; $function$;

revoke all on function pajang_private.balance_actor() from public,anon,authenticated,service_role,park_junior;

CREATE OR REPLACE FUNCTION pajang_private.balance_match_rows(p_actor uuid)
 RETURNS TABLE(member uuid, common integer, agree integer, percent integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select peer.member,
    count(*)::int as common,
    count(*) filter (where peer.choice = mine.choice)::int as agree,
    round((count(*) filter (where peer.choice = mine.choice))*100.0/count(*))::int as percent
  from (select v.day, v.choice from pajang_private.visible_balance_votes v
        where v.member = p_actor and not v.skipped) mine
  join pajang_private.visible_balance_votes peer
    on peer.day = mine.day and not peer.skipped and peer.member <> p_actor
  group by peer.member;
$function$;

revoke all on function pajang_private.balance_match_rows(uuid) from public,anon,authenticated,service_role,park_junior;

CREATE OR REPLACE FUNCTION public.pajang_match_of(p_peer uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid:=pajang_private.balance_actor();
  row_matched record;
begin
  if p_peer is null or p_peer=actor
     or not exists(select from pajang_private.people where id=p_peer)
     or not pajang_private.clear_pair(actor,p_peer) then
    raise exception '이 프로필을 이용할 수 없어요.' using errcode='42501';
  end if;
  select * into row_matched from pajang_private.balance_match_rows(actor) where member=p_peer;
  if not found then
    return jsonb_build_object('percent',null,'common',0,'agree',0);
  end if;
  return jsonb_build_object(
    'percent',row_matched.percent,'common',row_matched.common,'agree',row_matched.agree);
end; $function$;

revoke all on function pajang_match_of(uuid) from public,anon,authenticated,service_role,park_junior;
grant execute on function pajang_match_of(uuid) to authenticated;

CREATE OR REPLACE FUNCTION pajang_assessment_internal.peer_allowed(p_actor uuid, p_peer uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select p_peer is not null and p_actor<>p_peer and pajang_private.clear_pair(p_actor,p_peer)
    and exists(select from pajang_private.people p
      join ojjuda_account_internal.member_identity i on i.user_id=p.owner_id
      join auth.users u on u.id=p.owner_id
      where p.id=p_peer and i.birth_date is not null
        and extract(year from age((now() at time zone 'Asia/Seoul')::date,i.birth_date))>=19
        and ojjuda_restaurants_internal.author_visible(p.owner_id)
        and (u.banned_until is null or u.banned_until<=now())
        and not exists(select from public.user_private v where v.user_id=p.owner_id and v.banned_until>now()));
$function$;

revoke all on function pajang_assessment_internal.peer_allowed(uuid,uuid) from public,anon,authenticated,service_role,park_junior;

CREATE OR REPLACE FUNCTION pajang_private.exchange_actor()
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  account uuid:=ojjuda_restaurants_internal.require_member();
  actor uuid;
begin
  if public.pajang_age_group() <> 'adult' then
    raise exception '성인 파장 회원만 이용할 수 있어요.' using errcode='42501';
  end if;
  select p.id into actor from pajang_private.people p
  left join ojjuda_account_internal.member_identity i on i.user_id=p.owner_id
  where p.owner_id=account
    and (i.birth_date is null or extract(year from age((now() at time zone 'Asia/Seoul')::date,i.birth_date))>=19);
  if actor is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
    raise exception '성인 파장 회원만 이용할 수 있어요.' using errcode='42501';
  end if;
  return actor;
end; $function$;

revoke all on function pajang_private.exchange_actor() from public,anon,authenticated,service_role,park_junior;

CREATE OR REPLACE FUNCTION pajang_private.exchange_matched(actor uuid, peer uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select pajang_private.clear_pair(actor,peer)
    and exists(select from pajang_private.signals s where s.src=actor and s.dst=peer)
    and exists(select from pajang_private.signals s where s.src=peer and s.dst=actor);
$function$;

revoke all on function pajang_private.exchange_matched(uuid,uuid) from public,anon,authenticated,service_role,park_junior;

CREATE OR REPLACE FUNCTION pajang_private.exchange_can_view(viewer uuid, owner_id uuid, wanted_kind text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select pajang_private.exchange_matched(viewer,owner_id)
    and exists(select from pajang_private.exchanges e where e.first_person=least(viewer,owner_id)
      and e.second_person=greatest(viewer,owner_id) and e.kind=wanted_kind and e.accepted)
    and exists(select from pajang_private.messages m where m.src=viewer and m.dst=owner_id offset 4)
    and exists(select from pajang_private.messages m where m.src=owner_id and m.dst=viewer offset 4);
$function$;

revoke all on function pajang_private.exchange_can_view(uuid,uuid,text) from public,anon,authenticated,service_role,park_junior;

CREATE OR REPLACE FUNCTION pajang_private.exchange_profile(person_id uuid, own_profile boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'fields',coalesce(p.fields,'{}'::jsonb) - 'mbti',
    'age',case when own_profile or coalesce(p.show_age,true) then
      extract(year from age((now() at time zone 'Asia/Seoul')::date,i.birth_date))::integer end,
    'gender',case when own_profile or m.gender_visibility_choice is distinct from false then
      case i.gender when 'male' then '남성' when 'female' then '여성' end end
  ) || case when own_profile then jsonb_build_object(
    'showAge',coalesce(p.show_age,true),'showGender',m.gender_visibility_choice is distinct from false) else '{}'::jsonb end
  from pajang_private.people m
  left join pajang_private.exchange_profiles p on p.person=m.id
  left join ojjuda_account_internal.member_identity i on i.user_id=m.owner_id
  where m.id=person_id;
$function$;

revoke all on function pajang_private.exchange_profile(uuid,boolean) from public,anon,authenticated,service_role,park_junior;

CREATE OR REPLACE FUNCTION public.pajang_exchange(p_action text DEFAULT 'mine'::text, p_peer uuid DEFAULT NULL::uuid, p_kind text DEFAULT NULL::text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid:=pajang_private.exchange_actor();
  first_id uuid; second_id uuid;
  my_count bigint; their_count bigint; eligible boolean;
  states jsonb; submitted_fields jsonb; saved_profile jsonb; masking jsonb;
begin
  if p_action in ('mine','save') then
    if p_action='save' then
      if jsonb_typeof(p_data) is distinct from 'object' or p_data - array['fields','showAge','showGender'] <> '{}'
        or (p_data ? 'showAge' and jsonb_typeof(p_data->'showAge')<>'boolean')
        or (p_data ? 'showGender' and jsonb_typeof(p_data->'showGender')<>'boolean') then
        raise exception '프로필 입력 형식을 확인해 주세요.' using errcode='22023';
      end if;
      submitted_fields:=pajang_private.exchange_fields(p_data->'fields');
      perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,125));
      if p_data ? 'showGender' and (p_data->>'showGender')::boolean is distinct from
        (select gender_visibility_choice is distinct from false from pajang_private.people where id=actor) then
        perform public.pajang_discovery_visibility((p_data->>'showGender')::boolean);
      end if;
      insert into pajang_private.exchange_profiles(person,fields,show_age,show_gender)
        values(actor,submitted_fields,coalesce((p_data->>'showAge')::boolean,true),
          (select gender_visibility_choice is distinct from false from pajang_private.people where id=actor))
      on conflict(person) do update set fields=excluded.fields,show_age=case when p_data ? 'showAge' then excluded.show_age else exchange_profiles.show_age end,show_gender=excluded.show_gender;
    end if;
    saved_profile:=pajang_private.exchange_profile(actor,true);
    if p_action='save' then
      -- A receipt covers only the canonical transformation of a submitted string.
      -- Missing fields or any other unexpected change cannot receive this receipt.
      select coalesce(jsonb_object_agg(item.key,jsonb_build_object(
        'submitted',item.value,'saved',saved_profile->'fields'->item.key)),'{}'::jsonb)
        into masking from jsonb_each(submitted_fields) item
        where jsonb_typeof(item.value)='string'
          and saved_profile->'fields'->item.key is distinct from item.value
          and saved_profile->'fields'->item.key=to_jsonb(public.mask_banned(item.value #>> '{}'));
      return saved_profile||jsonb_build_object('masking',masking);
    end if;
    return saved_profile;
  end if;
  if p_action is null or p_action not in ('state','request','accept','decline','withdraw','revoke')
    or (p_action<>'state' and (p_kind is null or p_kind not in ('profile','photos'))) then
    raise exception '교환 항목을 확인해 주세요.' using errcode='22023';
  end if;
  if p_peer is null or actor=p_peer then raise exception '이 대화방을 이용할 수 없어요.' using errcode='42501'; end if;
  first_id:=least(actor,p_peer); second_id:=greatest(actor,p_peer);
  if p_action<>'state' then
    -- Same pair lock as blocking, sending a chat message, and responding to a signal.
    perform pg_advisory_xact_lock(hashtextextended(first_id::text||second_id::text,126));
  end if;
  if not pajang_private.exchange_matched(actor,p_peer) then
    raise exception '서로 신호를 보낸 회원만 이용할 수 있어요.' using errcode='42501';
  end if;
  select count(*) into my_count from pajang_private.messages m where m.src=actor and m.dst=p_peer;
  select count(*) into their_count from pajang_private.messages m where m.src=p_peer and m.dst=actor;
  eligible:=my_count>=5 and their_count>=5;
  if p_action in ('request','accept') and not eligible then
    raise exception '두 사람이 각각 메시지를 5개 이상 보내면 교환할 수 있어요.' using errcode='42501';
  end if;
  if p_action='request' then
    insert into pajang_private.exchanges(first_person,second_person,kind,requester)
      values(first_id,second_id,p_kind,actor) on conflict do nothing;
  elsif p_action='accept' then
    update pajang_private.exchanges e set accepted=true where
      e.first_person=first_id and e.second_person=second_id and e.kind=p_kind and e.requester=p_peer;
    if not found then raise exception '받은 교환 요청을 다시 확인해 주세요.' using errcode='42501'; end if;
  elsif p_action in ('withdraw','decline','revoke') then
    delete from pajang_private.exchanges e where e.first_person=first_id and e.second_person=second_id and e.kind=p_kind
      and ((p_action='revoke' and e.accepted) or (not e.accepted and
        ((p_action='withdraw' and e.requester=actor) or (p_action='decline' and e.requester=p_peer))));
  end if;
  select jsonb_build_object('profile','none','photos','none')||coalesce(jsonb_object_agg(e.kind,
      case when e.accepted then 'accepted' when e.requester=actor then 'sent' else 'received' end),'{}'::jsonb) into states
    from pajang_private.exchanges e where e.first_person=first_id and e.second_person=second_id;
  return states||jsonb_build_object('myCount',my_count,'peerCount',their_count,'eligible',eligible,
    'peerProfile',case when eligible and states->>'profile'='accepted' then pajang_private.exchange_profile(p_peer,false) end);
end; $function$;

revoke all on function pajang_exchange(text,uuid,text,jsonb) from public,anon,authenticated,service_role,park_junior;
grant execute on function pajang_exchange(text,uuid,text,jsonb) to authenticated;

CREATE OR REPLACE FUNCTION pajang_private.exchange_photo_access(path text, storage_owner text, action text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    -- Storage can label a private GET as a metadata read before returning the JPEG.
    if not storage.allow_any_operation(array['object.get_authenticated','object.get_authenticated_info']) then return false; end if;
  elsif action<>'upload' then return false; end if;
  me:=pajang_private.exchange_actor();
  if me is null then return false; end if;
  if action='upload' then
    if me<>target or storage_owner is distinct from u::text then return false; end if;
    perform pg_advisory_xact_lock(hashtextextended(target::text,214));
  end if;
  if action='delete' then return me=target; end if;
  if me<>target and not coalesce(pajang_private.exchange_can_view(me,target,'photos'),false) then return false; end if;
  return exists(select from pajang_private.exchange_photo_slots s join pajang_private.people p on p.id=s.person
    where s.person=target and s.photo=photo_id and p.owner_id::text=storage_owner);
end; $function$;

revoke all on function pajang_private.exchange_photo_access(text,text,text) from public,anon,authenticated,service_role,park_junior;
grant execute on function pajang_private.exchange_photo_access(text,text,text) to authenticated;

CREATE OR REPLACE FUNCTION public.pajang_photos(p_action text DEFAULT 'list'::text, p_peer uuid DEFAULT NULL::uuid, p_photo uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := pajang_private.exchange_actor();
  target uuid := coalesce(p_peer,me);
  reservation pajang_private.exchange_photo_slots;
  result jsonb;
begin
  if me is null then raise exception '파장 회원만 사진을 이용할 수 있어요.' using errcode='42501'; end if;
  if p_action='list' then
    if target<>me and not coalesce(pajang_private.exchange_can_view(me,target,'photos'),false) then
      raise exception '사진 교환 권한을 다시 확인해 주세요.' using errcode='42501';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('id',s.photo,'slot',s.slot,'path',o.name) order by s.slot),'[]'::jsonb)
      into result from pajang_private.exchange_photo_slots s
      join pajang_private.people p on p.id=s.person
      join storage.objects o on o.bucket_id='pajang-exchange-photos'
        and o.name=s.person::text||'/'||s.photo::text||'.jpg' and o.owner_id=p.owner_id::text
      where s.person=target;
    return result;
  end if;
  if target<>me or p_photo is null or p_action is null or p_action not in ('reserve','release') then
    raise exception '사진 요청을 확인해 주세요.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text,214));
  if p_action='release' then
    if exists(select from storage.objects where bucket_id='pajang-exchange-photos' and name=me::text||'/'||p_photo::text||'.jpg') then
      raise exception '사진 파일을 먼저 삭제해 주세요.' using errcode='PT409';
    end if;
    delete from pajang_private.exchange_photo_slots where person=me and photo=p_photo;
    return '{}'::jsonb;
  end if;
  delete from pajang_private.exchange_photo_slots s where s.person=me and s.reserved_at<clock_timestamp()-interval '20 minutes'
    and not exists(select from storage.objects o where o.bucket_id='pajang-exchange-photos' and o.name=me::text||'/'||s.photo::text||'.jpg');
  select * into reservation from pajang_private.exchange_photo_slots where person=me and photo=p_photo;
  if not found then
    insert into pajang_private.exchange_photo_slots(person,slot,photo)
      select me,n,p_photo from generate_series(1,10) n
      where not exists(select from pajang_private.exchange_photo_slots s where s.person=me and s.slot=n)
      order by n limit 1 returning * into reservation;
    if not found then raise exception '사진은 최대 10장까지 등록할 수 있어요.' using errcode='PT409'; end if;
  end if;
  return jsonb_build_object('id',reservation.photo,'slot',reservation.slot,'path',me::text||'/'||reservation.photo::text||'.jpg');
end; $function$;

revoke all on function pajang_photos(text,uuid,uuid) from public,anon,authenticated,service_role,park_junior;
grant execute on function pajang_photos(text,uuid,uuid) to authenticated;
