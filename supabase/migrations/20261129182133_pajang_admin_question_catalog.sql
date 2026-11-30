-- Keep the seeded rotation as the default and store only administrator changes.
create sequence pajang_private.admin_question_id start with 1000000;
create table pajang_private.question_edits (
  id integer primary key,
  prompt text not null,
  samples text[] not null,
  day date,
  slot text check (slot in ('am','pm')),
  deleted boolean not null default false,
  revision integer not null,
  creation_key uuid unique,
  delivery_id integer not null default nextval('pajang_private.admin_question_id'),
  unique(day,slot),
  check ((day is null) = (slot is null))
);
create table pajang_private.question_window_history (
  day date not null, slot text not null, question jsonb not null, primary key(day,slot)
);
alter table pajang_private.question_edits enable row level security;
alter table pajang_private.question_window_history enable row level security;
revoke all on pajang_private.question_edits,pajang_private.question_window_history from public,anon,authenticated;
revoke all on sequence pajang_private.admin_question_id from public,anon,authenticated;

create view pajang_private.managed_questions with (security_invoker=true) as
with catalog as (
  select id,prompt,samples,'성향' as kind from pajang_private.personality_question_catalog
  union all select id,prompt,samples,'연애' from pajang_private.relationship_question_catalog
  union all select id,prompt,samples,'이전 질문' from pajang_private.question_catalog
)
select coalesce(e.id,c.id) as id,coalesce(e.prompt,c.prompt) as prompt,
  coalesce(e.samples,c.samples) as samples,coalesce(c.kind,'직접 추가') as kind,
  e.day,e.slot,coalesce(e.revision,0) as revision,coalesce(e.delivery_id,c.id) as delivery_id
from catalog c full join pajang_private.question_edits e using(id)
where not coalesce(e.deleted,false);
revoke all on pajang_private.managed_questions from public,anon,authenticated;

-- All member endpoints continue to call the same resolver. Preserve its existing
-- identity for callers that already depend on the function OID.
create or replace function pajang_private.default_question_for_window(on_day date,in_slot text)
returns jsonb language sql stable strict set search_path='' as $question$
  with position as (
    select 1+2*(on_day-date '2026-11-18')+(in_slot='pm')::int as legacy_number,
      1+2*(on_day-date '2026-11-22')+(in_slot='pm')::int as number,
      (2*(on_day-date '2026-11-23')+(in_slot='pm')::int)%804 as round_index,
      extract(year from on_day)::int % 2 as edition
    where on_day>=date '2026-11-18' and in_slot in ('am','pm')
  ), choices as (
    select q.id,q.prompt,q.samples,0 as rank
    from position p cross join pajang_private.question_occasion(on_day) e
    join pajang_private.question_catalog q on q.occasion=e.kind
      and q.edition=p.edition and q.turn=2*e.day_no+(in_slot='pm')::int
    where on_day<date '2026-11-22'
    union all
    select q.id,q.prompt,q.samples,case when q.id=p.legacy_number then 1 else 2 end
    from position p join pajang_private.question_catalog q
      on q.occasion is null and q.id in(p.legacy_number,1+(p.legacy_number-1)%732)
    where on_day<date '2026-11-22'
    union all
    select q.id,q.prompt,q.samples,0
    from position p cross join pajang_private.question_occasion(on_day) e
    join pajang_private.personality_question_catalog q on q.occasion=e.kind
      and q.edition=p.edition and q.turn=2*e.day_no+(in_slot='pm')::int
    where on_day>=date '2026-11-22'
    union all
    select q.id,q.prompt,q.samples,2
    from position p join pajang_private.personality_question_catalog q
      on q.ordinal=case
        when on_day<date '2026-11-23' then 1+(p.number-1)%732
        else 1+(2+p.round_index-(p.round_index*72+803)/804)%732
      end
    where on_day>=date '2026-11-22'
    union all
    select q.id,q.prompt,q.samples,1
    from position p join pajang_private.relationship_question_catalog q
      on p.round_index=(q.ordinal-1)*804/72
    where on_day>=date '2026-11-23'
  )
  select jsonb_build_object('id',id,'q',jsonb_build_array(prompt),'answers',samples)
  from choices order by rank limit 1;
$question$;
revoke all on function pajang_private.default_question_for_window(date,text) from public,anon,authenticated;

