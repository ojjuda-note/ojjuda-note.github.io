-- Each caller supplies its existing Seoul date, including historical reward cutoffs.
-- Exact age still governs signup, guardian consent, custom group ranges and displayed ages.
create function ojjuda_account_internal.adult_eligible_on(p_birth date, p_day date)
returns boolean language sql immutable set search_path = pg_catalog as $function$
  select case
    when p_birth is null or p_day is null or not isfinite(p_birth) or not isfinite(p_day) or p_birth > p_day then false
    when p_day < date '2027-01-05' then ojjuda_account_internal.age_on(p_birth, p_day) >= 19
    else extract(year from p_day) - extract(year from p_birth) >= 19
  end;
$function$;
revoke all on function ojjuda_account_internal.adult_eligible_on(date,date) from public, anon, authenticated, service_role;

-- The existing 'all' policy allows members without birth information. Other policies
-- use the private signup record. A custom numeric range always means completed age.
create function ojjuda_groups_internal.member_age_matches(
  policy text, lo integer, hi integer, peer uuid,
  p_day date default (now() at time zone 'Asia/Seoul')::date
) returns boolean language sql stable set search_path = '' as $function$
  select coalesce(policy = 'all', false) or exists (
    select 1 from ojjuda_account_internal.member_identity i
    cross join lateral (select ojjuda_account_internal.age_on(i.birth_date, p_day) as actual_age) a
    where i.user_id = peer and a.actual_age between 14 and 150
      and case policy
        when 'adults' then ojjuda_account_internal.adult_eligible_on(i.birth_date, p_day)
        when 'minors' then not ojjuda_account_internal.adult_eligible_on(i.birth_date, p_day)
        when 'range' then a.actual_age between lo and hi
        else false
      end
  );
$function$;
revoke all on function ojjuda_groups_internal.member_age_matches(text,integer,integer,uuid,date) from public, anon, authenticated, service_role;

-- Change only each audited predicate, preserving live function security, grants,
-- declarations, account restrictions and the surrounding game and payment logic.
-- A changed or ambiguous source fragment aborts the migration.
do $migration$
declare
  change record;
  definition text;
