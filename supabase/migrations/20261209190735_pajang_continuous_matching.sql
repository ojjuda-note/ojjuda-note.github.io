-- Continuous reciprocal-role fit is a Pajang product rule, not a validated
-- relationship prediction, clinical interpretation, or consent inference.
-- Keep source questionnaires, source scores, sharing rules, domain weights and
-- the overall answer/assessment/distance/age weights unchanged.
begin;
set local lock_timeout = '5s';

-- Inputs are the two independent, normalized SMCL role intensities (0..100).
-- A positive 1/1, 50/50 or 100/100 pairing has the same perfect relative fit.
-- Zero total interest on either side supplies no comparison, never a perfect
-- match. A zero/zero individual axis contributes no positive evidence.
create or replace function pajang_assessment_internal.continuous_role_match(
  p_mine_dominance numeric,p_mine_submission numeric,
  p_peer_dominance numeric,p_peer_submission numeric)
returns table(mine_fit numeric,peer_fit numeric,combined_fit numeric)
language sql immutable strict security invoker set search_path='' as $$
  with inputs as (
    select p_mine_dominance as a,p_mine_submission as d,
      p_peer_dominance as b,p_peer_submission as c
    where p_mine_dominance between 0 and 100 and p_mine_submission between 0 and 100
      and p_peer_dominance between 0 and 100 and p_peer_submission between 0 and 100
      and p_mine_dominance+p_mine_submission>0
      and p_peer_dominance+p_peer_submission>0
  ), axes as (
    select i.*,
      coalesce(100*least(a,c)/nullif(greatest(a,c),0),0) as dominance_fit,
      coalesce(100*least(d,b)/nullif(greatest(d,b),0),0) as submission_fit
    from inputs i
  ), directions as (
    select (a*dominance_fit+d*submission_fit)/(a+d) as mine,
      (c*dominance_fit+b*submission_fit)/(b+c) as peer
    from axes
  )
  select round(mine,4),round(peer,4),round(0.7*least(mine,peer)+0.3*greatest(mine,peer),4)
  from directions;
$$;
revoke all on function pajang_assessment_internal.continuous_role_match(numeric,numeric,numeric,numeric)
  from public,anon,authenticated,service_role;
comment on function pajang_assessment_internal.continuous_role_match(numeric,numeric,numeric,numeric) is
  'Pajang product heuristic: cross two independent SMCL role intensities using relative min/max fit, weight each direction by that person''s role intensities, then combine lower direction 70% and higher 30%. No clinical or relationship-success prediction. Zero total on either side returns no comparison.';

