begin;
set local lock_timeout='4s';

-- Keep historical rows intact. Their originating app was never recorded.
ALTER TABLE public.friendships ADD COLUMN app text NOT NULL DEFAULT 'legacy'
 CHECK(app IN ('agit','park','legacy'));
ALTER TABLE ojjuda_note_internal.inquiries ADD COLUMN app text NOT NULL DEFAULT 'legacy'
 CHECK(app IN ('agit','park','pajang','legacy'));
CREATE INDEX friendships_app_incoming ON public.friendships(app,addressee,status,created_at DESC);
CREATE INDEX inquiries_user_app_created ON ojjuda_note_internal.inquiries(user_id,app,created_at DESC,id);

-- Global roundups stay common. Individual broadcasts must name their scope.
ALTER TABLE ojjuda_updates_internal.broadcast_notices ADD COLUMN app text NOT NULL DEFAULT 'common'
 CHECK(app IN ('common','agit','park','pajang'));
ALTER TABLE ojjuda_updates_internal.broadcast_notices ALTER COLUMN app DROP DEFAULT;
UPDATE ojjuda_updates_internal.broadcast_notices SET app='agit'
 WHERE id IN ('arcade-poker-roulette-end-2026-11-30','monthly-game-prize-event-end-2026-12-31');

CREATE FUNCTION ojjuda_note_internal.guard_notification_origin()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW.app IS DISTINCT FROM OLD.app THEN
  RAISE EXCEPTION 'notification_app_immutable' USING ERRCODE='22023';
 END IF;
 IF TG_OP='INSERT' AND TG_TABLE_NAME='friendships' AND NEW.app NOT IN ('agit','park')
  AND current_user IN ('authenticated','anon') THEN
  RAISE EXCEPTION 'friend_app_required' USING ERRCODE='22023';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION ojjuda_note_internal.guard_notification_origin() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER friendship_notification_origin BEFORE INSERT OR UPDATE OF app ON public.friendships
 FOR EACH ROW EXECUTE FUNCTION ojjuda_note_internal.guard_notification_origin();
CREATE TRIGGER inquiry_notification_origin BEFORE UPDATE OF app ON ojjuda_note_internal.inquiries
 FOR EACH ROW EXECUTE FUNCTION ojjuda_note_internal.guard_notification_origin();
ALTER POLICY friendships_insert ON public.friendships WITH CHECK(
 requester=(SELECT auth.uid()) AND status='pending' AND app IN ('agit','park')
 AND NOT public.blocked_between(requester,addressee) AND NOT public.is_banned((SELECT auth.uid())));

