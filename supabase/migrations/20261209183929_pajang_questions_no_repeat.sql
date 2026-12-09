-- Keep each published Pajang question permanent and allocate unseen content only.
begin;

-- Pajang permanent publication ledger. Execute inside the deployment migration
-- transaction; this file deliberately has no BEGIN/COMMIT.
set local lock_timeout = '5s';

do $preserve$
declare item record; ddl text;
begin
  for item in select * from (values
    ('pajang_private','pajang_balance_index','date','source_balance_index'),
    ('pajang_private','question_for_window','date,text','source_question_for_window'),
    ('ojjuda_admin_internal','pajang_question_write','text,integer,integer,text,text[],date,text,uuid','source_pajang_question_write'),
    ('ojjuda_admin_internal','pajang_balance_question_write','integer,integer,text,text[]','source_pajang_balance_question_write'),
    ('ojjuda_admin_internal','pajang_question_list_filtered','text,integer,date,text','source_pajang_question_list_filtered')
  ) v(schema_name,old_name,args,new_name)
  loop
    if to_regprocedure(format('%I.%I(%s)',item.schema_name,item.new_name,item.args)) is null then
      select pg_get_functiondef(to_regprocedure(format('%I.%I(%s)',item.schema_name,item.old_name,item.args))) into ddl;
      if ddl is null then raise exception 'Missing required Pajang function %.%',item.schema_name,item.old_name; end if;
      ddl:=replace(ddl,format('FUNCTION %I.%I(',item.schema_name,item.old_name),
        format('FUNCTION %I.%I(',item.schema_name,item.new_name));
      if item.old_name='question_for_window' then
        ddl:=replace(ddl,'pajang_private.pajang_balance_index(','pajang_private.source_balance_index(');
      end if;
      if item.old_name='pajang_question_write' then
        -- Exhausted windows legitimately have no question. The old admin
        -- snapshot loop must not insert NULL into its NOT NULL history column.
        if strpos(ddl,'and not exists(select from pajang_private.question_window_history h where (h.day,h.slot)=(first_day+i,s.slot));')=0 then
          raise exception 'Unexpected Pajang admin history loop; review before deployment';
        end if;
        ddl:=replace(ddl,
          'and not exists(select from pajang_private.question_window_history h where (h.day,h.slot)=(first_day+i,s.slot));',
          'and pajang_private.question_for_window(first_day+i,s.slot) is not null and not exists(select from pajang_private.question_window_history h where (h.day,h.slot)=(first_day+i,s.slot));');
      end if;
      execute ddl;
    end if;
    execute format('revoke all on function %I.%I(%s) from public,anon,authenticated,service_role',
      item.schema_name,item.new_name,item.args);
  end loop;
end;
$preserve$;

