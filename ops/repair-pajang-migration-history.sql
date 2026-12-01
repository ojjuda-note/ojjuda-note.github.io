-- One-time history repair for the Pajang definitions verified at e2f6148.
-- Re-check the exact function bodies before execution. Existing statements and
-- other history metadata are preserved; application SQL is not re-applied.
begin;

set local lock_timeout = '5s';
set local statement_timeout = '20s';

lock table supabase_migrations.schema_migrations
  in share row exclusive mode;

do $repair$
begin
  if exists (
    with expected(signature, body_hash) as (
      values
        ('pajang_private.balance_state(uuid,date,text)', '28ef455e8db191a31fb576ae5e56692f'),
        ('pajang_private.balance_window(date,text)', '36493daecad8093095ffdd8ce8a053c1'),
        ('pajang_private.pajang_balance_index(date)', 'c5c15ffb8c3aa0536fcae0716d585fe5'),
        ('pajang_private.pajang_legacy_index(date)', 'c5bf04c29a7443430504cc44c571451e'),
        ('pajang_private.pajang_legacy_rotation(integer)', '4531f194deeea0bf255981ff7055cf7c'),
        ('pajang_private.pajang_occasion_question(date,text)', '3115d701ee9a1a2da42def1966d5424e'),
        ('pajang_private.pajang_window_kind(date,text)', 'ac953996651cc2aa2470841993add76f'),
        ('pajang_private.pajang_window_kinds(date,text)', 'c4b95be7d97875cc81b1e12070c1226c'),
        ('pajang_private.published_question_prompt(date,text)', '220ae6a639368ba4e4576648fdd1bb37'),
        ('pajang_private.question_for_window(date,text)', '95a70835d2444f9e82e17cb0f1d667c3'),
        ('pajang_private.question_for_window_legacy(date,text)', '77976ef2d7a76053d3833b190dec0b34'),
        ('pajang_private.validate_question_insert()', '2f6dc97fc74452eb5bfa48e40648c5e4'),
        ('public.pajang_answer_past_question(date,text,text,text,uuid)', 'c3b179fa2795f0e03e5a8e7bb76b96cd'),
        ('public.pajang_balance_day(date,text)', '227d497315210bef25c718427cd2ba8c'),
        ('public.pajang_balance_feed(text,text,text,integer,text)', '4717cdcaedc96b8c91f772134b87aa46'),
        ('public.pajang_balance_signal(uuid,date,text,text)', '84113ba921294efd24287df4a0fe856e'),
        ('public.pajang_balance_vote(date,text,integer,boolean,text)', '1989f51ccfbd6bf953c3f0db7d9f4baf'),
        ('public.pajang_my_answers()', '523214de383c13e3e89526b66e6b57e9'),
        ('public.pajang_past_questions(jsonb)', '718258fc475ba59f07acd531101ce8d2'),
        ('public.pajang_pick_day(date,text,text,text,text,integer)', '471f70e57388c2e3078dcdb64dbbd1c3'),
        ('public.pajang_pick_days(integer)', 'ffbf2f580c68ce51de39a5e4aeeed50f')
    )
    select 1
    from expected e
    left join pg_proc p on p.oid = to_regprocedure(e.signature)
    where p.oid is null or md5(p.prosrc) <> e.body_hash
  ) then
    raise exception 'Pajang definitions changed; review before repairing history';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'pajang_private.balance_votes'::regclass
      and contype = 'p'
      and pg_get_constraintdef(oid) = 'PRIMARY KEY (day, slot, member)'
  ) then
    raise exception 'Pajang slot migration is not confirmed';
  end if;

  if (
    select md5(string_agg(
      question_index::text || chr(31) || kind || chr(31) ||
      category || chr(31) || prompt || chr(31) ||
      array_to_string(choices, chr(30)),
      chr(29) order by question_index
    ))
    from pajang_private.balance_catalog
  ) is distinct from '6711f44488e42f6d1e25e6fb35d1ed0a' then
    raise exception 'Pajang catalog changed; review before repairing history';
  end if;

  -- Move only the version/name; preserve the stored SQL and all other metadata.
  if exists (
    select 1 from supabase_migrations.schema_migrations
    where version = '20261201053153'
  ) then
    if exists (
      select 1 from supabase_migrations.schema_migrations
      where version = '20261201163000'
    ) then
      raise exception 'Both window-content history versions exist';
    end if;

    if not exists (
      select 1 from supabase_migrations.schema_migrations
      where version = '20261201053153'
        and name = '20261201163000_pajang_window_content'
        and cardinality(statements) = 1
        and md5(statements[1]) = 'dd5b2d637928f104697125e5dc77121f'
    ) then
      raise exception 'Unexpected source history; nothing repaired';
    end if;

    update supabase_migrations.schema_migrations
    set version = '20261201163000',
        name = 'pajang_window_content'
    where version = '20261201053153';

  elsif not exists (
    select 1 from supabase_migrations.schema_migrations
    where version = '20261201163000'
      and name = 'pajang_window_content'
      and cardinality(statements) = 1
      and md5(statements[1]) = 'dd5b2d637928f104697125e5dc77121f'
  ) then
    raise exception 'Verified window-content history is missing';
  end if;

  -- Add only the missing applied marker. No previous statements exist here.
  if exists (
    select 1 from supabase_migrations.schema_migrations
    where version = '20261201053000'
      and name is distinct from 'pajang_two_windows'
  ) then
    raise exception 'Unexpected two-windows history name';
  end if;

  insert into supabase_migrations.schema_migrations(version, name)
  select '20261201053000', 'pajang_two_windows'
  where not exists (
    select 1 from supabase_migrations.schema_migrations
    where version = '20261201053000'
  );
end;
$repair$;

select version, name, cardinality(statements) as statement_count,
       md5(statements[1]) as first_statement_md5
from supabase_migrations.schema_migrations
where version in (
  '20261201053000', '20261201053153', '20261201163000'
)
order by version;

commit;
