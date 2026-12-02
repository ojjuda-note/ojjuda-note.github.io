-- Notification badges only need to know whether one card and its ancestors
-- remain visible. Rebuilding the whole public feed for every notification can
-- exhaust the API statement timeout even when the inbox itself is small.
SET LOCAL lock_timeout = '4s';

CREATE OR REPLACE FUNCTION ojjuda_note_internal.notification_card_visible(p_card_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $function$
  WITH RECURSIVE viewer AS MATERIALIZED (
    SELECT auth.uid() AS id,
      ojjuda_note_internal.park_member_tags_allowed() AS tags_allowed
  ), ancestors AS (
    SELECT c.id,c.parent_id,c.author_id,c.kind,c.archived_at,c.tags,c.body,
      ARRAY[c.id] AS path
    FROM ojjuda_note.cards c
    WHERE c.id=p_card_id AND (SELECT v.id FROM viewer v) IS NOT NULL
    UNION ALL
    SELECT c.id,c.parent_id,c.author_id,c.kind,c.archived_at,c.tags,c.body,
      a.path||c.id
    FROM ancestors a
    JOIN ojjuda_note.cards c ON c.id=a.parent_id
    WHERE NOT c.id=ANY(a.path)
  )
  SELECT (SELECT v.id FROM viewer v) IS NOT NULL
    -- A missing parent or a cycle must not make an orphaned reply visible.
    AND EXISTS (SELECT 1 FROM ancestors a WHERE a.parent_id IS NULL)
    AND NOT EXISTS (
      SELECT 1 FROM ancestors a CROSS JOIN viewer v
      WHERE (a.kind<>'event' AND a.archived_at IS NULL
        AND (v.tags_allowed OR NOT ojjuda_note_internal.park_has_member_tag(a.tags,a.body))) IS NOT TRUE
        OR EXISTS (SELECT 1 FROM ojjuda_note_internal.card_moderation m
          WHERE m.card_id=a.id AND m.hidden)
        OR EXISTS (SELECT 1 FROM ojjuda_note_internal.blocks b
          WHERE (b.blocker_id=v.id AND b.blocked_id=a.author_id)
             OR (b.blocker_id=a.author_id AND b.blocked_id=v.id))
    );
$function$;

-- CREATE OR REPLACE preserves the existing private execute grant. The helper
-- remains reachable only through the app-scoped notification APIs.
