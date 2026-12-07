-- 모두의 선택 becomes a deck of days: today's balance and the past rounds'
-- answers stay on the same screen and are read one day at a time.
-- Read only. No answer, vote, signal or question is created or changed here.
set local lock_timeout = '5s';

-- The Seoul day the 365 balance replaced the twice-daily question rounds. Days
-- before it are read from the published answer history instead of the tally.
create function pajang_private.balance_first_day()
returns date language sql immutable set search_path='' as $function$
  select date '2026-11-30';
$function$;
revoke all on function pajang_private.balance_first_day() from public,anon,authenticated,service_role;

-- The deck: the newest questions that actually hold something to read. Today is
-- listed only when it has a vote or my own choice, so the first page always
-- carries cards — a past question when today is still quiet.
create function public.pajang_pick_days(p_days integer default 6)
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare
  actor uuid := pajang_private.balance_actor();
  today date := (now() at time zone 'Asia/Seoul')::date;
  active record;
  floor_day date := greatest(today-364,date '2026-11-17');
  cursor_day date;
  others integer;
  older integer;
  mine_record record;
  tally jsonb;
  prompts jsonb;
  cards jsonb := '[]'::jsonb;
begin
  if p_days is null or p_days<1 or p_days>14 then
    raise exception '볼 날짜 수를 확인해 주세요.' using errcode='22023';
  end if;
  select * into active from pajang_private.answer_window(clock_timestamp());
  cursor_day := today;
  while cursor_day>=floor_day and jsonb_array_length(cards)<p_days loop
    if cursor_day>=pajang_private.balance_first_day() then
      select count(*)::integer into others from pajang_private.balance_votes v
        where v.day=cursor_day and not v.skipped and v.member<>actor
          and pajang_private.clear_pair(actor,v.member);
      select v.choice,v.skipped,v.reason into mine_record
        from pajang_private.balance_votes v where v.day=cursor_day and v.member=actor;
      if others>0 or mine_record.choice is not null or coalesce(mine_record.skipped,false) then
        select coalesce(jsonb_agg(jsonb_build_object('index',g.i,'count',coalesce(t.votes,0)) order by g.i),'[]'::jsonb)
          into tally
          from generate_series(0,3) g(i)
          left join (select choice,count(*)::integer as votes from pajang_private.balance_votes
            where day=cursor_day and not skipped group by choice) t on t.choice=g.i;
        cards := cards||jsonb_build_object(
          'day',cursor_day,'kind','balance',
          'questionIndex',pajang_private.balance_question_index(cursor_day),
          'answers',others,'choices',tally,'questions','[]'::jsonb,
          'mine',jsonb_build_object('choice',mine_record.choice,
            'skipped',coalesce(mine_record.skipped,false),'reason',coalesce(mine_record.reason,'')));
      end if;
    else
      select count(*)::integer into others from pajang_private.visible_answers a
        where a.day=cursor_day and a.question_prompt is not null and a.person<>actor
          and pajang_private.clear_pair(actor,a.person)
          and pajang_private.answer_is_visible(a.day,a.slot,a.archived,today,active.slot,
            a.publication_window_days,a.at);
      select count(*)::integer into older from pajang_private.visible_answers a
        where a.day=cursor_day and a.question_prompt is not null and a.person=actor
          and pajang_private.answer_is_visible(a.day,a.slot,a.archived,today,active.slot,
            a.publication_window_days,a.at);
      if others>0 or older>0 then
        select coalesce(jsonb_agg(jsonb_build_object('slot',w.slot,'question',w.prompt) order by w.slot desc),'[]'::jsonb)
          into prompts
          from (select distinct a.slot,a.question_prompt as prompt
            from pajang_private.visible_answers a
            where a.day=cursor_day and a.question_prompt is not null
              and pajang_private.answer_is_visible(a.day,a.slot,a.archived,today,active.slot,
                a.publication_window_days,a.at)) w;
        cards := cards||jsonb_build_object('day',cursor_day,'kind','question',
          'questionIndex',null,'answers',others,'older',older,
          'choices','[]'::jsonb,'questions',prompts,
          'mine',jsonb_build_object('answered',older>0));
      end if;
    end if;
    cursor_day := cursor_day-1;
  end loop;
  return jsonb_build_object('today',today,'firstDay',pajang_private.balance_first_day(),'items',cards);
end;
$function$;
revoke all on function public.pajang_pick_days(integer) from public,anon,authenticated,service_role;
grant execute on function public.pajang_pick_days(integer) to authenticated;