create table if not exists pajang_private.question_assignments (
  day date not null check(isfinite(day)),
  slot text not null check(slot in ('am','pm')),
  kind text not null check(kind in ('question','balance')),
  question jsonb not null check(jsonb_typeof(question)='object'),
  source_key text,
  prompt_key text not null check(length(prompt_key)>0),
  frozen boolean not null default false,
  legacy boolean not null default false,
  assigned_at timestamptz not null default clock_timestamp(),
  frozen_at timestamptz,
  primary key(day,slot,kind),
  check(nullif(question#>>'{q,0}','') is not null)
);
-- Historical duplicates remain honest records; only new allocations are unique.
create unique index if not exists question_assignments_new_source_once
  on pajang_private.question_assignments(source_key) where not legacy and source_key is not null;
create unique index if not exists question_assignments_new_prompt_once
  on pajang_private.question_assignments(prompt_key) where not legacy;
create index if not exists question_assignments_source_lookup
  on pajang_private.question_assignments(source_key);
create index if not exists question_assignments_prompt_lookup
  on pajang_private.question_assignments(prompt_key);
create table if not exists pajang_private.question_used_keys (
  key_kind text not null check(key_kind in ('source','prompt')),
  key_value text not null check(length(key_value)>0),
  first_day date not null,
  first_slot text not null check(first_slot in ('am','pm')),
  recorded_at timestamptz not null default clock_timestamp(),
  primary key(key_kind,key_value)
);
-- No FK to members/answers: deleting them never makes a question fresh again.
create table if not exists pajang_private.question_assignment_policy (
  singleton boolean primary key default true check(singleton),
  bootstrap_day date not null,
  bootstrap_slot text not null check(bootstrap_slot in ('am','pm')),
  horizon_days integer not null default 45 check(horizon_days between 7 and 366)
);
alter table pajang_private.question_assignments enable row level security;
alter table pajang_private.question_used_keys enable row level security;
alter table pajang_private.question_assignment_policy enable row level security;
revoke all on pajang_private.question_assignments,pajang_private.question_used_keys,
  pajang_private.question_assignment_policy from public,anon,authenticated,service_role;

-- Full normalized text avoids hash-collision assumptions. Formatting variants
-- are identical; this does not claim to detect semantic paraphrases.
create or replace function pajang_private.question_prompt_key(p_prompt text)
returns text language sql immutable parallel safe set search_path='' as $$
  select nullif(regexp_replace(lower(normalize(coalesce(p_prompt,''),NFKC)),
    '[[:space:][:punct:]]+','','g'),'');
$$;
create or replace function pajang_private.question_source_key(p_question jsonb,p_kind text)
returns text language sql immutable parallel safe set search_path='' as $$
  select case when p_kind='balance' then
    case when p_question->>'balanceIndex' ~ '^[0-9]+$' then 'balance:'||(p_question->>'balanceIndex') end
    else case when coalesce(p_question->>'catalogId',p_question->>'id') ~ '^[0-9]+$'
      then 'question:'||coalesce(p_question->>'catalogId',p_question->>'id') end end;
$$;
-- Today's balance can be exposed before PM; next_question exposes next window.
-- Protect both, even if cron has not run and nobody has answered yet.
create or replace function pajang_private.question_exposed_frontier(p_now timestamptz)
returns table(day date,slot text) language sql stable strict set search_path='' as $$
  select case when local_time::time>=time '12:00' then local_time::date+1 else local_time::date end,
    case when local_time::time>=time '12:00' then 'am'::text else 'pm'::text end
  from (select p_now at time zone 'Asia/Seoul' as local_time) c;
$$;
create or replace function pajang_private.assert_question_frontier(p_day date,p_slot text)
returns void language plpgsql volatile set search_path='' as $$
declare instant timestamptz:=clock_timestamp(); actual record; upcoming timestamptz;
begin
  select * into strict actual from pajang_private.question_exposed_frontier(instant);
  select w.next_at into upcoming from pajang_private.answer_window(instant) w;
  -- A rebuild that crossed noon/midnight must roll back as a whole. Also leave
  -- five seconds for the statement/transaction commit, rather than accepting a
  -- result at the last instant before a new preview becomes visible.
  if (actual.day,actual.slot) is distinct from (p_day,p_slot)
    or upcoming-instant<=interval '5 seconds' then
    raise exception '질문 공개 시간이 바뀌는 중이에요. 잠시 후 다시 시도해 주세요.' using errcode='PT409';
  end if;
end;
$$;
create or replace function pajang_private.assert_question_migration_frontier()
returns void language plpgsql volatile set search_path='' as $$
declare baseline jsonb:=nullif(current_setting('pajang.question_migration_frontier',true),'')::jsonb;
begin
  if baseline is null then
    raise exception 'Question migration must run in one transaction with its bootstrap';
  end if;
  perform pajang_private.assert_question_frontier((baseline->>'day')::date,baseline->>'slot');
end;
$$;
create or replace function pajang_private.remember_question_key(p_kind text,p_value text,p_day date,p_slot text)
returns void language plpgsql volatile set search_path='' as $$
begin
  if nullif(p_value,'') is null then return; end if;
  insert into pajang_private.question_used_keys(key_kind,key_value,first_day,first_slot)
    values(p_kind,p_value,p_day,p_slot)
    on conflict(key_kind,key_value) do update
      set first_day=excluded.first_day,first_slot=excluded.first_slot
      where (excluded.first_day,excluded.first_slot)<
        (question_used_keys.first_day,question_used_keys.first_slot);
end;
$$;
create or replace function pajang_private.remember_question(p_day date,p_slot text,p_kind text,p_question jsonb)
returns void language plpgsql volatile set search_path='' as $$
declare pkey text; item record;
begin
  pkey:=pajang_private.question_prompt_key(p_question#>>'{q,0}');
  perform pajang_private.remember_question_key('source',pajang_private.question_source_key(p_question,p_kind),p_day,p_slot);
  perform pajang_private.remember_question_key('prompt',pkey,p_day,p_slot);
  if pkey is null then return; end if;
  -- Recover original identities from prompt-only/obsolete-delivery-id records.
  for item in
    select 'question:'||c.id::text as skey from (
      select id,prompt from pajang_private.question_catalog
      union all select id,prompt from pajang_private.personality_question_catalog
      union all select id,prompt from pajang_private.relationship_question_catalog
      union all select id,prompt from pajang_private.question_edits
    ) c where pajang_private.question_prompt_key(c.prompt)=pkey
    union
    select 'balance:'||c.question_index::text from pajang_private.balance_catalog c
      where pajang_private.question_prompt_key(c.prompt)=pkey
  loop
    perform pajang_private.remember_question_key('source',item.skey,p_day,p_slot);
  end loop;
end;
$$;
create or replace function pajang_private.freeze_question_assignments(p_now timestamptz)
returns void language plpgsql volatile set search_path='' as $$
declare frontier record; item record;
begin
  select * into strict frontier from pajang_private.question_exposed_frontier(p_now);
  for item in
    update pajang_private.question_assignments a set frozen=true,frozen_at=p_now
    where not a.frozen and (a.day,a.slot)<=(frontier.day,frontier.slot)
    returning a.day,a.slot,a.kind,a.question
  loop
    perform pajang_private.remember_question(item.day,item.slot,item.kind,item.question);
  end loop;
end;
$$;
create or replace function pajang_private.assigned_question(p_day date,p_slot text,p_kind text)
returns jsonb language sql stable strict set search_path='' as $$
  select a.question from pajang_private.question_assignments a
    where (a.day,a.slot,a.kind)=(p_day,p_slot,p_kind);
$$;

-- Snapshot BEFORE replacing either selector. Main historical rows are exactly
-- the old resolver output. Differing saved wording is also retired without
-- replacing the old resolver's main output or any saved member answer.
do $bootstrap$
declare frontier record; w record; item record; q jsonb; k text; extra jsonb;
begin
  perform pg_advisory_xact_lock(72623061020428::bigint);
  if exists(select from pajang_private.question_assignment_policy) then
    select * into strict frontier from pajang_private.question_exposed_frontier(clock_timestamp());
    perform set_config('pajang.question_migration_frontier',jsonb_build_object('day',frontier.day,'slot',frontier.slot)::text,true);
    return;
  end if;
  lock table pajang_private.question_edits in share row exclusive mode;
  lock table pajang_private.answers in share mode;
  lock table pajang_private.balance_votes in share mode;
  select * into strict frontier from pajang_private.question_exposed_frontier(clock_timestamp());
  perform set_config('pajang.question_migration_frontier',jsonb_build_object('day',frontier.day,'slot',frontier.slot)::text,true);
  insert into pajang_private.question_assignment_policy(bootstrap_day,bootstrap_slot)
    values(frontier.day,frontier.slot);
  -- Both public rotations have already been exposed: legacy_prompt's seven
  -- lines and public-landing's seven bundled themeFor lines (eight distinct
  -- prompts; the evening line changed). Retire them conservatively in the used
  -- registry only. This does not manufacture historical assignments/answers.
  for item in select distinct v.prompt from (values
    ('legacy','둘이서 보내는 느긋한 오후, 무엇을 하고 싶나요?'),
    ('legacy','처음 만나는 사람에게 소개하고 싶은 장소는?'),
    ('legacy','요즘 당신을 웃게 하는 작은 순간은 뭔가요?'),
    ('legacy','주말에 하루가 더 생긴다면, 어떻게 보내고 싶나요?'),
    ('legacy','서로에게 작은 선물을 한다면, 무엇을 건네고 싶나요?'),
    ('legacy','계획이 갑자기 비어버린 저녁, 어디로 발길이 향하나요?'),
    ('legacy','다음에 또 만나고 싶어지는 순간은 언제인가요?'),
    ('landing','둘이서 보내는 느긋한 오후, 무엇을 하고 싶나요?'),
    ('landing','처음 만나는 사람에게 소개하고 싶은 장소는?'),
    ('landing','요즘 당신을 웃게 하는 작은 순간은 뭔가요?'),
    ('landing','주말에 하루가 더 생긴다면, 어떻게 보내고 싶나요?'),
    ('landing','서로에게 작은 선물을 한다면, 무엇을 건네고 싶나요?'),
    ('landing','뜻밖에 여유가 생긴 저녁, 어디로 발길이 향하나요?'),
    ('landing','다음에 또 만나고 싶어지는 순간은 언제인가요?')
  ) v(origin,prompt)
  loop
    perform pajang_private.remember_question(frontier.day,frontier.slot,'question',
      jsonb_build_object('q',jsonb_build_array(item.prompt)));
  end loop;
  for w in
    select d::date as day,s.slot from generate_series(date '2026-11-18',frontier.day,interval '1 day') d
    cross join(values('am'::text),('pm'::text)) s(slot)
    where (d::date,s.slot)<=(frontier.day,frontier.slot) order by d,s.slot
  loop
    q:=pajang_private.source_question_for_window(w.day,w.slot);
    k:=pajang_private.pajang_window_kind(w.day,w.slot);
    if pajang_private.question_prompt_key(q#>>'{q,0}') is not null then
      insert into pajang_private.question_assignments(day,slot,kind,question,source_key,prompt_key,frozen,legacy,frozen_at)
      values(w.day,w.slot,k,q,pajang_private.question_source_key(q,k),
        pajang_private.question_prompt_key(q#>>'{q,0}'),true,true,clock_timestamp());
      perform pajang_private.remember_question(w.day,w.slot,k,q);
    end if;
  end loop;
  for item in select h.day,h.slot,h.question from pajang_private.question_window_history h
    where (h.day,h.slot)<=(frontier.day,frontier.slot) order by h.day,h.slot
  loop
    k:=case when item.question ? 'balanceIndex' or item.question->>'kind'='balance' then 'balance' else 'question' end;
    perform pajang_private.remember_question(item.day,item.slot,k,item.question);
    if pajang_private.question_prompt_key(item.question#>>'{q,0}') is not null then
      insert into pajang_private.question_assignments(day,slot,kind,question,source_key,prompt_key,frozen,legacy,frozen_at)
      values(item.day,item.slot,k,item.question,pajang_private.question_source_key(item.question,k),
        pajang_private.question_prompt_key(item.question#>>'{q,0}'),true,true,clock_timestamp())
      on conflict(day,slot,kind) do nothing;
    end if;
  end loop;
  -- Include every original wording, including hidden/deleted-from-publication
  -- records and differing wordings within the same historical window.
  for item in select distinct a.day,a.slot,a.question_prompt from pajang_private.answers a
    where a.question_prompt is not null and (a.day,a.slot)<=(frontier.day,frontier.slot)
    order by a.day,a.slot,a.question_prompt
  loop
    perform pajang_private.remember_question(item.day,item.slot,'question',
      jsonb_build_object('q',jsonb_build_array(item.question_prompt)));
  end loop;
  -- Mixed windows retain both kinds. Only fill a missing question-kind row;
  -- never overwrite the scheduled source snapshot already stored above.
  for item in select distinct on(a.day,a.slot) a.day,a.slot,a.question_prompt
    from pajang_private.answers a where a.question_prompt is not null
      and (a.day,a.slot)<=(frontier.day,frontier.slot)
    order by a.day,a.slot,a.at,a.person
  loop
    if not exists(select from pajang_private.question_assignments a
      where (a.day,a.slot,a.kind)=(item.day,item.slot,'question'::text)) then
      select h.question into extra from pajang_private.question_window_history h
        where (h.day,h.slot)=(item.day,item.slot) and h.question#>>'{q,0}'=item.question_prompt;
      if extra is null then
        select jsonb_build_object('id',c.id,'catalogId',c.id,'kind','question',
          'q',jsonb_build_array(c.prompt),'answers',to_jsonb(c.samples)) into extra
        from (
          select id,prompt,samples from pajang_private.question_catalog
          union all select id,prompt,samples from pajang_private.personality_question_catalog
          union all select id,prompt,samples from pajang_private.relationship_question_catalog
          union all select id,prompt,samples from pajang_private.question_edits
        ) c where c.prompt=item.question_prompt order by c.id limit 1;
      end if;
      extra:=coalesce(extra,jsonb_build_object('kind','question',
        'q',jsonb_build_array(item.question_prompt),'answers','[]'::jsonb));
      if pajang_private.question_prompt_key(item.question_prompt) is not null then
        insert into pajang_private.question_assignments(day,slot,kind,question,source_key,prompt_key,frozen,legacy,frozen_at)
        values(item.day,item.slot,'question',extra,pajang_private.question_source_key(extra,'question'),
          pajang_private.question_prompt_key(item.question_prompt),true,true,clock_timestamp());
      end if;
    end if;
    extra:=null;
  end loop;
  for item in select distinct v.day,v.slot,v.question_index from pajang_private.balance_votes v
    where (v.day,v.slot)<=(frontier.day,frontier.slot) order by v.day,v.slot,v.question_index
  loop
    select jsonb_build_object('id',900000+c.question_index,'kind','balance',
      'balanceIndex',c.question_index,'label',c.kind,'category',c.category,
      'q',jsonb_build_array(c.prompt),'answers',to_jsonb(c.choices)) into q
      from pajang_private.balance_catalog c where c.question_index=item.question_index;
    perform pajang_private.remember_question_key('source','balance:'||item.question_index::text,item.day,item.slot);
    if q is not null then
      perform pajang_private.remember_question(item.day,item.slot,'balance',q);
      insert into pajang_private.question_assignments(day,slot,kind,question,source_key,prompt_key,frozen,legacy,frozen_at)
      values(item.day,item.slot,'balance',q,pajang_private.question_source_key(q,'balance'),
        pajang_private.question_prompt_key(q#>>'{q,0}'),true,true,clock_timestamp())
      on conflict(day,slot,kind) do nothing;
    end if;
  end loop;
end;
$bootstrap$;

-- Every read remains read-only/STABLE. No assignment => NULL, never rotation.
create or replace function pajang_private.question_for_window(on_day date,in_slot text)
returns jsonb language sql stable strict set search_path='' as $$
  select pajang_private.assigned_question(on_day,in_slot,pajang_private.pajang_window_kind(on_day,in_slot))
  where on_day>=date '2026-11-18' and in_slot in ('am','pm');
$$;
create or replace function pajang_private.pajang_balance_index(p_day date)
returns integer language sql stable set search_path='' as $$
  select (a.question->>'balanceIndex')::integer from pajang_private.question_assignments a
  where a.day=p_day and a.kind='balance' order by a.slot limit 1;
$$;

create or replace function pajang_private.unused_question_for_window(p_day date,p_slot text)
returns jsonb language plpgsql stable strict set search_path='' as $$
declare k text; preferred jsonb; occasion_question jsonb; reserved record; result jsonb; preferred_index integer;
  reservation_prompt_key text; reservation_source_key text;
begin
  k:=pajang_private.pajang_window_kind(p_day,p_slot);
  if k='balance' then
    preferred_index:=pajang_private.source_balance_index(p_day);
    with candidates as materialized (
      select c.*, 'balance:'||c.question_index::text as source_key,
        pajang_private.question_prompt_key(c.prompt) as prompt_key
      from pajang_private.balance_catalog c where c.deleted_from is null or c.deleted_from>p_day
    ), reserved_prompts as materialized (
      select pajang_private.question_prompt_key(r.prompt) as prompt_key
      from pajang_private.managed_questions r
      where r.day is not null and (r.day,r.slot)>=(p_day,p_slot)
    )
    select jsonb_build_object('id',900000+c.question_index,'kind','balance',
      'balanceIndex',c.question_index,'label',c.kind,'category',c.category,
      'q',jsonb_build_array(c.prompt),'answers',to_jsonb(c.choices)) into result
    from candidates c
    where not exists(select from reserved_prompts r where r.prompt_key=c.prompt_key)
      and not exists(select from pajang_private.question_used_keys u where u.key_kind='source' and u.key_value=c.source_key)
      and not exists(select from pajang_private.question_used_keys u where u.key_kind='prompt' and u.key_value=c.prompt_key)
      and not exists(select from pajang_private.question_assignments a where a.source_key=c.source_key)
      and not exists(select from pajang_private.question_assignments a where a.prompt_key=c.prompt_key)
    order by (c.question_index=preferred_index) desc nulls last,c.question_index limit 1;
    return result;
  end if;
  select * into reserved from pajang_private.managed_questions c where (c.day,c.slot)=(p_day,p_slot);
  if found then
    reservation_prompt_key:=pajang_private.question_prompt_key(reserved.prompt);
    reservation_source_key:='question:'||reserved.id::text;
    if exists(select from pajang_private.question_used_keys u where u.key_kind='source' and u.key_value=reservation_source_key)
      or exists(select from pajang_private.question_used_keys u where u.key_kind='prompt' and u.key_value=reservation_prompt_key)
      or exists(select from pajang_private.question_assignments a where a.source_key=reservation_source_key)
      or exists(select from pajang_private.question_assignments a where a.prompt_key=reservation_prompt_key) then
      raise exception '이미 출제했거나 다른 회차에 배정된 질문은 다시 예약할 수 없어요. (% %)',p_day,p_slot using errcode='PT409';
    end if;
    return jsonb_build_object('id',reserved.delivery_id,'catalogId',reserved.id,'kind','question',
      'q',jsonb_build_array(reserved.prompt),'answers',to_jsonb(reserved.samples));
  end if;
  preferred:=pajang_private.pajang_legacy_rotation(pajang_private.pajang_legacy_index(p_day));
  occasion_question:=pajang_private.pajang_occasion_question(p_day,p_slot);
  with candidates as materialized (
    select c.*, 'question:'||c.id::text as source_key,
      pajang_private.question_prompt_key(c.prompt) as prompt_key,
      coalesce(p.ordinal,r.ordinal,2147483647) as ordering
    from pajang_private.managed_questions c
    left join pajang_private.personality_question_catalog p on p.id=c.id
    left join pajang_private.relationship_question_catalog r on r.id=c.id
    where c.day is null
      and (c.kind in ('성향','연애','직접 추가') and coalesce(p.occasion,'')=''
        or c.id=coalesce(occasion_question->>'catalogId',occasion_question->>'id')::integer)
  ), reserved_prompts as materialized (
    select pajang_private.question_prompt_key(r.prompt) as prompt_key
    from pajang_private.managed_questions r where r.day is not null and (r.day,r.slot)>=(p_day,p_slot)
  )
  select jsonb_build_object('id',c.delivery_id,'catalogId',c.id,'kind','question',
    'label',case when c.id=coalesce(occasion_question->>'catalogId',occasion_question->>'id')::integer then '기념일' else c.kind end,
    'q',jsonb_build_array(c.prompt),'answers',to_jsonb(c.samples)) into result
  from candidates c
  where not exists(select from reserved_prompts r where r.prompt_key=c.prompt_key)
    and not exists(select from pajang_private.question_used_keys u where u.key_kind='source' and u.key_value=c.source_key)
    and not exists(select from pajang_private.question_used_keys u where u.key_kind='prompt' and u.key_value=c.prompt_key)
    and not exists(select from pajang_private.question_assignments a where a.source_key=c.source_key)
    and not exists(select from pajang_private.question_assignments a where a.prompt_key=c.prompt_key)
  order by (c.id=coalesce(occasion_question->>'catalogId',occasion_question->>'id')::integer) desc nulls last,
    (c.id=coalesce(preferred->>'catalogId',preferred->>'id')::integer) desc nulls last,
    (c.kind=preferred->>'label') desc nulls last,c.ordering,c.id
  limit 1;
  return result;
end;
$$;

create or replace function pajang_private.replenish_question_assignments(p_rebuild boolean default false)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare instant timestamptz; frontier record; current_window record; policy record;
  w record; q jsonb; k text; inserted_count integer:=0; unavailable_count integer:=0;
begin
  perform pg_advisory_xact_lock(72623061020428::bigint);
  instant:=clock_timestamp();
  select * into strict frontier from pajang_private.question_exposed_frontier(instant);
  select * into strict current_window from pajang_private.answer_window(instant);
  select * into strict policy from pajang_private.question_assignment_policy;
  perform pajang_private.freeze_question_assignments(instant);
  if coalesce(p_rebuild,false) then
    delete from pajang_private.question_assignments a where not a.frozen and (a.day,a.slot)>(frontier.day,frontier.slot);
  end if;
  -- Explicit reservations beyond the rolling horizon still appear in the
  -- administrator calendar. They do not allocate intervening empty dates.
  for w in select c.day,c.slot from pajang_private.managed_questions c
    where c.day>current_window.day+policy.horizon_days
      and pajang_private.pajang_window_kind(c.day,c.slot)='question' order by c.day,c.slot
  loop
    if exists(select from pajang_private.question_assignments a
      where (a.day,a.slot,a.kind)=(w.day,w.slot,'question'::text)) then continue; end if;
    q:=pajang_private.unused_question_for_window(w.day,w.slot);
    if q is null then continue; end if;
    insert into pajang_private.question_assignments(day,slot,kind,question,source_key,prompt_key)
      values(w.day,w.slot,'question',q,pajang_private.question_source_key(q,'question'),
        pajang_private.question_prompt_key(q#>>'{q,0}'));
    inserted_count:=inserted_count+1;
  end loop;
  for w in
    select d::date as day,s.slot from generate_series(current_window.day,current_window.day+policy.horizon_days,interval '1 day') d
    cross join(values('am'::text),('pm'::text)) s(slot)
    where (d::date,s.slot)>=(current_window.day,current_window.slot)
      and (d::date,s.slot)>(policy.bootstrap_day,policy.bootstrap_slot) order by d,s.slot
  loop
    k:=pajang_private.pajang_window_kind(w.day,w.slot);
    if exists(select from pajang_private.question_assignments a where (a.day,a.slot,a.kind)=(w.day,w.slot,k)) then continue; end if;
    q:=pajang_private.unused_question_for_window(w.day,w.slot);
    if q is null then unavailable_count:=unavailable_count+1; continue; end if;
    insert into pajang_private.question_assignments(day,slot,kind,question,source_key,prompt_key)
      values(w.day,w.slot,k,q,pajang_private.question_source_key(q,k),pajang_private.question_prompt_key(q#>>'{q,0}'));
    inserted_count:=inserted_count+1;
  end loop;
  perform pajang_private.freeze_question_assignments(clock_timestamp());
  perform pajang_private.assert_question_frontier(frontier.day,frontier.slot);
  return jsonb_build_object('assigned',inserted_count,'unavailable',unavailable_count,'through',current_window.day+policy.horizon_days);
end;
$$;

create or replace function pajang_private.question_edit_block(p_id integer,p_now timestamptz)
returns text language sql stable strict set search_path='' as $$
  select case when exists(select from pajang_private.question_used_keys u
      where u.key_kind='source' and u.key_value='question:'||p_id::text)
    or exists(select from pajang_private.question_assignments a
      cross join pajang_private.question_exposed_frontier(p_now) f
      where a.source_key='question:'||p_id::text and (a.frozen or (a.day,a.slot)<=(f.day,f.slot)))
    then '이미 공개되었거나 미리 보인 질문은 수정·재예약할 수 없어요. 새 질문으로 추가해 주세요.' end;
$$;
create or replace function pajang_private.balance_question_edit_block(p_index integer,p_now timestamptz)
returns text language sql stable strict set search_path='' as $$
  select case
    when exists(select from pajang_private.balance_catalog c where c.question_index=p_index and c.deleted_from is not null)
      then '삭제된 선택 질문은 지난 기록을 보존하기 위해 수정할 수 없어요.'
    when exists(select from pajang_private.question_used_keys u where u.key_kind='source' and u.key_value='balance:'||p_index::text)
      or exists(select from pajang_private.question_assignments a
        cross join pajang_private.question_exposed_frontier(p_now) f
        where a.source_key='balance:'||p_index::text and (a.frozen or (a.day,a.slot)<=(f.day,f.slot)))
      or exists(select from pajang_private.balance_votes v where v.question_index=p_index)
      then '이미 공개되었거나 미리 보인 선택 질문은 수정할 수 없어요.'
    else null end;
$$;
create or replace function pajang_private.question_prompt_conflict(p_prompt text,p_own_source text)
returns boolean language sql stable set search_path='' as $$
  select exists(select from pajang_private.question_used_keys u
      where u.key_kind='prompt' and u.key_value=pajang_private.question_prompt_key(p_prompt))
    or exists(select from pajang_private.managed_questions q
      where ('question:'||q.id::text) is distinct from p_own_source
        and pajang_private.question_prompt_key(q.prompt)=pajang_private.question_prompt_key(p_prompt))
    or exists(select from pajang_private.balance_catalog c
      where c.deleted_from is null and ('balance:'||c.question_index::text) is distinct from p_own_source
        and pajang_private.question_prompt_key(c.prompt)=pajang_private.question_prompt_key(p_prompt));
$$;

-- Keep the existing public/internal function identities and ACLs. The original
-- revision checks, validation, idempotency and audit behavior remain underneath.
create or replace function ojjuda_admin_internal.pajang_question_write(
  p_action text,p_id integer,p_revision integer,p_prompt text,p_samples text[],p_day date,p_slot text,p_key uuid)
returns integer language plpgsql security definer set search_path='' as $$
declare instant timestamptz; frontier record; blocked text; result integer;
begin
  if auth.uid() is null or public.is_admin() is not true then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(72623061020428::bigint);
  instant:=clock_timestamp();
  perform pajang_private.freeze_question_assignments(instant);
  select * into strict frontier from pajang_private.question_exposed_frontier(instant);
  -- Preserve idempotent creation retries before duplicate-content validation.
  if p_action='add' and p_id is null and p_key is not null then
    select e.id into result from pajang_private.question_edits e where e.creation_key=p_key;
    if found then
      perform pajang_private.assert_question_frontier(frontier.day,frontier.slot);
      return result;
    end if;
  end if;
  if p_action='edit' then
    blocked:=pajang_private.question_edit_block(p_id,instant);
    if blocked is not null then raise exception '%',blocked using errcode='PT409'; end if;
  end if;
  if p_action in ('add','edit') then
    if (p_day is null)<>(p_slot is null)
      or (p_slot is not null and p_slot not in ('am','pm'))
      or (p_day is not null and not isfinite(p_day)) then
      raise exception '게시 날짜와 오전·오후를 확인해 주세요.' using errcode='22023';
    end if;
    if p_day is not null and pajang_private.pajang_window_kind(p_day,p_slot) is distinct from 'question' then
      raise exception '선택 질문 시간에는 일반 질문을 예약할 수 없어요. 일반 질문 시간을 선택해 주세요.' using errcode='22023';
    end if;
    if pajang_private.question_prompt_key(p_prompt) is null then
      raise exception '질문 내용을 입력해 주세요.' using errcode='22023';
    end if;
    if pajang_private.question_prompt_conflict(p_prompt,case when p_action='edit' then 'question:'||p_id::text end) then
      raise exception '이미 출제했거나 등록된 질문과 같은 내용이에요. 새로운 질문을 입력해 주세요.' using errcode='PT409';
    end if;
    if p_day is not null and (p_day,p_slot)<=(frontier.day,frontier.slot) then
      raise exception '이미 공개되었거나 미리 보인 회차에는 예약할 수 없어요. 이후 회차를 선택해 주세요.' using errcode='PT409';
    end if;
  end if;
  result:=ojjuda_admin_internal.source_pajang_question_write(p_action,p_id,p_revision,p_prompt,p_samples,p_day,p_slot,p_key);
  perform pajang_private.replenish_question_assignments(true);
  perform pajang_private.assert_question_frontier(frontier.day,frontier.slot);
  return result;
end;
$$;
create or replace function ojjuda_admin_internal.pajang_balance_question_write(
  p_index integer,p_revision integer,p_prompt text,p_samples text[])
returns integer language plpgsql security definer set search_path='' as $$
declare result integer; frontier record;
begin
  if auth.uid() is null or public.is_admin() is not true then raise insufficient_privilege; end if;
  if p_index is null or p_index not between 1 and 365 or p_revision is null or p_revision<0 then
    raise invalid_parameter_value;
  end if;
  perform pg_advisory_xact_lock(72623061020428::bigint);
  select * into strict frontier from pajang_private.question_exposed_frontier(clock_timestamp());
  perform pajang_private.freeze_question_assignments(clock_timestamp());
  if pajang_private.question_prompt_key(p_prompt) is null then
    raise exception '질문 내용을 입력해 주세요.' using errcode='22023';
  end if;
  if pajang_private.question_prompt_conflict(p_prompt,'balance:'||p_index::text) then
    raise exception '이미 출제했거나 등록된 질문과 같은 내용이에요. 새로운 질문을 입력해 주세요.' using errcode='PT409';
  end if;
  result:=ojjuda_admin_internal.source_pajang_balance_question_write(p_index,p_revision,p_prompt,p_samples);
  perform pajang_private.replenish_question_assignments(true);
  perform pajang_private.assert_question_frontier(frontier.day,frontier.slot);
  return result;
end;
$$;

-- Deletion remains soft. If tomorrow's AM balance has already been previewed,
-- its deletion takes effect after that protected day, never before its preview.
create or replace function ojjuda_admin_internal.pajang_balance_question_delete(p_index integer,p_revision integer)
returns integer language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); old_row pajang_private.balance_catalog; effective_day date; instant timestamptz; frontier record;
begin
  if actor is null or public.is_admin() is not true then raise insufficient_privilege; end if;
  if p_index is null or p_index not between 1 and 365 or p_revision is null or p_revision<0 then
    raise invalid_parameter_value;
  end if;
  perform pg_advisory_xact_lock(72623061020428::bigint);
  lock table pajang_private.balance_votes in share row exclusive mode;
  instant:=clock_timestamp();
  select * into strict frontier from pajang_private.question_exposed_frontier(instant);
  perform pajang_private.freeze_question_assignments(instant);
  select * into old_row from pajang_private.balance_catalog where question_index=p_index for update;
  if not found or old_row.revision is distinct from p_revision then
    raise exception '질문이 변경됐어요. 목록을 새로 열고 다시 시도해 주세요.' using errcode='PT409';
  end if;
  if old_row.deleted_from is not null then
    raise exception '이미 삭제한 질문이에요. 목록을 새로 열어 주세요.' using errcode='PT409';
  end if;
  select greatest((instant at time zone 'Asia/Seoul')::date+1,coalesce(max(a.day)+1,(instant at time zone 'Asia/Seoul')::date+1))
    into effective_day from pajang_private.question_assignments a
    where a.frozen and a.source_key='balance:'||p_index::text;
  if not exists(select from pajang_private.balance_catalog c where c.question_index<>p_index
    and (c.deleted_from is null or c.deleted_from>effective_day)) then
    raise exception '출제할 선택 질문을 하나 이상 남겨 주세요.' using errcode='22023';
  end if;
  update pajang_private.balance_catalog set deleted_from=effective_day,revision=revision+1 where question_index=p_index;
  insert into public.admin_log(admin_id,action,target,detail)
    values(actor,'pajang_balance_question_delete','pajang:balance-question:'||p_index::text,
      jsonb_build_object('service','pajang','kind','balance_question','index',p_index,'deleted_from',effective_day));
  perform pajang_private.replenish_question_assignments(true);
  perform pajang_private.assert_question_frontier(frontier.day,frontier.slot);
  return 900000+p_index;
end;
$$;

-- Decorate only the visible page and two calendar cells. Preserve existing
-- filters, ordering, pagination, item shape and balance edit guards.
create or replace function ojjuda_admin_internal.pajang_question_list_filtered(
  p_search text,p_offset integer,p_date date,p_kind text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; updated jsonb; instant timestamptz:=now();
begin
  if auth.uid() is null or public.is_admin() is not true then raise insufficient_privilege; end if;
  result:=ojjuda_admin_internal.source_pajang_question_list_filtered(p_search,p_offset,p_date,p_kind);
  select coalesce(jsonb_agg(case when x.item->>'content_kind'='question'
    then x.item||jsonb_build_object('editable',g.reason is null,'edit_block_reason',g.reason) else x.item end order by x.n),'[]'::jsonb)
    into updated from jsonb_array_elements(result->'items') with ordinality x(item,n)
    cross join lateral(select pajang_private.question_edit_block((x.item->>'id')::integer,instant) as reason) g;
  result:=jsonb_set(result,'{items}',updated);
  select coalesce(jsonb_agg(case when x.item#>>'{item,content_kind}'='question'
    then jsonb_set(x.item,'{item}',(x.item->'item')||jsonb_build_object('editable',g.reason is null,'edit_block_reason',g.reason))
    else x.item end order by x.n),'[]'::jsonb)
    into updated from jsonb_array_elements(result->'calendar') with ordinality x(item,n)
    cross join lateral(select pajang_private.question_edit_block((x.item#>>'{item,id}')::integer,instant) as reason) g;
  return jsonb_set(result,'{calendar}',updated);
end;
$$;

create or replace function pajang_private.protect_frozen_question_assignment()
returns trigger language plpgsql set search_path='' as $$
begin
  if old.frozen and (tg_op='DELETE' or new is distinct from old) then
    raise exception '공개된 질문 배정과 원문은 영구 보존해야 해요.' using errcode='22023';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
drop trigger if exists frozen_question_assignment_is_permanent on pajang_private.question_assignments;
create trigger frozen_question_assignment_is_permanent before update or delete on pajang_private.question_assignments
  for each row execute function pajang_private.protect_frozen_question_assignment();

create or replace function pajang_private.protect_question_used_key()
returns trigger language plpgsql set search_path='' as $$
begin
  if tg_op='DELETE' then
    raise exception '이미 출제한 질문의 사용 이력은 삭제할 수 없어요.' using errcode='22023';
  end if;
  if (new.key_kind,new.key_value) is distinct from (old.key_kind,old.key_value)
    or (new.first_day,new.first_slot)>(old.first_day,old.first_slot) then
    raise exception '이미 출제한 질문의 사용 이력을 초기화할 수 없어요.' using errcode='22023';
  end if;
  return new;
end;
$$;
drop trigger if exists used_question_key_is_permanent on pajang_private.question_used_keys;
create trigger used_question_key_is_permanent before update or delete on pajang_private.question_used_keys
  for each row execute function pajang_private.protect_question_used_key();

-- Private helpers and maintenance are postgres-only. CREATE OR REPLACE above
-- preserves the existing public/internal API ACLs; no new member write surface.
revoke all on function
  pajang_private.question_prompt_key(text),
  pajang_private.question_source_key(jsonb,text),
  pajang_private.question_exposed_frontier(timestamptz),
  pajang_private.assert_question_frontier(date,text),
  pajang_private.assert_question_migration_frontier(),
  pajang_private.remember_question_key(text,text,date,text),
  pajang_private.remember_question(date,text,text,jsonb),
  pajang_private.freeze_question_assignments(timestamptz),
  pajang_private.assigned_question(date,text,text),
  pajang_private.unused_question_for_window(date,text),
  pajang_private.replenish_question_assignments(boolean),
  pajang_private.question_edit_block(integer,timestamptz),
  pajang_private.question_prompt_conflict(text,text),
  pajang_private.protect_frozen_question_assignment(),
  pajang_private.protect_question_used_key()
  from public,anon,authenticated,service_role;

-- Exactly one atomic initial allocation. Root's graceful-null public API patch
-- belongs in the same transaction after this core and before commit.
select pajang_private.replenish_question_assignments(false);

-- A failure to install maintenance aborts deployment instead of silently
-- relying on an allocation horizon that will eventually run out.
do $cron$
begin
  if not exists(select from pg_extension where extname='pg_cron') then
    raise exception 'pg_cron is required for Pajang question replenishment';
  end if;
  perform cron.schedule('pajang-unseen-question-replenishment','*/5 * * * *',
    'select pajang_private.replenish_question_assignments(false);');
end;
$cron$;

-- Repeat this assertion once more after root's API patch, as the last statement
-- of the combined migration before its commit.
select pajang_private.assert_question_migration_frontier();

-- Read frozen question/choices; report exhaustion without recycling prior questions.

CREATE OR REPLACE FUNCTION pajang_private.balance_state(p_actor uuid, p_day date, p_slot text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare idx integer; question jsonb; payload jsonb;
begin
  question := pajang_private.assigned_question(p_day,p_slot,'balance');
  idx := (question->>'balanceIndex')::integer;
  if idx is null or question is null then
    return jsonb_build_object('day',p_day,'slot',p_slot,'kind','balance',
      'questionIndex',null,'question',null,'today',(now() at time zone 'Asia/Seoul')::date,
      'mine','{}'::jsonb,'total',0,'skipped',0,'skippedMine',false,'choices','[]'::jsonb,
      'same','{"count":0,"items":[]}'::jsonb,'other','{"count":0,"items":[]}'::jsonb,
      'remaining',greatest(0,3-(select count(*) from pajang_private.signals
        where src=p_actor and day=(now() at time zone 'Asia/Seoul')::date)));
  end if;
  with vote as (
    select choice,skipped,reason,at from pajang_private.balance_votes
     where day=p_day and slot=p_slot and member=p_actor
  ), tallies as (
    select choice,count(*)::int as votes from pajang_private.visible_balance_votes
     where day=p_day and slot=p_slot and not skipped group by choice
  ), voters as (
    select v.member,v.choice,v.at,
      jsonb_build_object(
        'id',p.id,'name',p.name,'region',p.region,'interest',p.interest,
        'gender',pajang_private.visible_member_gender(p.id),
        'avatarId',pajang_private.public_portrait_id(p.avatar,p.gender_visibility_choice),
        'reason',v.reason,
        'sent',exists(select from pajang_private.signals s where s.src=p_actor and s.dst=p.id),
        'received',exists(select from pajang_private.signals s where s.src=p.id and s.dst=p_actor)) as person
    from pajang_private.visible_balance_votes v join pajang_private.people p on p.id=v.member
    where v.day=p_day and v.slot=p_slot and not v.skipped and v.member<>p_actor
      and pajang_private.clear_pair(p_actor,v.member)
  )
  select jsonb_build_object(
    'day',p_day,
    'slot',p_slot,
    'kind','balance',
    'questionIndex',idx,
    'question',jsonb_build_object('index',idx,'kind',question->>'label','category',question->>'category',
      'prompt',question#>>'{q,0}','choices',question->'answers'),
    'today',(now() at time zone 'Asia/Seoul')::date,
    'mine',coalesce((select jsonb_build_object('choice',choice,'skipped',skipped,'reason',reason,'at',at) from vote),'{}'::jsonb),
    'total',coalesce((select sum(votes) from tallies),0),
    'skipped',(select count(*) from pajang_private.visible_balance_votes where day=p_day and slot=p_slot and skipped),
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
  ) into payload;
  return payload;
end;
$function$;

CREATE OR REPLACE FUNCTION public.pajang_balance_vote(p_day date DEFAULT NULL::date, p_slot text DEFAULT NULL::text, p_choice integer DEFAULT NULL::integer, p_skip boolean DEFAULT false, p_reason text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid:=pajang_private.balance_actor();
  today date:=(now() at time zone 'Asia/Seoul')::date;
  target date:=coalesce(p_day,today);
  target_slot text;
  picked integer;
  selected_index integer;
  question jsonb;
  keeps text:=public.mask_banned(btrim(coalesce(p_reason,''),E' \t\n\r\f'||chr(11)));
begin
  if target>today or target<today-364 then
    raise exception '지난 밸런스는 최근 1년만 볼 수 있어요.' using errcode='22023';
  end if;
  target_slot:=pajang_private.balance_window(target,p_slot);
  lock table pajang_private.balance_votes in row exclusive mode;
  question:=pajang_private.assigned_question(target,target_slot,'balance');
  selected_index:=(question->>'balanceIndex')::integer;
  if selected_index is null or question is null then
    raise exception '새 질문을 준비하고 있어요. 잠시 후 다시 확인해 주세요.' using errcode='PT503';
  end if;
  if char_length(keeps)>200 then
    raise exception '속마음은 200자까지 남길 수 있어요.' using errcode='22023';
  end if;
  if coalesce(p_skip,false) then
    picked:=null;
    keeps:='';
  else
    if p_choice is null or p_choice<0 or p_choice>=coalesce(jsonb_array_length(question->'answers'),0) then
      raise exception '선택지를 확인해 주세요.' using errcode='22023';
    end if;
    picked:=p_choice;
  end if;
  insert into pajang_private.balance_votes(day,slot,member,question_index,choice,skipped,reason,at)
  values(target,target_slot,actor,selected_index,picked,coalesce(p_skip,false),keeps,now())
  on conflict(day,slot,member) do update
    set question_index=excluded.question_index,choice=excluded.choice,
        skipped=excluded.skipped,reason=excluded.reason,at=excluded.at;
  return pajang_private.balance_state(actor,target,target_slot);
end; $function$;

select pajang_private.assert_question_migration_frontier();
commit;
