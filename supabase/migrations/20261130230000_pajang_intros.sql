-- Self-introductions: one active introduction per Pajang member, shown in the
-- 모두의 선택 | 자기소개 tabs under the daily question. The text passes through the
-- shared service mask before it is stored, and the same adult, member and block
-- rules as the daily balance guard who may read or write it. A signal sent from
-- an introduction is a normal Pajang signal: it counts against the three free
-- signals of the Seoul day and opens the chat when both sides sent one.
set local lock_timeout = '5s';

create table pajang_private.intros(
  member uuid primary key references pajang_private.people(id) on delete cascade,
  body text not null check(char_length(body) between 1 and 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index intros_updated on pajang_private.intros(updated_at desc);
alter table pajang_private.intros enable row level security;
revoke all on table pajang_private.intros from public,anon,authenticated;

-- Same adult, member and block rules the rest of Pajang uses.
create function pajang_private.intro_actor()
returns uuid language plpgsql stable security definer set search_path='' as $$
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
    raise exception '자기소개는 만 19세 이상 회원만 볼 수 있어요.' using errcode='42501';
  end if;
  select p.id into actor from pajang_private.people p where p.owner_id=account;
  if actor is null then
    raise exception '먼저 파장에 참여해 주세요.' using errcode='42501';
  end if;
  return actor;
end; $$;
revoke all on function pajang_private.intro_actor() from public,anon,authenticated,service_role;

-- One page of the board plus my own introduction, so the writer button and the
-- list arrive in a single read. My row, blocked pairs and the asked gender stay
-- out of the list; latest or same-region first, 24 per page. CTE names never
-- share a name with a plpgsql variable (the balance feed regression).
create function pajang_private.intro_page(p_actor uuid,p_gender text,p_order text,p_offset integer)
returns jsonb language sql stable security definer set search_path='' as $$
with mine as (
  select body,created_at,updated_at from pajang_private.intros where member=p_actor
), myregion as (
  select region from pajang_private.people where id=p_actor
), listed as (
  select i.member,i.body,i.updated_at,p.name,p.region,p.interest,
    pajang_private.visible_member_gender(p.id) as gender,
    pajang_private.public_portrait_id(p.avatar,p.gender_visibility_choice) as avatar_id,
    case when p_order='local' and coalesce((select region from myregion),'')<>''
      and p.region=(select region from myregion) then 1 else 0 end as local
  from pajang_private.intros i join pajang_private.people p on p.id=i.member
  where i.member<>p_actor
    and pajang_private.clear_pair(p_actor,i.member)
    and (p_gender='all' or pajang_private.visible_member_gender(p.id)=p_gender)
), counted as (
  select count(*)::int as total from listed
), page_rows as (
  select * from listed order by local desc,updated_at desc,member limit 24 offset p_offset
)
select jsonb_build_object(
  'mine',(select jsonb_build_object('body',body,'createdAt',created_at,'updatedAt',updated_at) from mine),
  'items',coalesce((select jsonb_agg(jsonb_build_object(
      'id',member,'name',name,'region',region,'interest',interest,'gender',gender,
      'avatarId',avatar_id,'body',body,'at',updated_at,
      'sent',exists(select from pajang_private.signals s where s.src=p_actor and s.dst=member),
      'received',exists(select from pajang_private.signals s where s.src=member and s.dst=p_actor))
    order by local desc,updated_at desc,member) from page_rows),'[]'::jsonb),
  'total',(select total from counted),
  'next',case when (select total from counted)>p_offset+24 then p_offset+24 else null end);
$$;
revoke all on function pajang_private.intro_page(uuid,text,text,integer) from public,anon,authenticated,service_role;

create function public.pajang_intros_list(p_gender text default 'all',p_order text default 'latest',
  p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid:=pajang_private.intro_actor();
begin
  if p_gender is null or p_gender not in ('all','male','female')
     or p_order is null or p_order not in ('latest','local')
     or p_offset is null or p_offset not between 0 and 10000 then
    raise exception '필터와 정렬 기준을 확인해 주세요.' using errcode='22023';
  end if;
  return pajang_private.intro_page(actor,p_gender,p_order,p_offset);
end; $$;
revoke all on function public.pajang_intros_list(text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.pajang_intros_list(text,text,integer) to authenticated;

-- Writing again replaces my one active introduction and moves it to the top of
-- the board; the created date is kept so the card can show both if wanted.
create function public.pajang_intro_upsert(p_body text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=pajang_private.intro_actor();
  keeps text:=public.mask_banned(btrim(coalesce(p_body,'')));
  stamp timestamptz:=now();
  result jsonb;
begin
  if char_length(keeps)<1 then
    raise exception '자기소개를 입력해 주세요.' using errcode='22023';
  end if;
  if char_length(keeps)>300 then
    raise exception '자기소개는 300자까지 쓸 수 있어요.' using errcode='22023';
  end if;
  insert into pajang_private.intros(member,body,created_at,updated_at)
  values(actor,keeps,stamp,stamp)
  on conflict(member) do update set body=excluded.body,updated_at=excluded.updated_at;
  select jsonb_build_object('body',body,'createdAt',created_at,'updatedAt',updated_at)
    into result from pajang_private.intros where member=actor;
  return result;
end; $$;
revoke all on function public.pajang_intro_upsert(text) from public,anon,authenticated,service_role;
grant execute on function public.pajang_intro_upsert(text) to authenticated;

create function public.pajang_intro_delete()
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=pajang_private.intro_actor();
begin
  delete from pajang_private.intros where member=actor;
  return jsonb_build_object('deleted',true);
end; $$;
revoke all on function public.pajang_intro_delete() from public,anon,authenticated,service_role;
grant execute on function public.pajang_intro_delete() to authenticated;

-- A signal from an introduction is a signal like any other: three free ones a
-- Seoul day, never charged twice for the same person, mutual signals open a chat.
create function public.pajang_intro_signal(p_peer uuid,p_note text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=pajang_private.intro_actor();
  today date:=(now() at time zone 'Asia/Seoul')::date;
  note text:=public.mask_banned(btrim(coalesce(p_note,'')));
begin
  if p_peer is null or p_peer=actor
     or not exists(select from pajang_private.people where id=p_peer)
     or not pajang_private.clear_pair(actor,p_peer) then
    raise exception '이 프로필을 이용할 수 없어요.' using errcode='42501';
  end if;
  if not exists(select from pajang_private.intros where member=p_peer) then
    raise exception '지금 자기소개를 남긴 회원에게만 신호를 보낼 수 있어요.' using errcode='42501';
  end if;
  if char_length(note)>120 then
    raise exception '한마디는 120자까지 보낼 수 있어요.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(least(actor,p_peer)::text||greatest(actor,p_peer)::text,126));
  if not exists(select from pajang_private.signals where src=actor and dst=p_peer) then
    if (select count(*) from pajang_private.signals where src=actor and day=today)>=3 then
      raise exception '오늘 보낼 신호를 모두 사용했어요.' using errcode='42501';
    end if;
    insert into pajang_private.signals(src,dst,day,note,at)
    values(actor,p_peer,today,note,floor(extract(epoch from clock_timestamp())*1000));
  end if;
  return jsonb_build_object(
    'sent',true,
    'match',exists(select from pajang_private.signals where src=p_peer and dst=actor),
    'remaining',greatest(0,3-(select count(*) from pajang_private.signals where src=actor and day=today)));
end; $$;
revoke all on function public.pajang_intro_signal(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.pajang_intro_signal(uuid,text) to authenticated;

comment on table pajang_private.intros is
  'One active self-introduction per Pajang member (1-300 characters after the shared mask). Read only through the intro RPCs; never exposed as a table.';
comment on function public.pajang_intros_list(text,text,integer) is
  'Adult member lists up to 24 self-introductions with nickname, region, taste, portrait, body and sent/received state, newest or same-region first, plus my own introduction. My row and blocked pairs are excluded.';
comment on function public.pajang_intro_upsert(text) is
  'Adult member writes or replaces their one active self-introduction. The body is trimmed, passed through mask_banned and must stay within 300 characters.';
comment on function public.pajang_intro_delete() is
  'Adult member removes their active self-introduction; the member, answers, signals and chats stay.';
comment on function public.pajang_intro_signal(uuid,text) is
  'Adult member sends a free signal (max 3 a Seoul day) to a member with an active introduction, with an optional masked one-line note; returns remaining signals and whether the chat is now mutual.';
