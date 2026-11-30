-- Signed-anonymous Supabase sessions use the same guest publication limits and anonymous attribution.
DO $change$
DECLARE
 source text := pg_get_functiondef('ojjuda_note.publish_guest_card(uuid,text,uuid)'::regprocedure);
 old_guard constant text := 'IF auth.uid() IS NOT NULL THEN RAISE EXCEPTION ''guest_only''';
BEGIN
 IF strpos(source,old_guard)=0 THEN RAISE EXCEPTION 'Guest identity guard changed'; END IF;
 EXECUTE replace(source,old_guard,'IF ojjuda_note_internal.park_member_session() THEN RAISE EXCEPTION ''guest_only''');
END $change$;
