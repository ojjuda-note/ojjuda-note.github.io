-- Park cards and Pajang retain their existing settings. These other surfaces
-- store a switch and revision only. No device location is copied or stored.
CREATE TABLE ojjuda_account_internal.app_location_preferences (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  app text NOT NULL CHECK (app IN ('agit','doori','date','festival','restaurants','glasses')),
  enabled boolean NOT NULL,
  version bigint NOT NULL CHECK (version > 0),
  PRIMARY KEY (user_id,app)
);
ALTER TABLE ojjuda_account_internal.app_location_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ojjuda_account_internal.app_location_preferences
  FROM PUBLIC,anon,authenticated,park_junior,agit_junior,service_role;

-- Honour each pre-existing opt-out once. Later radar changes have no effect.
INSERT INTO ojjuda_account_internal.app_location_preferences(user_id,app,enabled,version)
SELECT old.user_id,scope.app,false,1
FROM ojjuda_account_internal.location_preferences old
CROSS JOIN (VALUES ('agit'),('doori'),('date'),('festival'),('restaurants'),('glasses')) AS scope(app)
WHERE NOT old.enabled;

CREATE FUNCTION ojjuda_account_internal.app_location_preference(
  p_app text,p_account_id uuid,p_enabled boolean,p_expected_version bigint
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
  actor uuid := ojjuda_restaurants_internal.require_member();
  state ojjuda_account_internal.app_location_preferences;
BEGIN
  IF actor IS NULL OR p_account_id IS DISTINCT FROM actor
     OR coalesce((auth.jwt()->>'is_anonymous')::boolean,false) THEN
    RAISE EXCEPTION '회원 정보를 다시 확인해 주세요.' USING ERRCODE='42501';
  END IF;
  IF p_app IS NULL OR p_app NOT IN ('agit','doori','date','festival','restaurants','glasses') THEN
    RAISE EXCEPTION '지원하지 않는 앱입니다.' USING ERRCODE='22023';
  END IF;
  -- Check current guardian consent on every request, even with an older JWT.
  -- A Park junior may use the glasses switch only, never another app's switch.
  IF public.park_guardian_location_allowed() IS DISTINCT FROM true
     OR NOT EXISTS (
       SELECT 1 FROM auth.users u WHERE u.id=actor
         AND u.role IS DISTINCT FROM 'agit_junior'
         AND coalesce(u.raw_app_meta_data->>'agit_guardian_account','false') <> 'true'
         AND (p_app='glasses' OR (
           u.role IS DISTINCT FROM 'park_junior'
           AND coalesce(u.raw_app_meta_data->>'park_guardian_account','false') <> 'true'
           AND coalesce(auth.jwt()->>'role','') <> 'park_junior'
         ))
     ) THEN
    RAISE EXCEPTION '위치 사용 권한을 확인해 주세요.' USING ERRCODE='42501';
  END IF;
  IF p_enabled IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || ':' || p_app,126));
  END IF;
  SELECT * INTO state FROM ojjuda_account_internal.app_location_preferences
    WHERE user_id=actor AND app=p_app;
  state.enabled := coalesce(state.enabled,true);
  state.version := coalesce(state.version,0);
  IF p_enabled IS NOT NULL THEN
    IF p_expected_version IS NOT NULL AND p_expected_version <> state.version THEN
      RAISE EXCEPTION '다른 화면에서 위치 설정이 바뀌었어요. 현재 설정을 확인해 주세요.' USING ERRCODE='PT412';
    END IF;
    INSERT INTO ojjuda_account_internal.app_location_preferences(user_id,app,enabled,version)
    VALUES(actor,p_app,p_enabled,state.version+1)
    ON CONFLICT(user_id,app) DO UPDATE SET enabled=excluded.enabled,version=excluded.version
    RETURNING * INTO state;
  END IF;
  RETURN jsonb_build_object('enabled',state.enabled,'version',state.version);
END $fn$;
REVOKE ALL ON FUNCTION ojjuda_account_internal.app_location_preference(text,uuid,boolean,bigint)
  FROM PUBLIC,anon,authenticated,park_junior,agit_junior,service_role;
GRANT EXECUTE ON FUNCTION ojjuda_account_internal.app_location_preference(text,uuid,boolean,bigint)
  TO authenticated,park_junior;

CREATE FUNCTION public.ojjuda_app_location_preference(
  p_app text,p_account_id uuid,p_enabled boolean DEFAULT NULL,p_expected_version bigint DEFAULT NULL
) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
  SELECT ojjuda_account_internal.app_location_preference(p_app,p_account_id,p_enabled,p_expected_version)
$fn$;
REVOKE ALL ON FUNCTION public.ojjuda_app_location_preference(text,uuid,boolean,bigint)
  FROM PUBLIC,anon,authenticated,park_junior,agit_junior,service_role;
GRANT EXECUTE ON FUNCTION public.ojjuda_app_location_preference(text,uuid,boolean,bigint)
  TO authenticated,park_junior;

-- Change only the viewer's glasses preference source. Keep the original
-- visibility, age, guardian, signed-in member, and coarse-distance checks.
DO $patch$
DECLARE
  src text := pg_get_functiondef('ojjuda_note_internal.glasses_replies(uuid,double precision,double precision,uuid,timestamptz)'::regprocedure);
  old_guard text := $old$OR EXISTS (SELECT 1 FROM ojjuda_account_internal.location_preferences
                WHERE user_id = member_id AND NOT enabled)$old$;
  new_guard text := $new$OR EXISTS (SELECT 1 FROM ojjuda_account_internal.app_location_preferences
                WHERE user_id = member_id AND app = 'glasses' AND NOT enabled)$new$;
BEGIN
  IF cardinality(string_to_array(src,old_guard)) <> 2
     OR strpos(src,'public.park_guardian_location_allowed() IS DISTINCT FROM true') = 0
     OR strpos(src,'is_anonymous') = 0 THEN
    RAISE EXCEPTION 'Review current glasses reply authorization before changing the location preference.';
  END IF;
  EXECUTE replace(src,old_guard,new_guard);
END $patch$;
NOTIFY pgrst, 'reload schema';
