-- 365 value balances: one adult question per Seoul day, members only.
-- The prompt and its choices live with the member program; this schema only
-- stores which side a member picked and returns the tally plus the members who
-- picked the same or another side, so two adults can start a real conversation.
set local lock_timeout = '5s';

create table pajang_private.balance_votes(
  day date not null,
  member uuid not null references pajang_private.people(id) on delete cascade,
  question_index integer not null check(question_index between 1 and 365),
  choice integer,
  skipped boolean not null default false,
  reason text not null default '',
  at timestamptz not null default now(),
  primary key(day,member),
  constraint balance_votes_answer check(
    (skipped and choice is null) or (not skipped and choice between 0 and 3)),
  constraint balance_votes_reason check(char_length(reason)<=80)
);
create index balance_votes_tally on pajang_private.balance_votes(day,choice) where not skipped;
alter table pajang_private.balance_votes enable row level security;
revoke all on table pajang_private.balance_votes from public,anon,authenticated;

-- The rotation is a plain day count from a fixed epoch, so a leap year never
-- shifts the sequence and the client, the SQL and the past-balance view agree.
create function pajang_private.balance_question_index(p_day date)
returns integer language sql immutable set search_path='' as $$
  select (((p_day - date '2026-01-01') % 365) + 365) % 365 + 1;
$$;
revoke all on function pajang_private.balance_question_index(date) from public,anon,authenticated,service_role;

-- Same adult, member and block rules the rest of Pajang uses.
create function pajang_private.balance_actor()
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
    raise exception '가치관 밸런스는 만 19세 이상 회원만 열 수 있어요.' using errcode='42501';
  end if;
  select p.id into actor from pajang_private.people p where p.owner_id=account;
  if actor is null then
    raise exception '먼저 파장에 참여해 주세요.' using errcode='42501';
  end if;
  return actor;
end; $$;
revoke all on function pajang_private.balance_actor() from public,anon,authenticated,service_role;

create function pajang_private.balance_state(p_actor uuid,p_day date)
returns jsonb language sql stable security definer set search_path='' as $$
with vote as (
  select choice,skipped,reason,at from pajang_private.balance_votes where day=p_day and member=p_actor
), tallies as (
  select choice,count(*)::int as votes from pajang_private.balance_votes
   where day=p_day and not skipped group by choice
), voters as (
  select v.member,v.choice,v.at,
    jsonb_build_object(
      'id',p.id,'name',p.name,'region',p.region,'interest',p.interest,
      'gender',pajang_private.visible_member_gender(p.id),
      'avatarId',pajang_private.public_portrait_id(p.avatar,p.gender_visibility_choice),
      'reason',v.reason,
      'sent',exists(select from pajang_private.signals s where s.src=p_actor and s.dst=p.id),
      'received',exists(select from pajang_private.signals s where s.src=p.id and s.dst=p_actor)) as person
  from pajang_private.balance_votes v join pajang_private.people p on p.id=v.member
  where v.day=p_day and not v.skipped and v.member<>p_actor
    and pajang_private.clear_pair(p_actor,v.member)
)
select jsonb_build_object(
  'day',p_day,
  'questionIndex',pajang_private.balance_question_index(p_day),
  'today',(now() at time zone 'Asia/Seoul')::date,
  'mine',coalesce((select jsonb_build_object('choice',choice,'skipped',skipped,'reason',reason,'at',at) from vote),'{}'::jsonb),
  'total',coalesce((select sum(votes) from tallies),0),
  'skipped',(select count(*) from pajang_private.balance_votes where day=p_day and skipped),
  'skippedMine',coalesce((select skipped from vote),false),
  'choices',(select coalesce(jsonb_agg(jsonb_build_object('index',g.i,'count',coalesce(t.votes,0)) order by g.i),'[]'::jsonb)
    from generate_series(0,3) g(i) left join tallies t on t.choice=g.i),
  'same',case when (select choice from vote) is null then '{"count":0,"items":[]}'::jsonb else jsonb_build_object(
    'count',(select count(*) from voters where choice=(select choice from vote)),
    'items',coalesce((select jsonb_agg(person order by at desc) from
      (select * from voters where choice=(select choice from vote) order by at desc limit 8) s),'[]'::jsonb)) end,
  'other',case when (select choice from vote) is null then '{"count":0,"items":[]}'::jsonb else jsonb_build_object(
    'count',(select count(*) from voters where choice is distinct from (select choice from vote)),
    'items',coalesce((select jsonb_agg(person order by at desc) from
      (select * from voters where choice is distinct from (select choice from vote) order by at desc limit 8) s),'[]'::jsonb)) end,
  'remaining',greatest(0,3-(select count(*) from pajang_private.signals
    where src=p_actor and day=(now() at time zone 'Asia/Seoul')::date))
);
$$;
revoke all on function pajang_private.balance_state(uuid,date) from public,anon,authenticated,service_role;

