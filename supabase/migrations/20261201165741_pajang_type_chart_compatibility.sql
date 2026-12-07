-- User-supplied chart: features/pajang/assessments/type-compatibility.json.
-- Only ipip_type_40 v1 recommendation comparisons change. Original catalog
-- definitions, responses, score totals, versions and consent are unchanged.
-- The 100/75/50/0 conversion is a Pajang rule, not a relationship success rate.
set local lock_timeout = '5s';

-- Keep the directional source cells intact. The one asymmetric pair
-- (INTP -> ESTJ 100, ESTJ -> INTP 50) is averaged by type_chart_similarity.
create function pajang_assessment_internal.type_chart_cell(p_mine text,p_peer text)
returns numeric language sql immutable strict security invoker set search_path='' as $$
  with chart as (
    select array['INFP','ENFP','INFJ','ENFJ','INTJ','ENTJ','INTP','ENTP','ISFP','ESFP','ISTP','ESTP','ISFJ','ESFJ','ISTJ','ESTJ']::text[] as types,
      array[
        [75,75,75,100,75,100,75,75,0,0,0,0,0,0,0,0],
        [75,75,100,75,100,75,75,75,0,0,0,0,0,0,0,0],
        [75,100,75,75,75,75,75,100,0,0,0,0,0,0,0,0],
        [100,75,75,75,75,75,75,75,100,0,0,0,0,0,0,0],
        [75,100,75,75,75,75,75,100,50,50,50,50,50,50,50,50],
        [100,75,75,75,75,75,100,75,50,50,50,50,50,50,50,50],
        [75,75,75,75,75,100,75,75,50,50,50,50,50,50,50,100],
        [75,75,100,75,100,75,75,75,50,50,50,50,50,50,50,50],
        [0,0,0,100,50,50,50,50,50,50,50,50,50,100,50,100],
        [0,0,0,0,50,50,50,50,50,50,50,50,100,50,100,50],
        [0,0,0,0,50,50,50,50,50,50,50,50,50,100,50,100],
        [0,0,0,0,50,50,50,50,50,50,50,50,100,50,100,50],
        [0,0,0,0,50,50,50,50,50,100,50,100,75,75,75,75],
        [0,0,0,0,50,50,50,50,100,50,100,50,75,75,75,75],
        [0,0,0,0,50,50,50,50,50,100,50,100,75,75,75,75],
        [0,0,0,0,50,50,50,50,100,50,100,50,75,75,75,75]
      ]::smallint[][] as scores
  )
  select c.scores[array_position(c.types,p_mine)][array_position(c.types,p_peer)]::numeric
  from chart c;
$$;

-- Mirror assessmentTypeSummary: EI I/E, SN S/N, TF T/F, JP P/J.
-- Exactly 50 expands to both letters; the UI's 45..55 balance band does not.
-- Unknown definitions/profiles or invalid scores return null for safe fallback.
create function pajang_assessment_internal.type_chart_types(p_definition jsonb,p_scores jsonb)
returns text[] language plpgsql immutable security invoker set search_path='' as $$
declare
  expected_axes constant jsonb:='[
    {"dimension":"EI","low":"I","high":"E"},
    {"dimension":"SN","low":"S","high":"N"},
    {"dimension":"TF","low":"T","high":"F"},
    {"dimension":"JP","low":"P","high":"J"}
  ]'::jsonb;
  axis jsonb; score jsonb; matches integer; position numeric;
  low_value numeric; high_value numeric; raw_value numeric;
  choices text[]; variants text[]:=array['']::text[];
