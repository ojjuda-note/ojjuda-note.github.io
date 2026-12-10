-- 가치관 궁합 %: 나와 상대가 함께 답한 날들(둘 다 건너뛰지 않은 날)의 선택이
-- 몇 % 같은지 계산한다. 하루에 질문 하나이므로 같은 날의 두 표는 같은 질문에
-- 대한 답이고, 겹치는 날이 하나도 없으면 비교할 수 없으므로 null 을 돌려준다.
-- 카드·자기소개·프로필 시트·활동 회원 첫 장이 모두 같은 계산을 쓰도록
-- 계산은 pajang_private.balance_match_rows 하나에만 둔다.
set local lock_timeout = '5s';

create function pajang_private.balance_match_rows(p_actor uuid)
returns table(member uuid, common integer, agree integer, percent integer)
language sql stable security definer set search_path='' as $$
  select peer.member,
    count(*)::int as common,
    count(*) filter (where peer.choice = mine.choice)::int as agree,
    round((count(*) filter (where peer.choice = mine.choice))*100.0/count(*))::int as percent
  from (select v.day, v.choice from pajang_private.balance_votes v
        where v.member = p_actor and not v.skipped) mine
  join pajang_private.balance_votes peer
    on peer.day = mine.day and not peer.skipped and peer.member <> p_actor
  group by peer.member;
$$;
revoke all on function pajang_private.balance_match_rows(uuid) from public,anon,authenticated,service_role;

-- 내가 남긴 선택이 없으면 공통 문항도 없다. 호출부가 null 을 그대로 쓰도록
-- 행이 없을 때를 여기서 만들어 두지 않고, left join + coalesce 로 다룬다.
comment on function pajang_private.balance_match_rows(uuid) is
  'Per-peer value compatibility for one member: common = days both answered the balance without skipping, agree = days the choice index matched, percent = round(agree*100/common). Peers with no common day are absent.';