create or replace function pajang_private.question_for_window(on_day date,in_slot text)
returns jsonb language plpgsql stable strict set search_path='' as $$
declare result jsonb; edited pajang_private.question_edits; replacement record;
begin
  if in_slot not in ('am','pm') or on_day < date '2026-11-18' then return null; end if;
  select h.question into result from pajang_private.question_window_history h
    where (h.day,h.slot)=(on_day,in_slot);
  if found then return result; end if;
  select * into edited from pajang_private.question_edits e
    where (e.day,e.slot)=(on_day,in_slot) and not e.deleted;
  if not found then
    result := pajang_private.default_question_for_window(on_day,in_slot);
    if result is null then return null; end if;
    select * into edited from pajang_private.question_edits where id=(result->>'id')::integer;
    if not found then return result; end if;
    if edited.deleted or (edited.day,edited.slot)>(on_day,in_slot) then
      -- A removed question or one reserved for later must not leave a gap.
      select q.* into replacement from pajang_private.managed_questions q
        where q.kind in ('성향','연애') and (q.day is null or (q.day,q.slot)<(on_day,in_slot))
        order by (q.id <= edited.id),q.id limit 1;
      if not found then raise exception '자동 출제에 사용할 질문이 필요해요.'; end if;
      return jsonb_build_object('id',replacement.delivery_id,'catalogId',replacement.id,'q',jsonb_build_array(replacement.prompt),'answers',replacement.samples);
    end if;
  end if;
  return jsonb_build_object('id',edited.delivery_id,'catalogId',edited.id,'q',jsonb_build_array(edited.prompt),'answers',edited.samples);
end;
$$;
revoke all on function pajang_private.question_for_window(date,text) from public,anon,authenticated;

create function ojjuda_admin_internal.pajang_question_list(p_search text,p_offset integer,p_date date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; calendar jsonb; picked date := coalesce(p_date,(now() at time zone 'Asia/Seoul')::date);
begin
  if auth.uid() is null or public.is_admin() is not true then raise insufficient_privilege; end if;
  if p_offset is null or p_offset<0 or not isfinite(picked) then raise invalid_parameter_value; end if;
  with matched as materialized (
    select * from pajang_private.managed_questions q
    where strpos(lower(q.prompt),lower(coalesce(trim(p_search),'')))>0
  ), page as (
    select * from matched order by day desc nulls last,slot,id desc limit 30 offset p_offset
  )
  select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(p) order by day desc nulls last,slot,id desc) from page p),'[]'),
    'total',(select count(*) from matched),'date',picked) into result;
  select jsonb_agg(jsonb_build_object('slot',s.slot,'prompt',coalesce(w.q#>>'{q,0}',case when (picked,s.slot)=(date '2026-11-17','pm'::text) then pajang_private.legacy_prompt(picked,s.slot) end),
    'item',to_jsonb(m)) order by s.slot) into calendar
  from (values ('am'),('pm')) s(slot)
  cross join lateral (select pajang_private.question_for_window(picked,s.slot) as q) w
  left join pajang_private.managed_questions m on m.id=coalesce(w.q->>'catalogId',w.q->>'id')::integer;
  return result || jsonb_build_object('calendar',calendar);
end;
$$;

create function ojjuda_admin_internal.pajang_question_write(p_action text,p_id integer,p_revision integer,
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

create function public.admin_pajang_question_list(p_search text,p_offset integer,p_date date)
returns jsonb language sql stable security invoker set search_path='' as $$
  select ojjuda_admin_internal.pajang_question_list(p_search,p_offset,p_date);
$$;
create function public.admin_pajang_question_write(p_action text,p_id integer,p_revision integer,
  p_prompt text,p_samples text[],p_day date,p_slot text,p_key uuid)
returns integer language sql security invoker set search_path='' as $$
  select ojjuda_admin_internal.pajang_question_write(p_action,p_id,p_revision,p_prompt,p_samples,p_day,p_slot,p_key);
$$;
revoke all on function public.admin_pajang_question_list(text,integer,date),
 public.admin_pajang_question_write(text,integer,integer,text,text[],date,text,uuid),
 ojjuda_admin_internal.pajang_question_list(text,integer,date),
 ojjuda_admin_internal.pajang_question_write(text,integer,integer,text,text[],date,text,uuid) from public,anon,authenticated;
grant execute on function public.admin_pajang_question_list(text,integer,date),
 public.admin_pajang_question_write(text,integer,integer,text,text[],date,text,uuid),
 ojjuda_admin_internal.pajang_question_list(text,integer,date),
 ojjuda_admin_internal.pajang_question_write(text,integer,integer,text,text[],date,text,uuid) to authenticated;
notify pgrst,'reload schema';
