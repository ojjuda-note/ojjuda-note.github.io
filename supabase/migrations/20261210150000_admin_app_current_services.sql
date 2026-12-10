-- Read-only administrator projections. Keep existing support and history APIs
-- available, filter services before pagination, and preserve all old purchases.
create schema if not exists ojjuda_admin_internal;
revoke all on schema ojjuda_admin_internal from public, anon;
grant usage on schema ojjuda_admin_internal to authenticated;

create or replace function ojjuda_admin_internal.service_key(p_app text)
returns text language sql immutable set search_path='' as $$
 select case lower(btrim(coalesce(p_app,'')))
  when 'agit' then 'agit' when 'world' then 'agit'
  when 'park' then 'park' when 'note' then 'park'
  when 'pajang' then 'pajang' when 'focus' then 'focus'
  when 'star' then 'star' when 'life' then 'lifetime' when 'lifetime' then 'lifetime'
  else 'common' end
$$;

create or replace function ojjuda_admin_internal.inquiry_service(p_app text,p_body text)
returns text language sql immutable set search_path='' as $$
 -- An explicit application is authoritative, even when an inquiry quotes a
 -- suggestion header. The old header only recovers unscoped legacy proposals.
 select case when ojjuda_admin_internal.service_key(p_app)<>'common'
  then ojjuda_admin_internal.service_key(p_app)
  when left(coalesce(p_body,''),char_length(E'[파장 · 오늘의 질문 제안]\n'))=E'[파장 · 오늘의 질문 제안]\n'
  then 'pajang' else 'common' end
$$;

create or replace function ojjuda_admin_internal.feedback_service(p_screen text)
returns text language sql immutable set search_path='' as $$
 -- Only application prefixes written by the clients identify a service.
 -- Empty/old screen names do not establish an application and remain common.
 select case when lower(btrim(coalesce(p_screen,''))) ~ '^(agit|world|park|note|pajang|focus|star|life|lifetime)(:|/|$)'
  then ojjuda_admin_internal.service_key(substring(lower(btrim(p_screen)) from '^([^:/]+)'))
  else 'common' end
$$;

create or replace function ojjuda_admin_internal.inquiries_scoped(
 p_service text default 'all',p_status text default 'open',p_limit integer default 30,p_offset integer default 0
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; chosen text;
begin
 if auth.uid() is null or public.is_admin() is not true then
  raise exception 'admin_required' using errcode='42501';
 end if;
 if p_service is null or p_service not in ('all','agit','park','pajang','focus','star','lifetime','life','common')
  or p_status is null or p_status not in ('all','open','resolved')
  or p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset<0 then
  raise exception 'invalid_inquiry_page' using errcode='22023';
 end if;
 chosen:=case when p_service='life' then 'lifetime' else p_service end;
 with scoped as not materialized (
  select i.id,i.user_id,i.body,i.status,i.reply,i.created_at,i.updated_at,
   ojjuda_admin_internal.inquiry_service(i.app,i.body) as service
  from ojjuda_note_internal.inquiries i
 ), filtered as materialized (
  select * from scoped where (chosen='all' or service=chosen) and (p_status='all' or status=p_status)
 ), page as (
  select * from filtered order by created_at desc,id desc limit p_limit offset p_offset
 )
 select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc,p.id desc) from page p),'[]'::jsonb),
  'total_count',(select count(*) from filtered)) into result;
 return result;
end; $$;

create or replace function public.admin_inquiries_scoped(
 p_service text default 'all',p_status text default 'open',p_limit integer default 30,p_offset integer default 0
) returns jsonb language sql stable security invoker set search_path='' as $$
 select ojjuda_admin_internal.inquiries_scoped(p_service,p_status,p_limit,p_offset)
$$;

