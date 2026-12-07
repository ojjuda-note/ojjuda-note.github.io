-- 파장: 한 창에 저장된 답변을 빠짐없이 읽는다.
--
-- 11/30 은 두 창 일정(오전 성향 질문 · 오후 연애 질문)과 새 선택 질문이 겹친 날이다.
-- 오전에는 성향 질문 답변 2건과 선택 기록 2건(선택 1 · 건너뛰기 1)이, 오후에는
-- 연애 질문 답변 4건이 저장되어 있는데, pajang_window_kind 는 일정만 보므로 그날
-- 두 창을 모두 balance 로 분류했고, question 창만 읽는 pajang_pick_day 와
-- pajang_pick_days 가 오후 답변 4건을 조회에서 빼 버렸다.
--
-- 일정(pajang_window_kind)은 "그 창에 물은 질문"이고, 읽을 때는 "그 창에 실제로
-- 저장된 것"을 따른다. 한 창에 두 종류가 다 있으면 둘 다 읽는다(카드 종류 mixed).
-- 저장된 것이 없는 창은 지금처럼 일정대로 읽으므로, 오늘의 빈 창에 질문을 보여
-- 주는 동작은 그대로다.
--
-- 바뀌는 것
--   1) pajang_private.pajang_window_kinds(날짜,창): 그 창에서 읽을 종류들.
--   2) pajang_pick_days / pajang_pick_day 가 그 종류를 모두 읽는다(11/30 오전
--      답변 2건 · 오후 답변 4건). 건너뛰기는 지금처럼 피드에서 빠진다.
-- 기존 데이터·일정·건너뛰기 규칙은 하나도 바꾸지 않는다.
set local lock_timeout = '5s';

-- ── 1. 한 창에서 읽을 종류 ──────────────────────────────────────────────
-- 선택 기록이 있으면 balance, 질문 문장이 저장된 답변이 있으면 question 이다.
-- 둘 다 있으면 오전·오후 어느 창이든 둘 다 돌려준다. 아무것도 없으면 일정대로.
create or replace function pajang_private.pajang_window_kinds(p_day date,p_slot text)
returns text[] language sql stable set search_path='' as $function$
  select case
    when stored.scheduled is null then null
    when stored.has_balance and stored.has_question then array['balance','question']::text[]
    when stored.has_balance then array['balance']::text[]
    when stored.has_question then array['question']::text[]
    else array[stored.scheduled]::text[] end
  from (
    select pajang_private.pajang_window_kind(p_day,p_slot) as scheduled,
      exists(select from pajang_private.balance_votes v
        where v.day=p_day and v.slot=p_slot) as has_balance,
      exists(select from pajang_private.answers a
        where a.day=p_day and a.slot=p_slot and a.question_prompt is not null) as has_question
  ) stored;
$function$;
revoke all on function pajang_private.pajang_window_kinds(date,text) from public,anon,authenticated,service_role;

comment on function pajang_private.pajang_window_kinds(date,text) is
  'Which kinds a Seoul window is read as: the stored kinds of that window (balance choice and/or open-question answers), or the schedule when it holds nothing. A day whose balance and open-question windows overlap, such as 2026-11-30, returns both.';

-- ── 2. 장 넘김: 한 날의 창마다 저장된 답변을 모두 센다 ──────────────────
create or replace function public.pajang_pick_days(p_days integer default 6)
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare
  actor uuid := pajang_private.balance_actor();
  today date := (now() at time zone 'Asia/Seoul')::date;
  active record;
  floor_day date := greatest(today-364,date '2026-11-17');
  cursor_day date;
  cursor_slot text;
  wkind text;
  widx integer;
  wprompt text;
  wcount integer;
  wmine jsonb;
  windows jsonb;
  questions jsonb;
  others integer;
  older integer;
  mine_choice integer;
  mine_skip boolean;
  mine_reason text;
  mine_body text;
  card_choices jsonb;
  card_kind text;
  card_index integer;
  card_others integer;
  cards jsonb := '[]'::jsonb;
