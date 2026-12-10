-- Include choice answers in the existing administrator answer queue. Moderation
-- is separate from both the original vote and an open answer at the same key.
set local lock_timeout = '5s';

create table ojjuda_admin_internal.pajang_balance_moderation (
  person uuid not null,
  day date not null,
  slot text not null,
  hidden_at timestamptz not null default clock_timestamp(),
  hidden_by uuid references auth.users(id) on delete set null,
  reason text not null check (char_length(btrim(reason)) between 2 and 200),
  primary key (person, day, slot),
  foreign key (day, slot, person) references pajang_private.balance_votes(day, slot, member) on delete cascade
);
alter table ojjuda_admin_internal.pajang_balance_moderation enable row level security;
revoke all on ojjuda_admin_internal.pajang_balance_moderation from public, anon, authenticated, service_role;

create view pajang_private.visible_balance_votes with (security_invoker = true, security_barrier = true) as
  select v.* from pajang_private.balance_votes v
  where not exists (select from ojjuda_admin_internal.pajang_balance_moderation h
    where (h.person, h.day, h.slot) = (v.member, v.day, v.slot));
revoke all on pajang_private.visible_balance_votes from public, anon, authenticated, service_role;

-- Keep the deployed authorization, publication windows, masking, writes and
-- pagination. Only public reading sources change. A member's own stored choice
-- stays available for editing/filtering; it does not contribute to public
-- tallies or compatibility while hidden. The stored-kind calendar and past
-- questions' own answered/myChoice checks also deliberately retain raw reads.
do $migration$
declare
  item record;
  definition text;
  patched text;
  reads integer;
  own_reads text[];
begin
  for item in select * from (values
    ('pajang_private.balance_state(uuid,date)', 4,
      'select choice,skipped,reason,at from pajang_private[.]balance_votes[[:space:]]+where day=p_day and member=p_actor'),
    ('pajang_private.balance_state(uuid,date,text)', 4,
      'select choice,skipped,reason,at from pajang_private[.]balance_votes[[:space:]]+where day=p_day and slot=p_slot and member=p_actor'),
    ('public.pajang_balance_feed(text,text,text,integer,text)', 2,
      'select choice into mychoice from pajang_private[.]balance_votes[[:space:]]+where day=today and slot=target_slot and member=actor and not skipped'),
    ('public.pajang_balance_signal(uuid,date,text,text)', 2,
      'select from pajang_private[.]balance_votes where day=target and slot=target_slot and member=actor and not skipped'),
    ('public.pajang_pick_days(integer)', 3,
      'select v[.]choice,v[.]skipped,v[.]reason into mine_choice,mine_skip,mine_reason[[:space:]]+from pajang_private[.]balance_votes v[[:space:]]+where v[.]day=cursor_day and v[.]slot=cursor_slot and v[.]member=actor'),
    ('public.pajang_pick_day(date,text,text,text,text,integer)', 3,
      'select choice into mychoice from pajang_private[.]balance_votes[[:space:]]+where day=target and slot=balance_slot and member=actor and not skipped'),
    ('pajang_private.balance_match_rows(uuid)', 2, null),
    ('public.pajang_match_people(text,text,integer,integer)', 1, null),
    ('pajang_private.recent_member(uuid,integer)', 1, null)
  ) as expected(signature, read_count, own_pattern) loop
    if to_regprocedure(item.signature) is null then
      raise exception 'missing_pajang_balance_function: %', item.signature;
    end if;
    definition := pg_get_functiondef(to_regprocedure(item.signature));
    select count(*) into reads from regexp_matches(definition,
      '\m(from|join)\M[[:space:]]+pajang_private[.]balance_votes\M', 'gi');
    if reads <> item.read_count then
      raise exception 'unexpected_pajang_balance_reads: % (%)', item.signature, reads;
    end if;
    patched := regexp_replace(definition,
      '(\m(?:from|join)\M[[:space:]]+)pajang_private[.]balance_votes\M',
      '\1pajang_private.visible_balance_votes', 'gi');
    if item.own_pattern is not null then
      select array_agg(m[1]) into own_reads from regexp_matches(definition, '(' || item.own_pattern || ')', 'g') m;
      if coalesce(cardinality(own_reads), 0) <> 1 then
        raise exception 'unexpected_pajang_own_balance_read: %', item.signature;
      end if;
      patched := replace(patched,
        replace(own_reads[1], 'pajang_private.balance_votes', 'pajang_private.visible_balance_votes'),
        own_reads[1]);
    end if;
    execute patched;
  end loop;
end;
$migration$;

-- Send catalog text with member rows as well as the editor: static client
-- bundles must not keep showing an older choice label after an admin edit.
do $migration$
declare
  item record;
  definition text;
