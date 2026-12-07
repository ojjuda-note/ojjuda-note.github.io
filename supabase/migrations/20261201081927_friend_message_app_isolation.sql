-- A message belongs to the app where it was sent. Existing rows never stored
-- that fact: preserve them in a read-only archive instead of guessing an app.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';

ALTER TABLE ojjuda_note_internal.friend_messages
 ADD COLUMN app text NOT NULL DEFAULT 'legacy'
 CHECK (app IN ('agit','park','legacy'));
COMMENT ON COLUMN ojjuda_note_internal.friend_messages.app IS
 'Origin app; legacy means the origin was not recorded, not an inferred app.';
CREATE INDEX friend_messages_app_inbox
 ON ojjuda_note_internal.friend_messages(recipient_id,app,created_at DESC,id DESC);
CREATE INDEX friend_messages_app_pair
 ON ojjuda_note_internal.friend_messages(app,least(sender_id,recipient_id),greatest(sender_id,recipient_id),created_at DESC,id DESC);

-- Preserve the existing membership/block checks, word masking trigger, rate
-- limit, sender-scoped idempotency and read markers. Only add an explicit app.
CREATE OR REPLACE FUNCTION ojjuda_note_internal.send_friend_message(p_app text, p_recipient uuid, p_body text, p_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE viewer uuid:=auth.uid(); clean text:=regexp_replace(p_body,'^\s+|\s+$','','g'); item ojjuda_note_internal.friend_messages;
BEGIN
 IF viewer IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=viewer) THEN RAISE EXCEPTION 'sign_in_required' USING ERRCODE='42501'; END IF;
 IF p_app IS NULL OR p_app NOT IN ('agit','park') THEN RAISE EXCEPTION 'invalid_message_app' USING ERRCODE='22023'; END IF;
 IF p_recipient IS NULL OR viewer=p_recipient OR p_request IS NULL OR clean IS NULL OR length(replace(clean,'❤️❤️','♥')) NOT BETWEEN 1 AND 1000 OR octet_length(replace(clean,'❤️❤️','x'))>4000 THEN RAISE EXCEPTION 'invalid_message' USING ERRCODE='22023'; END IF;
 -- Serialize this sender's retries/rate checks without locking any other account.
 PERFORM pg_advisory_xact_lock(hashtextextended('friend_message:'||viewer::text,0));
 IF public.is_banned(viewer) OR ojjuda_note_internal.friend_message_blocked(p_recipient)
 OR NOT EXISTS(SELECT 1 FROM public.friendships f WHERE f.status='accepted' AND ((f.requester=viewer AND f.addressee=p_recipient) OR (f.requester=p_recipient AND f.addressee=viewer)))
 OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_recipient) THEN RAISE EXCEPTION 'friend_message_unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO item FROM ojjuda_note_internal.friend_messages WHERE sender_id=viewer AND request_id=p_request;
 IF FOUND THEN
  IF item.app<>p_app OR item.recipient_id<>p_recipient OR (item.body<>clean AND item.body<>public.mask_banned(clean)) THEN RAISE EXCEPTION 'request_conflict' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object('ok',true,'app',p_app,'id',item.id,'replayed',true);
 END IF;
 IF (SELECT count(*) FROM ojjuda_note_internal.friend_messages WHERE sender_id=viewer AND created_at>clock_timestamp()-interval '1 minute')>=20 THEN RAISE EXCEPTION 'message_rate_limit' USING ERRCODE='P0001'; END IF;
 INSERT INTO ojjuda_note_internal.friend_messages(app,sender_id,recipient_id,body,request_id) VALUES(p_app,viewer,p_recipient,clean,p_request) RETURNING * INTO item;
 RETURN jsonb_build_object('ok',true,'app',p_app,'id',item.id,'replayed',false);
END $function$
;
CREATE OR REPLACE FUNCTION ojjuda_note_internal.friend_message_target(p_app text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE viewer uuid:=auth.uid(); peer uuid;
BEGIN
 IF viewer IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=viewer) THEN RAISE EXCEPTION 'sign_in_required' USING ERRCODE='42501'; END IF;
 IF p_app IS NULL OR p_app NOT IN ('agit','park','legacy') THEN RAISE EXCEPTION 'invalid_message_app' USING ERRCODE='22023'; END IF;
 SELECT CASE WHEN m.sender_id=viewer THEN m.recipient_id ELSE m.sender_id END INTO peer
 FROM ojjuda_note_internal.friend_messages m WHERE m.app=p_app AND m.id=p_id AND viewer IN(m.sender_id,m.recipient_id);
 IF peer IS NULL OR ojjuda_note_internal.friend_message_blocked(peer) THEN RAISE EXCEPTION 'friend_message_unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('app',p_app,'peer_id',peer,'message_id',p_id);
