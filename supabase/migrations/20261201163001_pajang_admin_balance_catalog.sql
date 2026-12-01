-- Let administrators manage the same choice catalog that member endpoints read.
-- Once a question has opened or received a response, its meaning is immutable.
set local lock_timeout='5s';
alter table pajang_private.balance_catalog
  add column revision integer not null default 0 check (revision >= 0);
create index balance_votes_question_index on pajang_private.balance_votes(question_index);

create function pajang_private.balance_question_edit_block(p_index integer,p_now timestamptz)
returns text language sql stable strict set search_path='' as $$
  select case
    -- The rollout used indices 334/335; the first complete cycle starts on 12/02.
    -- Check first publication as well as votes, so a question on an open screen
    -- cannot change while a member is choosing an answer.
    when exists(
      select from (values (date '2026-11-30'),(date '2026-12-01'),
        (date '2026-12-01'+p_index)) as published(day)
      cross join pajang_private.answer_window(p_now) current_window
      where pajang_private.pajang_balance_index(published.day)=p_index
        and (published.day,case when pajang_private.pajang_window_kind(published.day,'am')='balance'
          then 'am'::text else 'pm'::text end)<=(current_window.day,current_window.slot)
    ) then '이미 공개된 선택 질문은 답변의 의미를 보존하기 위해 수정할 수 없어요.'
    when exists(select from pajang_private.balance_votes v where v.question_index=p_index)
      then '응답이나 건너뛰기 기록이 있는 선택 질문은 수정할 수 없어요.'
    when exists(select from pajang_private.question_window_history h
      where h.question->>'balanceIndex'=p_index::text
         or h.question->>'id'=(900000+p_index)::text)
      then '게시 이력이 있는 선택 질문은 수정할 수 없어요.'
    else null end;
$$;
revoke all on function pajang_private.balance_question_edit_block(integer,timestamptz)
  from public,anon,authenticated,service_role;