-- 모두의 선택 피드: 공통 문항과 일치율을 함께 돌려주고, 궁합순 정렬을 더한다.
-- 궁합순은 일치율 높은 순 → 공통 문항 많은 순 → 최신순, 아직 비교할 문항이
-- 없는 회원은 뒤에 최신순으로 남긴다.
create or replace function public.pajang_balance_feed(p_gender text default 'all',p_side text default 'all',
  p_order text default 'latest',p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid:=pajang_private.balance_actor();
  today date:=(now() at time zone 'Asia/Seoul')::date;
  mychoice integer;
  myregion text;
  items jsonb;
  amount integer;
begin
  if p_gender is null or p_gender not in ('all','male','female')
     or p_side is null or p_side not in ('all','same','other')
     or p_order is null or p_order not in ('latest','local','match')
     or p_offset is null or p_offset not between 0 and 10000 then
    raise exception '필터와 정렬 기준을 확인해 주세요.' using errcode='22023';
  end if;
  select choice into mychoice from pajang_private.balance_votes
   where day=today and member=actor and not skipped;
  if p_side in ('same','other') and mychoice is null then
    raise exception '먼저 오늘의 선택을 남겨 주세요.' using errcode='42501';
  end if;
  select region into myregion from pajang_private.people where id=actor;
  with matches as (
    select * from pajang_private.balance_match_rows(actor)
  ), voters as (
    select v.member,v.choice,v.reason,v.at,p.name,p.region,p.interest,
      pajang_private.visible_member_gender(p.id) as gender,
      pajang_private.public_portrait_id(p.avatar,p.gender_visibility_choice) as avatar_id,
      m.percent as match_percent,
      coalesce(m.common,0) as match_common,
      case when p_order='local' and myregion<>'' and p.region=myregion then 1 else 0 end as local
    from pajang_private.balance_votes v join pajang_private.people p on p.id=v.member
    left join matches m on m.member=v.member
    where v.day=today and not v.skipped and v.member<>actor
      and pajang_private.clear_pair(actor,v.member)
      and (p_gender='all' or pajang_private.visible_member_gender(p.id)=p_gender)
      and (p_side='all' or (p_side='same' and v.choice=mychoice)
        or (p_side='other' and v.choice is distinct from mychoice))
  ), counted as (
    select count(*)::int as total from voters
  ), page_rows as (
    select * from voters
    order by case when p_order='match' then coalesce(match_percent,-1) else 0 end desc,
      case when p_order='match' then match_common else 0 end desc,
      local desc,at desc,member
    limit 24 offset p_offset
  )
  select coalesce((select jsonb_agg(jsonb_build_object(
      'id',member,'name',name,'region',region,'interest',interest,'gender',gender,
      'avatarId',avatar_id,'choice',choice,'reason',reason,'at',at,
      'match',match_percent,'matchCommon',match_common,
      'sent',exists(select from pajang_private.signals s where s.src=actor and s.dst=member),
      'received',exists(select from pajang_private.signals s where s.src=member and s.dst=actor))
    order by case when p_order='match' then coalesce(match_percent,-1) else 0 end desc,
      case when p_order='match' then match_common else 0 end desc,
      local desc,at desc,member) from page_rows),'[]'::jsonb),
    (select total from counted)
  into items,amount;
  return jsonb_build_object(
    'day',today,
    'questionIndex',pajang_private.balance_question_index(today),
    'mine',jsonb_build_object('choice',mychoice),
    'remaining',greatest(0,3-(select count(*) from pajang_private.signals where src=actor and day=today)),
    'items',items,'total',amount,
    'next',case when amount>p_offset+24 then p_offset+24 else null end);
end; $$;
revoke all on function public.pajang_balance_feed(text,text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.pajang_balance_feed(text,text,text,integer) to authenticated;

comment on function public.pajang_balance_feed(text,text,text,integer) is
  'Adult member lists the members who answered today''s balance with their choice index, optional one-line reason and value compatibility (match percent, common questions). Gender and same/other side filters, latest, same-region or compatibility order, 24 per page; my own row, blocked pairs and skips are excluded.';

-- 자기소개 게시판: 같은 궁합 정보와 궁합순 정렬.
create or replace function pajang_private.intro_page(p_actor uuid,p_gender text,p_order text,p_offset integer)
returns jsonb language sql stable security definer set search_path='' as $$
with mine as (
  select body,created_at,updated_at from pajang_private.intros where member=p_actor
), myregion as (
  select region from pajang_private.people where id=p_actor
), matches as (
  select * from pajang_private.balance_match_rows(p_actor)
), listed as (
  select i.member,i.body,i.updated_at,p.name,p.region,p.interest,
    pajang_private.visible_member_gender(p.id) as gender,
    pajang_private.public_portrait_id(p.avatar,p.gender_visibility_choice) as avatar_id,
    m.percent as match_percent,
    coalesce(m.common,0) as match_common,
    case when p_order='local' and coalesce((select region from myregion),'')<>''
      and p.region=(select region from myregion) then 1 else 0 end as local
  from pajang_private.intros i join pajang_private.people p on p.id=i.member
  left join matches m on m.member=i.member
  where i.member<>p_actor
    and pajang_private.clear_pair(p_actor,i.member)
    and (p_gender='all' or pajang_private.visible_member_gender(p.id)=p_gender)
), counted as (
  select count(*)::int as total from listed
), page_rows as (
  select * from listed
  order by case when p_order='match' then coalesce(match_percent,-1) else 0 end desc,
    case when p_order='match' then match_common else 0 end desc,
    local desc,updated_at desc,member limit 24 offset p_offset
)
select jsonb_build_object(
  'mine',(select jsonb_build_object('body',body,'createdAt',created_at,'updatedAt',updated_at) from mine),
  'items',coalesce((select jsonb_agg(jsonb_build_object(
      'id',member,'name',name,'region',region,'interest',interest,'gender',gender,
      'avatarId',avatar_id,'body',body,'at',updated_at,
      'match',match_percent,'matchCommon',match_common,
      'sent',exists(select from pajang_private.signals s where s.src=p_actor and s.dst=member),
      'received',exists(select from pajang_private.signals s where s.src=member and s.dst=p_actor))
    order by case when p_order='match' then coalesce(match_percent,-1) else 0 end desc,
      case when p_order='match' then match_common else 0 end desc,
      local desc,updated_at desc,member) from page_rows),'[]'::jsonb),
  'total',(select total from counted),
  'next',case when (select total from counted)>p_offset+24 then p_offset+24 else null end);
$$;
revoke all on function pajang_private.intro_page(uuid,text,text,integer) from public,anon,authenticated,service_role;

create or replace function public.pajang_intros_list(p_gender text default 'all',p_order text default 'latest',
  p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid:=pajang_private.intro_actor();
begin
  if p_gender is null or p_gender not in ('all','male','female')
     or p_order is null or p_order not in ('latest','local','match')
     or p_offset is null or p_offset not between 0 and 10000 then
    raise exception '필터와 정렬 기준을 확인해 주세요.' using errcode='22023';
  end if;
  return pajang_private.intro_page(actor,p_gender,p_order,p_offset);
end; $$;
revoke all on function public.pajang_intros_list(text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.pajang_intros_list(text,text,integer) to authenticated;

comment on function public.pajang_intros_list(text,text,integer) is
  'Adult member lists up to 24 self-introductions with nickname, region, taste, portrait, body, value compatibility and sent/received state, newest, same-region or compatibility first, plus my own introduction. My row and blocked pairs are excluded.';

-- 활동 회원 첫 장: 최근에 밸런스에 답하거나 자기소개를 남기거나 질문에 답한
-- 회원을, 나와의 궁합 % 높은 순으로 돌려준다. 아직 겹치는 문항이 없는 회원은
-- 뒤에 최근 활동순으로 남겨 첫 장이 비어 보이지 않게 한다.
create function public.pajang_match_people(p_gender text default 'all',p_order text default 'match',
  p_offset integer default 0,p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid:=pajang_private.balance_actor();
  today date:=(now() at time zone 'Asia/Seoul')::date;
  window_days integer:=greatest(1,least(365,coalesce(p_days,30)));
  active record;
  myregion text;
  items jsonb;
  amount integer;
begin
  if p_gender is null or p_gender not in ('all','male','female')
     or p_order is null or p_order not in ('match','latest','local')
     or p_offset is null or p_offset not between 0 and 10000 then
    raise exception '필터와 정렬 기준을 확인해 주세요.' using errcode='22023';
  end if;
  select * into active from pajang_private.answer_window(clock_timestamp());
  select region into myregion from pajang_private.people where id=actor;
  with matches as (
    select * from pajang_private.balance_match_rows(actor)
  ), recent_votes as (
    select v.member,max(v.at) as at,max(v.day) as day,
      (array_agg(v.reason order by v.at desc) filter (where char_length(v.reason)>0))[1] as snippet
    from pajang_private.balance_votes v
    where v.member<>actor and not v.skipped and v.day>today-window_days
    group by v.member
  ), recent_intros as (
    select i.member,i.updated_at as at,i.body as snippet
    from pajang_private.intros i
    where i.member<>actor and i.updated_at>now()-make_interval(days=>window_days)
  ), recent_answers as (
    -- Only what another member may actually read: the moderation view plus the
    -- publication window the rest of Pajang uses. A hidden or expired answer is
    -- neither a snippet nor an activity date here.
    select a.person as member,to_timestamp(max(a.at)/1000.0) as at,max(a.day) as day,
      (array_agg(a.body order by a.at desc))[1] as snippet
    from pajang_private.visible_answers a
    where a.person<>actor and a.day>today-window_days
      and pajang_private.answer_is_visible(a.day,a.slot,a.archived,today,active.slot,
        a.publication_window_days,a.at)
    group by a.person
  ), activity as (
    select member,at,'balance'::text as kind,day,coalesce(snippet,'') as snippet from recent_votes
    union all
    select member,at,'intro'::text,null::date,coalesce(snippet,'') from recent_intros
    union all
    select member,at,'answer'::text,day,coalesce(snippet,'') from recent_answers
  ), latest as (
    select distinct on (member) member,at,kind,day,snippet from activity
    order by member,at desc
  ), listed as (
    select p.id,p.name,p.region,p.interest,
      pajang_private.visible_member_gender(p.id) as gender,
      pajang_private.public_portrait_id(p.avatar,p.gender_visibility_choice) as avatar_id,
      m.percent as match_percent,
      coalesce(m.common,0) as match_common,
      l.at as last_at,l.kind as last_kind,l.day as last_day,
      left(nullif(btrim(l.snippet),''),80) as last_snippet,
      case when p_order='local' and myregion<>'' and p.region=myregion then 1 else 0 end as local
    from latest l
    join pajang_private.people p on p.id=l.member
    left join matches m on m.member=l.member
    where pajang_private.clear_pair(actor,l.member)
      and (p_gender='all' or pajang_private.visible_member_gender(p.id)=p_gender)
  ), counted as (
    select count(*)::int as total from listed
  ), page_rows as (
    select * from listed
    order by case when p_order='match' then coalesce(match_percent,-1) else 0 end desc,
      case when p_order='match' then match_common else 0 end desc,
      local desc,last_at desc,id
    limit 24 offset p_offset
  )
  select coalesce((select jsonb_agg(jsonb_build_object(
      'id',id,'name',name,'region',region,'interest',interest,'gender',gender,
      'avatarId',avatar_id,'match',match_percent,'matchCommon',match_common,
      'activity',jsonb_build_object('kind',last_kind,'text',last_snippet,'day',last_day,'at',last_at),
      'sent',exists(select from pajang_private.signals s where s.src=actor and s.dst=id),
      'received',exists(select from pajang_private.signals s where s.src=id and s.dst=actor))
    order by case when p_order='match' then coalesce(match_percent,-1) else 0 end desc,
      case when p_order='match' then match_common else 0 end desc,
      local desc,last_at desc,id) from page_rows),'[]'::jsonb),
    (select total from counted)
  into items,amount;
  return jsonb_build_object(
    'day',today,'windowDays',window_days,'items',items,'total',amount,
    'next',case when amount>p_offset+24 then p_offset+24 else null end);
end; $$;
revoke all on function public.pajang_match_people(text,text,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.pajang_match_people(text,text,integer,integer) to authenticated;

comment on function public.pajang_match_people(text,text,integer,integer) is
  'Adult member lists recently active members (balance answer, self-introduction or question answer within p_days, 30 by default) with value compatibility (match percent, common questions) and their latest activity snippet. Compatibility order puts the highest match first and members without a common question after, by latest activity; 24 per page, my own row and blocked pairs excluded.';

-- 활동 회원 첫 장에서 보낼 수 있는 신호: 오늘 밸런스에 참여하지 않았더라도
-- 최근에 활동한 회원이면 신호를 보낼 수 있다. 오늘의 무료 신호 3개를 함께 쓰고,
-- 서로 보내면 대화가 열린다.
create function pajang_private.recent_member(p_peer uuid,p_days integer)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from pajang_private.balance_votes v
      where v.member=p_peer and not v.skipped
        and v.day>(now() at time zone 'Asia/Seoul')::date-p_days)
    or exists(select from pajang_private.intros i
      where i.member=p_peer and i.updated_at>now()-make_interval(days=>p_days))
    or exists(select from pajang_private.visible_answers a
      where a.person=p_peer and a.day>(now() at time zone 'Asia/Seoul')::date-p_days
        and pajang_private.answer_is_visible(a.day,a.slot,a.archived,
          (now() at time zone 'Asia/Seoul')::date,
          (select w.slot from pajang_private.answer_window(clock_timestamp()) w),
          a.publication_window_days,a.at));
$$;
revoke all on function pajang_private.recent_member(uuid,integer) from public,anon,authenticated,service_role;

create function public.pajang_match_signal(p_peer uuid,p_note text default '',p_days integer default 30)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=pajang_private.balance_actor();
  today date:=(now() at time zone 'Asia/Seoul')::date;
  window_days integer:=greatest(1,least(365,coalesce(p_days,30)));
  note text:=public.mask_banned(btrim(coalesce(p_note,'')));
begin
  if p_peer is null or p_peer=actor
     or not exists(select from pajang_private.people where id=p_peer)
     or not pajang_private.clear_pair(actor,p_peer) then
    raise exception '이 프로필을 이용할 수 없어요.' using errcode='42501';
  end if;
  if not pajang_private.recent_member(p_peer,window_days) then
    raise exception '최근에 활동한 회원에게만 신호를 보낼 수 있어요.' using errcode='42501';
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
revoke all on function public.pajang_match_signal(uuid,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.pajang_match_signal(uuid,text,integer) to authenticated;

comment on function public.pajang_match_signal(uuid,text,integer) is
  'Adult member sends a free signal (max 3 a Seoul day, shared with the other Pajang signals) to a recently active member, with an optional masked one-line note; returns remaining signals and whether the chat is now mutual.';

-- 프로필 시트: 한 사람과의 궁합만 따로 읽는다.
create function public.pajang_match_of(p_peer uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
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
end; $$;
revoke all on function public.pajang_match_of(uuid) from public,anon,authenticated,service_role;
grant execute on function public.pajang_match_of(uuid) to authenticated;

comment on function public.pajang_match_of(uuid) is
  'Adult member reads value compatibility with one other member: match percent (null when no common question), common question count and agreeing count.';