begin
  if jsonb_typeof(p_definition) is distinct from 'object'
    or p_definition->>'id' is distinct from 'ipip_type_40'
    or p_definition->'version' is distinct from '1'::jsonb
    or p_definition#>'{typeProfile,axes}' is distinct from expected_axes
    or p_definition#>'{typeProfile,midpoint}' is distinct from '50'::jsonb then
    return null;
  end if;
  if jsonb_typeof(p_definition->'dimensions') is distinct from 'array'
    or jsonb_typeof(p_scores) is distinct from 'array' then
    return null;
  end if;
  if jsonb_array_length(p_definition->'dimensions')<>4 or jsonb_array_length(p_scores)<>4 then
    return null;
  end if;
  for axis in select value from jsonb_array_elements(expected_axes)
  loop
    if (select count(*) from jsonb_array_elements(p_definition->'dimensions') d
      where d->>'id'=axis->>'dimension')<>1 then
      return null;
    end if;
    select count(*)::integer into matches from jsonb_array_elements(p_scores) s
      where s->>'id'=axis->>'dimension';
    if matches<>1 then return null; end if;
    select s into score from jsonb_array_elements(p_scores) s where s->>'id'=axis->>'dimension';
    if jsonb_typeof(score->'position') is distinct from 'number'
      or jsonb_typeof(score->'raw') is distinct from 'number'
      or jsonb_typeof(score->'min') is distinct from 'number'
      or jsonb_typeof(score->'max') is distinct from 'number' then
      return null;
    end if;
    position:=(score->>'position')::numeric;
    low_value:=(score->>'min')::numeric;high_value:=(score->>'max')::numeric;
    raw_value:=(score->>'raw')::numeric;
    if position not between 0 and 100 or low_value>=high_value
      or raw_value not between low_value and high_value then
      return null;
    end if;
    choices:=case when position=50 then array[axis->>'low',axis->>'high']
      when position>50 then array[axis->>'high'] else array[axis->>'low'] end;
    select array_agg(prefix.value||letter.value order by prefix.value,letter.value)
      into variants from unnest(variants) as prefix(value) cross join unnest(choices) as letter(value);
  end loop;
  return variants;
end;
$$;

-- Both people receive the same pair score. With neutral axes, take the
-- unrounded mean across every possible type pair; existing aggregation rounds.
create function pajang_assessment_internal.type_chart_similarity(
  p_definition jsonb,p_mine_scores jsonb,p_peer_scores jsonb
)
returns numeric language sql immutable security invoker set search_path='' as $$
  select avg((pajang_assessment_internal.type_chart_cell(mine.code,peer.code)
    +pajang_assessment_internal.type_chart_cell(peer.code,mine.code))/2)
  from unnest(pajang_assessment_internal.type_chart_types(p_definition,p_mine_scores)) mine(code)
  cross join unnest(pajang_assessment_internal.type_chart_types(p_definition,p_peer_scores)) peer(code);
$$;

