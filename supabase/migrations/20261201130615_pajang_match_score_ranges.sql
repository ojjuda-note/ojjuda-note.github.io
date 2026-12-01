-- Adjust only the existing private score helper to the requested linear ranges
-- and final 50% answer/test, 30% distance, 20% age weights.
-- A missing/withheld/stale location stays NULL through the CASE and contributes
-- zero; least/greatest alone must never turn missing distance into 100.
set local lock_timeout='5s';

create or replace function pajang_assessment_internal.combined_match_score(
  p_actor uuid,p_peer uuid,p_answer_percent numeric,p_assessment_similarity numeric)
returns numeric language sql stable security invoker set search_path='' as $$
  with clock as (
    select (now() at time zone 'Asia/Seoul')::date as today
  ), factors as (
    select
      extract(year from age(clock.today,mine_identity.birth_date))::integer as mine_age,
      extract(year from age(clock.today,peer_identity.birth_date))::integer as peer_age,
      case when mine.location_enabled is true and peer.location_enabled is true
        and coalesce(mine_choice.enabled,mine.location_enabled,false)
        and coalesce(peer_choice.enabled,peer.location_enabled,false)
        and mine_location.day=clock.today and peer_location.day=clock.today
        and mine_location.lat is not null and mine_location.lon is not null
        and peer_location.lat is not null and peer_location.lon is not null then
        12742*asin(sqrt(least(1,greatest(0,
          power(sin(radians((mine_location.lat-peer_location.lat)/200.0)),2)
          +cos(radians(mine_location.lat/100.0))*cos(radians(peer_location.lat/100.0))
            *power(sin(radians((mine_location.lon-peer_location.lon)/200.0)),2)))))
      end as distance_km
    from pajang_private.people mine
    join pajang_private.people peer on peer.id=p_peer
    cross join clock
    left join ojjuda_account_internal.member_identity mine_identity on mine_identity.user_id=mine.owner_id
    left join ojjuda_account_internal.member_identity peer_identity on peer_identity.user_id=peer.owner_id
    left join ojjuda_account_internal.location_preferences mine_choice on mine_choice.user_id=mine.owner_id
    left join ojjuda_account_internal.location_preferences peer_choice on peer_choice.user_id=peer.owner_id
    left join pajang_private.locations mine_location on mine_location.person=mine.id
    left join pajang_private.locations peer_location on peer_location.person=peer.id
    where mine.id=p_actor
  )
  select round(0.5*(0.6*coalesce(p_answer_percent,0)+0.4*coalesce(p_assessment_similarity,0))
    +0.3*coalesce(case when distance_km<=2 then 100 when distance_km>=100 then 0
      else 100*(100-distance_km::numeric)/98 end,0)
    +0.2*coalesce(case when mine_age>=19 and peer_age>=19
      then greatest(0,100-5*abs(mine_age-peer_age)) end,0),4)
  from factors;
$$;
revoke all on function pajang_assessment_internal.combined_match_score(uuid,uuid,numeric,numeric)
  from public,anon,authenticated,service_role;

comment on function pajang_assessment_internal.combined_match_score(uuid,uuid,numeric,numeric) is
  'Private final score: 50% of (60% literal answer agreement + 40% public nonclinical test similarity), plus 30% distance and 20% age. Distance is 100 through 2 approximate km, decreases linearly to 0 at 100 km, and remains 0 beyond. Age is 100 for equal whole-year ages, decreases by 5 per year of difference, and remains 0 from a 20-year gap. Both location switches and current Seoul-day cells are required; unavailable factors contribute zero without changing the fixed weights. Returns only the final rounded score.';
comment on function public.pajang_assessment_matches(text,integer) is
  'Adult candidates with mutually visible answers or published nonclinical same-version tests. Final score uses 50% of the 60/40 answer/test component, 30% approximate-distance score and 20% whole-year age score. Distance decreases linearly from 100 within 2 km to 0 from 100 km; age decreases linearly from 100 at equal ages to 0 from a 20-year gap. Missing factors contribute zero without reweighting. No age, birth date, coordinates, distance or individual location/age score is returned. Existing consent, blocks, restrictions and signal rules remain unchanged.';
