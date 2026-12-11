-- Preserve existing RPC signatures and ACLs. Add aggregate support counts and
-- audit only successful changes. No historical records are synthesized.
begin;

CREATE OR REPLACE FUNCTION public.admin_overview()
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  day_start timestamptz := date_trunc('day',now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  day_end timestamptz := (date_trunc('day',now() at time zone 'Asia/Seoul')+interval '1 day') at time zone 'Asia/Seoul';
begin
  if auth.uid() is null or public.is_admin() is not true then
    raise exception 'not_admin' using errcode='42501';
  end if;
  return json_build_object(
    'users', (select count(*) from auth.users u
      where not exists(select 1 from public.user_private v where v.user_id=u.id and v.banned_until>now())),
    'users_today', (select count(*) from auth.users u
      where u.created_at>=day_start and u.created_at<day_end and not exists(
        select 1 from public.user_private v where v.user_id=u.id and v.banned_until>now())),
    'reports_open', (select count(*) from public.reports where status='open'),
    'feedback_open', (select count(*) from public.feedback where status='open'),
    'support_open', (select count(*) from public.feedback where status='open')
      + (select count(*) from ojjuda_note_internal.inquiries where status='open'),
    'errors_24h', (select count(*) from public.client_errors where created_at>now()-interval '1 day'),
    'charges_today', (select count(*) from public.coin_charges where created_at>=day_start),
    'banned', (select count(*) from auth.users u join public.user_private v on v.user_id=u.id
      where v.banned_until>now())
  );
end;
$function$;

create or replace function public.admin_set_report(report_id bigint, st text)
returns void
language plpgsql security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or public.is_admin() is not true then
    raise exception 'not_admin' using errcode='42501';
  end if;
  update public.reports r set status=st
    where r.id=report_id and st in ('open','reviewed','actioned')
      and r.status is distinct from st;
  if found then
    perform public.admin_note('report_status', null, report_id::text, jsonb_build_object('service','common','status',st));
  end if;
end;
$function$;

create or replace function public.admin_set_feedback(feedback_id bigint, st text)
returns void
language plpgsql security definer
set search_path = ''
as $function$
declare chosen_service text;
begin
  if auth.uid() is null or public.is_admin() is not true then
    raise exception 'not_admin' using errcode='42501';
  end if;
  update public.feedback f set status=st
    where f.id=feedback_id and st in ('open','done') and f.status is distinct from st
    returning ojjuda_admin_internal.feedback_service(f.screen) into chosen_service;
  if found then
    perform public.admin_note('feedback_status',null,feedback_id::text,
      jsonb_build_object('service',chosen_service,'status',st));
  end if;
end;
$function$;

create or replace function public.photo_set_status(p_id uuid, p_status text)
returns void
language plpgsql security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or public.photo_is_admin() is not true then
    raise exception 'not allowed' using errcode='42501';
  end if;
  if p_status is null or p_status not in ('pending','approved','rejected','hidden') then
    raise exception 'bad status';
  end if;
  update public.photo_stages p set status=p_status
    where p.id=p_id and p.status is distinct from p_status;
  if found then
    perform public.admin_note('agit_photo_status',null,p_id::text,
      jsonb_build_object('service','agit','status',p_status));
  end if;
end;
$function$;

create or replace function public.admin_set_config(cfg_key text, cfg_value jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $function$
declare v_url text;
begin
  if auth.uid() is null or public.is_admin() is not true then
    raise exception 'not_admin' using errcode='42501';
  end if;
  if cfg_key is null or cfg_key not in ('notice','beta_free_charge','beta_charge_daily_limit',
      'chat_limit_10s','chat_limit_60s','chat_dup_60s','note_url') then
    raise exception 'unknown_key';
  end if;
  if cfg_key='note_url' then
    if jsonb_typeof(cfg_value)<>'string' then raise exception 'bad_url'; end if;
    v_url:=cfg_value #>> '{}';
    if v_url<>'' and (length(v_url)>300 or v_url !~ '^https://[^[:space:]<>"'']+$') then
      raise exception 'bad_url';
    end if;
  end if;
  insert into public.app_config as current_config(key,value,updated_at)
    values(cfg_key,cfg_value,now())
  on conflict(key) do update
    set value=excluded.value,updated_at=excluded.updated_at
    where current_config.value is distinct from excluded.value;
  if found then
    perform public.admin_note('config_update', null, cfg_key, jsonb_build_object('service','common'));
  end if;
end;
$function$;

create or replace function ojjuda_rewards_internal.set_first_visit_ju(p_amount integer)
returns void
language plpgsql security definer
set search_path = ''
as $function$
declare previous_value jsonb;
begin
  if auth.uid() is null or public.is_admin() is not true then
    raise exception 'not_admin' using errcode='42501';
  end if;
  if p_amount is null or p_amount not between 0 and 1000000 then
    raise exception 'invalid_first_visit_ju' using errcode='22023';
  end if;
  select c.value into previous_value from public.app_config c
    where c.key='first_visit_ju' for update;
  if not found then raise exception 'missing_first_visit_setting'; end if;
  if previous_value is not distinct from to_jsonb(p_amount) then return; end if;
  update public.app_config set value=to_jsonb(p_amount),updated_at=now()
    where key='first_visit_ju';
  perform public.admin_note('config_update', null, 'first_visit_ju', jsonb_build_object('service','common'));
end;
$function$;

create or replace function public.admin_banned_add(p_word text, p_category text default 'etc'::text)
returns json
language plpgsql security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or public.is_admin() is not true then
    raise exception 'not_admin' using errcode='42501';
  end if;
  if public.norm_text(p_word)='' then
    return json_build_object('ok',false,'reason','empty');
  end if;
  insert into public.banned_words as existing_word(word,category)
    values(trim(p_word),coalesce(nullif(p_category,''),'etc'))
    on conflict(word) do update set category=excluded.category
      where existing_word.category is distinct from excluded.category;
  if found then
    -- Text primary keys are intentionally not copied or hashed into audit data.
    perform public.admin_note('banned_word_save',null,'banned_words',jsonb_build_object('service','common'));
  end if;
  return json_build_object('ok',true);
end;
$function$;

create or replace function public.admin_banned_remove(p_word text)
returns json
language plpgsql security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or public.is_admin() is not true then
    raise exception 'not_admin' using errcode='42501';
  end if;
  delete from public.banned_words where word=p_word;
  if found then perform public.admin_note('banned_word_remove', null, 'banned_words', jsonb_build_object('service','common')); end if;
  return json_build_object('ok',true);
end;
$function$;

create or replace function public.admin_allow_add(p_phrase text)
returns json
language plpgsql security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or public.is_admin() is not true then
    raise exception 'not_admin' using errcode='42501';
  end if;
  insert into public.banned_allow(phrase) values(trim(p_phrase)) on conflict do nothing;
  if found then perform public.admin_note('allow_phrase_add', null, 'banned_allow', jsonb_build_object('service','common')); end if;
  return json_build_object('ok',true);
end;
$function$;

create or replace function public.admin_allow_remove(p_phrase text)
returns json
language plpgsql security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or public.is_admin() is not true then
    raise exception 'not_admin' using errcode='42501';
  end if;
  delete from public.banned_allow where phrase=p_phrase;
  if found then perform public.admin_note('allow_phrase_remove', null, 'banned_allow', jsonb_build_object('service','common')); end if;
  return json_build_object('ok',true);
end;
$function$;

create or replace function public.admin_base_toggle(p_word text, p_active boolean)
returns json
language plpgsql security definer
set search_path = ''
as $function$
declare desired boolean:=coalesce(p_active,true);
begin
  if auth.uid() is null or public.is_admin() is not true then
    raise exception 'not_admin' using errcode='42501';
  end if;
  update public.banned_base w set active=desired
    where w.word=p_word and w.active is distinct from desired;
  if found then
    perform public.admin_note('banned_base_toggle', null, 'banned_base', jsonb_build_object('service','common','active',desired));
  elsif not exists(select 1 from public.banned_base where word=p_word) then
    return json_build_object('ok',false,'reason','unknown');
  end if;
  return json_build_object('ok',true,'word',p_word,'active',desired);
end;
$function$;

CREATE OR REPLACE FUNCTION ojjuda_admin_internal.activity_label(p_action text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select case p_action
  when 'coins' then 'ZU 조정' when 'rename' then '닉네임 수정'
  when 'member_identity_edit' then '회원 정보 수정'
  when 'member_phone_emergency' then '회원 연락처 확인'
  when 'member_permanent_ban' then '회원 영구 이용 제한'
  when 'member_temporary_ban' then '회원 일시 이용 제한'
  when 'member_unban' then '회원 이용 제한 해제'
  when 'content_review_reviewed' then '콘텐츠 검토 완료'
  when 'group_feed_view' then '모임 게시물 확인'
  when 'group_reports_view' then '모임 신고 확인'
  when 'group_archive' then '모임 보관' when 'group_restore' then '모임 복원'
  when 'group_delete' then '모임 삭제'
  when 'guestbook_hide' then '방명록 숨김' when 'guestbook_unhide' then '방명록 다시 표시'
  when 'park_auto_card_active' then '공원 자동 카드 상태 변경'
  when 'archive_card' then '공원 카드 숨김' when 'unarchive_card' then '공원 카드 다시 표시'
  when 'restore_card' then '공원 카드 복원' when 'purge_card' then '공원 카드 영구 삭제'
  when 'delete_card' then '공원 카드 삭제'
  when 'archive_reply' then '공원 댓글 숨김' when 'unarchive_reply' then '공원 댓글 다시 표시'
  when 'purge_reply' then '공원 댓글 영구 삭제' when 'delete_reply' then '공원 댓글 삭제'
  when 'restore_reply' then '공원 댓글 복원'
  when 'risk_pass' then '공원 위험 검토 통과' when 'risk_hold' then '공원 위험 검토 보류'
  when 'resolve_report' then '신고 처리 완료' when 'dismiss_report' then '신고 종결'
  when 'reply_inquiry' then '문의 답변' when 'update_settings' then '운영 설정 수정'
  when 'pajang_answer_hide' then '파장 답변 숨김' when 'pajang_answer_restore' then '파장 답변 복원'
  when 'pajang_answer_unhide' then '파장 답변 다시 표시'
  when 'pajang_message_hide' then '파장 대화 숨김' when 'pajang_message_restore' then '파장 대화 복원'
  when 'pajang_message_unhide' then '파장 대화 다시 표시'
  when 'pajang_question_create' then '파장 질문 추가' when 'pajang_question_update' then '파장 질문 수정'
  when 'pajang_question_delete' then '파장 질문 삭제'
  when 'pajang_balance_question_create' then '파장 선택 질문 추가'
  when 'pajang_balance_question_update' then '파장 선택 질문 수정'
  when 'pajang_balance_question_delete' then '파장 선택 질문 삭제'
  when 'focus_reference_approve' then '포커스 참고 사진 승인'
  when 'focus_reference_reject' then '포커스 참고 사진 반려'
  when 'focus_detail_approve' then '포커스 수동 보정 학습 승인'
  when 'focus_detail_reject' then '포커스 수동 보정 학습 반려'
  when 'report_status' then '신고 상태 변경'
  when 'feedback_status' then '의견 상태 변경'
  when 'agit_photo_status' then '포토땅따먹기 상태 변경'
  when 'config_update' then '운영 설정 변경'
  when 'banned_word_save' then '금칙어 추가·분류 변경'
  when 'banned_word_remove' then '금칙어 삭제'
  when 'allow_phrase_add' then '예외 단어 추가'
  when 'allow_phrase_remove' then '예외 단어 삭제'
  when 'banned_base_toggle' then '기본 금칙어 상태 변경'
  else '운영 처리' end
$function$;

commit;