create function ojjuda_admin_internal.pajang_question_list_filtered(
  p_search text,p_offset integer,p_date date,p_kind text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; instant timestamptz := now();
  picked date := coalesce(p_date,(instant at time zone 'Asia/Seoul')::date);
  requested_kind text := coalesce(p_kind,'all');
begin
  if auth.uid() is null or public.is_admin() is not true then raise insufficient_privilege; end if;
  if p_offset is null or p_offset<0 or not isfinite(picked)
    or requested_kind not in ('all','question','balance') then raise invalid_parameter_value; end if;
  with catalog as materialized (
    select q.id,q.prompt,q.samples,q.kind,q.day,q.slot,q.revision,q.delivery_id,
      'question'::text as content_kind,null::integer as "balanceIndex",true as editable,
      null::text as edit_block_reason
    from pajang_private.managed_questions q
    union all
    select 900000+b.question_index,b.prompt,b.choices,b.kind,null::date,null::text,b.revision,
      900000+b.question_index,'balance',b.question_index,locked.reason is null,locked.reason
    from pajang_private.balance_catalog b
    cross join lateral (select pajang_private.balance_question_edit_block(b.question_index,instant) as reason) locked
  ), matched as materialized (
    select * from catalog q
    where (requested_kind='all' or q.content_kind=requested_kind)
      and strpos(lower(q.prompt),lower(coalesce(trim(p_search),'')))>0
  ), page as (
    select * from matched order by day desc nulls last,slot,id desc limit 30 offset p_offset
  ), calendar as (
    select s.slot,pajang_private.pajang_window_kind(picked,s.slot) as kind,
      coalesce(w.q#>>'{q,0}',case when (picked,s.slot)=(date '2026-11-17','pm'::text)
        then pajang_private.legacy_prompt(picked,s.slot) end) as prompt,to_jsonb(c) as item
    from (values ('am'),('pm')) s(slot)
    cross join lateral (select pajang_private.question_for_window(picked,s.slot) as q) w
    left join catalog c on c.id=coalesce(w.q->>'catalogId',w.q->>'id')::integer
  )
  select jsonb_build_object(
    'items',coalesce((select jsonb_agg(to_jsonb(p) order by day desc nulls last,slot,id desc) from page p),'[]'),
    'total',(select count(*) from matched),'date',picked,
    'calendar',(select jsonb_agg(to_jsonb(c) order by slot) from calendar c)) into result;
  return result;
end;
$$;

-- Older clients only understand general questions; retain their original list.
create or replace function ojjuda_admin_internal.pajang_question_list(p_search text,p_offset integer,p_date date)
returns jsonb language sql stable security definer set search_path='' as $$
  select ojjuda_admin_internal.pajang_question_list_filtered(p_search,p_offset,p_date,'question');
$$;
create function public.admin_pajang_question_list_filtered(p_search text,p_offset integer,p_date date,p_kind text)
returns jsonb language sql stable security invoker set search_path='' as $$
  select ojjuda_admin_internal.pajang_question_list_filtered(p_search,p_offset,p_date,p_kind);
$$;

create function ojjuda_admin_internal.pajang_balance_question_write(
  p_index integer,p_revision integer,p_prompt text,p_samples text[])
returns integer language plpgsql security definer set search_path='' as $$
declare old_row pajang_private.balance_catalog; updated_choices text[]; blocked text;
begin
  if auth.uid() is null or public.is_admin() is not true then raise insufficient_privilege; end if;
  if p_index is null or p_index not between 1 and 365 or p_revision is null or p_revision<0 then
    raise invalid_parameter_value;
  end if;
  select array_agg(btrim(s) order by n) into updated_choices from unnest(p_samples) with ordinality x(s,n);
  if coalesce(length(btrim(p_prompt)),0) not between 1 and 220
    or coalesce(cardinality(updated_choices),0) not between 3 and 4
    or exists(select from unnest(updated_choices) s where s is null or length(s) not between 1 and 220)
    or (select count(distinct s) from unnest(updated_choices) s)<>cardinality(updated_choices) then
    raise exception '질문과 서로 다른 선택지 3~4개를 각각 1~220자로 입력해 주세요.' using errcode='22023';
  end if;
  -- Finish any in-flight vote before checking history; no member data is changed.
  lock table pajang_private.balance_votes in share mode;
  select * into old_row from pajang_private.balance_catalog where question_index=p_index for update;
  if not found or old_row.revision is distinct from p_revision then
    raise exception '질문이 변경됐어요. 목록을 새로 열고 다시 시도해 주세요.' using errcode='PT409';
  end if;
  blocked := pajang_private.balance_question_edit_block(p_index,clock_timestamp());
  if blocked is not null then raise exception '%',blocked using errcode='PT409'; end if;
  update pajang_private.balance_catalog set prompt=btrim(p_prompt),choices=updated_choices,revision=revision+1
    where question_index=p_index;
  return 900000+p_index;
exception when unique_violation then
  raise exception '같은 내용의 선택 질문이 이미 있어요. 질문 내용을 바꿔 주세요.' using errcode='22023';
end;
$$;
create function public.admin_pajang_balance_question_write(
  p_index integer,p_revision integer,p_prompt text,p_samples text[])
returns integer language sql security invoker set search_path='' as $$
  select ojjuda_admin_internal.pajang_balance_question_write(p_index,p_revision,p_prompt,p_samples);
$$;

-- Some catalog rows have three choices. Validate the actual catalog size and
-- hold the insert lock before reading it, so an edit cannot race a first vote.
create or replace function public.pajang_balance_vote(p_day date default null,p_slot text default null,
  p_choice integer default null,p_skip boolean default false,p_reason text default '')
returns jsonb language plpgsql security definer set search_path='' as $function$
declare
  actor uuid:=pajang_private.balance_actor();
  today date:=(now() at time zone 'Asia/Seoul')::date;
  target date:=coalesce(p_day,today);
  target_slot text;
  picked integer;
  keeps text:=public.mask_banned(btrim(coalesce(p_reason,''),E' \t\n\r\f'||chr(11)));
begin
  if target>today or target<today-364 then
    raise exception '지난 밸런스는 최근 1년만 볼 수 있어요.' using errcode='22023';
  end if;
  target_slot:=pajang_private.balance_window(target,p_slot);
  if char_length(keeps)>200 then
    raise exception '속마음은 200자까지 남길 수 있어요.' using errcode='22023';
  end if;
  lock table pajang_private.balance_votes in row exclusive mode;
  if coalesce(p_skip,false) then
    picked:=null;
    keeps:='';
  else
    if p_choice is null or p_choice<0 or p_choice>=coalesce((select cardinality(c.choices)
      from pajang_private.balance_catalog c where c.question_index=pajang_private.pajang_balance_index(target)),0) then
      raise exception '선택지를 확인해 주세요.' using errcode='22023';
    end if;
    picked:=p_choice;
  end if;
  insert into pajang_private.balance_votes(day,slot,member,question_index,choice,skipped,reason,at)
  values(target,target_slot,actor,pajang_private.pajang_balance_index(target),picked,coalesce(p_skip,false),keeps,now())
  on conflict(day,slot,member) do update
    set question_index=excluded.question_index,choice=excluded.choice,
        skipped=excluded.skipped,reason=excluded.reason,at=excluded.at;
  return pajang_private.balance_state(actor,target,target_slot);
end; $function$;

-- General-question CRUD retains its existing revision and history rules. Reject
-- a reservation the two-window resolver would otherwise silently bypass.
create or replace function ojjuda_admin_internal.pajang_question_write(p_action text,p_id integer,p_revision integer,
  p_prompt text,p_samples text[],p_day date,p_slot text,p_key uuid)
returns integer language plpgsql security definer set search_path='' as $$
declare old_row pajang_private.managed_questions; current_window record; question_id integer;
  locked_current boolean; first_day date; choices text[];
begin
  if auth.uid() is null or public.is_admin() is not true then raise insufficient_privilege; end if;
  if p_action is null or p_action not in ('add','edit','delete') then raise invalid_parameter_value; end if;
  -- Serialize low-frequency editorial changes, including two editors reserving a slot.
  lock table pajang_private.question_edits in share row exclusive mode;
  if p_action='add' then
    if p_id is not null or p_key is null then raise invalid_parameter_value; end if;
    select id into question_id from pajang_private.question_edits where creation_key=p_key;
    if found then return question_id; end if;
    question_id := nextval('pajang_private.admin_question_id');
  else
    select * into old_row from pajang_private.managed_questions where id=p_id;
    if not found or old_row.revision is distinct from p_revision then
      raise exception '질문이 변경됐어요. 목록을 새로 열고 다시 시도해 주세요.' using errcode='PT409';
    end if;
    question_id := p_id;
  end if;
  -- Existing answer inserts finish before we decide whether the open slot is editable.
  lock table pajang_private.answers in share mode;
  select * into strict current_window from pajang_private.answer_window(clock_timestamp());
  select exists(select from pajang_private.answers a where (a.day,a.slot)=(current_window.day,current_window.slot))
    or exists(select from pajang_private.question_window_history h where (h.day,h.slot)=(current_window.day,current_window.slot))
    into locked_current;
  if p_action<>'delete' then
    select array_agg(btrim(s) order by n) into choices from unnest(p_samples) with ordinality x(s,n);
    if coalesce(length(btrim(p_prompt)),0) not between 1 and 220 or cardinality(choices) is distinct from 3
      or exists(select from unnest(choices) s where s is null or length(s) not between 1 and 220)
      or (select count(distinct s) from unnest(choices) s)<>3 then
      raise exception '질문과 서로 다른 객관식 보기 3개를 각각 1~220자로 입력해 주세요.' using errcode='22023';
    end if;
    if (p_day is null)<>(p_slot is null) or p_slot not in ('am','pm') or not isfinite(p_day) then
      raise exception '게시 날짜와 오전·오후를 확인해 주세요.' using errcode='22023';
    end if;
    if p_day is not null and pajang_private.pajang_window_kind(p_day,p_slot)='balance' then
      raise exception '선택 질문 시간에는 일반 질문을 예약할 수 없어요. 일반 질문 시간을 선택해 주세요.' using errcode='22023';
    end if;
    if p_day is not null and (p_day,p_slot) is distinct from (old_row.day,old_row.slot) then
      if (p_day,p_slot)<(current_window.day,current_window.slot) or
        (locked_current and (p_day,p_slot)=(current_window.day,current_window.slot)) then
        raise exception '지난 회차나 답변이 달린 회차에는 예약할 수 없어요.' using errcode='PT409';
      end if;
      if exists(select from pajang_private.question_edits where (day,slot)=(p_day,p_slot) and id<>question_id) then
        raise exception '이 회차에 예약된 질문이 있어요. 날짜 또는 시간을 바꿔 주세요.' using errcode='PT409';
      end if;
    end if;
  end if;

  -- Snapshot only newly elapsed windows before changing a prompt or its reservation.
  select greatest(date '2026-11-18',current_window.day-364,coalesce(max(day),date '2026-11-18'))
    into first_day from pajang_private.question_window_history;
  insert into pajang_private.question_window_history(day,slot,question)
  select first_day+i,s.slot,pajang_private.question_for_window(first_day+i,s.slot)
    from generate_series(0,current_window.day-first_day) i cross join (values ('am'),('pm')) s(slot)
    where ((first_day+i,s.slot)<(current_window.day,current_window.slot)
       or (locked_current and (first_day+i,s.slot)=(current_window.day,current_window.slot)))
      and not exists(select from pajang_private.question_window_history h where (h.day,h.slot)=(first_day+i,s.slot));
  insert into pajang_private.question_edits as e(id,prompt,samples,day,slot,deleted,revision,creation_key)
    values(question_id,case when p_action='delete' then old_row.prompt else btrim(p_prompt) end,
      case when p_action='delete' then old_row.samples else choices end,
      case when p_action<>'delete' then p_day end,case when p_action<>'delete' then p_slot end,
      p_action='delete',1,case when p_action='add' then p_key end)
    on conflict(id) do update set prompt=excluded.prompt,samples=excluded.samples,day=excluded.day,
      slot=excluded.slot,deleted=excluded.deleted,delivery_id=excluded.delivery_id,revision=e.revision+1;
  if not exists(select from pajang_private.managed_questions where kind in ('성향','연애') and day is null) then
    raise exception '자동 출제용 질문을 하나 이상 남겨 주세요.' using errcode='22023';
  end if;
  return question_id;
end;
$$;

revoke all on function public.admin_pajang_question_list_filtered(text,integer,date,text),
  public.admin_pajang_balance_question_write(integer,integer,text,text[]),
  ojjuda_admin_internal.pajang_question_list_filtered(text,integer,date,text),
  ojjuda_admin_internal.pajang_balance_question_write(integer,integer,text,text[])
  from public,anon,authenticated,service_role;
grant execute on function public.admin_pajang_question_list_filtered(text,integer,date,text),
  public.admin_pajang_balance_question_write(integer,integer,text,text[]),
  ojjuda_admin_internal.pajang_question_list_filtered(text,integer,date,text),
  ojjuda_admin_internal.pajang_balance_question_write(integer,integer,text,text[])
  to authenticated;
notify pgrst,'reload schema';
