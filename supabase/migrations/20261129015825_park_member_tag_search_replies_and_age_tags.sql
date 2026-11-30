-- Keep public reading and original posts available while reserving search and replies for members.
CREATE FUNCTION ojjuda_note_internal.park_member_session() RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL AND coalesce(auth.jwt()->>'is_anonymous','false') <> 'true'
$$;
CREATE FUNCTION ojjuda_note_internal.park_member_tags_allowed() RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT ojjuda_note_internal.park_member_session()
     AND coalesce(auth.jwt()->>'role','') <> 'park_junior'
     AND coalesce(auth.jwt()->'app_metadata'->>'park_guardian_account','false') <> 'true'
$$;
CREATE FUNCTION ojjuda_note_internal.park_member_tag(label text) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = '' AS $$
  SELECT regexp_replace(lower(normalize(label,NFKC)), '[#[:space:]_-]', '', 'g')
     = ANY(ARRAY['19금','19세이상','만19세이상','19세미만관람불가','성인','성인용','성인전용','성인물',
                 '성인콘텐츠','성인컨텐츠','성인인증','청소년관람불가','청소년이용불가','미성년자관람불가',
                 '후방주의','19+','18+','r19','r18','adult','adultonly','adultsonly','nsfw'])
$$;
CREATE FUNCTION ojjuda_note_internal.park_has_member_tag(labels text[], body text) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = '' AS $$
  SELECT EXISTS (SELECT FROM unnest(labels) AS t WHERE ojjuda_note_internal.park_member_tag(t))
    OR (coalesce(body,'') ~ '[#＃]' AND EXISTS (
      SELECT FROM regexp_matches(normalize(body,NFKC),'#([[:alnum:]가-힣_+-]+)','g') AS m
      WHERE ojjuda_note_internal.park_member_tag(m[1])))
