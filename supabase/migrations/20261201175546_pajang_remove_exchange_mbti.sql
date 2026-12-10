-- Remove the retired MBTI field from profile editing and accepted exchanges.
-- Existing rows remain untouched. A later normal profile save drops only the
-- retired key; the separate assessment/type-selection system is unchanged.
set local lock_timeout = '4s';

do $migration$
declare
  fields_definition text:=pg_get_functiondef('pajang_private.exchange_fields(jsonb)'::regprocedure);
  profile_definition text:=pg_get_functiondef('pajang_private.exchange_profile(uuid,boolean)'::regprocedure);
  fields_old text:=$old$  for item in select key,value from jsonb_each(input) loop$old$;
  fields_new text:=$new$  -- Ignore only the retired key from older profile editors.
  input := input - 'mbti';
  for item in select key,value from jsonb_each(input) loop$new$;
  profile_old text:=$old$'fields',coalesce(p.fields,'{}'::jsonb),$old$;
  profile_new text:=$new$'fields',coalesce(p.fields,'{}'::jsonb) - 'mbti',$new$;
begin
  -- Patch the audited expressions without replacing other deployed validation,
  -- masking, age/gender visibility, security mode, grants or search_path.
  if length(fields_definition)-length(replace(fields_definition,fields_old,''))<>length(fields_old)
    or length(profile_definition)-length(replace(profile_definition,profile_old,''))<>length(profile_old) then
    raise exception 'Pajang exchange profile functions changed; review the MBTI field retirement before applying.';
  end if;
  execute replace(fields_definition,fields_old,fields_new);
  execute replace(profile_definition,profile_old,profile_new);
end;
$migration$;

notify pgrst,'reload schema';
