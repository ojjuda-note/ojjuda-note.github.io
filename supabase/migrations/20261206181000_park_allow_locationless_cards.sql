-- Allow publishing regular Park memos and comments even when the user turned location off.
-- Events still require coordinates; when coordinates are omitted, skip card_locations insertion.
DO $migration$
DECLARE
  fn_oid constant regprocedure :=
    'ojjuda_note_internal.publish_card_core(uuid,text,text,text[],text,jsonb,double precision,double precision,uuid,text)'::regprocedure;
  src text;
  revised text;
  old_loc_check constant text := E'OR p_lat IS NULL OR p_lon IS NULL\n     OR p_lat NOT BETWEEN -90 AND 90 OR p_lon NOT BETWEEN -180 AND 180';
  new_loc_check constant text := E'OR (p_lat IS NULL) <> (p_lon IS NULL)\n     OR (p_lat IS NOT NULL AND (p_lat NOT BETWEEN -90 AND 90 OR p_lon NOT BETWEEN -180 AND 180))';
  old_insert constant text := E'  INSERT INTO ojjuda_note_internal.card_locations\n    (card_id,author_id,exact_lat,exact_lon,coarse_lat,coarse_lon)\n  VALUES(v_id,v_user,p_lat,p_lon,\n    ojjuda_note_internal.snap_lat(p_lat),\n    ojjuda_note_internal.snap_lon(p_lat,p_lon));';
  new_insert constant text := E'  IF p_lat IS NOT NULL AND p_lon IS NOT NULL THEN\n    INSERT INTO ojjuda_note_internal.card_locations\n      (card_id,author_id,exact_lat,exact_lon,coarse_lat,coarse_lon)\n    VALUES(v_id,v_user,p_lat,p_lon,\n      ojjuda_note_internal.snap_lat(p_lat),\n      ojjuda_note_internal.snap_lon(p_lat,p_lon));\n  END IF;';
BEGIN
  src := pg_get_functiondef(fn_oid);
  IF position(old_loc_check IN src) = 0 THEN
    RAISE EXCEPTION 'Missing expected p_lat/p_lon validation in %', fn_oid;
  END IF;
  IF position(old_insert IN src) = 0 THEN
    RAISE EXCEPTION 'Missing expected card_locations insert in %', fn_oid;
  END IF;
  revised := replace(replace(src, old_loc_check, new_loc_check), old_insert, new_insert);
  EXECUTE revised;
END;
$migration$;