-- One page of a single day: the members who left an answer (my own row first),
-- with the balance choice or the answer body, 24 to a page.
create function public.pajang_pick_day(p_day date default null,p_gender text default 'all',
  p_side text default 'all',p_order text default 'latest',p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare
  actor uuid := pajang_private.balance_actor();
  today date := (now() at time zone 'Asia/Seoul')::date;
  active record;
  target date := coalesce(p_day,today);
  kind text;
  mychoice integer;
  myregion text;
  tally jsonb := '[]'::jsonb;
  prompts jsonb := '[]'::jsonb;
  amount integer;
  page jsonb;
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
  kind := case when target>=pajang_private.balance_first_day() then 'balance' else 'question' end;

  if kind='balance' then
    select choice into mychoice from pajang_private.balance_votes
      where day=target and member=actor and not skipped;
    if p_side<>'all' and mychoice is null then
      raise exception '먼저 그날의 선택을 남겨 주세요.' using errcode='42501';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('index',g.i,'count',coalesce(t.votes,0)) order by g.i),'[]'::jsonb)
      into tally
      from generate_series(0,3) g(i)
      left join (select choice,count(*)::integer as votes from pajang_private.balance_votes
        where day=target and not skipped group by choice) t on t.choice=g.i;
    with voters as (
      select v.member as id,v.choice,v.reason,
        floor(extract(epoch from v.at)*1000)::bigint as at,
        p.name,p.region,p.interest,
        pajang_private.visible_member_gender(p.id) as gender,
        pajang_private.public_portrait_id(p.avatar,p.gender_visibility_choice) as avatar_id,
        v.member=actor as own,
        case when p_order='local' and myregion<>'' and p.region=myregion then 1 else 0 end as local
      from pajang_private.balance_votes v join pajang_private.people p on p.id=v.member
      where v.day=target and not v.skipped
        and (v.member=actor or pajang_private.clear_pair(actor,v.member))
        and (v.member=actor or p_gender='all'
          or pajang_private.visible_member_gender(p.id)=p_gender)
        and (p_side='all' or (p_side='same' and v.choice=mychoice)
          or (p_side='other' and v.choice is distinct from mychoice))
    ), counted as (
      select count(*)::integer as total from voters
    ), listed as (
      select * from voters order by own desc,local desc,at desc,id limit 24 offset p_offset
    )
    select coalesce((select jsonb_agg(jsonb_build_object(
        'id',l.id,'name',l.name,'region',l.region,'interest',l.interest,'gender',l.gender,
        'avatarId',l.avatar_id,'choice',l.choice,'reason',l.reason,'at',l.at,'own',l.own,
        'sent',exists(select from pajang_private.signals s where s.src=actor and s.dst=l.id),
        'received',exists(select from pajang_private.signals s where s.src=l.id and s.dst=actor))
      order by l.own desc,l.local desc,l.at desc,l.id) from listed l),'[]'::jsonb),
      (select total from counted)
    into page,amount;
  else
    with answers as (
      select a.person as id,a.slot,a.body,a.question_prompt as question,a.at as at,
        p.name,p.region,p.interest,
        pajang_private.visible_member_gender(p.id) as gender,
        pajang_private.public_portrait_id(p.avatar,p.gender_visibility_choice) as avatar_id,
        a.person=actor as own,
        case when p_order='local' and myregion<>'' and p.region=myregion then 1 else 0 end as local
      from pajang_private.visible_answers a join pajang_private.people p on p.id=a.person
      where a.day=target and a.question_prompt is not null
        and (a.person=actor or pajang_private.clear_pair(actor,a.person))
        and pajang_private.answer_is_visible(a.day,a.slot,a.archived,today,active.slot,
          a.publication_window_days,a.at)
        and (a.person=actor or p_gender='all'
          or pajang_private.visible_member_gender(p.id)=p_gender)
    ), counted as (
      select count(*)::integer as total from answers
    ), listed as (
      select * from answers order by own desc,local desc,at desc,slot desc,id limit 24 offset p_offset
    )
    select coalesce((select jsonb_agg(jsonb_build_object(
        'id',l.id,'name',l.name,'region',l.region,'interest',l.interest,'gender',l.gender,
        'avatarId',l.avatar_id,'body',l.body,'slot',l.slot,'question',l.question,
        'at',l.at,'own',l.own,
        'sent',exists(select from pajang_private.signals s where s.src=actor and s.dst=l.id),
        'received',exists(select from pajang_private.signals s where s.src=l.id and s.dst=actor))
      order by l.own desc,l.local desc,l.at desc,l.slot desc,l.id) from listed l),'[]'::jsonb),
      (select total from counted)
    into page,amount;
    select coalesce(jsonb_agg(jsonb_build_object('slot',w.slot,'question',w.prompt) order by w.slot desc),'[]'::jsonb)
      into prompts
      from (select distinct a.slot,a.question_prompt as prompt from pajang_private.visible_answers a
        where a.day=target and a.question_prompt is not null
          and pajang_private.answer_is_visible(a.day,a.slot,a.archived,today,active.slot,
            a.publication_window_days,a.at)) w;
  end if;

  return jsonb_build_object(
    'day',target,'today',today,'kind',kind,
    'questionIndex',case when kind='balance' then pajang_private.balance_question_index(target) end,
    'choices',tally,'questions',prompts,'total',amount,
    'offset',p_offset,'next',case when amount>p_offset+24 then p_offset+24 end,
    'items',page);
end;
$function$;
revoke all on function public.pajang_pick_day(date,text,text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.pajang_pick_day(date,text,text,text,integer) to authenticated;

comment on function public.pajang_pick_days(integer) is
  'Adult member reads the newest daily questions that hold answers: today''s balance tally plus the past rounds that still have visible answers. Today appears only when it has a vote or my own answer.';
comment on function public.pajang_pick_day(date,text,text,text,integer) is
  'Adult member reads one day''s answers 24 to a page, my own row first: the balance choice and one-line reason for balance days, the answer body and half-day label for older question rounds. Blocked pairs are excluded and gender/order/side filters apply.';
