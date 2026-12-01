-- List/count raw catalog rows first. Evaluate editing guards only for the page
-- and its two calendar items, instead of every choice question on every request.
set local lock_timeout='5s';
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
      'question'::text as content_kind,null::integer as "balanceIndex",
      false as deleted,true as deletable,null::text as delete_block_reason
    from pajang_private.managed_questions q
    union all
    select 900000+b.question_index,b.prompt,b.choices,b.kind,null::date,null::text,b.revision,
      900000+b.question_index,'balance',b.question_index,
      b.deleted_from is not null,b.deleted_from is null and a.total>1,
      case when b.deleted_from is not null then '이미 삭제한 질문이에요. 지난 질문 기록은 보존돼요.'
        when a.total<=1 then '출제할 선택 질문을 하나 이상 남겨 주세요.' end
    from pajang_private.balance_catalog b cross join active_count a
  ), matched as materialized (
    select * from catalog q
    where not q.deleted and (requested_kind='all' or q.content_kind=requested_kind)
      and strpos(lower(q.prompt),lower(coalesce(trim(p_search),'')))>0
  ), page as materialized (
    select * from matched order by day desc nulls last,slot,id desc limit 30 offset p_offset
  ), windows as materialized (
    -- Pin each resolver result once; a catalog JOIN must not rerun it per row.
    select s.slot,pajang_private.pajang_window_kind(picked,s.slot) as kind,
      pajang_private.question_for_window(picked,s.slot) as question
    from (values ('am'),('pm')) s(slot)
  ), needed as materialized (
    select id from page
    union
    select coalesce(w.question->>'catalogId',w.question->>'id')::integer from windows w
  ), edit_guards as materialized (
    select c.id,case when c.content_kind='balance' then
      pajang_private.balance_question_edit_block(c."balanceIndex",instant) end as reason
    from catalog c join needed n on n.id=c.id
  ), decorated as materialized (
    select c.id,to_jsonb(c)||jsonb_build_object('editable',g.reason is null,'edit_block_reason',g.reason) as item
    from catalog c join edit_guards g on g.id=c.id
  ), calendar as (
    select w.slot,w.kind,
      coalesce(w.question#>>'{q,0}',case when (picked,w.slot)=(date '2026-11-17','pm'::text)
        then pajang_private.legacy_prompt(picked,w.slot) end) as prompt,d.item
    from windows w left join decorated d
      on d.id=coalesce(w.question->>'catalogId',w.question->>'id')::integer
  )
  select jsonb_build_object(
    'items',coalesce((select jsonb_agg(d.item order by p.day desc nulls last,p.slot,p.id desc)
      from page p join decorated d on d.id=p.id),'[]'),
    'total',(select count(*) from matched),'date',picked,
    'calendar',(select jsonb_agg(to_jsonb(c) order by slot) from calendar c)) into result;
  return result;
end;
$$;
notify pgrst,'reload schema';