$$;
REVOKE ALL ON FUNCTION ojjuda_note_internal.park_member_session(), ojjuda_note_internal.park_member_tags_allowed(),
 ojjuda_note_internal.park_member_tag(text), ojjuda_note_internal.park_has_member_tag(text[],text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ojjuda_note_internal.park_member_session(), ojjuda_note_internal.park_member_tags_allowed(),
 ojjuda_note_internal.park_member_tag(text), ojjuda_note_internal.park_has_member_tag(text[],text)
 TO anon, authenticated, park_junior, service_role, ojjuda_note_feed_reader;

-- Apply eligibility before recursion so untagged descendants cannot surface by a shared link.
DO $change$
DECLARE src text; marker text := 'WHERE c_1.kind';
BEGIN
 src := pg_get_viewdef('ojjuda_note_internal.visible_cards_feed'::regclass,true);
 IF strpos(src,marker)=0 THEN RAISE EXCEPTION 'Visibility view changed'; END IF;
 EXECUTE 'CREATE OR REPLACE VIEW ojjuda_note_internal.visible_cards_feed WITH (security_barrier=true,security_invoker=false) AS '
  || replace(src,marker,'WHERE ((SELECT ojjuda_note_internal.park_member_tags_allowed()) OR NOT ojjuda_note_internal.park_has_member_tag(c_1.tags,c_1.body)) AND c_1.kind');
END $change$;

-- The general query view is also used for tag filtering. Guests may read rows, but
-- only fixed, paginated JSON reads below expose their ordinary display labels.
DO $change$
DECLARE src text; marker text := E'\n    tags,';
BEGIN
 src := pg_get_viewdef('ojjuda_note.public_cards'::regclass,true);
 IF strpos(src,marker)=0 THEN RAISE EXCEPTION 'Public tag projection changed'; END IF;
 EXECUTE 'CREATE OR REPLACE VIEW ojjuda_note.public_cards WITH (security_barrier=true,security_invoker=true) AS '
  || replace(src,marker,E'\n    CASE WHEN (SELECT ojjuda_note_internal.park_member_session()) THEN tags ELSE ARRAY[]::text[] END AS tags,');
END $change$;

DO $change$
DECLARE src text; before text; a text; b text;
BEGIN
 src := pg_get_functiondef('ojjuda_note.list_cards(text,double precision,double precision,integer,integer,jsonb)'::regprocedure);
 FOR a,b IN SELECT * FROM (VALUES
  ('AND NOT (c.tags @> ARRAY[''19금'']::text[])','AND NOT (c.tags @> ARRAY[''19금'']::text[]) AND ((SELECT ojjuda_note_internal.park_member_tags_allowed()) OR NOT ojjuda_note_internal.park_has_member_tag(c.tags,c.body))'),
  ('AND reply.archived_at IS NULL','AND reply.archived_at IS NULL AND ((SELECT ojjuda_note_internal.park_member_tags_allowed()) OR NOT ojjuda_note_internal.park_has_member_tag(reply.tags,reply.body))'),
  ('      c.tags,c.background_key,c.created_at,c.edited_at,','      CASE WHEN (SELECT ojjuda_note_internal.park_member_session()) THEN c.tags ELSE ARRAY[]::text[] END,c.background_key,c.created_at,c.edited_at,'),
  ('r.display_name,r.tags,','r.display_name,CASE WHEN (SELECT ojjuda_note_internal.park_member_session()) THEN r.tags ELSE ARRAY[]::text[] END,')
 ) rules LOOP
  before:=src;src:=replace(src,a,b);IF src=before THEN RAISE EXCEPTION 'Feed source changed at %',a; END IF;
 END LOOP;
 EXECUTE src;
 src:=pg_get_functiondef('ojjuda_note.get_card(uuid,double precision,double precision)'::regprocedure);
 a:='SELECT * INTO v_card FROM ojjuda_note.public_cards pc';b:='SELECT * INTO v_card FROM ojjuda_note_internal.visible_cards_feed pc';
 IF strpos(src,a)=0 OR strpos(src,'AND ojjuda_note_internal.can_read_card(c.id)')=0 THEN RAISE EXCEPTION 'Detail source changed'; END IF;
 EXECUTE replace(replace(src,a,b),'AND ojjuda_note_internal.can_read_card(c.id)',
  'AND ojjuda_note_internal.can_read_card(c.id) AND ((SELECT ojjuda_note_internal.park_member_tags_allowed()) OR NOT ojjuda_note_internal.park_has_member_tag(c.tags,c.body))');

 src:=pg_get_functiondef('ojjuda_note.publish_guest_card(uuid,text,uuid)'::regprocedure);
 a:='IF auth.uid() IS NOT NULL';b:='IF p_parent_id IS NOT NULL THEN RAISE EXCEPTION ''park_member_reply_required'' USING ERRCODE=''42501''; END IF;
  IF ojjuda_note_internal.park_has_member_tag(NULL,p_body) THEN RAISE EXCEPTION ''park_member_tag_required'' USING ERRCODE=''42501''; END IF;
  IF auth.uid() IS NOT NULL';
 IF strpos(src,a)=0 OR strpos(src,'  INSERT INTO ojjuda_note.cards(')=0 THEN RAISE EXCEPTION 'Guest publication source changed'; END IF;
 EXECUTE replace(replace(src,a,b),'  INSERT INTO ojjuda_note.cards(',
  '  IF ojjuda_note_internal.park_has_member_tag(card_tags,body_text) THEN RAISE EXCEPTION ''park_member_tag_required'' USING ERRCODE=''42501''; END IF;
  INSERT INTO ojjuda_note.cards(');
END $change$;

-- A signed anonymous JWT is also a guest. Preserve system publications without a user JWT.
CREATE FUNCTION ojjuda_note_internal.check_park_member_write() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NOT NULL THEN
  IF NEW.parent_id IS NOT NULL AND NOT ojjuda_note_internal.park_member_session() THEN
   RAISE EXCEPTION 'park_member_reply_required' USING ERRCODE='42501';
  END IF;
  IF NOT ojjuda_note_internal.park_member_tags_allowed() AND ojjuda_note_internal.park_has_member_tag(NEW.tags,NEW.body) THEN
   RAISE EXCEPTION 'park_member_tag_required' USING ERRCODE='42501';
  END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION ojjuda_note_internal.check_park_member_write() FROM PUBLIC;
CREATE TRIGGER note_member_write BEFORE INSERT OR UPDATE OF body,tags,parent_id ON ojjuda_note.cards
FOR EACH ROW EXECUTE FUNCTION ojjuda_note_internal.check_park_member_write();

CREATE FUNCTION ojjuda_note.guest_card_feed(p_sort text, p_limit integer, p_cursor jsonb) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg((to_jsonb(row)-'ordinality')||jsonb_build_object('tags',c.tags) ORDER BY row.ordinality),'[]'::jsonb)
 FROM ojjuda_note.list_cards(p_sort,NULL,NULL,30000,p_limit,p_cursor) WITH ORDINALITY AS row
 JOIN ojjuda_note.cards c ON c.id=row.id
 WHERE p_sort IN ('recent','popular') AND NOT ojjuda_note_internal.park_has_member_tag(c.tags,c.body)
$$;
CREATE FUNCTION ojjuda_note.guest_card_replies(p_parent uuid,p_before timestamptz,p_before_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(to_jsonb(page) ORDER BY page.created_at DESC,page.id DESC),'[]'::jsonb) FROM
 (SELECT v.* FROM ojjuda_note_internal.visible_cards_feed v
  WHERE NOT ojjuda_note_internal.park_member_session() AND v.parent_id=p_parent AND v.kind='comment'
    AND (p_before IS NULL OR (v.created_at,v.id)<(p_before,p_before_id))
  ORDER BY v.created_at DESC,v.id DESC LIMIT 30) page
$$;
REVOKE ALL ON FUNCTION ojjuda_note.guest_card_feed(text,integer,jsonb),ojjuda_note.guest_card_replies(uuid,timestamptz,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ojjuda_note.guest_card_feed(text,integer,jsonb),ojjuda_note.guest_card_replies(uuid,timestamptz,uuid) TO anon,authenticated;
