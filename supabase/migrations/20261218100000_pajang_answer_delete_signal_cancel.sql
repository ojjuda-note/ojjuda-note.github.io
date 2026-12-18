begin;

-- Retain only a daily usage count, not a cancelled recipient or message.
-- Cancellation must not restore either the free allowance or paid balance.
create table pajang_private.cancelled_signal_usage(
  person uuid not null references pajang_private.people(id) on delete cascade,
  day date not null,
  used integer not null check(used>0),
  primary key(person,day)
);
alter table pajang_private.cancelled_signal_usage enable row level security;
revoke all on pajang_private.cancelled_signal_usage from public,anon,authenticated;

create function pajang_private.signal_used(p_actor uuid,p_day date)
returns bigint language sql stable set search_path='' as $$
  select (select count(*) from pajang_private.signals where src=p_actor and day=p_day)
    + coalesce((select used from pajang_private.cancelled_signal_usage where person=p_actor and day=p_day),0);
$$;
revoke all on function pajang_private.signal_used(uuid,date) from public,anon,authenticated;

create or replace function pajang_private.signal_quota(p_user uuid,p_day date)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('freeRemaining',q.free_left,'paidRemaining',q.paid_left,
    'remaining',q.free_left+q.paid_left,'purchasingEnabled',
    exists(select from pajang_private.signal_packs where enabled and price is not null))
  from (select greatest(0,3-coalesce((select sum(pajang_private.signal_used(p.id,p_day))
      from pajang_private.people p where p.owner_id=p_user),0)) as free_left,
    coalesce((select b.paid_remaining from pajang_private.signal_balances b where b.user_id=p_user),0) as paid_left) q;
$$;

-- Preserve the live functions, including their non-public matching logic;
-- replace only the quota reads. Fail the entire migration on source drift.
do $patch$
declare
  r record; before_sql text; after_sql text;
  pair_lock constant text:='perform pg_advisory_xact_lock(hashtextextended(least(actor,p_peer)::text||greatest(actor,p_peer)::text,126));';
begin
  for r in select * from (values
    ('pajang_private.member_before_current_replacement(text,jsonb)','mine.id',2,false),
    ('public.pajang_balance_signal(uuid,date,text,text)','actor',2,true),
    ('public.pajang_intro_signal(uuid,text)','actor',2,true),
    ('public.pajang_match_signal(uuid,text,integer)','actor',2,true),
    ('pajang_assessment_internal.send_signal(uuid,uuid,text)','actor',1,false),
    ('public.pajang_balance_feed(text,text,text,integer,text)','actor',1,false)
  ) as x(signature,actor,expected,owner_lock) loop
    before_sql:=pg_get_functiondef(r.signature::regprocedure);
    after_sql:=replace(before_sql,
      '(select count(*) from pajang_private.signals where src='||r.actor||' and day=today)',
      'pajang_private.signal_used('||r.actor||',today)');
    if r.actor='mine.id' then
      after_sql:=replace(after_sql,'select count(*) into lim from pajang_private.signals where src=mine.id and day=today;',
        'select pajang_private.signal_used(mine.id,today) into lim;');
    end if;
    if (length(after_sql)-length(replace(after_sql,'pajang_private.signal_used(','')))/length('pajang_private.signal_used(')<>r.expected then
      raise exception 'Signal quota source changed: %',r.signature;
    end if;
    if r.owner_lock then
      if strpos(after_sql,pair_lock)=0 then raise exception 'Signal lock source changed: %',r.signature; end if;
      after_sql:=replace(after_sql,pair_lock,'perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,125));'||E'\n  '||pair_lock);
    end if;
    execute after_sql;
  end loop;
  for r in select * from (values
    ('public.pajang_answer_feed(jsonb)','viewer'),
    ('public.pajang_discovery_feed(jsonb,text,text,text)','viewer.id')
  ) as x(signature,actor) loop
    before_sql:=pg_get_functiondef(r.signature::regprocedure);
    after_sql:=replace(before_sql,'select greatest(0,3-count(*)) into available from pajang_private.signals where src='||r.actor||' and day=today;',
      'select greatest(0,3-pajang_private.signal_used('||r.actor||',today)) into available;');
    if after_sql=before_sql then raise exception 'Signal feed quota source changed: %',r.signature; end if;
    execute after_sql;
  end loop;
  for r in select * from (values
    ('pajang_private.balance_state(uuid,date)',1),
    ('pajang_private.balance_state(uuid,date,text)',2)
  ) as x(signature,expected) loop
    before_sql:=pg_get_functiondef(r.signature::regprocedure);
    after_sql:=regexp_replace(before_sql,
      $pattern$\(select count\(\*\) from pajang_private.signals[[:space:]]+where src=p_actor and day=\(now\(\) at time zone 'Asia/Seoul'\)::date\)$pattern$,
      $replacement$pajang_private.signal_used(p_actor,(now() at time zone 'Asia/Seoul')::date)$replacement$,'g');
    if (length(after_sql)-length(replace(after_sql,'pajang_private.signal_used(','')))/length('pajang_private.signal_used(')<>r.expected then
      raise exception 'Balance quota source changed: %',r.signature;
    end if;
    execute after_sql;
  end loop;
