-- Add source-attributed professional and research instruments plus a separate
-- adult role exploration survey. Existing published definitions and responses
-- remain immutable. Self-care/role scores never enter candidate selection,
-- pair comparison, domain weights, or recommendation confidence.
begin;
set local lock_timeout = '5s';

CREATE OR REPLACE FUNCTION pajang_assessment_internal.shared_comparisons(p_actor uuid, p_peer uuid)
 RETURNS TABLE(test_id text, version integer, title text, difference numeric, dimensions jsonb)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with eligible as materialized (
    select mine.test_id,mine.version,c.definition->>'title' as title,
      coalesce(c.definition#>>'{matching,mode}','same') as mode,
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
    where e.mine_type is null and e.peer_type is null
      and jsonb_array_length(e.mine_scores)=jsonb_array_length(e.pairs)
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
    and count(distinct p.peer->>'id')=p.amount
  union all
  select e.test_id,e.version,e.title,100-e.type_similarity,'[]'::jsonb
  from eligible e
  where (e.mine_type is not null or e.peer_type is not null) and e.type_similarity is not null;
$function$;


CREATE OR REPLACE FUNCTION pajang_assessment_internal.public_match_candidates(p_actor uuid)
 RETURNS TABLE(member uuid, at timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with active as materialized (select w.day,w.slot from pajang_private.answer_window(now()) w),
  evidence as (
    select v.member,v.at from pajang_private.visible_balance_votes v cross join active
    where not v.skipped and v.choice is not null and v.day between active.day-364 and active.day
      and (v.day,v.slot)<=(active.day,active.slot)
    union all
    select a.person,to_timestamp(a.at/1000.0) from pajang_private.visible_answers a cross join active
    where nullif(btrim(a.question_prompt),'') is not null and nullif(btrim(a.body),'') is not null
      and (a.day,a.slot)<=(active.day,active.slot)
      and pajang_private.answer_is_visible(a.day,a.slot,a.archived,active.day,active.slot,a.publication_window_days,a.at)
    union all
    select s.member,s.updated_at from pajang_private.match_starter_responses s
    where s.shared_until>now() and s.sharing_consent_at is not null and s.answers<>'{}'::jsonb
    union all
    select r.member,r.updated_at from pajang_private.assessment_results r
    join pajang_private.assessment_catalog c on (c.test_id,c.version)=(r.test_id,r.version)
    where c.enabled and r.shared_until>now() and r.sharing_consent_at is not null
      and not coalesce((c.definition->>'clinical')::boolean,false)
      and c.definition->'recommendationEligible' is distinct from 'false'::jsonb
      and (not coalesce((c.definition->>'sensitive')::boolean,false)
        or (r.sensitive_consent_at is not null and exists(
          select from pajang_assessment_internal.shared_comparisons(p_actor,r.member) mutual where mutual.test_id=r.test_id)))
  )
  select e.member,max(e.at) from evidence e
  where pajang_assessment_internal.peer_allowed(p_actor,e.member) group by e.member;
$function$;


CREATE OR REPLACE FUNCTION pajang_assessment_internal.match_domain(p_definition jsonb)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case when coalesce((p_definition->>'clinical')::boolean,false)
      or p_definition->'recommendationEligible'='false'::jsonb then null
    when p_definition->>'id'='ipip_type_40' then 'type'
    when p_definition->>'category'='관계' then 'relationship'
    when p_definition->>'category'='감정' then 'emotion'
    when p_definition->>'category'='성격' then 'personality'
    when p_definition->>'category'='성인 관계 취향' then 'adult' end;
$function$;


CREATE OR REPLACE FUNCTION pajang_assessment_internal.peer_results(p_peer uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=pajang_assessment_internal.actor(); output jsonb;
begin
  if not pajang_assessment_internal.peer_allowed(actor,p_peer) then
    raise exception '이 프로필을 이용할 수 없어요.' using errcode='42501'; end if;
  if not exists(select from pajang_assessment_internal.public_match_candidates(actor) candidate where candidate.member=p_peer) then
    return jsonb_build_object('person',p_peer,'match',null,'intro',null,'results','[]'::jsonb,'comparison','[]'::jsonb);
  end if;
  with comparisons as materialized (select * from pajang_assessment_internal.shared_comparisons(actor,p_peer))
  select jsonb_build_object('person',p_peer,
    'match',(select r.summary from pajang_assessment_internal.match_rows(actor,p_peer) r),
    'intro',(select jsonb_build_object('body',i.body) from pajang_private.intros i where i.member=p_peer),
    'results',coalesce((select jsonb_agg(pajang_assessment_internal.result_json(r,false)
      ||jsonb_build_object('title',c.definition->>'title','dimensions',c.definition->'dimensions',
        'source',c.definition->'source','typeProfile',c.definition->'typeProfile',
        'evidence',c.definition->'evidence','recommendationEligible',c.definition->'recommendationEligible',
        'adult',coalesce((c.definition->>'adult')::boolean,false)) order by c.sort_order,c.test_id)
      from pajang_private.assessment_results r join pajang_private.assessment_catalog c
        on (c.test_id,c.version)=(r.test_id,r.version)
      where r.member=p_peer and c.enabled and r.shared_until>now() and r.sharing_consent_at is not null
        and not coalesce((c.definition->>'clinical')::boolean,false)
        and (not coalesce((c.definition->>'sensitive')::boolean,false) or r.sensitive_consent_at is not null)),'[]'::jsonb),
    'comparison',coalesce((select jsonb_agg(jsonb_build_object('testId',s.test_id,'version',s.version,
      'title',s.title,'scores',s.dimensions) order by s.test_id) from comparisons s),'[]'::jsonb)) into output;
  return output;
end; $function$;


-- No new RPC or privileges. Preserve the existing private helper boundaries.
revoke all on function pajang_assessment_internal.shared_comparisons(uuid,uuid),
  pajang_assessment_internal.public_match_candidates(uuid),
  pajang_assessment_internal.match_domain(jsonb)
  from public,anon,authenticated,service_role;

-- Insert only new versioned definitions; never rewrite prior questionnaires.
-- Reapplying the same migration is safe and preserves an operator's enabled flag.
do $catalog$
declare item jsonb; ordinal integer:=10; existing jsonb;
begin
  for item in select value from jsonb_array_elements($new_assessments$[{"id":"ipip_neo_trust_10","version":1,"title":"대인 신뢰","category":"관계","description":"다른 사람의 말과 의도를 얼마나 신뢰하는지 살펴보세요. IPIP의 대인 신뢰 하위척도 10문항을 사용합니다.","clinical":false,"sensitive":false,"recommendationEligible":false,"evidence":{"kind":"research","label":"연구 기반 척도 · 공개 한국어 번역","note":"공개된 원척도의 문항과 채점 기준을 사용합니다. 이 한국어 번역과 10문항 단독 시행의 국내 독립 타당화·규준은 확인되지 않았습니다."},"source":{"name":"IPIP · A1 Trust · 10-item facet scale","url":"https://ipip.ori.org/newNEOKey.htm","license":"Public domain · 상업·비상업 이용 허용","licenseUrl":"https://ipip.ori.org/newPermission.htm","translationUrl":"https://ipip.ori.org/KoreanIPIP-NEO-300.htm","checkedAt":"2026-12-10","translationNote":"한국어 문항은 IPIP 사이트가 공개한 Jong-bum Kim의 IPIP-NEO-300 번역에서 A1 Trust에 해당하는 10문항을 그대로 사용했습니다. 번역 출처: https://ipip.ori.org/KoreanIPIP-NEO-300.htm. IPIP는 게시된 번역의 정확성을 별도로 검증하지 않았다고 밝힙니다. 이 한국어 번역과 10문항 단독 시행의 국내 독립 타당화·규준은 확인되지 않았습니다. 안내 문구와 결과 설명은 파장이 작성했습니다."},"instructions":"평소의 나를 떠올리며 각 문장이 나에게 얼마나 잘 맞는지 골라 주세요.","scale":{"min":1,"max":5,"labels":["전혀 맞지 않음","대체로 맞지 않음","어느 쪽도 아님","대체로 맞음","매우 잘 맞음"]},"questions":[{"id":"trust_01","text":"나는 다른 사람을 잘 믿는다.","original":"Trust others."},{"id":"trust_02","text":"나는 다른 사람들이 좋은 의도를 가지고 있다고 믿는다.","original":"Believe that others have good intentions."},{"id":"trust_03","text":"나는 사람들이 말하는 것을 신뢰한다.","original":"Trust what people say."},{"id":"trust_04","text":"나는 사람은 본래 도덕적이라고 믿는다.","original":"Believe that people are basically moral."},{"id":"trust_05","text":"나는 인간의 선함을 믿는다.","original":"Believe in human goodness."},{"id":"trust_06","text":"나는 모든 것이 잘되리라 생각한다.","original":"Think that all will be well."},{"id":"trust_07","text":"나는 사람을 믿지 않는다.","original":"Distrust people."},{"id":"trust_08","text":"나는 다른 사람들에게 숨겨진 의도가 있을 것이라 생각한다.","original":"Suspect hidden motives in others."},{"id":"trust_09","text":"나는 다른 사람들을 경계한다.","original":"Am wary of others."},{"id":"trust_10","text":"나는 사람들이 본질적으로 악하다고 믿는다.","original":"Believe that people are essentially evil."}],"dimensions":[{"id":"trust","label":"대인 신뢰","lowLabel":"타인의 의도를 신중히 살핌","highLabel":"타인의 선의를 신뢰함","lowDescription":"낮은 점수 쪽은 다른 사람의 말과 의도를 조심스럽게 받아들이고 경계하는 응답을 나타냅니다. 자신의 경험과 관계의 맥락을 함께 살펴보세요.","highDescription":"높은 점수 쪽은 다른 사람의 말과 선의를 신뢰하는 응답을 나타냅니다. 특정 상대가 실제로 믿을 만한 사람인지를 판별한 결과는 아닙니다.","method":"sum","items":[{"id":"trust_01"},{"id":"trust_02"},{"id":"trust_03"},{"id":"trust_04"},{"id":"trust_05"},{"id":"trust_06"},{"id":"trust_07","reverse":true},{"id":"trust_08","reverse":true},{"id":"trust_09","reverse":true},{"id":"trust_10","reverse":true}]}],"interpretation":{"note":"역문항 4개를 반대로 계산한 뒤 10문항을 합산합니다. 범위는 10–50점이며 높은 점수일수록 타인의 선의를 신뢰하는 응답입니다. 원점수는 백분위·정상 여부·관계의 좋고 나쁨을 뜻하지 않습니다. 이 한국어판의 구간별 판정 기준과 국내 규준은 확인되지 않았습니다. 임상 진단이나 상대방의 신뢰성 판단에 사용하지 않습니다.","sourceUrl":"https://ipip.ori.org/newScoringInstructions.htm","bands":[]}},{"id":"ipip_neo_self_efficacy_10","version":1,"title":"자기효능감","category":"성격","description":"일을 처리하고 해결책을 찾는 자신의 능력을 어떻게 느끼는지 살펴보세요. IPIP의 자기효능감 하위척도 10문항을 사용합니다.","clinical":false,"sensitive":false,"recommendationEligible":false,"evidence":{"kind":"research","label":"연구 기반 척도 · 공개 한국어 번역","note":"공개된 원척도의 문항과 채점 기준을 사용합니다. 이 한국어 번역과 10문항 단독 시행의 국내 독립 타당화·규준은 확인되지 않았습니다."},"source":{"name":"IPIP · C1 Self-Efficacy · 10-item facet scale","url":"https://ipip.ori.org/newNEOKey.htm","license":"Public domain · 상업·비상업 이용 허용","licenseUrl":"https://ipip.ori.org/newPermission.htm","translationUrl":"https://ipip.ori.org/KoreanIPIP-NEO-300.htm","checkedAt":"2026-12-10","translationNote":"한국어 문항은 IPIP 사이트가 공개한 Jong-bum Kim의 IPIP-NEO-300 번역에서 C1 Self-Efficacy에 해당하는 10문항을 그대로 사용했습니다. 번역 출처: https://ipip.ori.org/KoreanIPIP-NEO-300.htm. IPIP는 게시된 번역의 정확성을 별도로 검증하지 않았다고 밝힙니다. 이 한국어 번역과 10문항 단독 시행의 국내 독립 타당화·규준은 확인되지 않았습니다. 일반적 자기효능감 척도(GSE)와는 다른 척도입니다. 안내 문구와 결과 설명은 파장이 작성했습니다."},"instructions":"평소의 나를 떠올리며 각 문장이 나에게 얼마나 잘 맞는지 골라 주세요.","scale":{"min":1,"max":5,"labels":["전혀 맞지 않음","대체로 맞지 않음","어느 쪽도 아님","대체로 맞음","매우 잘 맞음"]},"questions":[{"id":"self_efficacy_01","text":"나는 일을 성공적으로 잘 끝맺는다.","original":"Complete tasks successfully."},{"id":"self_efficacy_02","text":"나는 내가 하는 일에 뛰어나다.","original":"Excel in what I do."},{"id":"self_efficacy_03","text":"나는 일을 매끄럽게 처리한다.","original":"Handle tasks smoothly."},{"id":"self_efficacy_04","text":"나는 나의 입장이나 주장을 확신한다.","original":"Am sure of my ground."},{"id":"self_efficacy_05","text":"나는 좋은 해결책을 생각해 낸다.","original":"Come up with good solutions."},{"id":"self_efficacy_06","text":"나는 일을 어떻게 해야할지 알고 있다.","original":"Know how to get things done."},{"id":"self_efficacy_07","text":"나는 상황을 잘못 판단하는 경우가 많다.","original":"Misjudge situations."},{"id":"self_efficacy_08","text":"나는 주위 상황을 잘 고려하지 못하는 편이다.","original":"Don't understand things."},{"id":"self_efficacy_09","text":"나는 기여하는 바가 거의 없다.","original":"Have little to contribute."},{"id":"self_efficacy_10","text":"나는 일의 결과들을 예측하지 못한다.","original":"Don't see the consequences of things."}],"dimensions":[{"id":"self_efficacy","label":"자기효능감","lowLabel":"일 처리에 자신감이 적음","highLabel":"일 처리에 자신감이 있음","lowDescription":"낮은 점수 쪽은 상황을 판단하거나 일을 처리하는 데 자신감이 적다는 응답을 나타냅니다. 실제 능력이나 앞으로의 성과를 판정한 결과는 아닙니다.","highDescription":"높은 점수 쪽은 일을 성공적으로 처리하고 해결책을 찾을 수 있다고 느끼는 응답을 나타냅니다. 실제 능력이나 앞으로의 성과를 보장하는 결과는 아닙니다.","method":"sum","items":[{"id":"self_efficacy_01"},{"id":"self_efficacy_02"},{"id":"self_efficacy_03"},{"id":"self_efficacy_04"},{"id":"self_efficacy_05"},{"id":"self_efficacy_06"},{"id":"self_efficacy_07","reverse":true},{"id":"self_efficacy_08","reverse":true},{"id":"self_efficacy_09","reverse":true},{"id":"self_efficacy_10","reverse":true}]}],"interpretation":{"note":"역문항 4개를 반대로 계산한 뒤 10문항을 합산합니다. 범위는 10–50점이며 높은 점수일수록 일을 처리하는 자신의 능력을 긍정적으로 보는 응답입니다. 원점수는 백분위·정상 여부·지능이나 객관적 업무 능력을 뜻하지 않습니다. 이 한국어판의 구간별 판정 기준과 국내 규준은 확인되지 않았습니다. 임상 진단이나 채용 판단에 사용하지 않습니다.","sourceUrl":"https://ipip.ori.org/newScoringInstructions.htm","bands":[]}},{"id":"self_compassion_26","version":1,"title":"자기자비","category":"감정","description":"힘들 때 나를 얼마나 따뜻하게 대하는지, 자기비난과 감정에 휩쓸리는 경향을 함께 살펴보세요. 자기자비 척도 한국어 26문항을 사용합니다.","sensitive":false,"clinical":false,"recommendationEligible":false,"evidence":{"kind":"research","label":"연구 기반 척도","note":"한국어판의 국내 대학생과 성인 여성 대상 타당화 연구가 있습니다. 이 서비스에서 별도로 타당화하거나 한국인 전체 규준을 만든 검사는 아닙니다."},"source":{"name":"Self-Compassion Scale (SCS) · Neff (2003) · 한국어 26문항","url":"https://self-compassion.org/wp-content/uploads/2018/05/KoreanSCS.pdf","license":"원저자: 모든 목적의 사용 허용 · 원저자와 번역 출처 표시","licenseUrl":"https://self-compassion.org/wp-content/uploads/2021/03/SCS-information.pdf","citation":"Neff, K. D. (2003). Development and validation of a scale to measure self-compassion. Self and Identity, 2, 223–250.","researchUrl":"https://doi.org/10.17315/kjhp.2008.13.4.012","validationUrls":["https://doi.org/10.17315/kjhp.2008.13.4.012","https://self-compassion.org/wp-content/uploads/2016/06/Lee_Lee_2010_Korean.pdf"],"checkedAt":"2026-12-10","permissionNote":"원저자 사이트의 모든 목적 사용 허가문과 같은 사이트가 직접 제공하는 한국어 문항을 근거로 사용합니다. 한국어 번역자와 별도 계약을 체결했다는 의미는 아닙니다.","translationNote":"원저자 Kristin Neff의 사이트가 공개한 한국어 26문항을 사용하며, PDF 표의 줄바꿈과 분리된 문장부호만 정리했습니다. 한국어판 연구: 김경의·이금단·조용래·채숙희·이우경(2008), Lee & Lee(2010). 국내 연구 대상은 대학생과 성인 여성 등이며, 전체 한국인 규준은 제공하지 않습니다. 결과 설명은 채점 방향을 풀어 쓴 파장의 설명입니다."},"instructions":"일반적으로 어려운 시기에 처해 있을 때, 자신에게 어떻게 행동하는지 각 문항들을 주의 깊게 읽고 응답해 주시기 바랍니다. 문항에 기술되어 있는 방식대로 얼마나 자주 행동하는지 아래 다섯 가지 대답 가운데 자신을 잘 나타낸다고 생각하는 정도를 골라 주세요.","scale":{"min":1,"max":5,"labels":["전혀 아니다","조금 그렇다","웬만큼 그렇다","자주 그렇다","거의 항상 그렇다"]},"questions":[{"id":"q1","text":"나는 내 자신의 결점과 부족한 부분을 못마땅하게 여기고 비난하는 편이다."},{"id":"q2","text":"나는 기분이 처질때, 잘못된 모든 일을 강박적으로 떠올리며 집착하는 경향이 있다."},{"id":"q3","text":"나는 상황이 나에게 좋지 않게 돌아갈 때, 그러한 어려움은 누구나 겪을 수 있는 인생의 한부분이라고 여긴다"},{"id":"q4","text":"나는 내 부족한 점을 생각하면, 스스로 세상과 단절되고 동떨어지는 기분이 든다."},{"id":"q5","text":"나는 감정적으로 힘들어질 때, 내 자신을 사랑하려고 애를 쓴다."},{"id":"q6","text":"나는 나에게 중요한 어떤 일에서 실패를 하면, 내 능력이 부족하다는 느낌에 사로잡힌다."},{"id":"q7","text":"나는 기분이 축 처지고 마음이 갈팡질팡할 때, 세상에는 나처럼 느끼는 사람들이 많다고 생각한다."},{"id":"q8","text":"나는 정말로 힘들 때는, 내 자신을 더욱 모질게 대하는 경향이 있다."},{"id":"q9","text":"나는 어떤 일 때문에 마음이 상할 때는, 감정의 평정을 유지하려고 노력한다."},{"id":"q10","text":"나는 나 자신에 대해 뭔가 부족하다는 느낌이 들면, 대부분의 다른 사람들도 그러한 부족감을 느낄 거라고 생각한다"},{"id":"q11","text":"나는 내 성격 중에서 마음에 들지 않는 점을 견디거나 참기 어렵다"},{"id":"q12","text":"나는 정말로 힘든 시기를 겪을 때, 내게 필요한 돌봄과 부드러움으로 나를 대하려고 한다"},{"id":"q13","text":"나는 기분이 쳐져 있을 때, 대부분의 다른 사람들은 나보다 더 행복할 거라고 느끼는 경향이 있다."},{"id":"q14","text":"나는 뭔가 고통스러운 일이 생기면. 그 상황에 대해 균형잡힌 시각을 가지려고 노력 한다"},{"id":"q15","text":"나는 내가 겪은 실패들에 대해서 사람이라면 누구나 겪을 수 있는 일로 보려고 노력한다"},{"id":"q16","text":"나는 마음에 들지 않는 나 자신의 어떤 면들을 보면, 스스로를 비난하는 경향이 있다"},{"id":"q17","text":"나는 나에게 중요한 어떤 일에서 실패하면, 그 상황을 가급적 여러 가지 각도로 보려고 한다"},{"id":"q18","text":"내가 정말로 힘들게 애를 쓰고 있을 때는, 다른 사람들은 틀림없이 나보다 더 마음 편하게 보내고 있을 것 같은 느낌이 든다"},{"id":"q19","text":"나는 고통을 겪고 있을 때, 나 자신에게 친절하게 대하려고 한다."},{"id":"q20","text":"나는 어떤 일로 기분이 상할 때, 내 감정에 휩싸이는 경향이 있다."},{"id":"q21","text":"나는 고통을 겪을 때는 나 자신에게 약간 냉담하게 대하는 경향이 있다."},{"id":"q22","text":"나는 기분이 처질 때면 호기심과 열린 마음을 갖고 내 감정에 다가가려고 노력한다."},{"id":"q23","text":"나는 내 자신의 결점과 부족함에 대해 관대하다"},{"id":"q24","text":"나는 고통스러운 일이 생기면, 그 일을 크게 부풀려서(확대해서) 생각하는 경향이 있다."},{"id":"q25","text":"나는 중요한 어떤 일에서 실패하면, 나 혼자만 실패한 기분이 든다."},{"id":"q26","text":"내 성격중에서 마음에 들지 않는 부분에 대해 이해하고 견디어내려고 한다."}],"dimensions":[{"id":"self_compassion","label":"자기자비 종합","lowLabel":"덜 자주 실천","highLabel":"더 자주 실천","lowDescription":"힘들 때 자신을 따뜻하게 대하고 감정을 균형 있게 바라보는 응답이 상대적으로 덜 자주 나타났습니다.","highDescription":"힘들 때 자신을 따뜻하게 대하고 감정을 균형 있게 바라보는 응답이 상대적으로 자주 나타났습니다.","method":"mean","items":[{"id":"q1","weight":4,"reverse":true},{"id":"q2","weight":5,"reverse":true},{"id":"q3","weight":5},{"id":"q4","weight":5,"reverse":true},{"id":"q5","weight":4},{"id":"q6","weight":5,"reverse":true},{"id":"q7","weight":5},{"id":"q8","weight":4,"reverse":true},{"id":"q9","weight":5},{"id":"q10","weight":5},{"id":"q11","weight":4,"reverse":true},{"id":"q12","weight":4},{"id":"q13","weight":5,"reverse":true},{"id":"q14","weight":5},{"id":"q15","weight":5},{"id":"q16","weight":4,"reverse":true},{"id":"q17","weight":5},{"id":"q18","weight":5,"reverse":true},{"id":"q19","weight":4},{"id":"q20","weight":5,"reverse":true},{"id":"q21","weight":4,"reverse":true},{"id":"q22","weight":5},{"id":"q23","weight":4},{"id":"q24","weight":5,"reverse":true},{"id":"q25","weight":5,"reverse":true},{"id":"q26","weight":4}]},{"id":"self_kindness","label":"나에게 친절하기","lowLabel":"덜 자주 실천","highLabel":"더 자주 실천","lowDescription":"힘들 때 자신을 다독이고 돌보려는 응답이 상대적으로 덜 자주 나타났습니다.","highDescription":"힘들 때 자신을 다독이고 돌보려는 응답이 상대적으로 자주 나타났습니다.","method":"mean","items":[{"id":"q5"},{"id":"q12"},{"id":"q19"},{"id":"q23"},{"id":"q26"}]},{"id":"self_judgment","label":"자기비난","lowLabel":"덜 자주 경험","highLabel":"더 자주 경험","lowDescription":"자신의 부족한 점을 모질게 비난한다는 응답이 상대적으로 덜 자주 나타났습니다.","highDescription":"자신의 부족한 점을 모질게 비난한다는 응답이 상대적으로 자주 나타났습니다.","method":"mean","items":[{"id":"q1"},{"id":"q8"},{"id":"q11"},{"id":"q16"},{"id":"q21"}]},{"id":"common_humanity","label":"누구나 겪는 어려움으로 보기","lowLabel":"덜 자주 실천","highLabel":"더 자주 실천","lowDescription":"실패와 어려움을 누구나 겪는 경험으로 바라본다는 응답이 상대적으로 덜 자주 나타났습니다.","highDescription":"실패와 어려움을 누구나 겪는 경험으로 바라본다는 응답이 상대적으로 자주 나타났습니다.","method":"mean","items":[{"id":"q3"},{"id":"q7"},{"id":"q10"},{"id":"q15"}]},{"id":"isolation","label":"혼자만 힘들다는 느낌","lowLabel":"덜 자주 경험","highLabel":"더 자주 경험","lowDescription":"어려울 때 나만 뒤처지거나 혼자라는 느낌이 든다는 응답이 상대적으로 덜 자주 나타났습니다.","highDescription":"어려울 때 나만 뒤처지거나 혼자라는 느낌이 든다는 응답이 상대적으로 자주 나타났습니다.","method":"mean","items":[{"id":"q4"},{"id":"q13"},{"id":"q18"},{"id":"q25"}]},{"id":"mindfulness","label":"감정 균형 잡기","lowLabel":"덜 자주 실천","highLabel":"더 자주 실천","lowDescription":"힘든 감정을 알아차리고 상황을 균형 있게 바라본다는 응답이 상대적으로 덜 자주 나타났습니다.","highDescription":"힘든 감정을 알아차리고 상황을 균형 있게 바라본다는 응답이 상대적으로 자주 나타났습니다.","method":"mean","items":[{"id":"q9"},{"id":"q14"},{"id":"q17"},{"id":"q22"}]},{"id":"over_identification","label":"감정에 휩쓸리기","lowLabel":"덜 자주 경험","highLabel":"더 자주 경험","lowDescription":"잘못된 일이나 힘든 감정에 사로잡힌다는 응답이 상대적으로 덜 자주 나타났습니다.","highDescription":"잘못된 일이나 힘든 감정에 사로잡힌다는 응답이 상대적으로 자주 나타났습니다.","method":"mean","items":[{"id":"q2"},{"id":"q6"},{"id":"q20"},{"id":"q24"}]}],"interpretation":{"sourceUrl":"https://self-compassion.org/wp-content/uploads/2021/03/SCS-information.pdf","bands":[],"note":"점수 범위는 1~5점입니다. 종합 점수는 자기비난·고립·감정에 휩쓸리기 문항을 역채점한 뒤 여섯 영역의 평균을 같은 비중으로 계산합니다. 종합 점수가 높을수록 자신을 따뜻하게 대하는 응답이 더 자주 나타납니다. 개별 영역은 원래 응답 방향을 유지하므로 자기비난·혼자만 힘들다는 느낌·감정에 휩쓸리기 점수가 높을수록 그런 경험이 더 잦다는 뜻입니다. 한국인 평균·백분위·임상 진단 기준이 아니며, 특정 점수만으로 문제가 있다고 판정하지 않습니다."}},{"id":"kessler_k10","version":1,"title":"심리적 스트레스 · K10","category":"마음 건강","description":"지난 4주 동안 느낀 심리적 고통을 10문항으로 살펴보는 전문 선별척도예요.","clinical":true,"sensitive":true,"recommendationEligible":false,"timeframe":"지난 4주 동안","evidence":{"kind":"clinical","label":"전문 선별검사","note":"Kessler의 연구 척도와 NSW Health의 공식 한국어 배포본을 사용해요. 표시하는 구간은 호주 연구의 참고 구간이며 한국인 전체의 진단 기준이나 국내 표준화 결과를 뜻하지 않아요."},"source":{"name":"Kessler Psychological Distress Scale (K10) · Ronald C. Kessler / NSW Health 한국어판","url":"https://www.nsw.gov.au/sites/default/files/noindex/resources/KOREAN.pdf","license":"Copyright © Ronald C. Kessler, PhD. 자유 이용·번역본의 제한 없는 이용 허용, 저작자·논문 표시.","licenseUrl":"https://rckessler.scholars.harvard.edu/k10-and-k6-scales","translationNote":"NSW Health·Transcultural Mental Health Centre 공식 한국어 K10+LM(SMR060.979, 101014) 첫 페이지의 10문항과 응답 선택지를 그대로 사용하고 줄바꿈만 정리했어요. 추가 LM 기능손상 문항은 K10 채점에 필요하지 않아 수집하지 않아요. 호주 방식인 문항별 1–5점·합계 10–50점을 사용해요. 인용: Kessler et al. (2003), Screening for serious mental illness in the general population, Archives of General Psychiatry 60(2), 184–189. 이 공개 번역본이 별도의 국내 타당화 연구와 동일한 번역판이라고 주장하지 않아요.","translationUrl":"https://www.nsw.gov.au/departments-and-agencies/transcultural-mental-health-centre/document-library/kessler-10-korean-%ED%95%9C%EA%B5%AD%EC%96%B4"},"instructions":"아래 10가지 문항은 지난 4주 동안 본인의 기분과 정서 상태에 관해 묻는 질문입니다. 각 문항에서 자신이 느낀 정도를 가장 잘 나타낸다고 생각되는 응답을 골라 주세요.","scale":{"min":1,"max":5,"labels":["전혀 없음","잠깐 그랬음","가끔 그랬음","대부분 그랬음","항상 그랬음"]},"questions":[{"id":"q1","text":"지난 4주 동안 얼마나 자주 별다른 이유 없이 피곤함을 느꼈습니까?"},{"id":"q2","text":"지난 4주 동안 얼마나 자주 신경과민 상태가 있었습니까?"},{"id":"q3","text":"지난 4주 동안 얼마나 자주 어떤 것으로도 진정시킬 수 없는 신경과민 상태가 있었습니까?"},{"id":"q4","text":"지난 4주 동안 얼마나 자주 절망감을 느꼈습니까?"},{"id":"q5","text":"지난 4주 동안 얼마나 자주 안절부절하거나 초조함을 느꼈습니까?"},{"id":"q6","text":"지난 4주 동안 얼마나 자주 가만히 앉아 있지 못할 정도로 안절부절한 적이 있었습니까?"},{"id":"q7","text":"지난 4주 동안 얼마나 자주 우울해진 적이 있었습니까?"},{"id":"q8","text":"지난 4주 동안 얼마나 자주 하는 일이 모두 힘들다고 생각되었습니까?"},{"id":"q9","text":"지난 4주 동안 얼마나 자주 아무것도 위로가 되지않을 정도로 슬프다고 느꼈습니까?"},{"id":"q10","text":"지난 4주 동안 얼마나 자주 자신이 쓸모없다고 느꼈습니까?"}],"dimensions":[{"id":"distress","label":"심리적 고통","lowLabel":"보고한 고통이 적음","highLabel":"보고한 고통이 많음","method":"sum","items":[{"id":"q1"},{"id":"q2"},{"id":"q3"},{"id":"q4"},{"id":"q5"},{"id":"q6"},{"id":"q7"},{"id":"q8"},{"id":"q9"},{"id":"q10"}],"lowDescription":"낮은 점수는 최근 4주 동안 문항에 나온 어려움을 덜 자주 경험했다는 뜻이에요. 점수가 낮아도 도움이 필요한 어려움이 있을 수 있어요.","highDescription":"높은 점수는 최근 4주 동안 문항에 나온 어려움을 더 자주 경험했다는 뜻이에요. 정신건강 전문가와 현재의 상태와 일상에 미치는 영향을 함께 살펴볼 수 있어요."}],"interpretation":{"sourceUrl":"https://comorbidityguidelines.org.au/general-mental-health-instruments/kessler-psychological-distress-scale-k10","note":"총점은 10–50점이며 점수가 높을수록 최근 4주 동안 보고한 심리적 고통이 많아요. 구간은 Andrews·Slade에 근거한 호주 연구의 참고 분류이고, 한국인 개인의 질환 진단 기준이나 질환 확률이 아니에요. 서로 다른 0–40점 채점 방식과 혼용하지 않아요. 일상생활이 어렵거나 힘든 상태가 이어지면 점수와 관계없이 전문가에게 도움을 요청해 주세요.","bands":[{"min":10,"max":15,"label":"보고한 고통 · 낮음","description":"호주 연구 참고 구간에서 낮은 범위예요. 이번 점수만으로 어려움이나 질환이 없다고 판단하지는 않아요.","dimension":"distress"},{"min":16,"max":21,"label":"보고한 고통 · 중간","description":"호주 연구 참고 구간에서 중간 범위예요. 최근의 어려움과 일상에 미치는 영향을 살펴보고, 계속 힘들다면 전문가와 상담해 보세요.","dimension":"distress"},{"min":22,"max":29,"label":"보고한 고통 · 높음","description":"호주 연구 참고 구간에서 높은 범위예요. 최근 자주 경험한 어려움을 정신건강 전문가와 함께 살펴보는 데 이 결과를 활용할 수 있어요.","dimension":"distress"},{"min":30,"max":50,"label":"보고한 고통 · 매우 높음","description":"호주 연구 참고 구간에서 매우 높은 범위예요. 혼자 감당하기 어렵다면 정신건강 전문가의 평가와 도움을 받아보세요. 이 구간이 특정 질환의 진단을 뜻하지는 않아요.","dimension":"distress"}]}},{"id":"pajang_sm_roles_42","version":1,"title":"SM 역할·취향 탐색","category":"성인 관계 취향","description":"주도·따르기, 돌봄, 브랫, 감각과 역할 변화 등 14가지 성인 역할 취향을 따로 살펴보세요. 한국어로 새로 작성한 탐색 설문입니다.","clinical":false,"sensitive":true,"adult":true,"sensitiveLabel":"성생활·성인 취향 정보","recommendationEligible":false,"evidence":{"kind":"exploration","label":"역할·취향 탐색","note":"파장 자체 설문이며, 표준화·타당도가 검증된 전문 심리척도나 임상 진단 도구가 아니에요. 이번 응답에서 드러난 역할 취향만 살펴봐요."},"source":{"name":"파장 SM 역할·취향 탐색 · 자체 작성 설문","url":"https://github.com/ojjuda-note/ojjuda-note.github.io/blob/main/features/pajang/assessments/SM_ROLE_EXPLORATION.md","license":"오쭈다 서비스용 자체 작성 문항 · 외부 질문은행 복제 없음","licenseUrl":"https://github.com/ojjuda-note/ojjuda-note.github.io/blob/main/features/pajang/assessments/SM_ROLE_EXPLORATION.md","translationNote":"한국어로 새로 작성한 42문항입니다. 외부 검사의 번역판이 아니며 표준화·타당화 연구를 거친 심리척도나 임상 진단 도구가 아닙니다. NCSF의 성인 간 동의 안내와 공개된 역할 용어는 배경 자료로만 참고했습니다. 외부 기관이 이 설문을 검증하거나 보증하지 않습니다."},"instructions":"서로 동의한 성인 파트너 사이의 현재 역할 취향을 떠올려 주세요. 각 문장이 나에게 얼마나 맞는지 골라 주세요. 활동 경험이 없어도 관심을 기준으로 답할 수 있고, 불편하면 언제든 중단할 수 있어요. 실제 거절과 중단 의사는 장난에 포함하지 않아요. 답변이나 결과는 어떤 행동에 대한 동의를 뜻하지 않아요. 대디·마미와 리틀은 성인끼리 돌봄을 주고받는 역할로만 묻습니다.","timeframe":"현재의 역할 취향","scale":{"min":0,"max":4,"labels":["전혀 그렇지 않다","별로 그렇지 않다","어느 쪽도 아니다","대체로 그렇다","매우 그렇다"]},"questions":[{"id":"dominant_01","text":"합의한 성인 역할놀이에서 진행 방향을 내가 정하는 쪽이 편하다."},{"id":"submissive_01","text":"합의한 성인 역할놀이에서 파트너가 정한 진행 방향을 따르는 쪽이 편하다."},{"id":"sadist_01","text":"합의한 성인 역할놀이에서 파트너가 원한다고 밝힌 통증 자극을 주는 쪽에 관심이 있다."},{"id":"masochist_01","text":"합의한 성인 역할놀이에서 내가 동의한 통증 자극을 받는 쪽에 관심이 있다."},{"id":"caregiver_01","text":"합의한 관계에서 성인 파트너에게 다정한 안내와 돌봄을 주는 역할이 좋다."},{"id":"little_01","text":"합의한 관계에서 성인 파트너에게 다정한 안내와 돌봄을 받는 역할이 좋다."},{"id":"brat_tamer_01","text":"서로 장난으로 합의한 파트너의 도전을 여유 있게 받아주는 역할에 끌린다."},{"id":"brat_01","text":"파트너와 장난으로 합의한 범위에서 일부러 작은 도전을 하는 역할에 끌린다."},{"id":"rigger_01","text":"합의한 성인 역할놀이에서 로프나 구속의 연출을 맡는 쪽에 관심이 있다."},{"id":"rope_bunny_01","text":"합의한 성인 역할놀이에서 로프나 구속의 연출을 받는 쪽에 관심이 있다."},{"id":"owner_01","text":"성인끼리 합의한 펫 역할놀이에서 상대를 이끌고 보살피는 쪽에 관심이 있다."},{"id":"pet_01","text":"성인끼리 합의한 펫 역할놀이에서 보살핌을 받는 쪽에 관심이 있다."},{"id":"switch_01","text":"성인 파트너와 합의한 역할놀이에서 주도하는 쪽과 따르는 쪽을 번갈아 맡고 싶다."},{"id":"vanilla_01","text":"특정한 SM 역할을 정하지 않은 성인 관계가 더 편하게 느껴진다."},{"id":"dominant_02","text":"서로 정한 범위 안에서 파트너를 이끄는 역할에 끌린다."},{"id":"submissive_02","text":"서로 정한 범위 안에서 파트너에게 선택을 맡기는 역할에 끌린다."},{"id":"sadist_02","text":"파트너가 원하는 범위의 강한 감각을 주는 역할에 끌린다."},{"id":"masochist_02","text":"내가 원하는 범위의 강한 감각을 받는 역할에 끌린다."},{"id":"caregiver_02","text":"역할놀이에서 파트너가 안심하고 쉬도록 챙기는 쪽을 맡고 싶다."},{"id":"little_02","text":"역할놀이에서 챙겨주는 성인 파트너에게 기대어 편안히 쉬고 싶다."},{"id":"brat_tamer_02","text":"합의한 역할놀이에서 파트너의 장난스러운 반항에 재치 있게 대응하는 쪽이 좋다."},{"id":"brat_02","text":"합의한 역할놀이에서 장난스러운 반항으로 분위기를 만드는 쪽이 좋다."},{"id":"rigger_02","text":"서로 정한 범위에서 파트너에게 구속 역할을 연출해 주는 쪽에 끌린다."},{"id":"rope_bunny_02","text":"서로 정한 범위에서 파트너의 구속 연출에 참여하는 역할에 끌린다."},{"id":"owner_02","text":"사람인 성인 파트너와의 펫 역할놀이에서 약속과 규칙을 함께 정해 이끄는 역할이 좋다."},{"id":"pet_02","text":"사람인 성인 파트너와의 펫 역할놀이에서 함께 정한 약속을 따르는 역할이 좋다."},{"id":"switch_02","text":"한 가지 역할을 고정하기보다 상황에 맞춰 역할을 바꾸는 편이 끌린다."},{"id":"vanilla_02","text":"주도와 따르기 같은 역할을 나누지 않고 친밀함을 나누는 쪽이 좋다."},{"id":"dominant_03","text":"파트너가 동의한 선택을 내가 맡아 결정하는 역할을 해보고 싶다."},{"id":"submissive_03","text":"내가 동의한 안내에 맞춰 움직이는 역할을 해보고 싶다."},{"id":"sadist_03","text":"강한 감각을 주고받는 역할놀이에서는 자극을 주는 쪽을 맡고 싶다."},{"id":"masochist_03","text":"강한 감각을 주고받는 역할놀이에서는 자극을 받는 쪽을 맡고 싶다."},{"id":"caregiver_03","text":"성인 파트너를 격려하고 필요한 것을 살피는 돌봄 역할에 끌린다."},{"id":"little_03","text":"성인 파트너의 격려와 보살핌을 받는 역할에 끌린다."},{"id":"brat_tamer_03","text":"서로 즐기기로 한 장난 속에서 다시 흐름을 이끄는 역할을 맡고 싶다."},{"id":"brat_03","text":"서로 즐기기로 한 장난을 통해 파트너의 재치 있는 반응을 이끌어내고 싶다."},{"id":"rigger_03","text":"구속을 주제로 한 역할놀이에서는 받는 쪽보다 연출하는 쪽을 맡고 싶다."},{"id":"rope_bunny_03","text":"구속을 주제로 한 역할놀이에서는 연출하는 쪽보다 받는 쪽을 맡고 싶다."},{"id":"owner_03","text":"합의한 펫 역할놀이에서 관심과 칭찬을 주며 상대를 챙기는 역할에 끌린다."},{"id":"pet_03","text":"합의한 펫 역할놀이에서 관심과 칭찬을 받는 역할에 끌린다."},{"id":"switch_03","text":"같은 성인 파트너와도 서로 합의해 다른 역할을 경험하는 것에 관심이 있다."},{"id":"vanilla_03","text":"구체적인 역할놀이 없이 성인 파트너와 관계를 즐기는 데 더 끌린다."}],"dimensions":[{"id":"dominant","label":"도미넌트 · 주도하기 (Dominant)","lowLabel":"이번 응답의 관심 적음","highLabel":"이번 응답의 관심 많음","lowDescription":"진행 방향을 정하고 파트너를 이끄는 세 문장에 동의한 정도가 낮아요. 따르는 역할을 원한다는 뜻은 아니에요.","highDescription":"서로 합의한 범위에서 방향을 정하고 이끄는 역할에 관심을 표현했어요. 일상생활의 지배성이나 관계의 권리를 판정한 결과는 아니에요.","method":"sum","items":[{"id":"dominant_01"},{"id":"dominant_02"},{"id":"dominant_03"}]},{"id":"submissive","label":"서브미시브 · 따르기 (Submissive)","lowLabel":"이번 응답의 관심 적음","highLabel":"이번 응답의 관심 많음","lowDescription":"합의한 안내를 따르고 선택을 맡기는 세 문장에 동의한 정도가 낮아요. 주도하는 역할을 원한다는 뜻은 아니에요.","highDescription":"서로 합의한 범위에서 안내를 따르고 일부 선택을 맡기는 역할에 관심을 표현했어요. 통증 취향이나 일상적인 의존성을 뜻하지 않아요.","method":"sum","items":[{"id":"submissive_01"},{"id":"submissive_02"},{"id":"submissive_03"}]},{"id":"sadist","label":"사디스트 · 자극 주기 (Sadist)","lowLabel":"이번 응답의 관심 적음","highLabel":"이번 응답의 관심 많음","lowDescription":"합의된 통증이나 강한 감각을 주는 세 문장에 동의한 정도가 낮아요. 다른 역할의 취향은 각 항목에서 따로 확인해요.","highDescription":"파트너가 원하는 범위의 통증이나 강한 감각을 주는 역할에 관심을 표현했어요. 타인에게 실제 피해를 주려는 성격이나 행동을 평가한 결과는 아니에요.","method":"sum","items":[{"id":"sadist_01"},{"id":"sadist_02"},{"id":"sadist_03"}]},{"id":"masochist","label":"마조히스트 · 자극 받기 (Masochist)","lowLabel":"이번 응답의 관심 적음","highLabel":"이번 응답의 관심 많음","lowDescription":"합의된 통증이나 강한 감각을 받는 세 문장에 동의한 정도가 낮아요. 주도권을 맡기고 싶은지는 별도의 취향이에요.","highDescription":"내가 동의한 범위의 통증이나 강한 감각을 받는 역할에 관심을 표현했어요. 통증을 견디는 능력, 실제 경험이나 위험한 활동에 대한 동의를 뜻하지 않아요.","method":"sum","items":[{"id":"masochist_01"},{"id":"masochist_02"},{"id":"masochist_03"}]},{"id":"caregiver","label":"대디·마미 · 돌봄 주기 (Caregiver)","lowLabel":"이번 응답의 관심 적음","highLabel":"이번 응답의 관심 많음","lowDescription":"돌봄을 주는 역할에 관한 세 문장에 동의한 정도가 낮아요. 평소 배려심이 적다는 뜻은 아니에요.","highDescription":"성인 파트너를 격려하고 안내하며 돌보는 역할에 관심을 표현했어요. 실제 나이·성별·가족 관계를 뜻하지 않으며 다른 역할과 함께 나타날 수 있어요.","method":"sum","items":[{"id":"caregiver_01"},{"id":"caregiver_02"},{"id":"caregiver_03"}]},{"id":"little","label":"리틀 · 돌봄 받기 (Little)","lowLabel":"이번 응답의 관심 적음","highLabel":"이번 응답의 관심 많음","lowDescription":"돌봄을 받는 역할에 관한 세 문장에 동의한 정도가 낮아요. 친밀감이나 도움을 원하지 않는다는 뜻은 아니에요.","highDescription":"성인 파트너에게 다정한 안내와 보살핌을 받는 역할에 관심을 표현했어요. 이 설문은 실제 나이나 나이를 달리하는 설정을 묻지 않아요.","method":"sum","items":[{"id":"little_01"},{"id":"little_02"},{"id":"little_03"}]},{"id":"brat_tamer","label":"브랫 테이머 · 장난 받아주기 (Brat tamer)","lowLabel":"이번 응답의 관심 적음","highLabel":"이번 응답의 관심 많음","lowDescription":"합의된 장난과 도전을 받아주는 세 문장에 동의한 정도가 낮아요. 주도 역할 전체에 대한 관심과는 별개예요.","highDescription":"서로 장난으로 합의한 도전에 대응하며 흐름을 이끄는 역할에 관심을 표현했어요. 실제 거절이나 중단 의사를 무시하는 역할을 뜻하지 않아요.","method":"sum","items":[{"id":"brat_tamer_01"},{"id":"brat_tamer_02"},{"id":"brat_tamer_03"}]},{"id":"brat","label":"브랫 · 장난스러운 도전 (Brat)","lowLabel":"이번 응답의 관심 적음","highLabel":"이번 응답의 관심 많음","lowDescription":"합의된 장난과 도전에 관한 세 문장에 동의한 정도가 낮아요. 따르는 역할이나 다른 장난 취향과는 별개예요.","highDescription":"서로 장난으로 합의한 도전과 반응을 즐기는 역할에 관심을 표현했어요. 실제 거절이나 중단 의사는 장난에 포함하지 않아요.","method":"sum","items":[{"id":"brat_01"},{"id":"brat_02"},{"id":"brat_03"}]},{"id":"rigger","label":"리거 · 구속 연출하기 (Rigger)","lowLabel":"이번 응답의 관심 적음","highLabel":"이번 응답의 관심 많음","lowDescription":"구속의 연출을 맡는 세 문장에 동의한 정도가 낮아요. 주도하는 역할이나 통증 취향을 함께 판단하지 않아요.","highDescription":"합의한 성인 역할놀이에서 구속의 연출을 맡는 역할에 관심을 표현했어요. 기술·숙련도·안전성을 평가한 결과나 활동 안내는 아니에요.","method":"sum","items":[{"id":"rigger_01"},{"id":"rigger_02"},{"id":"rigger_03"}]},{"id":"rope_bunny","label":"로프 버니 · 구속 받기 (Rope bunny)","lowLabel":"이번 응답의 관심 적음","highLabel":"이번 응답의 관심 많음","lowDescription":"구속의 연출을 받는 세 문장에 동의한 정도가 낮아요. 따르는 역할이나 통증 취향을 함께 판단하지 않아요.","highDescription":"합의한 성인 역할놀이에서 구속의 연출을 받는 역할에 관심을 표현했어요. 구체적인 활동에 동의했거나 그 활동이 안전하다는 뜻은 아니에요.","method":"sum","items":[{"id":"rope_bunny_01"},{"id":"rope_bunny_02"},{"id":"rope_bunny_03"}]},{"id":"owner","label":"오너 · 보살피는 역할 (Owner)","lowLabel":"이번 응답의 관심 적음","highLabel":"이번 응답의 관심 많음","lowDescription":"펫 역할놀이에서 상대를 이끌고 보살피는 세 문장에 동의한 정도가 낮아요. 일반적인 돌봄 역할에 대한 관심과는 별개예요.","highDescription":"사람인 성인 파트너와 합의한 펫 역할놀이에서 이끌고 챙기는 역할에 관심을 표현했어요. 실제 소유권이나 일상생활의 통제 권한을 뜻하지 않아요.","method":"sum","items":[{"id":"owner_01"},{"id":"owner_02"},{"id":"owner_03"}]},{"id":"pet","label":"펫 · 보살핌 받는 역할 (Pet)","lowLabel":"이번 응답의 관심 적음","highLabel":"이번 응답의 관심 많음","lowDescription":"펫 역할놀이에서 보살핌을 받는 세 문장에 동의한 정도가 낮아요. 일반적인 돌봄을 받는 역할에 대한 관심과는 별개예요.","highDescription":"사람인 성인 파트너와 합의한 펫 역할놀이에서 관심과 보살핌을 받는 역할에 관심을 표현했어요. 실제 소유 관계나 다른 활동에 대한 동의를 뜻하지 않아요.","method":"sum","items":[{"id":"pet_01"},{"id":"pet_02"},{"id":"pet_03"}]},{"id":"switch","label":"스위치 · 역할 바꾸기 (Switch)","lowLabel":"이번 응답의 관심 적음","highLabel":"이번 응답의 관심 많음","lowDescription":"역할을 바꾸는 세 문장에 동의한 정도가 낮아요. 어떤 역할을 고정해서 원하거나 아예 역할놀이에 관심이 없는지는 다른 항목에서 살펴봐요.","highDescription":"상황과 합의에 따라 역할을 바꾸는 데 관심을 표현했어요. 주도·따르기 점수의 평균으로 추정한 유형이 아니라 이 세 문장에 대한 직접 응답이에요.","method":"sum","items":[{"id":"switch_01"},{"id":"switch_02"},{"id":"switch_03"}]},{"id":"vanilla","label":"바닐라 · 역할 구분 없는 관계 (Vanilla)","lowLabel":"이번 응답의 관심 적음","highLabel":"이번 응답의 관심 많음","lowDescription":"역할 구분 없는 관계에 관한 세 문장에 동의한 정도가 낮아요. 특정한 SM 역할을 확정하거나 경험을 판단하는 결과는 아니에요.","highDescription":"특정한 SM 역할을 정하지 않고 친밀함을 나누는 쪽에 관심을 표현했어요. 다른 역할에 관심을 함께 보이는 것도 가능하며 취향의 좋고 나쁨을 뜻하지 않아요.","method":"sum","items":[{"id":"vanilla_01"},{"id":"vanilla_02"},{"id":"vanilla_03"}]}],"interpretation":{"note":"각 역할의 3문항을 합산한 0–12점이며, 이번에 그 문장에 동의한 정도를 나타냅니다. 여러 역할 점수가 같거나 모두 낮아도 그대로 보여줘요. 하나의 유형을 확정하지 않으며 인구 백분위, 진단 기준, 관계 성공 확률을 계산하지 않습니다. 결과는 회원 추천이나 궁합에 사용하지 않아요. 실제 역할과 활동은 성인 파트너 사이에 따로 합의해야 하며 언제든 바꾸거나 중단할 수 있어요.","sourceUrl":"https://github.com/ojjuda-note/ojjuda-note.github.io/blob/main/features/pajang/assessments/SM_ROLE_EXPLORATION.md","bands":[]}}]$new_assessments$::jsonb)
  loop
    ordinal:=ordinal+1;
    select definition into existing from pajang_private.assessment_catalog
      where test_id=item->>'id' and version=(item->>'version')::integer;
    if found and existing is distinct from item then
      raise exception 'A different definition already exists for %@%.',item->>'id',item->>'version';
    end if;
    insert into pajang_private.assessment_catalog(test_id,version,enabled,sort_order,definition)
      values(item->>'id',(item->>'version')::integer,true,ordinal,item)
      on conflict(test_id,version) do nothing;
  end loop;
end;
$catalog$;
notify pgrst,'reload schema';
commit;