-- Preserve the existing eligibility, complete-score validation and API fields.
-- difference remains the inverse comparison score consumed by matches/peer_results.
create or replace function pajang_assessment_internal.shared_comparisons(p_actor uuid,p_peer uuid)
returns table(test_id text,version integer,title text,difference numeric,dimensions jsonb)
language sql stable security invoker set search_path='' as $$
  with eligible as materialized (
    select mine.test_id,mine.version,c.definition->>'title' as title,
      coalesce(c.definition#>>'{matching,mode}','same') as mode,
      pajang_assessment_internal.comparison_pairs(c.definition) as pairs,
      case when mine.test_id='ipip_type_40' and mine.version=1
        then pajang_assessment_internal.type_chart_similarity(c.definition,mine.scores,peer.scores)
      end as type_similarity,
      mine.scores as mine_scores,peer.scores as peer_scores
    from pajang_private.assessment_results mine
    join pajang_private.assessment_results peer
      on (peer.test_id,peer.version)=(mine.test_id,mine.version) and peer.member=p_peer
    join pajang_private.assessment_catalog c on (c.test_id,c.version)=(mine.test_id,mine.version)
    where mine.member=p_actor and c.enabled and not coalesce((c.definition->>'clinical')::boolean,false)
      and mine.shared_until>now() and peer.shared_until>now()
      and mine.sharing_consent_at is not null and peer.sharing_consent_at is not null
      and (not coalesce((c.definition->>'sensitive')::boolean,false)
        or (mine.sensitive_consent_at is not null and peer.sensitive_consent_at is not null))
  ), paired as (
    select e.test_id,e.version,e.title,e.mode,e.type_similarity,jsonb_array_length(e.pairs) as amount,
      p.ordinal,a.value as mine,b.value as peer,
      case when jsonb_typeof(a.value->'position')='number' then (a.value->>'position')::numeric end as mine_position,
      case when jsonb_typeof(b.value->'position')='number' then (b.value->>'position')::numeric end as peer_position,
      case when jsonb_typeof(a.value->'raw')='number' then (a.value->>'raw')::numeric end as mine_raw,
      case when jsonb_typeof(b.value->'raw')='number' then (b.value->>'raw')::numeric end as peer_raw,
      case when jsonb_typeof(a.value->'min')='number' then (a.value->>'min')::numeric end as mine_min,
      case when jsonb_typeof(a.value->'max')='number' then (a.value->>'max')::numeric end as mine_max,
      case when jsonb_typeof(b.value->'min')='number' then (b.value->>'min')::numeric end as peer_min,
      case when jsonb_typeof(b.value->'max')='number' then (b.value->>'max')::numeric end as peer_max
    from eligible e
    cross join lateral jsonb_array_elements(e.pairs) with ordinality p(pair,ordinal)
    join lateral jsonb_array_elements(e.mine_scores) a(value) on a.value->>'id'=p.pair->>'mine'
    join lateral jsonb_array_elements(e.peer_scores) b(value) on b.value->>'id'=p.pair->>'peer'
    where jsonb_array_length(e.mine_scores)=jsonb_array_length(e.pairs)
      and jsonb_array_length(e.peer_scores)=jsonb_array_length(e.pairs)
  )
  select p.test_id,p.version,p.title,
    coalesce(100-p.type_similarity,avg(abs(p.mine_position-p.peer_position))),
    jsonb_agg(jsonb_build_object('id',p.mine->>'id','label',p.mine->>'label',
      'peerId',p.peer->>'id','peerLabel',p.peer->>'label','mode',p.mode,
      'mine',p.mine_raw,'peer',p.peer_raw,'min',p.mine_min,'max',p.mine_max,
      'peerMin',p.peer_min,'peerMax',p.peer_max,
      'minePosition',p.mine_position,'peerPosition',p.peer_position) order by p.ordinal)
  from paired p
  where p.mine_position between 0 and 100 and p.peer_position between 0 and 100
    and p.mine_min<p.mine_max and p.peer_min<p.peer_max
    and p.mine_raw between p.mine_min and p.mine_max and p.peer_raw between p.peer_min and p.peer_max
  group by p.test_id,p.version,p.title,p.amount,p.type_similarity
  having count(*)=p.amount and count(distinct p.mine->>'id')=p.amount
    and count(distinct p.peer->>'id')=p.amount;
$$;

revoke all on function pajang_assessment_internal.type_chart_cell(text,text)
  from public,anon,authenticated,service_role;
revoke all on function pajang_assessment_internal.type_chart_types(jsonb,jsonb)
  from public,anon,authenticated,service_role;
revoke all on function pajang_assessment_internal.type_chart_similarity(jsonb,jsonb,jsonb)
  from public,anon,authenticated,service_role;
revoke all on function pajang_assessment_internal.shared_comparisons(uuid,uuid)
  from public,anon,authenticated,service_role;

comment on function pajang_assessment_internal.type_chart_similarity(jsonb,jsonb,jsonb) is
  'Pajang reference chart for ipip_type_40 v1 only. Mean of both directional cells, then all possible type pairs for exact midpoint axes. Not a validated relationship prediction; null means the existing comparison applies.';
comment on function pajang_assessment_internal.shared_comparisons(uuid,uuid) is
  'Mutually published same-version nonclinical results only. ipip_type_40 v1 uses the reference type chart; other tests retain existing same-axis or reciprocal comparisons. Catalog, stored results, consent/expiry and complete-score checks remain unchanged.';
notify pgrst,'reload schema';