create or replace function pajang_assessment_internal.shared_comparisons(p_actor uuid,p_peer uuid)
returns table(test_id text,version integer,title text,difference numeric,dimensions jsonb)
language sql stable set search_path='' as $$
  with eligible as materialized (
    select mine.test_id,mine.version,c.definition->>'title' as title,
      coalesce(c.definition#>>'{matching,mode}','same') as mode,
      mine.test_id='smcl_48' and mine.version=1
        and c.definition#>>'{matching,mode}'='reciprocal' as relative_roles,
      pajang_assessment_internal.comparison_pairs(c.definition) as pairs,
      mine.self_reported_type as mine_type,peer.self_reported_type as peer_type,
      case when mine.test_id='ipip_type_40' and mine.version=1
        then case when mine.self_reported_type is not null or peer.self_reported_type is not null
          then pajang_assessment_internal.type_chart_result_similarity(c.definition,mine.scores,peer.scores,
            mine.self_reported_type,peer.self_reported_type)
          else pajang_assessment_internal.type_chart_similarity(c.definition,mine.scores,peer.scores) end
      end as type_similarity,
      mine.scores as mine_scores,peer.scores as peer_scores
    from pajang_private.assessment_results mine
    join pajang_private.assessment_results peer
      on (peer.test_id,peer.version)=(mine.test_id,mine.version) and peer.member=p_peer
    join pajang_private.assessment_catalog c on (c.test_id,c.version)=(mine.test_id,mine.version)
    where mine.member=p_actor and c.enabled and not coalesce((c.definition->>'clinical')::boolean,false)
      and c.definition->'recommendationEligible' is distinct from 'false'::jsonb
      and mine.shared_until>now() and peer.shared_until>now()
      and mine.sharing_consent_at is not null and peer.sharing_consent_at is not null
      and (not coalesce((c.definition->>'sensitive')::boolean,false)
        or (mine.sensitive_consent_at is not null and peer.sensitive_consent_at is not null))
  ), paired as (
    select e.test_id,e.version,e.title,e.mode,e.relative_roles,e.type_similarity,
      jsonb_array_length(e.pairs) as amount,p.ordinal,a.value as mine,b.value as peer,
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
    where e.mine_type is null and e.peer_type is null
      and jsonb_array_length(e.mine_scores)=jsonb_array_length(e.pairs)
      and jsonb_array_length(e.peer_scores)=jsonb_array_length(e.pairs)
  ), complete as (
    select p.test_id,p.version,p.title,p.relative_roles,p.type_similarity,
      avg(abs(p.mine_position-p.peer_position)) as continuous_difference,
      max(p.mine_position) filter(where p.mine->>'id'='dominance') as mine_dominance,
      max(p.mine_position) filter(where p.mine->>'id'='submission') as mine_submission,
      max(p.peer_position) filter(where p.peer->>'id'='dominance') as peer_dominance,
      max(p.peer_position) filter(where p.peer->>'id'='submission') as peer_submission,
      jsonb_agg(jsonb_build_object('id',p.mine->>'id','label',p.mine->>'label',
        'peerId',p.peer->>'id','peerLabel',p.peer->>'label','mode',p.mode,
        'mine',p.mine_raw,'peer',p.peer_raw,'min',p.mine_min,'max',p.mine_max,
        'peerMin',p.peer_min,'peerMax',p.peer_max,
        'minePosition',p.mine_position,'peerPosition',p.peer_position,
        'comparisonMethod',case when p.relative_roles then 'reciprocal-intensity-v1'
          when p.type_similarity is not null then 'type-chart-v1' else 'continuous-distance-v1' end)
        ||case when p.relative_roles then jsonb_build_object('pairSimilarity',
          round(100*least(p.mine_position,p.peer_position)/nullif(greatest(p.mine_position,p.peer_position),0),4))
          else '{}'::jsonb end order by p.ordinal) as base_dimensions
    from paired p
    where p.mine_position between 0 and 100 and p.peer_position between 0 and 100
      and p.mine_min<p.mine_max and p.peer_min<p.peer_max
      and p.mine_raw between p.mine_min and p.mine_max and p.peer_raw between p.peer_min and p.peer_max
    group by p.test_id,p.version,p.title,p.relative_roles,p.type_similarity,p.amount
    having count(*)=p.amount and count(distinct p.mine->>'id')=p.amount
      and count(distinct p.peer->>'id')=p.amount
  )
  select c.test_id,c.version,c.title,
    case when c.relative_roles then 100-r.combined_fit
      else coalesce(100-c.type_similarity,c.continuous_difference) end,
    case when c.relative_roles then (
      select jsonb_agg(item.value||jsonb_build_object(
        'directionalScores',jsonb_build_object('mine',r.mine_fit,'peer',r.peer_fit),
        'comparisonSimilarity',r.combined_fit) order by item.ordinal)
      from jsonb_array_elements(c.base_dimensions) with ordinality item(value,ordinal)
    ) else c.base_dimensions end
  from complete c
  left join lateral pajang_assessment_internal.continuous_role_match(
    c.mine_dominance,c.mine_submission,c.peer_dominance,c.peer_submission) r on c.relative_roles
  where not c.relative_roles or r.combined_fit is not null
  union all
  select e.test_id,e.version,e.title,100-e.type_similarity,'[]'::jsonb
  from eligible e
  where (e.mine_type is not null or e.peer_type is not null) and e.type_similarity is not null;
$$;

-- Keep the overall 30/20/30/20 weighting and unknown/provisional rules. Only
-- identify the changed assessment comparison rule with a new score version.
create or replace function pajang_assessment_internal.match_calculation(p_actor uuid,p_peer uuid,
  p_answer_percent numeric,p_common integer,p_agree integer,p_effective_common numeric,
  p_assessment_similarity numeric,p_assessment_weight numeric,p_common_tests integer)
returns table(summary jsonb,sort_score numeric) language sql stable security invoker set search_path='' as $$
  with factors as (select * from pajang_assessment_internal.match_factors(p_actor,p_peer)), assessed as (
    select round(0.3*coalesce(p_answer_percent,50)+0.2*coalesce(p_assessment_similarity,50)
      +0.3*coalesce(f.distance_score,50)+0.2*coalesce(f.age_score,50),4) as score,
      case when coalesce(p_effective_common,0)=0 and coalesce(p_common_tests,0)=0 then 'unknown'
        when coalesce(p_effective_common,0)<5 or
          (case when p_answer_percent is not null then 30 else 0 end+coalesce(p_assessment_weight,0)
          +case when f.distance_score is not null then 30 else 0 end+case when f.age_score is not null then 20 else 0 end)<85
          then 'provisional' else 'ready' end as status from factors f
  )
  select jsonb_build_object('combinedScore',case when a.status<>'unknown' then a.score end,
    'scoreStatus',a.status,'scoreVersion','2026-12-10-continuous-v1','answerPercent',p_answer_percent,
    'answerCommon',coalesce(p_common,0),'answerSame',coalesce(p_agree,0),
    'assessmentSimilarity',p_assessment_similarity,'commonTests',coalesce(p_common_tests,0)),a.score
  from assessed a;
$$;

-- Match explanations must use the same relative fit as the role calculation.
-- Keep the ordinary position differences and MBTI comparison display intact;
-- zero/zero role axes are never shown as supporting evidence for a match.
create or replace function pajang_assessment_internal.match_rows(p_actor uuid,p_peer uuid default null)
returns table(member uuid,summary jsonb,sort_score numeric,shared_tests jsonb,at timestamptz,reasons jsonb)
language sql stable security invoker set search_path='' as $$
  with candidates as materialized (select * from pajang_assessment_internal.public_match_candidates(p_actor) c
    where p_peer is null or c.member=p_peer),
  answers as materialized (select a.* from pajang_assessment_internal.answer_evidence(p_actor,false) a
    join candidates c on c.member=a.member),
  assessment_candidates as materialized (
    select distinct other.member from pajang_private.assessment_results mine
    join pajang_private.assessment_results other on (other.test_id,other.version)=(mine.test_id,mine.version)
    join candidates candidate on candidate.member=other.member
    where mine.member=p_actor and mine.shared_until>now() and other.shared_until>now()
  ), comparisons as materialized (
    select p.member,s.*,pajang_assessment_internal.match_domain(c.definition) as domain
    from assessment_candidates p cross join lateral pajang_assessment_internal.shared_comparisons(p_actor,p.member) s
    join pajang_private.assessment_catalog c on (c.test_id,c.version)=(s.test_id,s.version)
  ), domains as (
    select member,domain,avg(100-difference) as score from comparisons where domain is not null group by member,domain
  ), assessments as (
    select c.member,count(*)::integer as common_tests,jsonb_agg(c.test_id order by c.test_id) as shared_tests
    from comparisons c group by c.member
  ), weighted as (
    select a.member,a.common_tests,a.shared_tests,
      round(sum(w.weight*coalesce(d.score,50))/20,4) as similarity,
      sum(case when d.score is not null then w.weight else 0 end) as known_weight
    from assessments a cross join pajang_assessment_internal.match_domain_weights() w
    left join domains d on d.member=a.member and d.domain=w.domain
    group by a.member,a.common_tests,a.shared_tests
  )
  select p.member,computed.summary,computed.sort_score,coalesce(s.shared_tests,'[]'::jsonb),p.at,
    coalesce((select jsonb_agg(reason order by gap,test_id,dimension_id) from (
      select cmp.test_id,d->>'id' as dimension_id,g.gap,
        d||jsonb_build_object('testId',cmp.test_id,'testTitle',cmp.title,'title',cmp.title,
          'dimension',d->>'id','difference',g.gap) as reason
      from comparisons cmp cross join lateral jsonb_array_elements(cmp.dimensions) d
      cross join lateral(select case when d->>'comparisonMethod'='reciprocal-intensity-v1'
        then 100-(d->>'pairSimilarity')::numeric
        else abs((d->>'minePosition')::numeric-(d->>'peerPosition')::numeric) end as gap) g
      where cmp.member=p.member and g.gap is not null
      order by gap,cmp.test_id,dimension_id limit 3) evidence),'[]'::jsonb)
  from candidates p left join answers a on a.member=p.member left join weighted s on s.member=p.member
  cross join lateral pajang_assessment_internal.match_calculation(p_actor,p.member,a.percent,a.common,a.agree,a.effective_common,
    s.similarity,s.known_weight,s.common_tests) computed;
$$;

-- CREATE OR REPLACE preserves existing helper ACLs. No browser-callable helper,
-- new RPC, catalog changes, result writes or sharing grants are introduced.
revoke all on function pajang_assessment_internal.shared_comparisons(uuid,uuid),
  pajang_assessment_internal.match_calculation(uuid,uuid,numeric,integer,integer,numeric,numeric,numeric,integer),
  pajang_assessment_internal.match_rows(uuid,uuid)
  from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
