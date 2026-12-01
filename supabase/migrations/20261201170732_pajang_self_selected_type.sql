-- Explicit self-selected types are separate from questionnaire responses.
-- Existing records, catalog definitions and saved questionnaire scores stay intact.
set local lock_timeout = '5s';

alter table pajang_private.assessment_results add column self_reported_type text;
alter table pajang_private.assessment_results add constraint assessment_results_self_reported_type_check
  check(self_reported_type is null or (
    test_id='ipip_type_40' and version=1
    and self_reported_type=any(array['INFP','ENFP','INFJ','ENFJ','INTJ','ENTJ','INTP','ENTP','ISFP','ESFP','ISTP','ESTP','ISFJ','ESFJ','ISTJ','ESTJ']::text[])
    and answers='{}'::jsonb and scores='[]'::jsonb
  ));
comment on column pajang_private.assessment_results.self_reported_type is
  'An explicitly self-selected 16-type label. Only ipip_type_40 v1; no fabricated answers or dimension scores. Null preserves the original questionnaire result.';

create or replace function pajang_assessment_internal.result_json(p_result pajang_private.assessment_results,p_owner boolean)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('testId',p_result.test_id,'version',p_result.version,'revision',p_result.revision,
    'scores',p_result.scores,'shared',coalesce(p_result.shared_until>now()
      and not coalesce((c.definition->>'clinical')::boolean,false),false),
    'visible',coalesce(p_result.shared_until>now() and c.enabled
      and not coalesce((c.definition->>'clinical')::boolean,false),false),
    'sharedUntil',p_result.shared_until,'createdAt',p_result.created_at,'updatedAt',p_result.updated_at,
    'clinical',coalesce((c.definition->>'clinical')::boolean,false),
    'sensitive',coalesce((c.definition->>'sensitive')::boolean,false))
    ||case when p_owner then jsonb_build_object('answers',p_result.answers) else '{}'::jsonb end
    ||case when p_result.self_reported_type is not null then
      jsonb_build_object('inputMethod','self_selected','typeCode',p_result.self_reported_type)
      else '{}'::jsonb end
  from pajang_private.assessment_catalog c where (c.test_id,c.version)=(p_result.test_id,p_result.version);
$$;