end
$patch$;

create function public.pajang_answer_delete(p_person uuid,p_day date,p_slot text,p_question text,p_body text,p_replacement uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare consumer uuid:=ojjuda_restaurants_internal.require_member();
begin
  perform pg_advisory_xact_lock(hashtextextended(consumer::text,125));
  if p_person is null or not exists(select from pajang_private.people where id=p_person and owner_id=consumer) then
    raise exception '회원 정보가 바뀌었어요. 다시 열어 주세요.' using errcode='42501';
  end if;
  if p_day is null or p_slot is null or p_slot not in ('am','pm') or p_question is null or p_body is null then
    raise exception '삭제할 답변을 다시 선택해 주세요.' using errcode='22023';
  end if;
  if p_replacement is null then
    delete from pajang_private.answers where person=p_person and day=p_day and slot=p_slot
      and question_prompt=p_question and body=p_body;
  else
    delete from pajang_private.superseded_answers where replacement_id=p_replacement
      and person=p_person and day=p_day and slot=p_slot and question_prompt=p_question and body=p_body;
  end if;
  if not found then
    raise exception '답변이 바뀌었거나 이미 삭제됐어요. 목록을 다시 열어 주세요.' using errcode='PT409';
  end if;
  return public.pajang_member('state');
end;
$$;
revoke all on function public.pajang_answer_delete(uuid,date,text,text,text,uuid) from public,anon;
grant execute on function public.pajang_answer_delete(uuid,date,text,text,text,uuid) to authenticated;

create function public.pajang_signal_cancel(p_person uuid,p_peer uuid,p_at bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare consumer uuid:=ojjuda_restaurants_internal.require_member(); sent_day date;
begin
  perform pg_advisory_xact_lock(hashtextextended(consumer::text,125));
  if p_person is null or not exists(select from pajang_private.people where id=p_person and owner_id=consumer) then
    raise exception '회원 정보가 바뀌었어요. 다시 열어 주세요.' using errcode='42501';
  end if;
  if p_peer is null or p_peer=p_person or p_at is null then
    raise exception '취소할 신호를 다시 선택해 주세요.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(least(p_person,p_peer)::text||greatest(p_person,p_peer)::text,126));
  if exists(select from pajang_private.signals where src=p_peer and dst=p_person) then
    raise exception '이미 대화가 연결된 신호는 취소할 수 없어요.' using errcode='PT409';
  end if;
  delete from pajang_private.signals where src=p_person and dst=p_peer and at=p_at returning day into sent_day;
  if not found then
    if exists(select from pajang_private.signals where src=p_person and dst=p_peer) then
      raise exception '신호가 바뀌었어요. 목록을 다시 열어 주세요.' using errcode='PT409';
    end if;
    return public.pajang_member('state');
  end if;
  if sent_day=(now() at time zone 'Asia/Seoul')::date then
    insert into pajang_private.cancelled_signal_usage(person,day,used) values(p_person,sent_day,1)
      on conflict(person,day) do update set used=cancelled_signal_usage.used+1;
  end if;
  delete from pajang_private.cancelled_signal_usage where person=p_person and day<(now() at time zone 'Asia/Seoul')::date;
  return public.pajang_member('state');
end;
$$;
revoke all on function public.pajang_signal_cancel(uuid,uuid,bigint) from public,anon;
grant execute on function public.pajang_signal_cancel(uuid,uuid,bigint) to authenticated;

commit;