END $function$
;
CREATE OR REPLACE FUNCTION ojjuda_note_internal.friend_message_thread(p_app text, p_peer uuid, p_limit integer DEFAULT 30, p_before_created_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_before_id uuid DEFAULT NULL::uuid, p_anchor uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE viewer uuid:=auth.uid(); result jsonb; ids uuid[]; anchor_time timestamptz; allowed boolean;
BEGIN
 IF viewer IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=viewer) THEN RAISE EXCEPTION 'sign_in_required' USING ERRCODE='42501'; END IF;
 IF p_app IS NULL OR p_app NOT IN ('agit','park','legacy') THEN RAISE EXCEPTION 'invalid_message_app' USING ERRCODE='22023'; END IF;
 IF p_peer IS NULL OR p_peer=viewer OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR ((p_before_created_at IS NULL)<>(p_before_id IS NULL)) OR (p_before_created_at IS NOT NULL AND NOT isfinite(p_before_created_at)) OR (p_anchor IS NOT NULL AND p_before_id IS NOT NULL) THEN RAISE EXCEPTION 'invalid_message_page' USING ERRCODE='22023'; END IF;
 IF ojjuda_note_internal.friend_message_blocked(p_peer) THEN RAISE EXCEPTION 'friend_message_unavailable' USING ERRCODE='42501'; END IF;
 allowed:=p_app<>'legacy' AND NOT public.is_banned(viewer) AND EXISTS(SELECT 1 FROM public.friendships f WHERE f.status='accepted' AND ((f.requester=viewer AND f.addressee=p_peer) OR (f.requester=p_peer AND f.addressee=viewer)));
 -- Former friends can still reach their shared legacy archive, without gaining
 -- permission to send or reading a different app's conversation.
 IF NOT allowed AND NOT EXISTS(SELECT 1 FROM ojjuda_note_internal.friend_messages m WHERE m.app IN (p_app,'legacy') AND least(m.sender_id,m.recipient_id)=least(viewer,p_peer) AND greatest(m.sender_id,m.recipient_id)=greatest(viewer,p_peer)) THEN RAISE EXCEPTION 'friend_message_unavailable' USING ERRCODE='42501'; END IF;
 IF p_anchor IS NOT NULL THEN
  SELECT m.created_at INTO anchor_time FROM ojjuda_note_internal.friend_messages m WHERE m.app=p_app AND m.id=p_anchor AND viewer IN(m.sender_id,m.recipient_id) AND p_peer IN(m.sender_id,m.recipient_id);
  IF NOT FOUND THEN RAISE EXCEPTION 'friend_message_unavailable' USING ERRCODE='42501'; END IF;
 END IF;
 WITH candidates AS MATERIALIZED (
  SELECT m.id,m.app,m.sender_id,m.recipient_id,m.body,m.created_at FROM ojjuda_note_internal.friend_messages m
  WHERE m.app=p_app AND least(m.sender_id,m.recipient_id)=least(viewer,p_peer) AND greatest(m.sender_id,m.recipient_id)=greatest(viewer,p_peer)
  AND (p_before_id IS NULL OR (m.created_at,m.id)<(p_before_created_at,p_before_id))
  AND (p_anchor IS NULL OR (m.created_at,m.id)<=(anchor_time,p_anchor))
  ORDER BY m.created_at DESC,m.id DESC LIMIT p_limit+1
 ), page AS MATERIALIZED(SELECT * FROM candidates ORDER BY created_at DESC,id DESC LIMIT p_limit)
 SELECT jsonb_build_object('app',p_app,'has_legacy',EXISTS(SELECT 1 FROM ojjuda_note_internal.friend_messages l WHERE l.app='legacy' AND least(l.sender_id,l.recipient_id)=least(viewer,p_peer) AND greatest(l.sender_id,l.recipient_id)=greatest(viewer,p_peer)),'peer_id',p_peer,'nickname',(SELECT nickname FROM public.profiles WHERE id=p_peer),'can_send',allowed,
  'items',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.created_at,p.id) FROM page p),'[]'::jsonb),
  'has_more',(SELECT count(*)>p_limit FROM candidates),
  'next_cursor',CASE WHEN (SELECT count(*)>p_limit FROM candidates) THEN (SELECT jsonb_build_object('created_at',p.created_at,'id',p.id) FROM page p ORDER BY p.created_at,p.id LIMIT 1) ELSE NULL END),
  (SELECT array_agg(id) FROM page) INTO result,ids;
 INSERT INTO ojjuda_note_internal.world_notification_reads(user_id,event_id,event_created_at)
 SELECT viewer,'world:message:'||m.id::text,m.created_at FROM ojjuda_note_internal.friend_messages m WHERE m.app=p_app AND m.id=ANY(ids) AND m.recipient_id=viewer ON CONFLICT DO NOTHING;
 RETURN result;