begin
  for item in select * from (values
    ('public.pajang_balance_feed(text,text,text,integer,text)',
      $old$'questionIndex',pajang_private.pajang_balance_index(today),$old$,
      $new$'questionIndex',pajang_private.pajang_balance_index(today),
    'question',(select jsonb_build_object('index',c.question_index,'kind',c.kind,
      'category',c.category,'prompt',c.prompt,'choices',to_jsonb(c.choices))
      from pajang_private.balance_catalog c where c.question_index=pajang_private.pajang_balance_index(today)),$new$),
    ('public.pajang_pick_days(integer)',
      $old$'questionIndex',widx,'question',coalesce(wprompt,''),'count',others,'mine',wmine$old$,
      $new$'questionIndex',widx,'question',coalesce(wprompt,''),
              'choiceLabels',(select to_jsonb(c.choices) from pajang_private.balance_catalog c where c.question_index=widx),
              'count',others,'mine',wmine$new$),
    ('public.pajang_pick_day(date,text,text,text,text,integer)',
      $old$'questionIndex',case when w.kind='balance' then pajang_private.pajang_balance_index(target) end,$old$,
      $new$'questionIndex',case when w.kind='balance' then pajang_private.pajang_balance_index(target) end,
      'choiceLabels',case when w.kind='balance' then (select to_jsonb(c.choices)
        from pajang_private.balance_catalog c where c.question_index=pajang_private.pajang_balance_index(target)) end,$new$)
  ) as expected(signature, old_part, new_part) loop
    definition := pg_get_functiondef(to_regprocedure(item.signature));
    if (length(definition) - length(replace(definition, item.old_part, ''))) / length(item.old_part) <> 1 then
      raise exception 'unexpected_pajang_catalog_payload: %', item.signature;
    end if;
    execute replace(definition, item.old_part, item.new_part);
  end loop;
end;
$migration$;

-- Cached admin clients treat every legacy row as an open answer. Keep that RPC
-- unchanged so a choice at the same person/day/slot cannot target another row.
create function ojjuda_admin_internal.pajang_answers_with_choices(
  p_query text default '', p_status text default 'all', p_limit integer default 30, p_offset integer default 0
) returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  actor uuid := ojjuda_admin_internal.pajang_require_admin();
  needle text;
  result jsonb;
  ids text[];
begin
  perform ojjuda_admin_internal.pajang_check_page(p_query, p_status, p_limit, p_offset);
  needle := lower(btrim(p_query));
  with answers as (
    select 'question'::text as content_kind,
      a.person, a.day, a.slot, p.name, a.question_prompt as question, a.body, a.at, a.archived,
      coalesce((to_jsonb(a)->>'publication_window_days')::integer, 365) as publication_window_days,
      h.person is not null as hidden, h.hidden_at, coalesce(h.reason, '') as reason,
      null::integer as choice, null::text as choice_label, null::integer as question_index
    from pajang_private.answers a join pajang_private.people p on p.id = a.person
    left join ojjuda_admin_internal.pajang_answer_moderation h
      on (h.person, h.day, h.slot) = (a.person, a.day, a.slot)
    union all
    select 'balance', v.member, v.day, v.slot, p.name, c.prompt, v.reason,
      floor(extract(epoch from v.at) * 1000)::bigint, true, 365,
      h.person is not null, h.hidden_at, coalesce(h.reason, ''),
      v.choice, c.choices[v.choice + 1], v.question_index
    from pajang_private.balance_votes v join pajang_private.people p on p.id = v.member
    left join pajang_private.balance_catalog c on c.question_index = v.question_index
    left join ojjuda_admin_internal.pajang_balance_moderation h
      on (h.person, h.day, h.slot) = (v.member, v.day, v.slot)
    where not v.skipped
  ), filtered as materialized (
    select * from answers a
    where (p_status = 'all' or (p_status = 'hidden') = a.hidden)
      and (needle = '' or strpos(lower(a.name || ' ' || coalesce(a.question, '') || ' ' || a.body
        || ' ' || coalesce(a.choice_label, '')), needle) > 0 or a.person::text = needle)
  ), page as (
    select * from filtered order by at desc, person desc, day desc, slot desc, content_kind desc
      limit p_limit offset p_offset
  )
  select jsonb_build_object('items', coalesce((select jsonb_agg(to_jsonb(p)
      order by p.at desc, p.person desc, p.day desc, p.slot desc, p.content_kind desc) from page p), '[]'::jsonb),
    'total_count', (select count(*) from filtered)) into result;
  select array_agg('pajang:' || case when x->>'content_kind' = 'balance' then 'balance' else 'answer' end
    || ':' || (x->>'person') || ':' || (x->>'day') || ':' || (x->>'slot'))
    into ids from jsonb_array_elements(result->'items') x;
  if coalesce(cardinality(ids), 0) > 0 then
    insert into ojjuda_trash_internal.access_log(admin_id, item_ids) values (actor, ids);
  end if;
  return result;
end;
$function$;

create function public.admin_pajang_answers_with_choices(
  p_query text default '', p_status text default 'all', p_limit integer default 30, p_offset integer default 0
) returns jsonb language sql security invoker set search_path = '' as $function$
  select ojjuda_admin_internal.pajang_answers_with_choices(p_query, p_status, p_limit, p_offset);
$function$;