begin
  if p_days is null or p_days<1 or p_days>365 then
    raise exception '볼 날짜 수를 확인해 주세요.' using errcode='22023';
  end if;
  select * into active from pajang_private.answer_window(clock_timestamp());
  cursor_day := today;
  while cursor_day>=floor_day and jsonb_array_length(cards)<p_days loop
    windows := '[]'::jsonb; questions := '[]'::jsonb;
    card_choices := '[]'::jsonb; card_kind := null; card_index := null; card_others := 0;
    mine_choice := null; mine_skip := false; mine_reason := ''; mine_body := null;
    foreach cursor_slot in array array ['am','pm'] loop
      if (cursor_day,cursor_slot) > (active.day,active.slot) then continue; end if;
      foreach wkind in array coalesce(pajang_private.pajang_window_kinds(cursor_day,cursor_slot),
        array[]::text[]) loop
        continue when wkind is null;
        if wkind = 'balance' then
          widx := pajang_private.pajang_balance_index(cursor_day);
          select c.prompt into wprompt from pajang_private.balance_catalog c where c.question_index=widx;
          select count(*)::integer into others from pajang_private.balance_votes v
            where v.day=cursor_day and v.slot=cursor_slot and not v.skipped and v.member<>actor
              and pajang_private.clear_pair(actor,v.member);
          select v.choice,v.skipped,v.reason into mine_choice,mine_skip,mine_reason
            from pajang_private.balance_votes v
            where v.day=cursor_day and v.slot=cursor_slot and v.member=actor;
          if others>0 or mine_choice is not null or coalesce(mine_skip,false) then
            select coalesce(jsonb_agg(jsonb_build_object('index',g.i,'count',coalesce(t.votes,0)) order by g.i),'[]'::jsonb)
              into card_choices
              from generate_series(0,3) g(i)
              left join (select choice,count(*)::integer as votes from pajang_private.balance_votes
                where day=cursor_day and slot=cursor_slot and not skipped group by choice) t on t.choice=g.i;
            card_others := card_others + others;
            card_index := coalesce(card_index,widx);
            card_kind := case when card_kind is null then 'balance' when card_kind='question' then 'mixed' else card_kind end;
            wmine := jsonb_build_object('choice',mine_choice,'skipped',coalesce(mine_skip,false),
              'reason',coalesce(mine_reason,''));
            windows := windows || jsonb_build_object('slot',cursor_slot,'kind','balance',
              'questionIndex',widx,'question',coalesce(wprompt,''),'count',others,'mine',wmine);
            questions := questions || jsonb_build_object('slot',cursor_slot,'question',coalesce(wprompt,''));
          end if;
        else
          select count(*)::integer into others from pajang_private.visible_answers a
            where a.day=cursor_day and a.slot=cursor_slot and a.question_prompt is not null and a.person<>actor
              and pajang_private.clear_pair(actor,a.person)
              and pajang_private.answer_is_visible(a.day,a.slot,a.archived,today,active.slot,
                a.publication_window_days,a.at);
          select count(*)::integer into older from pajang_private.visible_answers a
            where a.day=cursor_day and a.slot=cursor_slot and a.question_prompt is not null and a.person=actor
              and pajang_private.answer_is_visible(a.day,a.slot,a.archived,today,active.slot,
                a.publication_window_days,a.at);
          select a.body into mine_body from pajang_private.visible_answers a
            where a.day=cursor_day and a.slot=cursor_slot and a.person=actor limit 1;
          if others>0 or older>0 then
            wprompt := pajang_private.published_question_prompt(cursor_day,cursor_slot);
            card_others := card_others + others;
            card_kind := case when card_kind is null then 'question' when card_kind='balance' then 'mixed' else card_kind end;
            wmine := jsonb_build_object('answered',older>0,'body',mine_body);
            windows := windows || jsonb_build_object('slot',cursor_slot,'kind','question',
              'questionIndex',null,'question',coalesce(wprompt,''),'count',others,'mine',wmine);
            questions := questions || jsonb_build_object('slot',cursor_slot,'question',coalesce(wprompt,''));
          end if;
        end if;
      end loop;
    end loop;
    if card_kind is not null then
      cards := cards || jsonb_build_object('day',cursor_day,'kind',card_kind,
        'questionIndex',card_index,'answers',card_others,
        'older',case when mine_body is null then 0 else 1 end,
        'choices',card_choices,'windows',windows,'questions',questions,
        'mine',jsonb_build_object('choice',mine_choice,'skipped',coalesce(mine_skip,false),
          'reason',coalesce(mine_reason,''),'answered',mine_body is not null,'body',mine_body));
    end if;
    cursor_day := cursor_day-1;
  end loop;
  return jsonb_build_object('today',today,'firstDay',floor_day,'items',cards);
