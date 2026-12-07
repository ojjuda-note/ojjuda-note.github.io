-- Choice questions are removed from future publication, never from history.
-- Tomorrow in Seoul is the earliest effective date: today's afternoon choice
-- is already accessible through the day/vote APIs before its scheduled opening.
set local lock_timeout='5s';
alter table pajang_private.balance_catalog add column deleted_from date
  check (deleted_from is null or isfinite(deleted_from));

create function pajang_private.protect_balance_question_deletion()
returns trigger language plpgsql set search_path='' as $$
begin
  if old.deleted_from is not null and new.deleted_from is distinct from old.deleted_from then
    raise exception '삭제 효력일은 변경할 수 없어요. 지난 질문 기록을 보존해야 해요.' using errcode='22023';
  end if;
  return new;
end;
$$;
revoke all on function pajang_private.protect_balance_question_deletion()
  from public,anon,authenticated,service_role;
create trigger balance_question_deletion_is_final
  before update of deleted_from on pajang_private.balance_catalog
  for each row execute function pajang_private.protect_balance_question_deletion();

-- Resolve against eligibility on the requested date, not today's active list.
-- A one-way effective date preserves all earlier mappings, including replacement
-- questions that are themselves removed later. The original 1..365 IDs remain.
create or replace function pajang_private.pajang_balance_index(p_day date)
returns integer language sql stable set search_path='' as $function$
  with original as (
    select case
      when p_day is null then null
      when p_day<=date '2026-12-01' then pajang_private.balance_question_index(p_day)
      else ((((p_day-date '2026-12-01')-1)%365)+365)%365+1 end as question_index
  )
  select c.question_index from original o cross join pajang_private.balance_catalog c
  where p_day is not null and (c.deleted_from is null or c.deleted_from>p_day)
  order by (c.question_index<o.question_index),c.question_index limit 1;
$function$;

create or replace function pajang_private.balance_question_edit_block(p_index integer,p_now timestamptz)
returns text language sql stable strict set search_path='' as $$
  select case
    when exists(select from pajang_private.balance_catalog c where c.question_index=p_index and c.deleted_from is not null)
      then '삭제된 선택 질문은 지난 기록을 보존하기 위해 수정할 수 없어요.'
    -- A replacement may appear before its original first day. Once that happens,
    -- the one-way deletions keep it mapped until its original turn (or deletion).
    -- Lock the whole current day: its afternoon API is accessible in the morning.
    when (p_now at time zone 'Asia/Seoul')::date>=date '2026-11-30'
      and pajang_private.pajang_balance_index((p_now at time zone 'Asia/Seoul')::date)=p_index
      then '오늘 공개된 선택 질문은 답변의 의미를 보존하기 위해 수정할 수 없어요.'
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

create or replace function ojjuda_admin_internal.pajang_question_list_filtered(
  p_search text,p_offset integer,p_date date,p_kind text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; instant timestamptz:=now();
  picked date:=coalesce(p_date,(instant at time zone 'Asia/Seoul')::date);
  requested_kind text:=coalesce(p_kind,'all');
begin
  if auth.uid() is null or public.is_admin() is not true then raise insufficient_privilege; end if;
  if p_offset is null or p_offset<0 or not isfinite(picked)
    or requested_kind not in ('all','question','balance') then raise invalid_parameter_value; end if;
  with active_count as materialized (
    select count(*) as total from pajang_private.balance_catalog
    where deleted_from is null or deleted_from>(instant at time zone 'Asia/Seoul')::date+1
  ), catalog as materialized (
    select q.id,q.prompt,q.samples,q.kind,q.day,q.slot,q.revision,q.delivery_id,
      'question'::text as content_kind,null::integer as "balanceIndex",true as editable,
      null::text as edit_block_reason,false as deleted,true as deletable,null::text as delete_block_reason
    from pajang_private.managed_questions q
    union all
    select 900000+b.question_index,b.prompt,b.choices,b.kind,null::date,null::text,b.revision,
      900000+b.question_index,'balance',b.question_index,locked.reason is null,locked.reason,
      b.deleted_from is not null,b.deleted_from is null and a.total>1,
      case when b.deleted_from is not null then '이미 삭제한 질문이에요. 지난 질문 기록은 보존돼요.'
        when a.total<=1 then '출제할 선택 질문을 하나 이상 남겨 주세요.' end
    from pajang_private.balance_catalog b cross join active_count a
    cross join lateral (select pajang_private.balance_question_edit_block(b.question_index,instant) as reason) locked
  ), matched as materialized (
    select * from catalog q
    where not q.deleted and (requested_kind='all' or q.content_kind=requested_kind)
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

create function ojjuda_admin_internal.pajang_balance_question_delete(p_index integer,p_revision integer)
returns integer language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); old_row pajang_private.balance_catalog; effective_day date;
begin
  if actor is null or public.is_admin() is not true then raise insufficient_privilege; end if;
  if p_index is null or p_index not between 1 and 365 or p_revision is null or p_revision<0 then
    raise invalid_parameter_value;
  end if;
  -- Existing edits take SHARE and votes take ROW EXCLUSIVE on this table. This
  -- stronger first lock serializes deletion with both, and other deletions, before
  -- acquiring a catalog row lock or checking the final eligible question.
  lock table pajang_private.balance_votes in share row exclusive mode;
  select * into old_row from pajang_private.balance_catalog where question_index=p_index for update;
  if not found or old_row.revision is distinct from p_revision then
    raise exception '질문이 변경됐어요. 목록을 새로 열고 다시 시도해 주세요.' using errcode='PT409';
  end if;
  if old_row.deleted_from is not null then
    raise exception '이미 삭제한 질문이에요. 목록을 새로 열어 주세요.' using errcode='PT409';
  end if;
  -- The transaction may have waited across Seoul midnight. Use the wall clock
  -- only after the serialization lock, never the transaction's original now().
  effective_day:=(clock_timestamp() at time zone 'Asia/Seoul')::date+1;
  if not exists(select from pajang_private.balance_catalog c where c.question_index<>p_index
    and (c.deleted_from is null or c.deleted_from>effective_day)) then
    raise exception '출제할 선택 질문을 하나 이상 남겨 주세요.' using errcode='22023';
  end if;
  update pajang_private.balance_catalog set deleted_from=effective_day,revision=revision+1
    where question_index=p_index;
  insert into public.admin_log(admin_id,action,target,detail)
    values(actor,'pajang_balance_question_delete','pajang:balance-question:'||p_index::text,
      jsonb_build_object('service','pajang','kind','balance_question','index',p_index,'deleted_from',effective_day));
  return 900000+p_index;
end;
$$;
create function public.admin_pajang_balance_question_delete(p_index integer,p_revision integer)
returns integer language sql security invoker set search_path='' as $$
  select ojjuda_admin_internal.pajang_balance_question_delete(p_index,p_revision);
$$;
revoke all on function public.admin_pajang_balance_question_delete(integer,integer),
  ojjuda_admin_internal.pajang_balance_question_delete(integer,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.admin_pajang_balance_question_delete(integer,integer),
  ojjuda_admin_internal.pajang_balance_question_delete(integer,integer) to authenticated;
comment on function public.admin_pajang_balance_question_delete(integer,integer) is
  'Administrators only. Removes a choice question from the active catalog and excludes it from tomorrow in Seoul. Retains the original row, all answers and all earlier date mappings; at least one question must remain eligible.';
notify pgrst,'reload schema';
