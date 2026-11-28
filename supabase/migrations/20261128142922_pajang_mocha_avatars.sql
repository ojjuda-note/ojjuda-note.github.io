-- Mocha Date joins Pinstripe in catalog v5. Older catalogs retain their original limits.
set local lock_timeout='4s';

alter table pajang_private.people
  drop constraint people_profile_avatar_valid,
  add constraint people_profile_avatar_valid check (
    jsonb_typeof(avatar) = 'object'
    and avatar ?& array['id','form','bg']
    and avatar - array['id','form','bg'] = '{}'::jsonb
    and jsonb_typeof(avatar->'id') = 'number' and (avatar->>'id') ~ '^([1-9][0-9]?|1[0-9]{2}|200|20[2-9]|21[01])$'
    and jsonb_typeof(avatar->'form') = 'string' and (avatar->>'form') in ('mini','full')
    and jsonb_typeof(avatar->'bg') = 'number' and (avatar->>'bg') ~ '^[0-8]$'
  );

alter table pajang_private.character_ownership
  drop constraint character_ownership_character_id_check,
  add constraint character_ownership_character_id_check
    check (character_id between 2 and 211 and character_id not in (101,201));

do $migration$
declare
  patch record;
  definition text;
begin
  for patch in select * from (values
    ('pajang_private.avatar_for_collection(jsonb,text)',
      $old$in ('202'::jsonb,'204'::jsonb,'206'::jsonb,'208'::jsonb)$old$,
      $new$in ('202'::jsonb,'204'::jsonb,'206'::jsonb,'208'::jsonb,'210'::jsonb)$new$),
    ('pajang_private.avatar_for_collection(jsonb,text)',
      $old$in ('203'::jsonb,'205'::jsonb,'207'::jsonb,'209'::jsonb)$old$,
      $new$in ('203'::jsonb,'205'::jsonb,'207'::jsonb,'209'::jsonb,'211'::jsonb)$new$),
    ('pajang_private.legacy_avatar_id(integer,integer)',
      'outfit in (202,204,206,208)','outfit in (202,204,206,208,210)'),
    ('pajang_private.legacy_avatar_id(integer,integer)',
      'outfit in (203,205,207,209)','outfit in (203,205,207,209,211)'),
    ('public.pajang_character_purchase(uuid,integer,uuid)',
      'p_character not between 2 and 209','p_character not between 2 and 211'),
    ('public.pajang_profile_details(text,jsonb)',
      $old$(previous_avatar->>'catalogId') !~ '^(10[1-9]|1[1-9][0-9]|200|20[2-9])$'$old$,
      $new$(previous_avatar->>'catalogId') !~ '^(10[1-9]|1[1-9][0-9]|200|20[2-9]|21[01])$'$new$)
  ) as changes(signature,before_text,after_text)
  loop
    definition:=pg_get_functiondef(patch.signature::regprocedure);
    if cardinality(string_to_array(definition,patch.before_text))<>2 then
      raise exception 'Unexpected Mocha Date catalog definition in %',patch.signature;
    end if;
    execute replace(definition,patch.before_text,patch.after_text);
  end loop;
end;
$migration$;
