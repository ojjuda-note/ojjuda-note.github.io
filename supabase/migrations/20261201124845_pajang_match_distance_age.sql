-- The existing answer/test recommendation remains one component. Approximate
-- distance and whole-year age similarity are calculated only inside the server;
-- no individual factor, age, birth date, cell or distance is returned to clients.
set local lock_timeout='5s';

create function pajang_assessment_internal.combined_match_score(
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
  select round((0.6*coalesce(p_answer_percent,0)+0.4*coalesce(p_assessment_similarity,0)
    +coalesce(100/(1+distance_km::numeric/10),0)
    +coalesce(case when mine_age>=19 and peer_age>=19
      then 100/(1+abs(mine_age-peer_age)::numeric/5) end,0))/3,4)
  from factors;
$$;
revoke all on function pajang_assessment_internal.combined_match_score(uuid,uuid,numeric,numeric)
  from public,anon,authenticated,service_role;

-- Patch only the total expression in the two current readers. Their candidate
-- scope, publication/consent checks, raw-answer protection, stable tie-breaks,
-- pagination, payload fields, ACLs and signal eligibility are preserved.
do $migration$
declare
  item record; definition text; occurrences integer;
  previous_expression constant text:='round(0.6*coalesce(a.percent,0)+0.4*coalesce(s.similarity,0),4)';
begin
  for item in select * from (values
    ('pajang_assessment_internal.matches(text,integer)',
      'pajang_assessment_internal.combined_match_score(actor,coalesce(a.member,s.member),a.percent,s.similarity)'),
    ('pajang_assessment_internal.peer_results(uuid)',
      'pajang_assessment_internal.combined_match_score(actor,p_peer,a.percent,s.similarity)')
  ) changes(signature,replacement) loop
    select pg_get_functiondef(to_regprocedure(item.signature)) into definition;
    occurrences:=(length(definition)-length(replace(definition,previous_expression,'')))/length(previous_expression);
    if occurrences is distinct from 1 then
      raise exception 'Unexpected recommendation total in %. Review the current definition before applying.',item.signature;
    end if;
    execute replace(definition,previous_expression,item.replacement);
  end loop;
end;
$migration$;

comment on function pajang_assessment_internal.combined_match_score(uuid,uuid,numeric,numeric) is
  'Private final score: ((60% literal answer agreement + 40% public nonclinical test similarity) + 100/(1+approximate km/10) + 100/(1+whole-year age gap/5))/3. Coordinates require both location preferences and current Seoul-day cells. Missing factors contribute zero without changing the denominator. Returns only the final rounded score.';
comment on function public.pajang_assessment_matches(text,integer) is
  'Adult candidates with mutually visible answers or published nonclinical same-version tests. Final score averages the existing 60/40 answer/test component with server-only approximate-distance and whole-year age factors. No age, birth date, coordinates, distance or individual location/age score is returned. Existing consent, blocks, restrictions and signal rules remain unchanged.';
notify pgrst,'reload schema';
