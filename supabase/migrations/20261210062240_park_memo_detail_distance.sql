-- Match Park's feed distance only after the existing detail visibility checks.
-- Keep the same function, access checks, ACL, event logic and no-location shape.
DO $patch$
DECLARE
  src text := pg_get_functiondef('ojjuda_note.get_card(uuid,double precision,double precision)'::regprocedure);
  old_branch text := $old$  SELECT * INTO v_card FROM ojjuda_note_internal.visible_cards_feed pc WHERE pc.id=p_id;
  IF FOUND THEN
    v_visual := ojjuda_note_internal.card_visual_for(p_id);
    RETURN to_jsonb(v_card)||jsonb_build_object($old$;
  new_branch text := $new$  SELECT * INTO v_card FROM ojjuda_note_internal.visible_cards_feed pc WHERE pc.id=p_id;
  IF FOUND THEN
    v_visual := ojjuda_note_internal.card_visual_for(p_id);
    IF v_card.kind = 'memo' AND p_lat IS NOT NULL AND p_lon IS NOT NULL
       AND ojjuda_note_internal.park_member_session()
       AND NOT EXISTS (
         SELECT 1 FROM ojjuda_account_internal.park_location_preferences pref
         WHERE pref.user_id = auth.uid() AND NOT pref.enabled
       ) THEN
      SELECT ojjuda_note_internal.distance_m(p_lat,p_lon,loc.coarse_lat,loc.coarse_lon)
        INTO v_distance FROM ojjuda_note_internal.card_locations loc
        WHERE loc.card_id = v_card.id
          AND loc.coarse_lat IS NOT NULL AND loc.coarse_lon IS NOT NULL;
    END IF;
    RETURN to_jsonb(v_card)
      || CASE WHEN v_distance IS NULL THEN '{}'::jsonb
              ELSE jsonb_build_object('distance_band',
                CASE WHEN v_distance <= 1000 THEN '근처'
                     ELSE ceil(v_distance / 1000.0)::integer::text || 'km' END)
         END
      || jsonb_build_object($new$;
BEGIN
  IF cardinality(string_to_array(src,old_branch)) <> 2
     OR strpos(src,'NOT public.park_guardian_location_allowed()') = 0
     OR strpos(src,'Invalid card detail request') = 0 THEN
    RAISE EXCEPTION 'Unrecognized Park card detail function. Review the current visibility and location checks.';
  END IF;
  EXECUTE replace(src,old_branch,new_branch);
END $patch$;
