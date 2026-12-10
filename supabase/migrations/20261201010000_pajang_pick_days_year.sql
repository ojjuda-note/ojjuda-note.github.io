-- The deck of past days may reach back over the year the answers stay
-- published. The first page still asks for a handful; a member who wants to
-- read further raises the count, up to 365 days.
--
-- Only the bound changes: the day floor, the questions, the tallies and the
-- visibility rules stay exactly as the 2026-11-30 release defined them.
set local lock_timeout = '5s';

create or replace function public.pajang_pick_days(p_days integer default 6)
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
  if p_days is null or p_days<1 or p_days>365 then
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

comment on function public.pajang_pick_days(integer) is
  'Adult member reads the newest daily questions that hold answers, up to 365 days back: today''s balance tally plus the past rounds that still have visible answers. Today appears only when it has a vote or my own answer.';
