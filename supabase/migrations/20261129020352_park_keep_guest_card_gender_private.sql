-- An anonymous original card has no account identity. Its displayed gender is private.
DO $change$
DECLARE
 source text := pg_get_functiondef('ojjuda_note_internal.record_card_gender()'::regprocedure);
 old_guard constant text := 'if auth.uid() is not null then';
BEGIN
 IF strpos(source,old_guard)=0 THEN RAISE EXCEPTION 'Card identity trigger changed'; END IF;
 EXECUTE replace(source,old_guard,'if auth.uid() is not null and (new.author_id is not null or ojjuda_note_internal.park_member_session()) then');
END $change$;
