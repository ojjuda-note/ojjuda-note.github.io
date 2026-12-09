-- Explicitly authorized correction of the currently repeated question.
-- The permanent publication ledger is never edited or bypassed.
begin;
set local lock_timeout = '5s';

create table if not exists pajang_private.question_replacements (
  id uuid primary key default gen_random_uuid(),
  request_key text not null unique,
  day date not null check(isfinite(day)),
  slot text not null check(slot in ('am','pm')),
  kind text not null check(kind='question'),
  previous_question jsonb not null check(jsonb_typeof(previous_question)='object'),
  question jsonb not null check(jsonb_typeof(question)='object'),
  created_at timestamptz not null default clock_timestamp(),
  reason text not null,
  check(nullif(previous_question#>>'{q,0}','') is not null),
  check(nullif(question#>>'{q,0}','') is not null)
);
create index if not exists question_replacements_window
  on pajang_private.question_replacements(day,slot,kind,created_at desc,id desc);

create table if not exists pajang_private.superseded_answers (
  replacement_id uuid not null references pajang_private.question_replacements(id),
  person uuid not null references pajang_private.people(id) on delete cascade,
  day date not null,
  slot text not null check(slot in ('am','pm')),
  body text,
  at bigint,
  question_prompt text,
  archived boolean,
  publication_window_days smallint,
  original_question jsonb not null,
  preserved_at timestamptz not null default clock_timestamp(),
  primary key(replacement_id,person)
);
create index if not exists superseded_answers_owner_history
  on pajang_private.superseded_answers(person,day desc,slot desc);
alter table pajang_private.question_replacements enable row level security;
alter table pajang_private.superseded_answers enable row level security;
revoke all on pajang_private.question_replacements,pajang_private.superseded_answers
  from public,anon,authenticated,service_role;

create or replace function pajang_private.protect_question_replacement()
returns trigger language plpgsql set search_path='' as $$
begin
  raise exception '공개 질문의 교체 이력은 변경하거나 삭제할 수 없어요.' using errcode='PT409';
end;
$$;
drop trigger if exists question_replacements_append_only on pajang_private.question_replacements;
create trigger question_replacements_append_only before update or delete
  on pajang_private.question_replacements for each row
  execute function pajang_private.protect_question_replacement();

-- Preserve the deployed account, age, visibility, masking and optimistic-edit
-- rules verbatim. The wrappers add only replacement-specific checks.
do $preserve$
declare item record; ddl text;
begin
  for item in select * from (values
    ('pajang_member','text,jsonb','member_before_current_replacement'),
    ('pajang_my_answers','','my_answers_before_current_replacement'),
    ('pajang_answer_like','uuid,date,text,boolean,uuid','answer_like_before_current_replacement')
  ) v(old_name,args,new_name)
  loop
    if to_regprocedure(format('pajang_private.%I(%s)',item.new_name,item.args)) is null then
      select pg_get_functiondef(to_regprocedure(format('public.%I(%s)',item.old_name,item.args))) into ddl;
      if ddl is null then raise exception 'Missing original public.%',item.old_name; end if;
      execute replace(ddl,format('FUNCTION public.%I(',item.old_name),
        format('FUNCTION pajang_private.%I(',item.new_name));
    end if;
    execute format('revoke all on function pajang_private.%I(%s) from public,anon,authenticated,service_role',
      item.new_name,item.args);
  end loop;
end;
$preserve$;

create or replace function pajang_private.assigned_question(p_day date,p_slot text,p_kind text)
returns jsonb language sql stable strict set search_path='' as $$
  select coalesce(
    (select r.question from pajang_private.question_replacements r
      where (r.day,r.slot,r.kind)=(p_day,p_slot,p_kind)
      order by r.created_at desc,r.id desc limit 1),
    (select a.question from pajang_private.question_assignments a
      where (a.day,a.slot,a.kind)=(p_day,p_slot,p_kind)));
$$;

create or replace function public.pajang_member(
  p_action text default 'state',p_data jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_owner uuid; entry jsonb; actual_prompt text;
begin
  if p_action='edit-history-answer' then
    actor_owner:=ojjuda_restaurants_internal.require_member();
    -- Match the original member mutex order, before taking any answer locks.
    perform pg_advisory_xact_lock(hashtextextended(actor_owner::text,125));
    entry:=pajang_private.member_before_current_replacement('entry','{}'::jsonb);
    if (entry->'joined') is distinct from 'true'::jsonb then
      raise exception '먼저 파장에 참여해 주세요.' using errcode='42501';
    end if;
    -- Acquire the relation lock in its own statement. A request waiting for
    -- the correction then takes a fresh snapshot before checking its token.
    lock table pajang_private.answers in row share mode;
    if exists(select from pajang_private.question_replacements r
      where r.day::text=p_data->>'day' and r.slot=p_data->>'slot' and r.kind='question') then
      select a.question_prompt into actual_prompt
      from pajang_private.answers a join pajang_private.people p on p.id=a.person
      where p.owner_id=actor_owner and a.day::text=p_data->>'day' and a.slot=p_data->>'slot'
      for update of a;
      if actual_prompt is null or p_data->>'expectedQuestion' is distinct from actual_prompt then
        raise exception '질문이 교체되었어요. 목록을 다시 열고 새 답변을 선택해 주세요.' using errcode='PT409';
      end if;
    end if;
  end if;
  return pajang_private.member_before_current_replacement(p_action,p_data);
end;
$$;
revoke all on function public.pajang_member(text,jsonb) from public,anon;
grant execute on function public.pajang_member(text,jsonb) to authenticated,service_role;

create or replace function public.pajang_my_answers()
returns jsonb language plpgsql security definer set search_path='' as $$
declare active_items jsonb; entry jsonb; today date;
begin
  -- This source still enforces the original membership and visibility rules.
  active_items:=pajang_private.my_answers_before_current_replacement();
  entry:=public.pajang_member('entry');
  today:=(entry->>'day')::date;
  return (
    select coalesce(jsonb_agg(item order by item->>'day' desc,item->>'slot' desc,
      coalesce((item->>'superseded')::boolean,false),item->>'replacementId'),'[]'::jsonb)
    from (
      select value as item from jsonb_array_elements(active_items)
      union all
      select jsonb_build_object(
        'day',a.day,'slot',a.slot,'question',a.question_prompt,'body',a.body,
        'samples',a.original_question->'answers',
        'superseded',true,'replacementId',a.replacement_id,
        'likeCount',0,'liked',false)
      from pajang_private.superseded_answers a join pajang_private.people p on p.id=a.person
      where p.owner_id=auth.uid() and a.question_prompt is not null
        and pajang_private.answer_is_visible(a.day,a.slot,a.archived,today,entry->>'slot',
          a.publication_window_days,a.at)
    ) items
  );
end;
$$;
revoke all on function public.pajang_my_answers() from public,anon,service_role;
grant execute on function public.pajang_my_answers() to authenticated;

-- One callable signature, including compatibility for ordinary five-argument
-- requests. A replaced window always requires the exact current question.
drop function if exists public.pajang_answer_like(uuid,date,text,boolean,uuid);
create or replace function public.pajang_answer_like(
  p_peer uuid,p_day date,p_slot text,p_liked boolean,p_expected_person uuid,
  p_expected_question text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare entry jsonb:=public.pajang_member('entry'); actor uuid; actual_prompt text;
begin
  if (entry->'joined') is distinct from 'true'::jsonb then
    raise exception '먼저 파장에 참여해 주세요.' using errcode='42501';
  end if;
  select p.id into strict actor from pajang_private.people p where p.owner_id=auth.uid();
  if actor is distinct from p_expected_person then
    raise exception '회원 정보가 바뀌었어요. 목록을 다시 열어 주세요.' using errcode='42501';
  end if;
  if p_peer is null or p_day is null or p_slot is null or p_slot not in ('am','pm') or p_liked is null then
    raise exception '좋아요를 표시할 답변을 확인해 주세요.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_peer::text||':'||p_day::text||':'||p_slot,316));
  lock table pajang_private.answers in row share mode;
  select a.question_prompt into actual_prompt from pajang_private.answers a
    where (a.person,a.day,a.slot)=(p_peer,p_day,p_slot) for key share;
  if exists(select from pajang_private.question_replacements r
    where (r.day,r.slot,r.kind)=(p_day,p_slot,'question'))
    and (actual_prompt is null or p_expected_question is distinct from actual_prompt) then
    raise exception '질문이 교체되었어요. 목록을 다시 열고 새 답변을 선택해 주세요.' using errcode='PT409';
  end if;
  return pajang_private.answer_like_before_current_replacement(p_peer,p_day,p_slot,p_liked,p_expected_person);
end;
$$;
revoke all on function public.pajang_answer_like(uuid,date,text,boolean,uuid,text)
  from public,anon,service_role;
grant execute on function public.pajang_answer_like(uuid,date,text,boolean,uuid,text) to authenticated;

create or replace function pajang_private.replace_current_question_once()
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  request_id constant text:='2026-12-10-am-repeat-20428';
  wanted_day constant date:=date '2026-12-10';
  wanted_slot constant text:='am';
  current_window record; frontier record; prior pajang_private.question_replacements;
  old_question jsonb; new_question jsonb; original_answers jsonb; copied_answers jsonb; removed_answers jsonb;
  created_id uuid; copied_count integer; removed_count integer;
  candidate_source text; candidate_prompt text; instant timestamptz;
begin
  perform pg_advisory_xact_lock(72623061020428::bigint);
  select * into prior from pajang_private.question_replacements where request_key=request_id;
  if found then
    if (prior.day,prior.slot,prior.kind) is distinct from (wanted_day,wanted_slot,'question')
      or prior.previous_question->>'id' is distinct from '20428'
      or prior.question->>'id' is distinct from '40012' then
      raise exception 'The replacement request key already describes another correction';
    end if;
    return jsonb_build_object('replacementId',prior.id,'alreadyApplied',true,'question',prior.question);
  end if;

  -- Every member/like/history RPC reads people before its question and answer.
  -- Drain those existing transactions, including the old five-argument like
  -- implementation, before making the atomic correction visible. This also
  -- prevents an account deletion racing the exact-copy check.
  lock table pajang_private.people in access exclusive mode;
  -- Wait for remaining answer/like row locks before testing the narrow archive
  -- scope. No new answer, like or moderation FK can enter until commit.
  lock table pajang_private.answers in access exclusive mode;
  lock table pajang_private.answer_likes,ojjuda_admin_internal.pajang_answer_moderation,
    pajang_private.balance_votes in share row exclusive mode;
  instant:=clock_timestamp();
  select * into strict current_window from pajang_private.answer_window(instant);
  select * into strict frontier from pajang_private.question_exposed_frontier(instant);
  if (current_window.day,current_window.slot) is distinct from (wanted_day,wanted_slot)
    or pajang_private.pajang_window_kind(wanted_day,wanted_slot) is distinct from 'question' then
    raise exception '질문 시간이 바뀌었어요. 현재 질문을 다시 확인해 주세요.' using errcode='PT409';
  end if;
  perform pajang_private.assert_question_frontier(frontier.day,frontier.slot);

  old_question:=pajang_private.assigned_question(wanted_day,wanted_slot,'question');
  if old_question->>'id' is distinct from '20428'
    or pajang_private.question_source_key(old_question,'question') is distinct from 'question:20428' then
    raise exception '교체할 질문이 달라졌어요. 현재 질문을 다시 확인해 주세요.' using errcode='PT409';
  end if;
  if (select count(*) from pajang_private.answers a where (a.day,a.slot)=(wanted_day,wanted_slot))<>1
    or exists(select from pajang_private.answers a where (a.day,a.slot)=(wanted_day,wanted_slot)
      and a.question_prompt is distinct from old_question#>>'{q,0}')
    or exists(select from pajang_private.answer_likes l where (l.day,l.slot)=(wanted_day,wanted_slot))
    or exists(select from ojjuda_admin_internal.pajang_answer_moderation m where (m.day,m.slot)=(wanted_day,wanted_slot))
    or exists(select from pajang_private.balance_votes v where (v.day,v.slot)=(wanted_day,wanted_slot)) then
    raise exception '답변이나 반응이 달라졌어요. 원본 보존 범위를 다시 확인해 주세요.' using errcode='PT409';
  end if;

  new_question:=pajang_private.unused_question_for_window(wanted_day,wanted_slot);
  candidate_source:=pajang_private.question_source_key(new_question,'question');
  candidate_prompt:=pajang_private.question_prompt_key(new_question#>>'{q,0}');
  if new_question->>'id' is distinct from '40012' or candidate_source is distinct from 'question:40012'
    or candidate_prompt is null
    or exists(select from pajang_private.question_used_keys u
      where (u.key_kind='source' and u.key_value=candidate_source)
        or (u.key_kind='prompt' and u.key_value=candidate_prompt))
    or exists(select from pajang_private.question_assignments a
      where a.source_key=candidate_source or a.prompt_key=candidate_prompt) then
    raise exception '새 질문의 미사용 상태가 달라졌어요. 후보를 다시 확인해 주세요.' using errcode='PT409';
  end if;
  select jsonb_agg(to_jsonb(a) order by a.person) into original_answers
    from pajang_private.answers a where (a.day,a.slot)=(wanted_day,wanted_slot);

  insert into pajang_private.question_replacements(request_key,day,slot,kind,previous_question,question,reason)
    values(request_id,wanted_day,wanted_slot,'question',old_question,new_question,
      '사용자 명시 요청에 따른 현재 회차 중복 질문 교체; 원문과 답변은 별도 보존') returning id into created_id;
  insert into pajang_private.superseded_answers(
    replacement_id,person,day,slot,body,at,question_prompt,archived,publication_window_days,original_question)
    select created_id,a.person,a.day,a.slot,a.body,a.at,a.question_prompt,a.archived,a.publication_window_days,old_question
    from pajang_private.answers a where (a.day,a.slot)=(wanted_day,wanted_slot);
  get diagnostics copied_count=row_count;
  select jsonb_agg(to_jsonb(a)-array['replacement_id','original_question','preserved_at'] order by a.person)
    into copied_answers from pajang_private.superseded_answers a where a.replacement_id=created_id;
  if copied_count<>1 or copied_answers is distinct from original_answers then
    raise exception 'The original answer was not copied exactly; correction cancelled';
  end if;
  with removed as (
    delete from pajang_private.answers a where (a.day,a.slot)=(wanted_day,wanted_slot) returning a.*
  ) select count(*),jsonb_agg(to_jsonb(r) order by r.person) into removed_count,removed_answers from removed r;
  if removed_count<>copied_count or removed_answers is distinct from copied_answers then
    raise exception 'The active answer move was not exact; correction cancelled';
  end if;
  perform pajang_private.remember_question(wanted_day,wanted_slot,'question',new_question);
  perform pajang_private.assert_question_frontier(frontier.day,frontier.slot);
  return jsonb_build_object('replacementId',created_id,'alreadyApplied',false,
    'preservedAnswers',copied_count,'question',new_question);
end;
$$;
revoke all on function pajang_private.protect_question_replacement(),
  pajang_private.assigned_question(date,text,text),pajang_private.replace_current_question_once()
  from public,anon,authenticated,service_role;

comment on table pajang_private.question_replacements is
  'Append-only explicitly authorized corrections; original immutable assignments and used keys remain permanent.';
comment on table pajang_private.superseded_answers is
  'Exact original answers preserved after an authorized current-question correction. Owner-only history; account deletion cascades.';

select pajang_private.replace_current_question_once();
notify pgrst,'reload schema';
commit;