create or replace function ojjuda_admin_internal.feedback_scoped(
 p_service text default 'all',p_status text default 'open',p_limit integer default 30,p_offset integer default 0
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; chosen text;
begin
 if auth.uid() is null or public.is_admin() is not true then
  raise exception 'admin_required' using errcode='42501';
 end if;
 if p_service is null or p_service not in ('all','agit','park','pajang','focus','star','lifetime','life','common')
  or p_status is null or p_status not in ('all','open','done')
  or p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset<0 then
  raise exception 'invalid_feedback_page' using errcode='22023';
 end if;
 chosen:=case when p_service='life' then 'lifetime' else p_service end;
 with scoped as not materialized (
  select f.id,f.user_id,f.kind,f.body,f.screen,f.app_version,f.user_agent,f.status,f.created_at,
   ojjuda_admin_internal.feedback_service(f.screen) as service from public.feedback f
 ), filtered as materialized (
  select * from scoped where (chosen='all' or service=chosen) and (p_status='all' or status=p_status)
 ), page as (
  select * from filtered order by created_at desc,id desc limit p_limit offset p_offset
 )
 select jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object(
   'id',f.id,'kind',f.kind,'body',f.body,'screen',f.screen,'app_version',f.app_version,'user_agent',f.user_agent,
   'status',f.status,'created_at',f.created_at,'nickname',p.nickname,'service',f.service,
   'ai',case when j.feedback_id is null then null else jsonb_build_object(
    'status',j.status,'summary',j.summary,'result',j.result,'priority',j.priority,
    'evidence_url',j.evidence_url,'updated_at',j.updated_at,
    'dispatch_status',j.dispatch_status,'dispatch_error',j.dispatch_error) end
  ) order by f.created_at desc,f.id desc) from page f
  left join public.profiles p on p.id=f.user_id
  left join public.feedback_ai_jobs j on j.feedback_id=f.id),'[]'::jsonb),
  'total_count',(select count(*) from filtered)) into result;
 return result;
end; $$;

create or replace function public.admin_feedback_scoped(
 p_service text default 'all',p_status text default 'open',p_limit integer default 30,p_offset integer default 0
) returns jsonb language sql stable security invoker set search_path='' as $$
 select ojjuda_admin_internal.feedback_scoped(p_service,p_status,p_limit,p_offset)
$$;

create or replace function ojjuda_admin_internal.activity_service(p_action text,p_detail jsonb)
returns text language sql immutable set search_path='' as $$
 select case
  when p_action ~ '^pajang_' then 'pajang'
  when p_action ~ '^park_' then 'park'
  when p_action ~ '^focus_' then 'focus'
  when p_action ~ '^star_' then 'star'
  when p_action ~ '^(life|lifetime)_' then 'lifetime'
  when p_action ~ '^(agit|world|group|guestbook|game)_' then 'agit'
  else ojjuda_admin_internal.service_key(coalesce(p_detail->>'service',p_detail->>'app')) end
$$;

create or replace function ojjuda_admin_internal.activity_label(p_action text)
returns text language sql immutable set search_path='' as $$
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
$$;

create or replace function ojjuda_admin_internal.activity_all(
 p_service text default 'all',p_action text default null,p_limit integer default 40,p_offset integer default 0
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; chosen text;
begin
 if auth.uid() is null or public.is_admin() is not true then
  raise exception 'admin_required' using errcode='42501';
 end if;
 if p_service is null or p_service not in ('all','agit','park','pajang','focus','star','lifetime','life','common')
  or p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset<0
  or (p_action is not null and (length(p_action) not between 1 and 100 or p_action<>btrim(p_action))) then
  raise exception 'invalid_activity_page' using errcode='22023';
 end if;
 chosen:=case when p_service='life' then 'lifetime' else p_service end;
 with source_rows as not materialized (
  select 'admin:'||l.id::text as id,ojjuda_admin_internal.activity_service(l.action,l.detail) as service,
   l.created_at,l.action,l.admin_id,l.detail->>'reason' as reason
  from public.admin_log l
  union all
  select 'moderation:'||a.action_id::text,
   case when a.action='reply_inquiry' then ojjuda_admin_internal.inquiry_service(i.app,i.body)
    when a.card_id is not null or a.report_id is not null
      or a.action in ('archive_card','unarchive_card','restore_card','purge_card','delete_card',
       'archive_reply','unarchive_reply','restore_reply','purge_reply','delete_reply','risk_pass','risk_hold') then 'park'
    else ojjuda_admin_internal.activity_service(a.action,a.detail) end,
   a.created_at,a.action,a.moderator_id,a.reason
  from ojjuda_note_internal.moderation_actions a
  left join ojjuda_note_internal.inquiries i on a.action='reply_inquiry' and i.id::text=a.detail->>'inquiry_id'
  union all
  select 'focus-reference:'||f.id::text,'focus',f.decided_at,
   case f.status when 'approved' then 'focus_reference_approve' else 'focus_reference_reject' end,
   null::uuid,null::text
  from focus_reference.submissions f where f.status in ('approved','rejected') and f.decided_at is not null
  union all
  select 'focus-detail:'||f.id::text,'focus',f.decided_at,
   case f.status when 'approved' then 'focus_detail_approve' else 'focus_detail_reject' end,
   null::uuid,null::text
  from focus_detail.submissions f where f.status in ('approved','rejected') and f.decided_at is not null
 ), filtered as materialized (
  select * from source_rows where (chosen='all' or service=chosen) and (p_action is null or action=p_action)
 ), page as (
  select * from filtered order by created_at desc,id desc limit p_limit offset p_offset
 )
 select jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object(
   'id',p.id,'service',p.service,'created_at',p.created_at,'action',p.action,
   'action_label',ojjuda_admin_internal.activity_label(p.action),
   'admin_nick',u.nickname,'reason',p.reason
  ) order by p.created_at desc,p.id desc) from page p left join public.profiles u on u.id=p.admin_id),'[]'::jsonb),
  'total_count',(select count(*) from filtered)) into result;
 return result;
