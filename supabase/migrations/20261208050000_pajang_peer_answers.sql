-- 파장: 상대 프로필에서 그 사람이 남긴 공개 답변을 한 번에 읽는다.
--
-- 지금까지 상대의 답변은 울림의 그 날 장이나 신호를 보낼 때 고른 한 답변으로만
-- 보였다. 프로필에서 그 사람이 남긴 질문 답변(주관식)과 선택 질문(객관식 선택 +
-- 한 줄 속마음)을 최신순으로 읽을 수 있게 한다.
--
-- 공개 범위는 지금의 규칙을 그대로 쓴다. 새로 공개되는 내용은 없다.
--   · 공개 기간이 남은 답변만 (pajang_private.answer_is_visible)
--   · 관리자가 숨긴 답변은 나오지 않는다 (pajang_private.visible_answers)
--   · 차단 관계면 프로필 자체를 열지 않는다 (pajang_private.clear_pair)
--   · 아직 열리지 않은 창의 선택은 읽지 않는다 ((day,slot) <= (today,active.slot))
--   · 프로필을 열 수 있는 조건(공개 답변이 있거나 서로 신호가 있음)도 그대로다
--
-- 새 표·권한을 만들지 않고 읽기 함수 하나만 더한다.
set local lock_timeout = '5s';

create or replace function public.pajang_peer_answers(
  p_peer uuid,
  p_limit integer default 24,
  p_offset integer default 0
) returns jsonb
language plpgsql stable security definer set search_path='' as $function$
declare
  actor uuid := pajang_private.balance_actor();
  today date := (now() at time zone 'Asia/Seoul')::date;
  active record;
  floor_day date := greatest(today-364,date '2026-11-17');
  total integer;
  page jsonb;
begin
  if p_peer is null then
    raise exception '프로필을 확인해 주세요.' using errcode='22023';
  end if;
  if p_limit is null or p_limit<1 or p_limit>60
    or p_offset is null or p_offset<0 or p_offset>2000 then
    raise exception '목록 범위를 확인해 주세요.' using errcode='22023';
  end if;
  select * into active from pajang_private.answer_window(clock_timestamp());
  -- A peer's profile is readable on the same terms as its preferences: no block,
  -- and something already shared (a published answer or a signal either way).
  if p_peer<>actor and not (
    exists(select from pajang_private.people p where p.id=p_peer)
    and pajang_private.clear_pair(actor,p_peer)
    and (
      exists(select from pajang_private.visible_answers a
        where a.person=p_peer and a.question_prompt is not null
          and pajang_private.answer_is_visible(a.day,a.slot,a.archived,today,active.slot,
            a.publication_window_days,a.at))
      or exists(select from pajang_private.signals s
        where (s.src=actor and s.dst=p_peer) or (s.src=p_peer and s.dst=actor))
    )
  ) then
    raise exception '이 프로필은 더 이상 볼 수 없어요.' using errcode='42501';
  end if;

  with rows as (
    select a.day,a.slot,'question'::text as kind,a.question_prompt as question,
      '{}'::text[] as choices,null::integer as choice,''::text as reason,
      coalesce(a.body,'') as body,a.at as written_at
    from pajang_private.visible_answers a
    where a.person=p_peer and a.question_prompt is not null
      and a.day between floor_day and today
      and pajang_private.answer_is_visible(a.day,a.slot,a.archived,today,active.slot,
        a.publication_window_days,a.at)
    union all
    -- An answer keeps milliseconds; a choice keeps when it was made. Both are
    -- read as milliseconds so one list can hold either row.
    select v.day,v.slot,'balance'::text,coalesce(c.prompt,''),
      coalesce(c.choices,'{}'::text[]),v.choice,coalesce(v.reason,''),'',
      floor(extract(epoch from v.at)*1000)::bigint
    from pajang_private.balance_votes v
    left join pajang_private.balance_catalog c on c.question_index=v.question_index
    where v.member=p_peer and not v.skipped
      and v.day between floor_day and today
      and (v.day,v.slot)<=(today,active.slot)
  ), listed as (
    select r.day,r.slot,r.kind,
      jsonb_build_object('day',r.day,'slot',r.slot,'kind',r.kind,
        'question',r.question,'choices',to_jsonb(r.choices),'choice',r.choice,
        'reason',r.reason,'body',r.body,'at',r.written_at) as item
    from rows r
    order by r.day desc,r.slot desc,r.kind
    limit p_limit offset p_offset
  )
  select (select count(*)::integer from rows),
    coalesce((select jsonb_agg(l.item order by l.day desc,l.slot desc,l.kind) from listed l),'[]'::jsonb)
  into total,page;

  return jsonb_build_object('items',page,'total',total,
    'next',case when total>p_offset+jsonb_array_length(page)
      then p_offset+jsonb_array_length(page) end);
end;
$function$;
revoke all on function public.pajang_peer_answers(uuid,integer,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.pajang_peer_answers(uuid,integer,integer) to authenticated;

comment on function public.pajang_peer_answers(uuid,integer,integer) is
  'One page of a peer''s published answers, newest first: every open-question answer and every balance choice with its one-line heart that the caller may already read. Publication window, moderation, block and unopened-window rules are unchanged.';