create or replace function ojjuda_admin_internal.pajang_moderate(
  p_kind text, p_action text, p_person uuid default null, p_day date default null,
  p_slot text default null, p_message_id uuid default null, p_reason text default ''
) returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  actor uuid := ojjuda_admin_internal.pajang_require_admin();
  reason text := btrim(p_reason);
  item_id text;
  changed integer;
begin
  if p_kind is null or p_kind not in ('answer', 'balance', 'message')
    or p_action is null or p_action not in ('hide', 'restore')
    or reason is null or char_length(reason) not between 2 and 200 then
    raise exception 'invalid_pajang_moderation' using errcode = '22023';
  end if;
  if p_kind in ('answer', 'balance') then
    if p_person is null or p_day is null or not isfinite(p_day)
      or p_slot is null or p_slot not in ('am', 'pm') or p_message_id is not null then
      raise exception 'invalid_pajang_moderation_target' using errcode = '22023';
    end if;
    if p_kind = 'balance' then
      perform 1 from pajang_private.balance_votes v
        where (v.member, v.day, v.slot) = (p_person, p_day, p_slot)
          and (not v.skipped or p_action = 'restore') for update;
      if not found then raise exception 'pajang_item_not_found' using errcode = 'P0002'; end if;
      if p_action = 'hide' then
        insert into ojjuda_admin_internal.pajang_balance_moderation(person, day, slot, hidden_by, reason)
          values (p_person, p_day, p_slot, actor, reason) on conflict do nothing;
      else
        delete from ojjuda_admin_internal.pajang_balance_moderation h
          where (h.person, h.day, h.slot) = (p_person, p_day, p_slot);
      end if;
    else
      perform 1 from pajang_private.answers a
        where (a.person, a.day, a.slot) = (p_person, p_day, p_slot) for update;
      if not found then raise exception 'pajang_item_not_found' using errcode = 'P0002'; end if;
      if p_action = 'hide' then
        insert into ojjuda_admin_internal.pajang_answer_moderation(person, day, slot, hidden_by, reason)
          values (p_person, p_day, p_slot, actor, reason) on conflict do nothing;
      else
        delete from ojjuda_admin_internal.pajang_answer_moderation h
          where (h.person, h.day, h.slot) = (p_person, p_day, p_slot);
      end if;
    end if;
    get diagnostics changed = row_count;
    item_id := 'pajang:' || p_kind || ':' || p_person || ':' || p_day || ':' || p_slot;
  else
    if p_message_id is null or p_person is not null or p_day is not null or p_slot is not null then
      raise exception 'invalid_pajang_moderation_target' using errcode = '22023';
    end if;
    perform 1 from pajang_private.messages m where m.id = p_message_id for update;
    if not found then raise exception 'pajang_item_not_found' using errcode = 'P0002'; end if;
    if p_action = 'hide' then
      insert into ojjuda_admin_internal.pajang_message_moderation(message_id, hidden_by, reason)
        values (p_message_id, actor, reason) on conflict do nothing;
    else
      delete from ojjuda_admin_internal.pajang_message_moderation h where h.message_id = p_message_id;
    end if;
    get diagnostics changed = row_count;
    item_id := 'pajang:message:' || p_message_id;
  end if;
  insert into ojjuda_trash_internal.access_log(admin_id, item_ids, action, reason)
    values (actor, array[item_id], p_action, reason);
  if changed > 0 then
    insert into public.admin_log(admin_id, action, target, detail)
      values (actor, 'pajang_' || p_kind || '_' || p_action, item_id,
        jsonb_build_object('service', 'pajang', 'kind', p_kind, 'hidden', p_action = 'hide', 'reason', reason));
  end if;
  return jsonb_build_object('ok', true, 'kind', p_kind, 'hidden', p_action = 'hide');
end;
$function$;

-- New clients opt into the combined queue. The old answer-only RPC and its
-- grants are untouched. Explicitly close permissive installation defaults.
revoke all on function ojjuda_admin_internal.pajang_answers_with_choices(text,text,integer,integer),
  ojjuda_admin_internal.pajang_moderate(text,text,uuid,date,text,uuid,text),
  public.admin_pajang_answers_with_choices(text,text,integer,integer),
  public.admin_pajang_moderate(text,text,uuid,date,text,uuid,text)
  from public, anon, authenticated, service_role;
grant execute on function ojjuda_admin_internal.pajang_answers_with_choices(text,text,integer,integer),
  ojjuda_admin_internal.pajang_moderate(text,text,uuid,date,text,uuid,text),
  public.admin_pajang_answers_with_choices(text,text,integer,integer),
  public.admin_pajang_moderate(text,text,uuid,date,text,uuid,text) to authenticated;

comment on function public.admin_pajang_answers_with_choices(text,text,integer,integer) is
  'Current administrators only. Lists open-question and non-skipped balance answers, including hidden rows. content_kind distinguishes the independent keys; at is epoch milliseconds, body is the answer or balance reason, reason is the moderation reason.';
comment on function public.admin_pajang_moderate(text,text,uuid,date,text,uuid,text) is
  'Current administrators only. Hides/restores an answer, balance answer or message without changing its original content or author settings. Requires a 2-200 character reason and records access plus state changes in the existing audit logs.';
notify pgrst, 'reload schema';