-- The friendship graph remains shared; pending requests and their two events
-- belong to the app that created the request, including after acceptance.
CREATE FUNCTION ojjuda_note_internal.accept_friend(req_id text,p_app text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE viewer uuid:=auth.uid(); request public.friendships%rowtype;
BEGIN
 IF viewer IS NULL OR public.is_banned(viewer) THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE='42501'; END IF;
 IF p_app IS NULL OR p_app NOT IN ('agit','park') THEN RAISE EXCEPTION 'friend_app_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO request FROM public.friendships f WHERE f.id=req_id AND f.addressee=viewer AND f.app=p_app FOR UPDATE;
 IF NOT FOUND OR public.blocked_between(viewer,request.requester) THEN
  RAISE EXCEPTION 'friend_request_unavailable' USING ERRCODE='42501';
 END IF;
 UPDATE public.friendships SET status='accepted',accepted_at=now()
 WHERE id=request.id AND status='pending';
END $$;
CREATE FUNCTION public.accept_friend(req_id text,p_app text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $$ SELECT ojjuda_note_internal.accept_friend(req_id,p_app) $$;
CREATE OR REPLACE FUNCTION public.accept_friend(req_id text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$ BEGIN RAISE EXCEPTION 'friend_app_required' USING ERRCODE='22023'; END $$;

CREATE FUNCTION ojjuda_note_internal.submit_inquiry(p_app text,p_request_id uuid,p_body text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE result_id uuid; existing_app text;
BEGIN
 IF NOT ojjuda_note_internal.is_world_member() THEN RAISE EXCEPTION 'World membership required' USING ERRCODE='42501'; END IF;
 IF p_app IS NULL OR p_app NOT IN ('agit','park','pajang') THEN RAISE EXCEPTION 'inquiry_app_required' USING ERRCODE='22023'; END IF;
 IF p_request_id IS NULL OR p_body IS NULL OR char_length(replace(btrim(p_body),'❤️❤️','♥')) NOT BETWEEN 1 AND 2000 THEN
  RAISE EXCEPTION 'Invalid inquiry' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('note-inquiry:'||auth.uid()::text,0));
 SELECT i.id,i.app INTO result_id,existing_app FROM ojjuda_note_internal.inquiries i
 WHERE i.user_id=auth.uid() AND i.request_id=p_request_id;
 IF result_id IS NOT NULL THEN
  IF existing_app<>p_app THEN RAISE EXCEPTION 'request_conflict' USING ERRCODE='22023'; END IF;
  RETURN result_id;
 END IF;
 IF (SELECT count(*) FROM ojjuda_note_internal.inquiries i WHERE i.user_id=auth.uid() AND i.created_at>now()-interval '24 hours')>=3 THEN
  RAISE EXCEPTION '하루에 문의를 3개까지 보낼 수 있어요.' USING ERRCODE='22023'; END IF;
 INSERT INTO ojjuda_note_internal.inquiries(user_id,request_id,body,app)
 VALUES(auth.uid(),p_request_id,btrim(p_body),p_app) RETURNING id INTO result_id;
 RETURN result_id;
END $$;
CREATE FUNCTION ojjuda_note.submit_inquiry(p_app text,p_request_id uuid,p_body text)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $$ SELECT ojjuda_note_internal.submit_inquiry(p_app,p_request_id,p_body) $$;

CREATE FUNCTION ojjuda_note_internal.get_my_inquiry(p_app text,p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
 IF p_app IS NULL OR p_app NOT IN ('agit','park','pajang','legacy') THEN RAISE EXCEPTION 'inquiry_app_required' USING ERRCODE='22023'; END IF;
 SELECT jsonb_build_object('id',i.id,'app',i.app,'body',i.body,'status',i.status,'reply',i.reply,
  'created_at',i.created_at,'updated_at',i.updated_at) INTO result
 FROM ojjuda_note_internal.inquiries i WHERE i.id=p_id AND i.user_id=auth.uid() AND i.app=p_app;
 RETURN result;
END $$;
CREATE FUNCTION ojjuda_note.get_my_inquiry(p_app text,p_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT ojjuda_note_internal.get_my_inquiry(p_app,p_id) $$;
CREATE FUNCTION ojjuda_note_internal.list_my_inquiries(p_app text)
RETURNS TABLE(id uuid,body text,status text,reply text,created_at timestamptz,updated_at timestamptz,app text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
 IF p_app IS NULL OR p_app NOT IN ('agit','park','pajang','legacy') THEN RAISE EXCEPTION 'inquiry_app_required' USING ERRCODE='22023'; END IF;
 RETURN QUERY SELECT i.id,i.body,i.status,i.reply,i.created_at,i.updated_at,i.app
 FROM ojjuda_note_internal.inquiries i WHERE i.user_id=auth.uid() AND i.app=p_app ORDER BY i.created_at DESC,i.id LIMIT 100;
END $$;
CREATE FUNCTION ojjuda_note.list_my_inquiries(p_app text)
RETURNS TABLE(id uuid,body text,status text,reply text,created_at timestamptz,updated_at timestamptz,app text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT * FROM ojjuda_note_internal.list_my_inquiries(p_app) $$;

-- Old clients must refresh instead of choosing an app for an unscoped write.
CREATE OR REPLACE FUNCTION ojjuda_note_internal.submit_inquiry(p_request_id uuid,p_body text)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$ BEGIN RAISE EXCEPTION 'inquiry_app_required' USING ERRCODE='22023'; END $$;
CREATE OR REPLACE FUNCTION ojjuda_note_internal.get_my_inquiry(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=''
AS $$ BEGIN RAISE EXCEPTION 'inquiry_app_required' USING ERRCODE='22023'; END $$;
CREATE OR REPLACE FUNCTION ojjuda_note_internal.list_my_inquiries()
RETURNS TABLE(id uuid,body text,status text,reply text,created_at timestamptz,updated_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=''
AS $$ BEGIN RAISE EXCEPTION 'inquiry_app_required' USING ERRCODE='22023'; END $$;

REVOKE ALL ON FUNCTION ojjuda_note_internal.accept_friend(text,text),public.accept_friend(text,text),
 ojjuda_note_internal.submit_inquiry(text,uuid,text),ojjuda_note.submit_inquiry(text,uuid,text),
 ojjuda_note_internal.get_my_inquiry(text,uuid),ojjuda_note.get_my_inquiry(text,uuid),
 ojjuda_note_internal.list_my_inquiries(text),ojjuda_note.list_my_inquiries(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION ojjuda_note_internal.accept_friend(text,text),public.accept_friend(text,text),
 ojjuda_note_internal.submit_inquiry(text,uuid,text),ojjuda_note.submit_inquiry(text,uuid,text),
 ojjuda_note_internal.get_my_inquiry(text,uuid),ojjuda_note.get_my_inquiry(text,uuid),
 ojjuda_note_internal.list_my_inquiries(text),ojjuda_note.list_my_inquiries(text) TO authenticated;

-- Preserve IDs and existing read markers. Add the support origin lookup key
-- without changing any other source's visibility or content rules.
DO $support_target$
DECLARE definition text; old_clause text; new_clause text;
BEGIN
 definition:=pg_get_functiondef('ojjuda_note_internal.visible_app_notifications()'::regprocedure);
 old_clause:='n.card_id,n.inquiry_id,NULL::text,NULL::text,n.created_at,n.read_at';
 new_clause:='n.card_id,n.inquiry_id,CASE WHEN n.kind=''inquiry_reply'' THEN ''inquiry''::text END,n.inquiry_id::text,n.created_at,n.read_at';
 IF (length(definition)-length(replace(definition,old_clause,'')))/length(old_clause)<>1 THEN
  RAISE EXCEPTION 'Changed support notification target anchor'; END IF;
 EXECUTE replace(definition,old_clause,new_clause);
END $support_target$;

CREATE FUNCTION ojjuda_note_internal.notification_origin_app(p_source text,p_kind text,p_target_id text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT CASE
 WHEN p_source='world' AND p_kind='world_message' THEN (
  SELECT m.app FROM ojjuda_note_internal.friend_messages m
  WHERE m.id::text=p_target_id AND m.recipient_id=auth.uid()
   AND NOT ojjuda_note_internal.friend_message_blocked(m.sender_id))
 WHEN p_source='world' AND p_kind IN ('world_friend_request','world_friend_accepted') THEN (
  SELECT f.app FROM public.friendships f WHERE f.id=p_target_id AND (
   (p_kind='world_friend_request' AND f.addressee=auth.uid() AND f.status='pending' AND NOT public.blocked_between(auth.uid(),f.requester)) OR
   (p_kind='world_friend_accepted' AND f.requester=auth.uid() AND f.status='accepted' AND NOT public.blocked_between(auth.uid(),f.addressee))))
 WHEN p_source='support' AND p_kind='inquiry_reply' THEN (
  SELECT i.app FROM ojjuda_note_internal.inquiries i WHERE i.id::text=p_target_id AND i.user_id=auth.uid())
 WHEN p_source='updates' AND p_kind='broadcast_update' THEN (
  SELECT b.app FROM ojjuda_updates_internal.broadcast_notices b WHERE b.id=p_target_id)
 WHEN p_source='updates' AND p_kind='daily_update' THEN 'common'
 WHEN p_source='world' AND p_kind='visit_gift' THEN 'common'
 WHEN p_source='note' AND p_kind IN ('reply','like') THEN 'park'
 WHEN p_source='world' AND p_kind IN ('group_invite','drinking_invite') THEN 'agit'
 ELSE NULL END
$$;
REVOKE ALL ON FUNCTION ojjuda_note_internal.notification_origin_app(text,text,text) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION ojjuda_note_internal.notification_in_app(p_app text,p_source text,p_kind text)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path=''
AS $$ SELECT coalesce(p_app IN ('agit','park','pajang') AND CASE
 WHEN p_source='updates' AND p_kind='daily_update' THEN true
 WHEN p_source='world' AND p_kind='visit_gift' THEN true
 WHEN p_source='note' AND p_kind IN ('reply','like') THEN p_app='park'
 WHEN p_source='world' AND p_kind IN ('group_invite','drinking_invite') THEN p_app='agit'
 ELSE false END,false) $$;
CREATE OR REPLACE FUNCTION ojjuda_note_internal.notification_in_app(p_app text,p_source text,p_kind text,p_target_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT coalesce(p_app IN ('agit','park','pajang') AND
 ojjuda_note_internal.notification_origin_app(p_source,p_kind,p_target_id) IN (p_app,'common'),false) $$;

-- Use the same origin decision for list, count, pagination and all read paths.
DO $scope$
DECLARE signature text; definition text; old_clause text; new_clause text;
BEGIN
 FOREACH signature IN ARRAY ARRAY[
  'ojjuda_note_internal.notification_page(text,integer,timestamptz,text)',
  'ojjuda_note_internal.mark_app_notifications_read(text,text[],timestamptz,timestamptz)'
 ] LOOP
  definition:=pg_get_functiondef(signature::regprocedure);
  old_clause:='CASE WHEN p_app IS NULL THEN v.kind<>''world_message'' ELSE ojjuda_note_internal.notification_in_app(p_app,v.source,v.kind,v.target_id) END';
  new_clause:='CASE WHEN p_app IS NULL THEN ojjuda_note_internal.notification_origin_app(v.source,v.kind,v.target_id)=''common'' ELSE ojjuda_note_internal.notification_in_app(p_app,v.source,v.kind,v.target_id) END';
  IF (length(definition)-length(replace(definition,old_clause,'')))/length(old_clause)<>1 THEN
   RAISE EXCEPTION 'Changed notification scope anchor: %',signature; END IF;
  definition:=replace(definition,old_clause,new_clause);
  IF signature LIKE '%notification_page(%' THEN
   old_clause:='jsonb_build_object(''as_of'',statement_timestamp(),';
   new_clause:='jsonb_build_object(''app'',p_app,''as_of'',statement_timestamp(),';
   IF (length(definition)-length(replace(definition,old_clause,'')))/length(old_clause)<>1 THEN
    RAISE EXCEPTION 'Changed notification page app anchor'; END IF;
   definition:=replace(definition,old_clause,new_clause);
   old_clause:='to_jsonb(p) || CASE';
   new_clause:='to_jsonb(p) || jsonb_build_object(''origin_app'',ojjuda_note_internal.notification_origin_app(p.source,p.kind,p.target_id)) || CASE';
   IF (length(definition)-length(replace(definition,old_clause,'')))/length(old_clause)<>1 THEN
    RAISE EXCEPTION 'Changed notification item origin anchor'; END IF;
   definition:=replace(definition,old_clause,new_clause);
  END IF;
  EXECUTE definition;
 END LOOP;
END $scope$;
CREATE OR REPLACE FUNCTION ojjuda_note_internal.app_notification_unread_count()
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT count(*)::integer FROM ojjuda_note_internal.visible_app_notifications() n
 WHERE n.read_at IS NULL AND ojjuda_note_internal.notification_origin_app(n.source,n.kind,n.target_id)='common' $$;
CREATE OR REPLACE FUNCTION public.app_notification_summary()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT jsonb_build_object('app',NULL,'notifications',public.app_notification_unread_count(),'retention',0) $$;
CREATE OR REPLACE FUNCTION public.app_notification_summary(p_app text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT jsonb_build_object('app',p_app,'notifications',public.app_notification_unread_count(p_app),
 'retention',CASE WHEN p_app='park' THEN (
  SELECT count(*)::integer FROM ojjuda_note.list_retention_alerts() n
  WHERE n.read_at IS NULL AND n.id IS NOT NULL AND n.card_id IS NOT NULL AND isfinite(n.created_at) AND isfinite(n.archive_due_at)
 ) ELSE 0 END) $$;

-- Tell clients whether a read also changed a common event. Old integer RPCs
-- stay compatible; unscoped old clients can only change common notifications.
CREATE FUNCTION ojjuda_note_internal.mark_app_notifications_read_state(p_app text,p_ids text[] DEFAULT NULL,
 p_expected_created_at timestamptz DEFAULT NULL,p_before timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE common_ids text[]; changed integer; shared boolean:=false;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
 IF p_app IS NULL OR p_app NOT IN ('agit','park','pajang') THEN RAISE EXCEPTION 'notification_app_required' USING ERRCODE='22023'; END IF;
 SELECT array_agg(v.id) INTO common_ids FROM ojjuda_note_internal.visible_app_notifications() v
 WHERE v.read_at IS NULL AND ojjuda_note_internal.notification_origin_app(v.source,v.kind,v.target_id)='common'
  AND (p_ids IS NULL OR v.id=ANY(p_ids)) AND (p_before IS NULL OR v.created_at<=p_before)
  AND (p_expected_created_at IS NULL OR v.created_at=p_expected_created_at);
 changed:=ojjuda_note_internal.mark_app_notifications_read(p_app,p_ids,p_expected_created_at,p_before);
 IF changed>0 AND common_ids IS NOT NULL THEN
  SELECT EXISTS(SELECT 1 FROM ojjuda_note_internal.visible_app_notifications() v
   WHERE v.id=ANY(common_ids) AND v.read_at IS NOT NULL) INTO shared;
 END IF;
 RETURN jsonb_build_object('app',p_app,'changed',changed,'shared',shared);
END $$;
CREATE FUNCTION public.mark_app_notifications_read_state(p_app text,p_ids text[] DEFAULT NULL,
 p_expected_created_at timestamptz DEFAULT NULL,p_before timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $$ SELECT ojjuda_note_internal.mark_app_notifications_read_state(p_app,p_ids,p_expected_created_at,p_before) $$;
REVOKE ALL ON FUNCTION ojjuda_note_internal.mark_app_notifications_read_state(text,text[],timestamptz,timestamptz),
 public.mark_app_notifications_read_state(text,text[],timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION ojjuda_note_internal.mark_app_notifications_read_state(text,text[],timestamptz,timestamptz),
 public.mark_app_notifications_read_state(text,text[],timestamptz,timestamptz) TO authenticated;

-- Retire the old note inbox API, which otherwise bypasses app filtering for
-- inquiry replies. Its low-level writer remains callable only by the definer.
REVOKE EXECUTE ON FUNCTION ojjuda_note.list_notifications(integer,timestamptz,uuid),
 ojjuda_note.notification_unread_count(),ojjuda_note.mark_notifications_read(uuid[],timestamptz,timestamptz),
 ojjuda_note_internal.list_notifications(integer,timestamptz,uuid),
 ojjuda_note_internal.notification_unread_count(),ojjuda_note_internal.mark_notifications_read(uuid[],timestamptz,timestamptz)
 FROM PUBLIC,anon,authenticated;

NOTIFY pgrst,'reload schema';
commit;