end; $$;

create or replace function public.admin_activity_all(
 p_service text default 'all',p_action text default null,p_limit integer default 40,p_offset integer default 0
) returns jsonb language sql stable security invoker set search_path='' as $$
 select ojjuda_admin_internal.activity_all(p_service,p_action,p_limit,p_offset)
$$;

-- Include the current daily fortune debit without exposing reading content,
-- birthday fingerprints, entitlements or any private calculation.
create or replace function ojjuda_admin_internal.fortune_purchases(
 p_product text default 'all',p_query text default '',p_from date default null,p_to date default null,
 p_limit integer default 30,p_offset integer default 0
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_query text; v_from timestamptz; v_until timestamptz; v_result jsonb;
begin
 if auth.uid() is null or public.is_admin() is not true then
  raise exception 'admin_required' using errcode='42501';
 end if;
 if p_product is null or p_product not in ('current','legacy','all','all_services','fortune','tarot','saju','biorhythm')
  or p_query is null or char_length(p_query)>100
  or p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset<0
  or (p_from is not null and not isfinite(p_from)) or (p_to is not null and not isfinite(p_to))
  or (p_from is not null and p_to is not null and p_from>p_to) then
  raise exception 'invalid_fortune_page' using errcode='22023';
 end if;
 v_query:=lower(btrim(p_query));
 begin
  v_from:=p_from::timestamp at time zone 'Asia/Seoul';
  v_until:=(p_to+1)::timestamp at time zone 'Asia/Seoul';
 exception when datetime_field_overflow then
  raise exception 'invalid_fortune_page' using errcode='22023';
 end;
 with ledger as not materialized (
  select s.request_id,s.user_id,p.nickname,s.coins,s.created_at,
   case s.kind when 'fortune_reading_v1' then 'fortune' when 'tarot_reading_v1' then 'tarot'
    when 'biorhythm_reading_v1' then 'biorhythm' else 'saju' end as product,
   case when s.kind='fortune_reading_v1' then 'daily'
    when s.kind='biorhythm_reading_v1' then 'rhythm'
    when s.kind='saju_reading_v1' then 'all' when s.kind='saju_compatibility_v1' then 'compatibility'
    when s.kind='tarot_reading_v1' and s.result->>'topic' in ('overall','love','money','work') then s.result->>'topic'
    when s.kind='saju_reading_v2' and s.result->>'topic' in ('lifelong','annual','yearly','monthly') then s.result->>'topic'
    else 'unknown' end as topic,
   case when s.kind='saju_reading_v2' and s.result->>'topic' in ('annual','yearly','monthly')
    and jsonb_typeof(s.result->'year') in ('number','string') and s.result->>'year' ~ '^[1-9][0-9]{3}$'
    then (s.result->>'year')::integer else null end as year
  from ojjuda_note_internal.spend_requests s left join public.profiles p on p.id=s.user_id
  where s.kind in ('fortune_reading_v1','tarot_reading_v1','saju_reading_v1','saju_reading_v2','saju_compatibility_v1','biorhythm_reading_v1')
   and s.coins>0 and s.result->'ok'='true'::jsonb
 ), filtered as materialized (
  select * from ledger s where (p_product='all_services' or s.product=p_product
    or (p_product='all' and s.product in ('tarot','saju','biorhythm'))
    or (p_product='current' and s.product in ('fortune','biorhythm'))
    or (p_product='legacy' and s.product in ('tarot','saju')))
   and (v_query='' or strpos(lower(coalesce(s.nickname,'')),v_query)>0 or s.user_id::text=v_query)
   and (v_from is null or s.created_at>=v_from) and (v_until is null or s.created_at<v_until)
 ), page as (
  select * from filtered order by created_at desc,request_id desc limit p_limit offset p_offset
 )
 select jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object(
   'request_id',p.request_id,'user_id',p.user_id,'nickname',p.nickname,'product',p.product,'topic',p.topic,
   'topic_title',case p.topic when 'daily' then '오늘의 운세' when 'rhythm' then '오늘의 바이오리듬'
    when 'overall' then '전체운세' when 'love' then '연애운' when 'money' then '금전운' when 'work' then '일과 도전'
    when 'lifelong' then '평생운' when 'annual' then '연간운' when 'yearly' then '연간운' when 'monthly' then '월별운'
    when 'compatibility' then '궁합' when 'all' then '사주 전체 풀이(이전 상품)'
    else case when p.product='tarot' then '타로 풀이(항목 미확인)' else '사주 풀이(항목 미확인)' end end,
   'year',p.year,'coins',p.coins,'created_at',p.created_at
  ) order by p.created_at desc,p.request_id desc) from page p),'[]'::jsonb),
  'total_count',count(*),'total_ju',coalesce(sum(f.coins),0),
  'fortune_count',count(*) filter(where f.product='fortune'),
  'biorhythm_count',count(*) filter(where f.product='biorhythm'),
  'tarot_count',count(*) filter(where f.product='tarot'),'saju_count',count(*) filter(where f.product='saju')
 ) into v_result from filtered f;
 return v_result;
