-- Current production function definitions only; all test rows are synthetic.
-- Captured before the administrator 0.8 migration. No user data or secrets.

CREATE OR REPLACE FUNCTION public.admin_allow_add(p_phrase text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  insert into banned_allow (phrase) values (trim(p_phrase)) on conflict do nothing;
  return json_build_object('ok', true);
end $function$;

revoke all on function public.admin_allow_add(text) from public, anon, authenticated, service_role;

grant execute on function public.admin_allow_add(text) to authenticated,service_role;

CREATE OR REPLACE FUNCTION public.admin_allow_remove(p_phrase text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  delete from banned_allow where phrase = p_phrase;
  return json_build_object('ok', true);
end $function$;

revoke all on function public.admin_allow_remove(text) from public, anon, authenticated, service_role;

grant execute on function public.admin_allow_remove(text) to authenticated,service_role;

CREATE OR REPLACE FUNCTION public.admin_banned_add(p_word text, p_category text DEFAULT 'etc'::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  if norm_text(p_word) = '' then return json_build_object('ok', false, 'reason', 'empty'); end if;
  insert into banned_words (word, category) values (trim(p_word), coalesce(nullif(p_category, ''), 'etc')) on conflict (word) do update set category = excluded.category;
  return json_build_object('ok', true);
end $function$;

revoke all on function public.admin_banned_add(text,text) from public, anon, authenticated, service_role;

grant execute on function public.admin_banned_add(text,text) to authenticated,service_role;

CREATE OR REPLACE FUNCTION public.admin_banned_remove(p_word text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  delete from banned_words where word = p_word;
  return json_build_object('ok', true);
end $function$;

revoke all on function public.admin_banned_remove(text) from public, anon, authenticated, service_role;

grant execute on function public.admin_banned_remove(text) to authenticated,service_role;

CREATE OR REPLACE FUNCTION public.admin_base_toggle(p_word text, p_active boolean)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  update banned_base set active = coalesce(p_active, true) where word = p_word;
  if not found then return json_build_object('ok', false, 'reason', 'unknown'); end if;
  return json_build_object('ok', true, 'word', p_word, 'active', coalesce(p_active, true));
end $function$;

revoke all on function public.admin_base_toggle(text,boolean) from public, anon, authenticated, service_role;

grant execute on function public.admin_base_toggle(text,boolean) to authenticated,service_role;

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
  if not public.is_admin() then raise exception 'not_admin'; end if;
  return json_build_object(
    'users', (select count(*) from auth.users u
      where not exists(select 1 from public.user_private v where v.user_id=u.id and v.banned_until>now())),
    'users_today', (select count(*) from auth.users u
      where u.created_at>=day_start and u.created_at<day_end and not exists(
        select 1 from public.user_private v where v.user_id=u.id and v.banned_until>now())),
    'reports_open', (select count(*) from public.reports where status='open'),
    'feedback_open', (select count(*) from public.feedback where status='open'),
    'errors_24h', (select count(*) from public.client_errors where created_at>now()-interval '1 day'),
    'charges_today', (select count(*) from public.coin_charges where created_at>=day_start),
    'banned', (select count(*) from auth.users u join public.user_private v on v.user_id=u.id
      where v.banned_until>now())
  );
end;
$function$;

revoke all on function public.admin_overview() from public, anon, authenticated, service_role;

grant execute on function public.admin_overview() to authenticated,service_role;

CREATE OR REPLACE FUNCTION public.admin_set_config(cfg_key text, cfg_value jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_url text;
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  if cfg_key not in ('notice', 'beta_free_charge', 'beta_charge_daily_limit', 'chat_limit_10s', 'chat_limit_60s', 'chat_dup_60s', 'note_url') then
    raise exception 'unknown_key';
  end if;
  if cfg_key = 'note_url' then
    if jsonb_typeof(cfg_value) <> 'string' then raise exception 'bad_url'; end if;
    v_url := cfg_value #>> '{}';
    if v_url <> '' and (length(v_url) > 300 or v_url !~ '^https://[^[:space:]<>"'']+$') then raise exception 'bad_url'; end if;
  end if;
  insert into app_config (key, value, updated_at) values (cfg_key, cfg_value, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $function$;

revoke all on function public.admin_set_config(text,jsonb) from public, anon, authenticated, service_role;

grant execute on function public.admin_set_config(text,jsonb) to authenticated,service_role;

CREATE OR REPLACE FUNCTION public.admin_set_feedback(feedback_id bigint, st text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  update feedback set status = st where id = feedback_id and st in ('open', 'done');
end $function$;

revoke all on function public.admin_set_feedback(bigint,text) from public, anon, authenticated, service_role;

grant execute on function public.admin_set_feedback(bigint,text) to authenticated,service_role;

CREATE OR REPLACE FUNCTION public.admin_set_report(report_id bigint, st text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  update reports set status = st where id = report_id and st in ('open', 'reviewed', 'actioned');
end $function$;

revoke all on function public.admin_set_report(bigint,text) from public, anon, authenticated, service_role;

grant execute on function public.admin_set_report(bigint,text) to authenticated,service_role;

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
  else '운영 처리' end
$function$;

revoke all on function ojjuda_admin_internal.activity_label(text) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION ojjuda_rewards_internal.set_first_visit_ju(p_amount integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or public.is_admin() is not true then
    raise exception 'not_admin' using errcode='42501';
  end if;
  if p_amount is null or p_amount not between 0 and 1000000 then
    raise exception 'invalid_first_visit_ju' using errcode='22023';
  end if;
  update public.app_config set value=to_jsonb(p_amount),updated_at=now() where key='first_visit_ju';
  if not found then raise exception 'missing_first_visit_setting'; end if;
end;
$function$;

revoke all on function ojjuda_rewards_internal.set_first_visit_ju(integer) from public, anon, authenticated, service_role;

grant execute on function ojjuda_rewards_internal.set_first_visit_ju(integer) to authenticated;

CREATE OR REPLACE FUNCTION public.photo_set_status(p_id uuid, p_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null or not photo_is_admin() then raise exception 'not allowed'; end if;
  if p_status not in ('pending','approved','rejected','hidden') then raise exception 'bad status'; end if;
  update photo_stages set status = p_status where id = p_id;
end $function$;

revoke all on function public.photo_set_status(uuid,text) from public, anon, authenticated, service_role;

grant execute on function public.photo_set_status(uuid,text) to authenticated,service_role;
