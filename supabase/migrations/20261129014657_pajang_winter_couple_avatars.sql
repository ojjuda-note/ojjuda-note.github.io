-- Catalog v6 pairs the six winter outfits. Existing catalogs keep the same selectable IDs.
set local lock_timeout='4s';

do $migration$
declare
  patch record;
  definition text;
begin
  -- Widen only the ID portions of the two deployed constraints.
  for patch in select * from (values
    ('pajang_private.people'::regclass,'people_profile_avatar_valid',
      '|21[01])$','|21[0-9]|22[0-3])$'),
    ('pajang_private.character_ownership'::regclass,'character_ownership_character_id_check',
      'character_id <= 211','character_id <= 223')
  ) changes(relation,name,before_text,after_text)
  loop
    select pg_get_constraintdef(oid,true) into strict definition from pg_constraint
      where conrelid=patch.relation and conname=patch.name and contype='c' and convalidated;
    if cardinality(string_to_array(definition,patch.before_text))<>2 then
      raise exception 'Unexpected winter outfit constraint % on %',patch.name,patch.relation;
    end if;
    execute format('alter table %s drop constraint %I, add constraint %I %s',
      patch.relation,patch.name,patch.name,replace(definition,patch.before_text,patch.after_text));
  end loop;

  -- Reuse the existing payment, ownership, registered gender and optimistic-save checks.
  for patch in select * from (values
    ('pajang_private.avatar_for_collection(jsonb,text)',
      $old$in ('202'::jsonb,'204'::jsonb,'206'::jsonb,'208'::jsonb,'210'::jsonb)$old$,
      $new$in ('202'::jsonb,'204'::jsonb,'206'::jsonb,'208'::jsonb,'210'::jsonb,
        '212'::jsonb,'214'::jsonb,'216'::jsonb,'218'::jsonb,'220'::jsonb,'222'::jsonb)$new$),
    ('pajang_private.avatar_for_collection(jsonb,text)',
      $old$in ('203'::jsonb,'205'::jsonb,'207'::jsonb,'209'::jsonb,'211'::jsonb)$old$,
      $new$in ('203'::jsonb,'205'::jsonb,'207'::jsonb,'209'::jsonb,'211'::jsonb,
        '213'::jsonb,'215'::jsonb,'217'::jsonb,'219'::jsonb,'221'::jsonb,'223'::jsonb)$new$),
    ('pajang_private.legacy_avatar_id(integer,integer)',
      'when catalog>=5 or','when catalog>=6 or (catalog=5 and outfit<=211) or'),
    ('pajang_private.legacy_avatar_id(integer,integer)',
      'outfit in (202,204,206,208,210)','outfit between 202 and 223 and outfit%2=0'),
    ('pajang_private.legacy_avatar_id(integer,integer)',
      'outfit in (203,205,207,209,211)','outfit between 203 and 223 and outfit%2=1'),
    ('public.pajang_character_purchase(uuid,integer,uuid)',
      'p_character not between 2 and 211','p_character not between 2 and 223'),
    ('public.pajang_profile_details(text,jsonb)',
      $old$case p_data->'avatarCatalog' when '4'::jsonb then 4$old$,
      $new$case p_data->'avatarCatalog' when '5'::jsonb then 5 when '4'::jsonb then 4$new$),
    ('public.pajang_profile_details(text,jsonb)',
      $old$if p_data->'avatarCatalog'='5'::jsonb then$old$,
      $new$if p_data->'avatarCatalog'='6'::jsonb then$new$),
    ('public.pajang_profile_details(text,jsonb)',
      'if catalog in (2,3,4) then','if catalog in (2,3,4,5) then'),
    ('public.pajang_profile_details(text,jsonb)',
      $old$(next_avatar->>'id') !~ '^([1-9][0-9]?|1[0-9]{2}|200|20[2-7])$'$old$,
      $new$(next_avatar->>'id') !~ '^([1-9][0-9]?|1[0-9]{2}|200|20[2-9]|21[01])$'$new$),
    ('public.pajang_profile_details(text,jsonb)',
      $old$(previous_avatar->>'catalogId') !~ '^(10[1-9]|1[1-9][0-9]|200|20[2-9]|21[01])$'$old$,
      $new$(previous_avatar->>'catalogId') !~ '^(10[1-9]|1[1-9][0-9]|200|20[2-9]|21[0-9]|22[0-3])$'$new$),
    ('public.pajang_profile_details(text,jsonb)',
      'if catalog in (3,4) then','if catalog in (3,4,5) then')
  ) changes(signature,before_text,after_text)
  loop
    definition:=pg_get_functiondef(patch.signature::regprocedure);
    if cardinality(string_to_array(definition,patch.before_text))<>2 then
      raise exception 'Unexpected winter outfit definition in %',patch.signature;
    end if;
    execute replace(definition,patch.before_text,patch.after_text);
  end loop;
end;
$migration$;
