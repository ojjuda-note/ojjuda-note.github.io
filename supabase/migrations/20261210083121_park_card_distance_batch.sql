-- Filtered Park lists use the same visibility and location rules as card detail.
-- Return only the coarse distance label; never return card content or coordinates.
CREATE OR REPLACE FUNCTION ojjuda_note.get_card_distances(
  p_ids uuid[],
  p_lat double precision DEFAULT NULL,
  p_lon double precision DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_ids uuid[];
  v_id uuid;
  v_card jsonb;
  v_result jsonb := '[]'::jsonb;
BEGIN
  IF (p_lat IS NULL) <> (p_lon IS NULL)
     OR (p_lat IS NOT NULL AND
       (p_lat NOT BETWEEN -90 AND 90 OR p_lon NOT BETWEEN -180 AND 180)) THEN
    RAISE EXCEPTION 'Invalid card distance request' USING ERRCODE = '22023';
  END IF;

  SELECT array_agg(id ORDER BY first_seen) INTO v_ids
  FROM (
    SELECT id, min(ordinality) AS first_seen
    FROM unnest(p_ids) WITH ORDINALITY AS requested(id, ordinality)
    WHERE id IS NOT NULL
    GROUP BY id
    ORDER BY first_seen
    LIMIT 61
  ) AS unique_ids;

  IF cardinality(v_ids) > 60 THEN
    RAISE EXCEPTION 'At most 60 card distances may be requested' USING ERRCODE = '22023';
  END IF;
  IF p_lat IS NULL OR coalesce(cardinality(v_ids), 0) = 0 THEN
    RETURN v_result;
  END IF;

  FOREACH v_id IN ARRAY v_ids LOOP
    v_card := ojjuda_note.get_card(v_id, p_lat, p_lon);
    -- get_card enforces visibility, membership, Park's own OFF preference and
    -- guardian permission. Its memo distance comes only from coarse coordinates.
    IF v_card->>'kind' = 'memo'
       AND nullif(btrim(v_card->>'distance_band'), '') IS NOT NULL THEN
      v_result := v_result || jsonb_build_array(jsonb_build_object(
        'id', v_id, 'distance_band', v_card->>'distance_band'));
    END IF;
  END LOOP;
  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION ojjuda_note.get_card_distances(uuid[], double precision, double precision) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ojjuda_note.get_card_distances(uuid[], double precision, double precision)
  TO anon, authenticated, park_junior;

NOTIFY pgrst, 'reload schema';
