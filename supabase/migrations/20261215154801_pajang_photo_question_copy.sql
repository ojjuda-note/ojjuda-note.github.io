-- Owner-requested copy correction for the unanswered 2026-12-16 AM question.
-- The authored catalog ID changes; published snapshots and existing answers stay intact.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '20s';
select pg_advisory_xact_lock(72623061020428::bigint);
lock table pajang_private.people in access exclusive mode;
lock table pajang_private.answers,
  pajang_private.answer_likes,
  pajang_private.answer_location_anchors,
  pajang_private.balance_votes,
  ojjuda_admin_internal.pajang_answer_moderation in share row exclusive mode;
lock table pajang_private.personality_question_catalog,
  pajang_private.question_edits in share row exclusive mode;

do $copy$
declare
  correction_key constant text := '2026-12-16-am-photo-copy-20185';
  target_day constant date := date '2026-12-16';
  target_slot constant text := 'am';
  old_id constant integer := 20185;
  new_id constant integer := 40074;
  old_prompt constant text := '친구가 내 사진을 올리기 전에 무엇을 확인해 주면 좋겠나요?';
  new_prompt constant text := '친구가 내 사진을 SNS에 올리기 전에, 어떻게 해 주면 좋겠어요?';
  old_samples constant text[] := array[
    '어떤 사진인지 먼저 보여 주면 좋겠어요.',
    '누가 보는 곳인지 알려 주면 좋아요.',
    '얼굴이 나온 사진만 물어봐 주면 돼요.'
  ];
  new_samples constant text[] := array[
    '사진을 먼저 보여 주고 허락을 받았으면 해요.',
    '제 얼굴이 나온 사진만 물어봐 주면 돼요.',
    '친한 친구라면 굳이 물어보지 않아도 괜찮아요.'
  ];
  prior pajang_private.question_replacements;
  original pajang_private.personality_question_catalog;
  original_snapshot jsonb;
  old_question jsonb;
  new_question jsonb;
  instant timestamptz := clock_timestamp();
  window_now record;
  frontier record;
  used_source record;
  replace_live boolean;
begin
  select * into prior from pajang_private.question_replacements r
    where r.request_key = correction_key;
  if found then
    if (prior.day, prior.slot, prior.kind) is distinct from (target_day, target_slot, 'question')
      or prior.previous_question->>'id' is distinct from old_id::text
      or prior.question->>'id' is distinct from new_id::text
      or prior.question#>>'{q,0}' is distinct from new_prompt
      or prior.question->'answers' is distinct from to_jsonb(new_samples) then
      raise exception 'The correction request key already describes another change';
    end if;
    return;
  end if;

  select * into strict window_now from pajang_private.answer_window(instant);
  select * into strict frontier from pajang_private.question_exposed_frontier(instant);
  replace_live := (window_now.day, window_now.slot) = (target_day, target_slot);
  select a.question into original_snapshot from pajang_private.question_assignments a
    where (a.day, a.slot, a.kind) = (target_day, target_slot, 'question');

  -- A later database rebuild updates the catalog without rewriting old public windows.
  if not replace_live and not exists(select from pajang_private.personality_question_catalog where id = old_id)
    and exists(select from pajang_private.personality_question_catalog
      where id = new_id and prompt = new_prompt and samples = new_samples) then
    return;
  end if;
  select * into strict original from pajang_private.personality_question_catalog where id = old_id;
  if (original.prompt, original.samples, original.ordinal, original.category)
    is distinct from (old_prompt, old_samples, 22, 'boundaries') then
    raise exception 'The source question changed; copy correction cancelled';
  end if;
  if exists(select from pajang_private.question_edits where id in (old_id, new_id) or delivery_id = new_id)
    or exists(select from pajang_private.personality_question_catalog where id = new_id)
    or exists(select from pajang_private.relationship_question_catalog where id = new_id)
    or exists(select from pajang_private.question_catalog where id = new_id)
    or exists(select from pajang_private.question_assignments where source_key = 'question:' || new_id::text)
    or exists(select from pajang_private.question_used_keys
      where key_kind = 'source' and key_value = 'question:' || new_id::text)
    or pajang_private.question_prompt_conflict(new_prompt, null) then
    raise exception 'The replacement identity or wording is already in use';
  end if;
  if exists(select from pajang_private.answers where question_prompt = old_prompt) then
    raise exception 'The source question has answers; preserve them before changing this question';
  end if;

  old_question := pajang_private.assigned_question(target_day, target_slot, 'question');
  if replace_live then
    if pajang_private.pajang_window_kind(target_day, target_slot) is distinct from 'question'
      or old_question->>'id' is distinct from old_id::text
      or old_question#>>'{q,0}' is distinct from old_prompt
      or old_question->'answers' is distinct from to_jsonb(old_samples)
      or exists(select from pajang_private.answers where (day, slot) = (target_day, target_slot))
      or exists(select from pajang_private.answer_likes where (day, slot) = (target_day, target_slot))
      or exists(select from pajang_private.answer_location_anchors where (day, slot) = (target_day, target_slot))
      or exists(select from pajang_private.balance_votes where (day, slot) = (target_day, target_slot))
      or exists(select from ojjuda_admin_internal.pajang_answer_moderation where (day, slot) = (target_day, target_slot)) then
      raise exception 'The current question or its responses changed; correction cancelled';
    end if;
  end if;

  perform pajang_private.freeze_question_assignments(instant);
  new_question := jsonb_build_object(
    'id', new_id, 'catalogId', new_id, 'kind', 'question', 'label', '성향',
    'q', jsonb_build_array(new_prompt), 'answers', to_jsonb(new_samples));
  update pajang_private.personality_question_catalog
    set id = new_id, prompt = new_prompt, samples = new_samples
    where id = old_id;

  if replace_live then
    insert into pajang_private.question_replacements(
      request_key, day, slot, kind, previous_question, question, reason)
    values(correction_key, target_day, target_slot, 'question', old_question, new_question,
      '운영자 요청: 현재 질문을 자연스러운 문구와 예시로 교체. 기존 고정 배정과 원문 보존.');
    perform pajang_private.remember_question(target_day, target_slot, 'question', new_question);
  else
    select first_day, first_slot into used_source from pajang_private.question_used_keys
      where key_kind = 'source' and key_value = 'question:' || old_id::text;
    if found then
      perform pajang_private.remember_question(
        used_source.first_day, used_source.first_slot, 'question', new_question);
    end if;
  end if;
  if exists(select from pajang_private.question_assignments
    where source_key = 'question:' || old_id::text and not frozen) then
    perform pajang_private.replenish_question_assignments(true);
  end if;

  if replace_live and (
    pajang_private.assigned_question(target_day, target_slot, 'question') is distinct from new_question
    or (select a.question from pajang_private.question_assignments a
      where (a.day, a.slot, a.kind) = (target_day, target_slot, 'question')) is distinct from original_snapshot
    or not exists(select from pajang_private.managed_questions
      where id = new_id and prompt = new_prompt and samples = new_samples)) then
    raise exception 'Current question, catalog, or original snapshot verification failed';
  end if;
  perform pajang_private.assert_question_frontier(frontier.day, frontier.slot);
end;
$copy$;
commit;