-- A later questionnaire submission replaces the explicit label and revokes sharing.
create or replace function pajang_assessment_internal.save_result(p_person uuid,p_test text,p_version integer,p_answers jsonb,p_sensitive_consent boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=pajang_assessment_internal.write_actor(p_person); catalog pajang_private.assessment_catalog;
  saved pajang_private.assessment_results; computed jsonb; stamp timestamptz:=clock_timestamp(); needs_consent boolean;
begin
  select * into catalog from pajang_private.assessment_catalog c where (c.test_id,c.version)=(p_test,p_version) for share;
  if not found or not catalog.enabled then
    raise exception '검사가 변경되었거나 잠시 중단되었어요. 목록을 다시 열어 주세요.' using errcode='22023';
  end if;
  needs_consent:=coalesce((catalog.definition->>'clinical')::boolean,false) or coalesce((catalog.definition->>'sensitive')::boolean,false);
  if needs_consent and p_sensitive_consent is distinct from true then
    raise exception '민감한 검사 정보의 저장 동의가 필요해요.' using errcode='42501';
  end if;
  computed:=pajang_assessment_internal.score(catalog.definition,p_answers);
  insert into pajang_private.assessment_results as previous(member,test_id,version,answers,scores,
    sensitive_consent_at,sharing_consent_at,shared_until,created_at,updated_at)
  values(actor,p_test,p_version,p_answers,computed,case when needs_consent then stamp end,null,null,stamp,stamp)
  on conflict(member,test_id) do update set version=excluded.version,answers=excluded.answers,scores=excluded.scores,
    self_reported_type=null,sensitive_consent_at=excluded.sensitive_consent_at,sharing_consent_at=null,shared_until=null,
    revision=previous.revision+1,updated_at=excluded.updated_at returning * into saved;
  return pajang_assessment_internal.result_json(saved,true);
end; $$;

-- Positive revisions update only an existing row with that current revision.
-- Revision zero is create-only; positive revisions never insert a deleted result.
create function pajang_assessment_internal.select_type(p_person uuid,p_type text,p_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=pajang_assessment_internal.write_actor(p_person);
  catalog pajang_private.assessment_catalog;saved pajang_private.assessment_results;
  stamp timestamptz:=clock_timestamp();
begin
  if p_type is null or not(p_type=any(array['INFP','ENFP','INFJ','ENFJ','INTJ','ENTJ','INTP','ENTP','ISFP','ESFP','ISTP','ESTP','ISFJ','ESFJ','ISTJ','ESTJ']::text[]))
    or p_revision is null or p_revision<0 then
    raise exception 'MBTI 유형과 현재 결과를 확인해 주세요.' using errcode='22023';
  end if;
  select * into catalog from pajang_private.assessment_catalog c
    where c.test_id='ipip_type_40' and c.version=1 for share;
  if not found or not catalog.enabled then
    raise exception '검사가 변경되었거나 잠시 중단되었어요. 목록을 다시 열어 주세요.' using errcode='22023';
  end if;
  if p_revision=0 then
    insert into pajang_private.assessment_results(member,test_id,version,answers,scores,self_reported_type,
      sensitive_consent_at,sharing_consent_at,shared_until,created_at,updated_at)
    values(actor,'ipip_type_40',1,'{}'::jsonb,'[]'::jsonb,p_type,null,null,null,stamp,stamp)
    on conflict(member,test_id) do nothing returning * into saved;
  else
    update pajang_private.assessment_results r set version=1,answers='{}'::jsonb,scores='[]'::jsonb,
      self_reported_type=p_type,sensitive_consent_at=null,sharing_consent_at=null,shared_until=null,
      revision=r.revision+1,updated_at=stamp
    where r.member=actor and r.test_id='ipip_type_40' and r.revision=p_revision
    returning * into saved;
  end if;
  if not found then
    raise exception '결과가 변경되었어요. 내 결과를 다시 열어 주세요.' using errcode='40001';
  end if;
  return pajang_assessment_internal.result_json(saved,true);
end; $$;

-- Compare explicit labels or genuine questionnaire axes without constructing
-- pretend answers/scores. Existing exact-midpoint X expansion is reused.
create function pajang_assessment_internal.type_chart_result_similarity(
  p_definition jsonb,p_mine_scores jsonb,p_peer_scores jsonb,p_mine_type text,p_peer_type text
)
returns numeric language plpgsql immutable security invoker set search_path='' as $$
declare mine_types text[];peer_types text[];
begin
  if jsonb_typeof(p_definition) is distinct from 'object'
    or p_definition->>'id' is distinct from 'ipip_type_40'
    or p_definition->'version' is distinct from '1'::jsonb then
    return null;
  end if;
  if p_mine_type is null then
    mine_types:=pajang_assessment_internal.type_chart_types(p_definition,p_mine_scores);
  else
    if p_mine_scores is distinct from '[]'::jsonb
      or pajang_assessment_internal.type_chart_cell(p_mine_type,p_mine_type) is null then
      return null;
    end if;
    mine_types:=array[p_mine_type];
  end if;
  if p_peer_type is null then
    peer_types:=pajang_assessment_internal.type_chart_types(p_definition,p_peer_scores);
  else
    if p_peer_scores is distinct from '[]'::jsonb
      or pajang_assessment_internal.type_chart_cell(p_peer_type,p_peer_type) is null then
      return null;
    end if;
    peer_types:=array[p_peer_type];
  end if;
  return (select avg((pajang_assessment_internal.type_chart_cell(mine.code,peer.code)
    +pajang_assessment_internal.type_chart_cell(peer.code,mine.code))/2)
    from unnest(mine_types) mine(code) cross join unnest(peer_types) peer(code));
end; $$;

-- One comparison per common test. If either side is an explicit type, return
-- no dimension comparisons; unchanged full-score validation applies otherwise.
create or replace function pajang_assessment_internal.shared_comparisons(p_actor uuid,p_peer uuid)
returns table(test_id text,version integer,title text,difference numeric,dimensions jsonb)
language sql stable security invoker set search_path='' as $$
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
$$;

create function public.pajang_assessment_type_select(p_person uuid,p_type text,p_revision integer default 0)
returns jsonb language sql security invoker set search_path=''
as $$ select pajang_assessment_internal.select_type(p_person,p_type,p_revision); $$;

revoke all on function pajang_assessment_internal.select_type(uuid,text,integer),
  pajang_assessment_internal.type_chart_result_similarity(jsonb,jsonb,jsonb,text,text),
  public.pajang_assessment_type_select(uuid,text,integer)
  from public,anon,authenticated,service_role;
grant execute on function pajang_assessment_internal.select_type(uuid,text,integer),
  public.pajang_assessment_type_select(uuid,text,integer) to authenticated;
revoke all on function pajang_assessment_internal.result_json(pajang_private.assessment_results,boolean),
  pajang_assessment_internal.shared_comparisons(uuid,uuid) from public,anon,authenticated,service_role;

comment on function public.pajang_assessment_type_select(uuid,text,integer) is
  'Self-select one known type for the current adult member. Revision 0 creates; positive revisions replace only an unchanged existing result. Private until an explicit share. Questionnaire answers/scores are empty, never fabricated.';
comment on function pajang_assessment_internal.type_chart_result_similarity(jsonb,jsonb,jsonb,text,text) is
  'Private reference-chart comparison for explicit labels and/or valid source-scored ipip_type_40 v1 responses, including exact-midpoint possible types. No generated questionnaire scores or relationship prediction.';
notify pgrst,'reload schema';
