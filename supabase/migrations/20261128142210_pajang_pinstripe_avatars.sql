-- Catalog v5 adds one pinstripe outfit for each registered collection.
set local lock_timeout='4s';

alter table pajang_private.people
  drop constraint people_profile_avatar_valid,
  add constraint people_profile_avatar_valid check (
    jsonb_typeof(avatar) = 'object'
    and avatar ?& array['id','form','bg']
    and avatar - array['id','form','bg'] = '{}'::jsonb
    and jsonb_typeof(avatar->'id') = 'number' and (avatar->>'id') ~ '^([1-9][0-9]?|1[0-9]{2}|200|20[2-9])$'
    and jsonb_typeof(avatar->'form') = 'string' and (avatar->>'form') in ('mini','full')
    and jsonb_typeof(avatar->'bg') = 'number' and (avatar->>'bg') ~ '^[0-8]$'
  );

alter table pajang_private.character_ownership
  drop constraint character_ownership_character_id_check,
  add constraint character_ownership_character_id_check
    check (character_id between 2 and 209 and character_id not in (101,201));

create or replace function pajang_private.legacy_avatar_id(outfit integer,catalog integer)
returns integer language sql immutable set search_path='' as $$
  select case
    when catalog>=5 or (catalog=4 and outfit<=207) or (catalog=3 and outfit<=205) then outfit
    when outfit in (202,204,206,208) then 1
    when outfit in (203,205,207,209) then case when catalog>=2 then 101 else 1 end
    when catalog=1 and outfit between 101 and 200 then outfit-100
    else outfit end;
$$;

-- Update only the catalog boundaries in the existing purchase and profile paths.
do $migration$
declare
  patch record;
  definition text;
begin
  for patch in select * from (values
    ('pajang_private.avatar_for_collection(jsonb,text)',
      $old$in ('202'::jsonb,'204'::jsonb,'206'::jsonb)$old$,
      $new$in ('202'::jsonb,'204'::jsonb,'206'::jsonb,'208'::jsonb)$new$),
    ('pajang_private.avatar_for_collection(jsonb,text)',
      $old$in ('203'::jsonb,'205'::jsonb,'207'::jsonb)$old$,
      $new$in ('203'::jsonb,'205'::jsonb,'207'::jsonb,'209'::jsonb)$new$),
    ('public.pajang_character_purchase(uuid,integer,uuid)',
      'p_character not between 2 and 207','p_character not between 2 and 209'),
    ('public.pajang_profile_details(text,jsonb)',
      $old$case p_data->'avatarCatalog' when '3'::jsonb then 3$old$,
      $new$case p_data->'avatarCatalog' when '4'::jsonb then 4 when '3'::jsonb then 3$new$),
    ('public.pajang_profile_details(text,jsonb)',
      $old$if p_data->'avatarCatalog'='4'::jsonb then$old$,
      $new$if p_data->'avatarCatalog'='5'::jsonb then$new$),
    ('public.pajang_profile_details(text,jsonb)',
      'if catalog in (2,3) then','if catalog in (2,3,4) then'),
    ('public.pajang_profile_details(text,jsonb)',
      $old$(next_avatar->>'id') !~ '^([1-9][0-9]?|1[0-9]{2}|200|20[2-5])$'$old$,
      $new$(next_avatar->>'id') !~ '^([1-9][0-9]?|1[0-9]{2}|200|20[2-7])$'$new$),
    ('public.pajang_profile_details(text,jsonb)',
      $old$(previous_avatar->>'catalogId') !~ '^(10[1-9]|1[1-9][0-9]|200|20[2-7])$'$old$,
      $new$(previous_avatar->>'catalogId') !~ '^(10[1-9]|1[1-9][0-9]|200|20[2-9])$'$new$),
    ('public.pajang_profile_details(text,jsonb)',
      'if catalog=3 then','if catalog in (3,4) then')
  ) as changes(signature,before_text,after_text)
  loop
    definition:=pg_get_functiondef(patch.signature::regprocedure);
    if cardinality(string_to_array(definition,patch.before_text))<>2 then
      raise exception 'Unexpected pinstripe catalog definition in %',patch.signature;
    end if;
    execute replace(definition,patch.before_text,patch.after_text);
  end loop;
end;
$migration$;
