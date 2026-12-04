-- Coupon metadata comes only from sent awards, never from a message body.
-- Filter before applying the cursor/limit. The unread badge still counts all notices.
CREATE FUNCTION ojjuda_note_internal.notification_page(p_app text, p_limit integer, p_before_created_at timestamptz, p_before_id text, p_coupon_only boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR ((p_before_created_at IS NULL)<>(p_before_id IS NULL))
    OR (p_before_created_at IS NOT NULL AND NOT isfinite(p_before_created_at)) OR length(p_before_id)>512 THEN
    RAISE EXCEPTION 'Invalid notification page' USING ERRCODE='22023'; END IF;
  IF p_coupon_only IS NULL OR (p_coupon_only AND p_app IS DISTINCT FROM 'agit') THEN
    RAISE EXCEPTION 'Invalid coupon notification scope' USING ERRCODE='22023';
  END IF;
  WITH delivered AS MATERIALIZED (
    SELECT 'world:message:' || c.message_id::text AS notice_id,
           jsonb_build_object('id',a.id,'title',c.title,'expires_on',c.expires_on) AS coupon
    FROM ojjuda_rewards_internal.awards a
    JOIN ojjuda_rewards_internal.coupon_deliveries c ON c.award_id=a.id
    WHERE p_app='agit' AND a.recipient_id=auth.uid() AND a.status='sent'
      AND a.delivery_channel='private_message' AND c.message_id IS NOT NULL
      AND ojjuda_rewards_internal.coupon_read_allowed(c.storage_path)
  ),
  visible AS MATERIALIZED (
    SELECT v.* FROM ojjuda_note_internal.visible_app_notifications() v
    WHERE CASE WHEN p_app IS NULL THEN ojjuda_note_internal.notification_origin_app(v.source,v.kind,v.target_id)='common' ELSE ojjuda_note_internal.notification_in_app(p_app,v.source,v.kind,v.target_id) END
  ),
  candidates AS MATERIALIZED (SELECT v.* FROM visible v
    WHERE (NOT p_coupon_only OR v.id IN (SELECT notice_id FROM delivered))
      AND (p_before_created_at IS NULL OR (v.created_at,v.id)<(p_before_created_at,p_before_id))
    ORDER BY v.created_at DESC,v.id DESC LIMIT p_limit+1),
  page AS MATERIALIZED (SELECT c.* FROM candidates c ORDER BY c.created_at DESC,c.id DESC LIMIT p_limit)
  SELECT jsonb_build_object('app',p_app,'as_of',statement_timestamp(),
    'items',coalesce((SELECT jsonb_agg(to_jsonb(p) || jsonb_build_object('origin_app',ojjuda_note_internal.notification_origin_app(p.source,p.kind,p.target_id)) || CASE
      WHEN dc.coupon IS NOT NULL THEN jsonb_build_object('coupon',dc.coupon)
      WHEN p.kind='visit_gift' THEN jsonb_build_object('first_visit_ju',g.first_visit_ju,'launch_ju',g.launch_ju,'claimed',g.claimed_at is not null)
      when p.kind='drinking_invite' then (
        select jsonb_build_object('room_title',h.title,'sender_name',pr.nickname)
        from public.arcade_friend_invites i
        join ojjuda_arcade_internal.drinking_rooms h on h.code=i.room_code
        join public.profiles pr on pr.id=i.sender_id
        where i.id=p.target_id::uuid and i.recipient_id=auth.uid()
      )
      WHEN p.kind='group_invite' THEN jsonb_build_object('group_name',a.name,'sender_name',pr.nickname)
      WHEN p.kind='daily_update' THEN jsonb_build_object('summary',left((
        SELECT string_agg(j.value->>'text',' · ' ORDER BY j.ordinality)
        FROM jsonb_array_elements(d.items) WITH ORDINALITY j(value,ordinality)),180))
      WHEN p.kind='broadcast_update' THEN jsonb_build_object('summary',b.summary)
      ELSE '{}'::jsonb END ORDER BY p.created_at DESC,p.id DESC)
    FROM page p
    LEFT JOIN delivered dc ON dc.notice_id=p.id AND p.kind='world_message' AND p.target_type='message'
    LEFT JOIN ojjuda_rewards_internal.visit_gifts g ON p.kind='visit_gift' AND g.user_id=auth.uid()
    LEFT JOIN ojjuda_groups_internal.invitations gi ON p.kind='group_invite'
      AND gi.id::text=p.target_id AND gi.recipient_id=auth.uid()
    LEFT JOIN ojjuda_groups_internal.rooms a ON a.id=gi.room_id
    LEFT JOIN public.profiles pr ON pr.id=gi.sender_id
    LEFT JOIN ojjuda_updates_internal.daily_notices d ON p.kind='daily_update' AND d.report_date::text=p.target_id
    LEFT JOIN ojjuda_updates_internal.broadcast_notices b ON p.kind='broadcast_update' AND b.id=p.target_id
    ),'[]'::jsonb),
    'has_coupon_notifications',p_app='agit' AND EXISTS (
      SELECT 1 FROM delivered dc JOIN visible v ON v.id=dc.notice_id
      WHERE v.kind='world_message' AND v.target_type='message'),
    'unread_count',(SELECT count(*) FROM visible v WHERE v.read_at IS NULL),
    'has_more',(SELECT count(*)>p_limit FROM candidates),
    'next_cursor',CASE WHEN (SELECT count(*)>p_limit FROM candidates)
      THEN (SELECT jsonb_build_object('created_at',p.created_at,'id',p.id)
        FROM page p ORDER BY p.created_at,p.id LIMIT 1) ELSE NULL END) INTO result;
  RETURN result;
END $function$;

-- Preserve the existing four-argument entry point and its grants for all older clients.
CREATE OR REPLACE FUNCTION ojjuda_note_internal.notification_page(p_app text,p_limit integer DEFAULT 30,
  p_before_created_at timestamptz DEFAULT NULL,p_before_id text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT ojjuda_note_internal.notification_page(p_app,p_limit,p_before_created_at,p_before_id,false) $$;

CREATE FUNCTION public.list_app_notifications(p_app text,p_limit integer,p_before_created_at timestamptz,
  p_before_id text,p_coupon_only boolean)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT ojjuda_note_internal.notification_page(coalesce(p_app,''),p_limit,p_before_created_at,p_before_id,p_coupon_only) $$;

REVOKE ALL ON FUNCTION ojjuda_note_internal.notification_page(text,integer,timestamptz,text,boolean),
  public.list_app_notifications(text,integer,timestamptz,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION ojjuda_note_internal.notification_page(text,integer,timestamptz,text,boolean),
  public.list_app_notifications(text,integer,timestamptz,text,boolean) TO authenticated;
NOTIFY pgrst,'reload schema';