begin
  for change in select * from (values
    ('ojjuda_account_internal.get_my_member_identity()',
      $old$'source',m.source,'locked',true$old$,
      $new$'adult_eligible',ojjuda_account_internal.adult_eligible_on(m.birth_date,(now() at time zone 'Asia/Seoul')::date),
    'source',m.source,'locked',true$new$, 1),
    ('ojjuda_arcade_internal.drinking_adult_members(uuid[])',
      $old$ojjuda_account_internal.age_on(i.birth_date,(statement_timestamp() at time zone 'Asia/Seoul')::date)>=19$old$,
      $new$ojjuda_account_internal.adult_eligible_on(i.birth_date,(statement_timestamp() at time zone 'Asia/Seoul')::date)$new$, 1),
    ('ojjuda_arcade_internal.room_service(text,bigint,text,text,jsonb)',
      $old$ojjuda_account_internal.age_on(i.birth_date,(now() at time zone 'Asia/Seoul')::date)>=19$old$,
      $new$ojjuda_account_internal.adult_eligible_on(i.birth_date,(now() at time zone 'Asia/Seoul')::date)$new$, 1),
    ('ojjuda_comics_internal.can_read()',
      $old$ojjuda_account_internal.age_on(m.birth_date,(now() at time zone 'Asia/Seoul')::date)>=19$old$,
      $new$ojjuda_account_internal.adult_eligible_on(m.birth_date,(now() at time zone 'Asia/Seoul')::date)$new$, 1),
    ('ojjuda_guest_internal.criteria_ranking(text,text,text)',
      $old$ojjuda_account_internal.age_on(identity.birth_date,(v_now at time zone 'Asia/Seoul')::date)>=19$old$,
      $new$ojjuda_account_internal.adult_eligible_on(identity.birth_date,(v_now at time zone 'Asia/Seoul')::date)$new$, 1),
    ('ojjuda_matgo_internal.wallet_service_v1(uuid,text,uuid,boolean,uuid,bigint,smallint,integer)',
      $old$ojjuda_account_internal.age_on(v_birth,v_today)<19$old$,
      $new$not ojjuda_account_internal.adult_eligible_on(v_birth,v_today)$new$, 1),
    ('ojjuda_photo_internal.member_allowed()',
      $old$ojjuda_account_internal.age_on(m.birth_date,(now() AT TIME ZONE 'Asia/Seoul')::date)>=19$old$,
      $new$ojjuda_account_internal.adult_eligible_on(m.birth_date,(now() AT TIME ZONE 'Asia/Seoul')::date)$new$, 1),
    ('ojjuda_poker_internal.check_member(uuid)',
      $old$ojjuda_account_internal.age_on(birth,(clock_timestamp() at time zone 'Asia/Seoul')::date)<19$old$,
      $new$not ojjuda_account_internal.adult_eligible_on(birth,(clock_timestamp() at time zone 'Asia/Seoul')::date)$new$, 1),
    ('ojjuda_ranking_internal.candidates(text,timestamp with time zone,timestamp with time zone)',
      $old$ojjuda_account_internal.age_on(m.birth_date,(upper_bound at time zone 'Asia/Seoul')::date)>=19$old$,
      $new$ojjuda_account_internal.adult_eligible_on(m.birth_date,(upper_bound at time zone 'Asia/Seoul')::date)$new$, 2),
    ('ojjuda_rewards_internal.monthly_candidates(timestamp with time zone)',
      $old$ojjuda_account_internal.age_on(i.birth_date,(p_as_of at time zone 'Asia/Seoul')::date)>=19$old$,
      $new$ojjuda_account_internal.adult_eligible_on(i.birth_date,(p_as_of at time zone 'Asia/Seoul')::date)$new$, 1),
    ('ojjuda_rewards_internal.monthly_candidates_before_criteria(timestamp with time zone)',
      $old$ojjuda_account_internal.age_on(m.birth_date,(p_as_of at time zone 'Asia/Seoul')::date)>=19$old$,
      $new$ojjuda_account_internal.adult_eligible_on(m.birth_date,(p_as_of at time zone 'Asia/Seoul')::date)$new$, 1),
    ('ojjuda_roulette_internal.check_member(uuid)',
      $old$ojjuda_account_internal.age_on(birth,(clock_timestamp() at time zone 'Asia/Seoul')::date)<19$old$,
      $new$not ojjuda_account_internal.adult_eligible_on(birth,(clock_timestamp() at time zone 'Asia/Seoul')::date)$new$, 1),
    ('ojjuda_note_internal.park_adult_member()',
      $old$ojjuda_account_internal.age_on(
          identity.birth_date, (now() at time zone 'Asia/Seoul')::date
        ) >= 19$old$,
      $new$ojjuda_account_internal.adult_eligible_on(identity.birth_date,(now() at time zone 'Asia/Seoul')::date)$new$, 1),
    ('public.pajang_age_group()',
      $old$extract(year from age((now() at time zone 'Asia/Seoul')::date,i.birth_date)) >= 19$old$,
      $new$ojjuda_account_internal.adult_eligible_on(i.birth_date,(now() at time zone 'Asia/Seoul')::date)$new$, 1),
    ('pajang_assessment_internal.peer_allowed(uuid,uuid)',
      $old$extract(year from age((now() at time zone 'Asia/Seoul')::date,i.birth_date))>=19$old$,
      $new$ojjuda_account_internal.adult_eligible_on(i.birth_date,(now() at time zone 'Asia/Seoul')::date)$new$, 1),
    ('pajang_private.exchange_actor()',
      $old$left join ojjuda_account_internal.member_identity i$old$,
      $new$join ojjuda_account_internal.member_identity i$new$, 1),
    ('pajang_private.exchange_actor()',
      $old$(i.birth_date is null or extract(year from age((now() at time zone 'Asia/Seoul')::date,i.birth_date))>=19)$old$,
      $new$ojjuda_account_internal.adult_eligible_on(i.birth_date,(now() at time zone 'Asia/Seoul')::date)$new$, 1),
    ('pajang_private.intro_actor()',
      $old$exists(select from ojjuda_account_internal.member_identity i
      where i.user_id=account and i.birth_date is not null
        and extract(year from age((now() at time zone 'Asia/Seoul')::date,i.birth_date))<19)$old$,
      $new$public.pajang_age_group() is distinct from 'adult'$new$, 1),
    ('pajang_private.nearby_people(uuid,date,text,pajang_private.locations)',
      $old$not exists(select from ojjuda_account_internal.member_identity identity
        where identity.user_id=account.id and extract(year from age(p_day,identity.birth_date))<19)$old$,
      $new$exists(select from ojjuda_account_internal.member_identity identity
        where identity.user_id=account.id and ojjuda_account_internal.adult_eligible_on(identity.birth_date,p_day))$new$, 1),
    ('pajang_private.require_signal_member()',
      $old$extract(year from age((clock_timestamp() at time zone 'Asia/Seoul')::date,i.birth_date))<19$old$,
      $new$not ojjuda_account_internal.adult_eligible_on(i.birth_date,(clock_timestamp() at time zone 'Asia/Seoul')::date)$new$, 1),
    ('pajang_assessment_internal.match_factors(uuid,uuid)',
      $old$ as peer_age,$old$,
      $new$ as peer_age,
      ojjuda_account_internal.adult_eligible_on(mine_identity.birth_date,clock.today) as mine_adult,
      ojjuda_account_internal.adult_eligible_on(peer_identity.birth_date,clock.today) as peer_adult,$new$, 1),
    ('pajang_assessment_internal.match_factors(uuid,uuid)',
      $old$mine_age>=19 and peer_age>=19$old$,
      $new$mine_adult and peer_adult$new$, 1),
    ('ojjuda_groups_internal.age_allowed(uuid,uuid)',
      $old$ojjuda_groups_internal.age_matches(age_policy,min_age,max_age,ojjuda_groups_internal.registered_age(peer))$old$,
      $new$ojjuda_groups_internal.member_age_matches(age_policy,min_age,max_age,peer)$new$, 1),
    ('ojjuda_groups_internal.guard_room_age()',
      $old$ojjuda_groups_internal.age_matches(new.age_policy,new.min_age,new.max_age,ojjuda_groups_internal.registered_age(new.owner_id))$old$,
      $new$ojjuda_groups_internal.member_age_matches(new.age_policy,new.min_age,new.max_age,new.owner_id)$new$, 1),
    ('ojjuda_groups_internal.guard_room_age()',
      $old$ojjuda_groups_internal.age_matches(new.age_policy,new.min_age,new.max_age,ojjuda_groups_internal.registered_age(m.user_id))$old$,
      $new$ojjuda_groups_internal.member_age_matches(new.age_policy,new.min_age,new.max_age,m.user_id)$new$, 1),
    ('ojjuda_groups_internal.age_details(uuid,uuid)',
      $old$ojjuda_groups_internal.age_matches(age_policy,min_age,max_age,a)$old$,
      $new$ojjuda_groups_internal.member_age_matches(age_policy,min_age,max_age,peer)$new$, 1),
    ('pajang_assessment_internal.actor()',
      $old$만 19세 이상$old$,
      $new$성인$new$, 1),
    ('pajang_private.balance_actor()',
      $old$만 19세 이상$old$,
      $new$성인$new$, 1),
    ('pajang_private.intro_actor()',
      $old$만 19세 이상$old$,
      $new$성인$new$, 1),
    ('pajang_private.require_signal_member()',
      $old$만 19세 이상$old$,
      $new$성인$new$, 2),
    ('public.pajang_member(text,jsonb)',
      $old$만 19세 이상$old$,
      $new$성인$new$, 2)
  ) edits(signature, old_text, new_text, occurrences)
  loop
    definition := pg_get_functiondef(change.signature::regprocedure);
    if length(definition) - length(replace(definition, change.old_text, ''))
        <> change.occurrences * length(change.old_text) then
      raise exception 'Unexpected adult eligibility predicate in %', change.signature;
    end if;
    execute replace(definition, change.old_text, change.new_text);
  end loop;
end;
$migration$;

-- All three private callers now use locked birth dates instead of only whole age.
drop function ojjuda_groups_internal.age_matches(text,integer,integer,integer);