end; $$;

create or replace function public.admin_fortune_purchases(
 p_product text default 'all',p_query text default '',p_from date default null,p_to date default null,
 p_limit integer default 30,p_offset integer default 0
) returns jsonb language sql stable security invoker set search_path='' as $$
 select ojjuda_admin_internal.fortune_purchases(p_product,p_query,p_from,p_to,p_limit,p_offset)
$$;

revoke all on function
 ojjuda_admin_internal.service_key(text),ojjuda_admin_internal.inquiry_service(text,text),
 ojjuda_admin_internal.feedback_service(text),ojjuda_admin_internal.activity_service(text,jsonb),
 ojjuda_admin_internal.activity_label(text)
 from public,anon,authenticated,service_role;
revoke all on function
 ojjuda_admin_internal.inquiries_scoped(text,text,integer,integer),public.admin_inquiries_scoped(text,text,integer,integer),
 ojjuda_admin_internal.feedback_scoped(text,text,integer,integer),public.admin_feedback_scoped(text,text,integer,integer),
 ojjuda_admin_internal.activity_all(text,text,integer,integer),public.admin_activity_all(text,text,integer,integer),
 ojjuda_admin_internal.fortune_purchases(text,text,date,date,integer,integer),public.admin_fortune_purchases(text,text,date,date,integer,integer)
 from public,anon,authenticated,service_role;
grant execute on function
 ojjuda_admin_internal.inquiries_scoped(text,text,integer,integer),public.admin_inquiries_scoped(text,text,integer,integer),
 ojjuda_admin_internal.feedback_scoped(text,text,integer,integer),public.admin_feedback_scoped(text,text,integer,integer),
 ojjuda_admin_internal.activity_all(text,text,integer,integer),public.admin_activity_all(text,text,integer,integer),
 ojjuda_admin_internal.fortune_purchases(text,text,date,date,integer,integer),public.admin_fortune_purchases(text,text,date,date,integer,integer)
 to authenticated;

comment on function public.admin_activity_all(text,text,integer,integer) is
 'Administrator-only cross-service decision metadata. No raw detail, photo, submission owner or private calculation is returned. Unknown provenance is common.';
comment on function public.admin_fortune_purchases(text,text,date,date,integer,integer) is
 'Administrator-only actual charged purchase metadata with KST dates. Default/all preserve the original tarot/saju/biorhythm contract. New clients explicitly request current or all_services for daily fortune.';
notify pgrst,'reload schema';