end;
$function$;
revoke all on function public.pajang_pick_days(integer) from public,anon,authenticated,service_role;
grant execute on function public.pajang_pick_days(integer) to authenticated;

comment on function public.pajang_pick_days(integer) is
  'The day deck: for each Seoul day that holds something to read, its windows (the balance choice and/or the open-question answers the day actually stores) with the question, how many answered, my own answer and the choice tally.';

-- ── 3. 하루(또는 한 창)의 답변 카드 ─────────────────────────────────────
-- p_slot 을 주면 그 창만 읽는다. 한 창에 두 종류가 있으면(11/30 오전) 둘 다
-- 같은 slot 으로 돌려주고, 항목마다 kind 로 구분한다(클라이언트는 slot+kind 로 키).
create or replace function public.pajang_pick_day(p_day date default null,p_slot text default null,
  p_gender text default 'all',p_side text default 'all',p_order text default 'latest',
  p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare
  actor uuid := pajang_private.balance_actor();
  today date := (now() at time zone 'Asia/Seoul')::date;
  active record;
  target date := coalesce(p_day,today);
  balance_slot text;
  mychoice integer;
  myregion text;
  tally jsonb := '[]'::jsonb;
  prompts jsonb := '[]'::jsonb;
  windows jsonb := '[]'::jsonb;
  amount integer;
  page jsonb;
  card_kind text;
  card_index integer;
begin
  if p_gender is null or p_gender not in ('all','male','female')
    or p_side is null or p_side not in ('all','same','other')
    or p_order is null or p_order not in ('latest','local')
    or p_offset is null or p_offset<0 or p_offset>10000 then
    raise exception '필터와 정렬 기준을 확인해 주세요.' using errcode='22023';
  end if;
  if target>today or target<greatest(today-364,date '2026-11-17') then
    raise exception '지난 질문은 최근 1년만 볼 수 있어요.' using errcode='22023';
  end if;
  select * into active from pajang_private.answer_window(clock_timestamp());
  select region into myregion from pajang_private.people where id=actor;

  -- 이 날 열려 있는(또는 요청한) 창들. 창마다 저장된 종류를 모두 읽는다.
  select coalesce(jsonb_agg(jsonb_build_object('slot',w.slot,'kind',w.kind,
      'questionIndex',case when w.kind='balance' then pajang_private.pajang_balance_index(target) end,
      'question',case when w.kind='balance'
        then (select c.prompt from pajang_private.balance_catalog c
              where c.question_index=pajang_private.pajang_balance_index(target))
        else pajang_private.published_question_prompt(target,w.slot) end)
    order by w.slot,w.kind),'[]'::jsonb)
    into windows
    from (select s.slot,k.kind
          from (values ('am'),('pm')) s(slot)
          cross join lateral unnest(coalesce(pajang_private.pajang_window_kinds(target,s.slot),
            array[]::text[])) as k(kind)
          where (target,s.slot) <= (today,active.slot)
            and k.kind is not null
            and (p_slot is null or s.slot=p_slot)) w;
  if jsonb_array_length(windows)=0 then
    raise exception '이 날은 아직 열리지 않은 질문이에요.' using errcode='22023';
  end if;
  select case when count(distinct w.kind)>1 then 'mixed' else min(w.kind) end,
    min(case when w.kind='balance' then w."questionIndex" end)
    into card_kind,card_index
    from jsonb_to_recordset(windows) as w(slot text,kind text,"questionIndex" integer,"question" text);

  select w.slot into balance_slot
    from jsonb_to_recordset(windows) as w(slot text,kind text,"questionIndex" integer,"question" text)
    where w.kind='balance' limit 1;
  if balance_slot is not null then
    select choice into mychoice from pajang_private.balance_votes
      where day=target and slot=balance_slot and member=actor and not skipped;
    if p_side<>'all' and mychoice is null then
      raise exception '먼저 그날의 선택을 남겨 주세요.' using errcode='42501';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('index',g.i,'count',coalesce(t.votes,0)) order by g.i),'[]'::jsonb)
      into tally
      from generate_series(0,3) g(i)
      left join (select choice,count(*)::integer as votes from pajang_private.balance_votes
        where day=target and slot=balance_slot and not skipped group by choice) t on t.choice=g.i;
  end if;

  with opened as (
    select w.slot,w.kind,w."questionIndex",w."question"
    from jsonb_to_recordset(windows) as w(slot text,kind text,"questionIndex" integer,"question" text)
  ), rows as (
    select v.member as id,v.slot,'balance'::text as kind,v.choice,v.reason,
      null::text as body,null::text as question,
      floor(extract(epoch from v.at)*1000)::bigint as at,
      p.name,p.region,p.interest,
      pajang_private.visible_member_gender(p.id) as gender,
      pajang_private.public_portrait_id(p.avatar,p.gender_visibility_choice) as avatar_id,
      v.member=actor as own,
      case when p_order='local' and myregion<>'' and p.region=myregion then 1 else 0 end as local
    from opened o join pajang_private.balance_votes v on v.day=target and v.slot=o.slot
    join pajang_private.people p on p.id=v.member
    where o.kind='balance' and not v.skipped
      and (v.member=actor or pajang_private.clear_pair(actor,v.member))
      and (v.member=actor or p_gender='all' or pajang_private.visible_member_gender(p.id)=p_gender)
      and (p_side='all' or o.slot<>balance_slot or (p_side='same' and v.choice=mychoice)
        or (p_side='other' and v.choice is distinct from mychoice))
    union all
    select a.person,a.slot,'question',null::integer,null::text,
      a.body,a.question_prompt,
      a.at,p.name,p.region,p.interest,
      pajang_private.visible_member_gender(p.id),
      pajang_private.public_portrait_id(p.avatar,p.gender_visibility_choice),
      a.person=actor,
      case when p_order='local' and myregion<>'' and p.region=myregion then 1 else 0 end
    from opened o join pajang_private.visible_answers a on a.day=target and a.slot=o.slot
    join pajang_private.people p on p.id=a.person
    where o.kind='question' and a.question_prompt is not null
      and (a.person=actor or pajang_private.clear_pair(actor,a.person))
      and pajang_private.answer_is_visible(a.day,a.slot,a.archived,today,active.slot,
        a.publication_window_days,a.at)
      and (a.person=actor or p_gender='all' or pajang_private.visible_member_gender(p.id)=p_gender)
  ), counted as (
    select count(*)::integer as total from rows
  ), listed as (
    select * from rows order by own desc,local desc,at desc,slot desc,id limit 24 offset p_offset
  )
  select coalesce((select jsonb_agg(jsonb_build_object(
      'id',l.id,'name',l.name,'region',l.region,'interest',l.interest,'gender',l.gender,
      'avatarId',l.avatar_id,'kind',l.kind,'choice',l.choice,'reason',l.reason,
      'body',l.body,'slot',l.slot,'question',l.question,'at',l.at,'own',l.own,
      'sent',exists(select from pajang_private.signals s where s.src=actor and s.dst=l.id),
      'received',exists(select from pajang_private.signals s where s.src=l.id and s.dst=actor))
    order by l.own desc,l.local desc,l.at desc,l.slot desc,l.id) from listed l),'[]'::jsonb),
    (select total from counted)
  into page,amount;

  return jsonb_build_object(
    'day',target,'today',today,'kind',card_kind,
    'questionIndex',card_index,'choices',tally,'questions',windows,'windows',windows,
    'total',amount,'offset',p_offset,
    'next',case when amount>p_offset+24 then p_offset+24 end,
    'items',page);
end;
$function$;
revoke all on function public.pajang_pick_day(date,text,text,text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.pajang_pick_day(date,text,text,text,text,integer) to authenticated;

comment on function public.pajang_pick_day(date,text,text,text,text,integer) is
  'One page of one day''s answers across the windows that are open (or just p_slot): every kind the window stores — balance choices with the one-line reason, open-question answers, or both when a day holds both — my own row first, 24 a page.';