create function public.pajang_balance_day(p_day date default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid:=pajang_private.balance_actor();
  today date:=(now() at time zone 'Asia/Seoul')::date;
  target date:=coalesce(p_day,today);
begin
  if target>today or target<today-364 then
    raise exception '지난 밸런스는 최근 1년만 볼 수 있어요.' using errcode='22023';
  end if;
  return pajang_private.balance_state(actor,target);
end; $$;
revoke all on function public.pajang_balance_day(date) from public,anon,authenticated,service_role;
grant execute on function public.pajang_balance_day(date) to authenticated;

create function public.pajang_balance_vote(p_day date default null,p_choice integer default null,
  p_skip boolean default false,p_reason text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=pajang_private.balance_actor();
  today date:=(now() at time zone 'Asia/Seoul')::date;
  target date:=coalesce(p_day,today);
  picked integer;
  keeps text:=public.mask_banned(btrim(coalesce(p_reason,'')));
begin
  if target>today or target<today-364 then
    raise exception '지난 밸런스는 최근 1년만 볼 수 있어요.' using errcode='22023';
  end if;
  if char_length(keeps)>80 then
    raise exception '이유는 80자까지 남길 수 있어요.' using errcode='22023';
  end if;
  if coalesce(p_skip,false) then
    picked:=null;
    keeps:='';
  else
    if p_choice is null or p_choice not between 0 and 3 then
      raise exception '선택지를 확인해 주세요.' using errcode='22023';
    end if;
    picked:=p_choice;
  end if;
  insert into pajang_private.balance_votes(day,member,question_index,choice,skipped,reason,at)
  values(target,actor,pajang_private.balance_question_index(target),picked,coalesce(p_skip,false),keeps,now())
  on conflict(day,member) do update
    set question_index=excluded.question_index,choice=excluded.choice,
        skipped=excluded.skipped,reason=excluded.reason,at=excluded.at;
  return pajang_private.balance_state(actor,target);
end; $$;
revoke all on function public.pajang_balance_vote(date,integer,boolean,text) from public,anon,authenticated,service_role;
grant execute on function public.pajang_balance_vote(date,integer,boolean,text) to authenticated;

-- A signal on a balance is a signal like any other: it counts against the three
-- free signals of the Seoul day and opens a chat when both sides sent one.
create function public.pajang_balance_signal(p_peer uuid,p_day date default null,p_note text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=pajang_private.balance_actor();
  today date:=(now() at time zone 'Asia/Seoul')::date;
  target date:=coalesce(p_day,today);
  note text:=coalesce(p_note,'');
begin
  if target>today or target<today-364 then
    raise exception '지난 밸런스는 최근 1년만 볼 수 있어요.' using errcode='22023';
  end if;
  if p_peer is null or p_peer=actor or not exists(select from pajang_private.people where id=p_peer)
     or not pajang_private.clear_pair(actor,p_peer) then
    raise exception '이 프로필을 이용할 수 없어요.' using errcode='42501';
  end if;
  if not exists(select from pajang_private.balance_votes where day=target and member=actor and not skipped) then
    raise exception '밸런스에 먼저 참여해 주세요.' using errcode='42501';
  end if;
  if not exists(select from pajang_private.balance_votes where day=target and member=p_peer and not skipped) then
    raise exception '이 밸런스에 참여한 회원에게만 신호를 보낼 수 있어요.' using errcode='42501';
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
revoke all on function public.pajang_balance_signal(uuid,date,text) from public,anon,authenticated,service_role;
grant execute on function public.pajang_balance_signal(uuid,date,text) to authenticated;

create function public.pajang_balance_feed(p_gender text default 'all',p_side text default 'all',
  p_order text default 'latest',p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid:=pajang_private.balance_actor();
  today date:=(now() at time zone 'Asia/Seoul')::date;
  mychoice integer;
  myregion text;
  page jsonb;
  amount integer;
begin
  if p_gender is null or p_gender not in ('all','male','female')
     or p_side is null or p_side not in ('all','same','other')
     or p_order is null or p_order not in ('latest','local')
     or p_offset is null or p_offset not between 0 and 10000 then
    raise exception '필터와 정렬 기준을 확인해 주세요.' using errcode='22023';
  end if;
  select choice into mychoice from pajang_private.balance_votes
   where day=today and member=actor and not skipped;
  if p_side in ('same','other') and mychoice is null then
    raise exception '먼저 오늘의 선택을 남겨 주세요.' using errcode='42501';
  end if;
  select region into myregion from pajang_private.people where id=actor;
  with voters as (
    select v.member,v.choice,v.reason,v.at,p.name,p.region,p.interest,
      pajang_private.visible_member_gender(p.id) as gender,
      pajang_private.public_portrait_id(p.avatar,p.gender_visibility_choice) as avatar_id,
      case when p_order='local' and myregion<>'' and p.region=myregion then 1 else 0 end as local
    from pajang_private.balance_votes v join pajang_private.people p on p.id=v.member
    where v.day=today and not v.skipped and v.member<>actor
      and pajang_private.clear_pair(actor,v.member)
      and (p_gender='all' or pajang_private.visible_member_gender(p.id)=p_gender)
      and (p_side='all' or (p_side='same' and v.choice=mychoice)
        or (p_side='other' and v.choice is distinct from mychoice))
  ), counted as (
    select count(*)::int as total from voters
  ), page as (
    select * from voters order by local desc,v.at desc,member limit 24 offset p_offset
  )
  select coalesce((select jsonb_agg(jsonb_build_object(
      'id',member,'name',name,'region',region,'interest',interest,'gender',gender,
      'avatarId',avatar_id,'choice',choice,'reason',reason,'at',at,
      'sent',exists(select from pajang_private.signals s where s.src=actor and s.dst=member),
      'received',exists(select from pajang_private.signals s where s.src=member and s.dst=actor))
    order by local desc,at desc,member) from page),'[]'::jsonb),
    (select total from counted)
  into page,amount;
  return jsonb_build_object(
    'day',today,
    'questionIndex',pajang_private.balance_question_index(today),
    'mine',jsonb_build_object('choice',mychoice),
    'remaining',greatest(0,3-(select count(*) from pajang_private.signals where src=actor and day=today)),
    'items',page,'total',amount,
    'next',case when amount>p_offset+24 then p_offset+24 else null end);
end; $$;
revoke all on function public.pajang_balance_feed(text,text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.pajang_balance_feed(text,text,text,integer) to authenticated;

comment on table pajang_private.balance_votes is
  'One value-balance answer per member per Seoul day (choice index 0-3, or skipped). Read only through pajang_balance_day/vote; never exposed as a table.';
comment on function public.pajang_balance_day(date) is
  'Adult member reads a day''s balance: rotation index, my choice, tally per choice, and up to 8 members on my side and on another side. Blocked pairs and my own row are excluded; member lists are withheld until I vote.';
comment on function public.pajang_balance_vote(date,integer,boolean,text) is
  'Adult member records or changes a choice for a day within the last year, or skips. Returns the same payload as pajang_balance_day.';
comment on function public.pajang_balance_signal(uuid,date,text) is
  'Adult member sends a free signal (max 3 a Seoul day) to another member who voted on that day''s balance; returns remaining signals and whether the chat is now mutual.';
comment on function public.pajang_balance_feed(text,text,text,integer) is
  'Adult member lists the members who answered today''s balance with their choice index and optional one-line reason. Gender and same/other side filters, latest or same-region order, 24 per page; my own row, blocked pairs and skips are excluded.';