END $function$
;

CREATE FUNCTION public.send_friend_message(p_app text,p_recipient uuid,p_body text,p_request uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $$ SELECT ojjuda_note_internal.send_friend_message(p_app,p_recipient,p_body,p_request) $$;
CREATE FUNCTION public.friend_message_target(p_app text,p_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT ojjuda_note_internal.friend_message_target(p_app,p_id) $$;
CREATE FUNCTION public.friend_message_thread(p_app text,p_peer uuid,p_limit integer DEFAULT 30,
 p_before_created_at timestamptz DEFAULT NULL,p_before_id uuid DEFAULT NULL,p_anchor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $$ SELECT ojjuda_note_internal.friend_message_thread(p_app,p_peer,p_limit,p_before_created_at,p_before_id,p_anchor) $$;

-- An old cached client cannot tell us its origin. Never silently classify it
-- as Agit or let it read/send across apps; refreshing loads the scoped client.
CREATE OR REPLACE FUNCTION ojjuda_note_internal.send_friend_message(p_recipient uuid,p_body text,p_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'sign_in_required' USING ERRCODE='42501'; END IF;
 RAISE EXCEPTION 'message_app_required' USING ERRCODE='22023';
END $$;

CREATE OR REPLACE FUNCTION public.send_friend_message(p_recipient uuid,p_body text,p_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'sign_in_required' USING ERRCODE='42501'; END IF;
 RAISE EXCEPTION 'message_app_required' USING ERRCODE='22023';
END $$;

CREATE OR REPLACE FUNCTION ojjuda_note_internal.friend_message_target(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'sign_in_required' USING ERRCODE='42501'; END IF;
 RAISE EXCEPTION 'message_app_required' USING ERRCODE='22023';
END $$;

CREATE OR REPLACE FUNCTION public.friend_message_target(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=''
AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'sign_in_required' USING ERRCODE='42501'; END IF;
 RAISE EXCEPTION 'message_app_required' USING ERRCODE='22023';
END $$;

CREATE OR REPLACE FUNCTION ojjuda_note_internal.friend_message_thread(p_peer uuid,p_limit integer DEFAULT 30,p_before_created_at timestamptz DEFAULT NULL,p_before_id uuid DEFAULT NULL,p_anchor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'sign_in_required' USING ERRCODE='42501'; END IF;
 RAISE EXCEPTION 'message_app_required' USING ERRCODE='22023';
END $$;

CREATE OR REPLACE FUNCTION public.friend_message_thread(p_peer uuid,p_limit integer DEFAULT 30,p_before_created_at timestamptz DEFAULT NULL,p_before_id uuid DEFAULT NULL,p_anchor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'sign_in_required' USING ERRCODE='42501'; END IF;
 RAISE EXCEPTION 'message_app_required' USING ERRCODE='22023';
END $$;

REVOKE ALL ON FUNCTION
 public.send_friend_message(text,uuid,text,uuid),
 public.friend_message_target(text,uuid),
 public.friend_message_thread(text,uuid,integer,timestamptz,uuid,uuid),
 ojjuda_note_internal.send_friend_message(text,uuid,text,uuid),
 ojjuda_note_internal.friend_message_target(text,uuid),
 ojjuda_note_internal.friend_message_thread(text,uuid,integer,timestamptz,uuid,uuid)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION
 public.send_friend_message(text,uuid,text,uuid),
 public.friend_message_target(text,uuid),
 public.friend_message_thread(text,uuid,integer,timestamptz,uuid,uuid),
 ojjuda_note_internal.send_friend_message(text,uuid,text,uuid),
 ojjuda_note_internal.friend_message_target(text,uuid),
 ojjuda_note_internal.friend_message_thread(text,uuid,integer,timestamptz,uuid,uuid)
 TO authenticated;

-- Keep existing event IDs and source/kind so old read markers still apply.
-- Message scope requires its target ID; kind alone no longer admits it.
CREATE OR REPLACE FUNCTION ojjuda_note_internal.notification_in_app(p_app text,p_source text,p_kind text)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path=''
AS $$
 SELECT p_app IN ('agit','park','pajang') AND CASE
   WHEN p_kind='world_message' THEN false
   WHEN p_source IN ('updates','support') OR p_kind='visit_gift' THEN true
   WHEN p_source='note' THEN p_app='park'
   WHEN p_source='world' AND p_kind IN ('world_friend_request','world_friend_accepted')
     THEN p_app IN ('agit','park')
   WHEN p_source='world' THEN p_app='agit'
   WHEN p_source='pajang' THEN p_app='pajang'
   ELSE false END
$$;

CREATE FUNCTION ojjuda_note_internal.notification_in_app(p_app text,p_source text,p_kind text,p_target_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT CASE WHEN p_kind='world_message' THEN
   p_source='world' AND p_app IN ('agit','park') AND EXISTS(
    SELECT 1 FROM ojjuda_note_internal.friend_messages m
    WHERE m.id::text=p_target_id AND m.app=p_app AND m.recipient_id=auth.uid()
      AND NOT ojjuda_note_internal.friend_message_blocked(m.sender_id))
 ELSE ojjuda_note_internal.notification_in_app(p_app,p_source,p_kind) END
$$;
REVOKE ALL ON FUNCTION ojjuda_note_internal.notification_in_app(text,text,text,text)
 FROM PUBLIC,anon,authenticated;

-- Patch the three existing scoped readers/writers with checked anchors, to
-- preserve unrelated notification types, visibility rules and enrichment.
DO $patch$
DECLARE signature text; definition text; old_clause text; new_clause text;
BEGIN
 FOREACH signature IN ARRAY ARRAY[
  'ojjuda_note_internal.notification_page(text,integer,timestamptz,text)',
  'ojjuda_note_internal.app_notification_unread_count(text)',
  'ojjuda_note_internal.mark_app_notifications_read(text,text[],timestamptz,timestamptz)'
 ] LOOP
  definition:=pg_get_functiondef(signature::regprocedure);
  IF signature LIKE '%notification_page(%' THEN
   old_clause:='p_app IS NULL OR ojjuda_note_internal.notification_in_app(p_app,v.source,v.kind)';
   new_clause:='CASE WHEN p_app IS NULL THEN v.kind<>''world_message'' ELSE ojjuda_note_internal.notification_in_app(p_app,v.source,v.kind,v.target_id) END';
  ELSIF signature LIKE '%mark_app_notifications_read(%' THEN
   old_clause:='ojjuda_note_internal.notification_in_app(p_app,v.source,v.kind)';
   new_clause:='CASE WHEN p_app IS NULL THEN v.kind<>''world_message'' ELSE ojjuda_note_internal.notification_in_app(p_app,v.source,v.kind,v.target_id) END';
  ELSE
   old_clause:='ojjuda_note_internal.notification_in_app(p_app,v.source,v.kind)';
   new_clause:='ojjuda_note_internal.notification_in_app(p_app,v.source,v.kind,v.target_id)';
  END IF;
  IF (length(definition)-length(replace(definition,old_clause,'')))/length(old_clause)<>1 THEN
   RAISE EXCEPTION 'Changed notification app-scope anchor: %',signature;
  END IF;
  EXECUTE replace(definition,old_clause,new_clause);
 END LOOP;
END $patch$;

-- Legacy notification APIs keep non-message notifications working, but cannot
-- expose or mark any app's messages without an explicit app.
CREATE OR REPLACE FUNCTION ojjuda_note_internal.app_notification_unread_count()
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT count(*)::integer FROM ojjuda_note_internal.visible_app_notifications() n
 WHERE n.read_at IS NULL AND n.kind<>'world_message' $$;
CREATE OR REPLACE FUNCTION public.mark_app_notifications_read(p_ids text[] DEFAULT NULL,
 p_expected_created_at timestamptz DEFAULT NULL,p_before timestamptz DEFAULT NULL)
RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $$ SELECT ojjuda_note_internal.mark_app_notifications_read(NULL::text,p_ids,p_expected_created_at,p_before) $$;
-- The unscoped writer is now implementation-only; the scoped definer invokes
-- it with an explicitly filtered batch of IDs.
REVOKE EXECUTE ON FUNCTION ojjuda_note_internal.mark_app_notifications_read(text[],timestamptz,timestamptz)
 FROM PUBLIC,anon,authenticated;

-- Operator coupon deliveries originate in Agit. Preserve installed function
-- behavior while making its direct INSERT explicit; some installs omit it.
DO $coupon$
DECLARE installed regprocedure:=to_regprocedure('ojjuda_rewards_internal.send_coupon(uuid,text,text,text,date)');
 definition text; old_clause text; new_clause text;
BEGIN
 IF installed IS NOT NULL THEN
  definition:=pg_get_functiondef(installed);
  old_clause:=E'insert into ojjuda_note_internal.friend_messages(sender_id,recipient_id,body,request_id)\n  values(sender,';
  new_clause:=E'insert into ojjuda_note_internal.friend_messages(app,sender_id,recipient_id,body,request_id)\n  values(''agit'',sender,';
  IF (length(definition)-length(replace(definition,old_clause,'')))/length(old_clause)<>1 THEN
   RAISE EXCEPTION 'Changed coupon message app-scope anchor';
  END IF;
  EXECUTE replace(definition,old_clause,new_clause);
 END IF;
END $coupon$;

NOTIFY pgrst,'reload schema';
commit;

