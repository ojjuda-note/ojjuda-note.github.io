-- Source totals remain unchanged. Reciprocal role comparison is a separate,
-- descriptive Pajang rule; it is not a validated relationship prediction.
set local lock_timeout = '5s';

create function pajang_assessment_internal.comparison_pairs(p_definition jsonb)
returns jsonb language plpgsql immutable security invoker set search_path='' as $$
declare
  axes jsonb:=p_definition->'dimensions'; config jsonb:=p_definition->'matching';
  axis_ids text[]; amount integer; pairs jsonb;
begin
  if jsonb_typeof(axes) is distinct from 'array' or jsonb_array_length(axes) not between 1 and 40 then
    raise exception '비교할 검사 항목을 확인해 주세요.' using errcode='22023';
  end if;
  select array_agg(a->>'id'),count(*)::integer into axis_ids,amount from jsonb_array_elements(axes) a;
  if exists(select from jsonb_array_elements(axes) a
      where jsonb_typeof(a->'id') is distinct from 'string' or coalesce(a->>'id','')='')
    or (select count(distinct a->>'id') from jsonb_array_elements(axes) a)<>amount then
    raise exception '검사 항목의 식별자를 확인해 주세요.' using errcode='22023';
  end if;
  if not(p_definition ? 'matching') then
    return (select jsonb_agg(jsonb_build_object('mine',a->>'id','peer',a->>'id') order by ordinal)
      from jsonb_array_elements(axes) with ordinality entry(a,ordinal));
  end if;
  if jsonb_typeof(config) is distinct from 'object' or config->>'mode' is distinct from 'reciprocal'
    or config-array['mode','pairs']::text[]<>'{}'::jsonb
    or jsonb_typeof(config->'pairs') is distinct from 'array' then
    raise exception '역할 비교 설정을 확인해 주세요.' using errcode='22023';
  end if;
  pairs:=config->'pairs';
  if jsonb_array_length(pairs)<>amount or exists(select from jsonb_array_elements(pairs) p
    where jsonb_typeof(p) is distinct from 'object'
      or p-array['mine','peer']::text[]<>'{}'::jsonb
      or jsonb_typeof(p->'mine') is distinct from 'string'
      or jsonb_typeof(p->'peer') is distinct from 'string'
      or not(p->>'mine'=any(axis_ids)) or not(p->>'peer'=any(axis_ids))
      or p->>'mine'=p->>'peer')
    or (select count(distinct p->>'mine') from jsonb_array_elements(pairs) p)<>amount
    or (select count(distinct p->>'peer') from jsonb_array_elements(pairs) p)<>amount
    or exists(select from jsonb_array_elements(pairs) p where not exists(
      select from jsonb_array_elements(pairs) reverse_pair
      where reverse_pair->>'mine'=p->>'peer' and reverse_pair->>'peer'=p->>'mine')) then
    raise exception '모든 검사 항목을 서로 대응하는 역할로 연결해 주세요.' using errcode='22023';
  end if;
  return pairs;
end; $$;

-- The two historical answer stores remain distinct, including days that hold
-- both kinds in one slot. Free text is compared literally after whitespace
-- cleanup only; hidden, private, expired and unidentifiable responses do not
-- enter either the numerator or denominator. Masked text cannot prove equality.
create function pajang_assessment_internal.answer_comparisons(p_actor uuid,p_balance_only boolean default false)
returns table(member uuid,common integer,agree integer,percent numeric,at timestamptz)
language sql stable security invoker set search_path='' as $$
  with active as materialized (
    select w.day,w.slot from pajang_private.answer_window(now()) w
  ), balance_pairs as (
    select peer.member,peer.choice=mine.choice as same,peer.at
    from pajang_private.visible_balance_votes mine
    join pajang_private.visible_balance_votes peer
      on (peer.day,peer.slot,peer.question_index)=(mine.day,mine.slot,mine.question_index)
      and peer.member<>p_actor
    cross join active
    where mine.member=p_actor and not mine.skipped and not peer.skipped
      and mine.choice is not null and peer.choice is not null
      and mine.day between active.day-364 and active.day
      and (mine.day,mine.slot)<=(active.day,active.slot)
  ), open_mine as materialized (
    select a.day,a.slot,a.question_prompt,
      btrim(regexp_replace(a.body,'[[:space:]]+',' ','g')) as body
    from pajang_private.visible_answers a cross join active
    where not p_balance_only and a.person=p_actor
      and nullif(btrim(a.question_prompt),'') is not null
      and nullif(btrim(regexp_replace(a.body,'[[:space:]]+',' ','g')),'') is not null and strpos(a.body,'❤️❤️')=0
      and pajang_private.answer_is_visible(a.day,a.slot,a.archived,active.day,active.slot,
        a.publication_window_days,a.at)
      and (a.day,a.slot)<=(active.day,active.slot)
  ), open_pairs as (
    select peer.person as member,
      mine.body=btrim(regexp_replace(peer.body,'[[:space:]]+',' ','g')) as same,
      to_timestamp(peer.at/1000.0) as at
    from open_mine mine
    join pajang_private.visible_answers peer
      on (peer.day,peer.slot,peer.question_prompt)=(mine.day,mine.slot,mine.question_prompt)
      and peer.person<>p_actor
    cross join active
    where nullif(btrim(regexp_replace(peer.body,'[[:space:]]+',' ','g')),'') is not null and strpos(peer.body,'❤️❤️')=0
      and pajang_private.answer_is_visible(peer.day,peer.slot,peer.archived,active.day,active.slot,
        peer.publication_window_days,peer.at)
      and (peer.day,peer.slot)<=(active.day,active.slot)
  ), shared as (
    select * from balance_pairs union all select * from open_pairs
  )
  select s.member,count(*)::integer,count(*) filter(where s.same)::integer,
    round(100.0*(count(*) filter(where s.same))/count(*),4),max(s.at)
  from shared s group by s.member;
$$;
revoke all on function pajang_assessment_internal.answer_comparisons(uuid,boolean)
  from public,anon,authenticated,service_role;

create or replace function pajang_assessment_internal.matches(p_gender text,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=pajang_assessment_internal.actor(); output jsonb;
begin
  if p_gender is null or p_gender not in ('all','male','female')
    or p_offset is null or p_offset not between 0 and 10000 then raise invalid_parameter_value; end if;
  with answer_rows as materialized (
    select a.* from pajang_assessment_internal.answer_comparisons(actor,false) a
    where pajang_assessment_internal.peer_allowed(actor,a.member)
      and (p_gender='all' or pajang_private.visible_member_gender(a.member)=p_gender)
  ), assessment_candidates as materialized (
    select distinct other.member from pajang_private.assessment_results mine
    join pajang_private.assessment_results other on (other.test_id,other.version)=(mine.test_id,mine.version)
    join pajang_private.assessment_catalog c on (c.test_id,c.version)=(mine.test_id,mine.version)
    where mine.member=actor and mine.shared_until>now() and other.shared_until>now()
      and c.enabled and not coalesce((c.definition->>'clinical')::boolean,false)
      and pajang_assessment_internal.peer_allowed(actor,other.member)
      and (p_gender='all' or pajang_private.visible_member_gender(other.member)=p_gender)
  ), comparisons as materialized (
    select p.member,s.* from assessment_candidates p
    cross join lateral pajang_assessment_internal.shared_comparisons(actor,p.member) s
  ), assessment_rows as (
    select member,count(*)::integer as common_tests,round(100-avg(difference),4) as similarity,
      jsonb_agg(test_id order by test_id) as shared_tests
    from comparisons group by member
  ), ranked as materialized (
    select coalesce(a.member,s.member) as member,
      a.percent as answer_percent,coalesce(a.common,0) as answer_common,coalesce(a.agree,0) as answer_same,
      s.similarity,coalesce(s.common_tests,0) as common_tests,coalesce(s.shared_tests,'[]'::jsonb) as shared_tests,
      round(0.6*coalesce(a.percent,0)+0.4*coalesce(s.similarity,0),4) as combined_score,
      greatest(a.at,(select max(r.updated_at) from pajang_private.assessment_results r
        where r.member=s.member and s.shared_tests ? r.test_id)) as at
    from answer_rows a full join assessment_rows s on s.member=a.member
  ), page as (
    select * from ranked order by combined_score desc,answer_same desc,answer_common desc,common_tests desc,member
    limit 24 offset p_offset
  )
  select jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object(
      'id',p.id,'name',p.name,'region',p.region,'interest',p.interest,
      'gender',pajang_private.visible_member_gender(p.id),
      'avatarId',pajang_private.public_portrait_id(p.avatar,p.gender_visibility_choice),
      'combinedScore',rank.combined_score,'answerPercent',rank.answer_percent,
      'answerCommon',rank.answer_common,'answerSame',rank.answer_same,
      'assessmentSimilarity',rank.similarity,'commonTests',rank.common_tests,
      'similarity',rank.similarity,'sharedTests',rank.shared_tests,
      'match',rank.answer_percent,'matchCommon',rank.answer_common,
      'activity',jsonb_build_object('kind','assessment','text',
        case when rank.answer_common>0 then '공통 답변 '||rank.answer_common||'개'
          else '공개 성향검사 '||rank.common_tests||'개' end,'at',rank.at),
      'sent',exists(select from pajang_private.signals s where s.src=actor and s.dst=p.id),
      'received',exists(select from pajang_private.signals s where s.src=p.id and s.dst=actor),
      'reasons',coalesce((select jsonb_agg(reason order by gap,test_id,dimension_id) from (
        select cmp.test_id,d->>'id' as dimension_id,
          abs((d->>'minePosition')::numeric-(d->>'peerPosition')::numeric) as gap,
          d||jsonb_build_object('testId',cmp.test_id,'testTitle',cmp.title,'title',cmp.title,'dimension',d->>'id',
            'difference',abs((d->>'minePosition')::numeric-(d->>'peerPosition')::numeric)) as reason
        from comparisons cmp cross join lateral jsonb_array_elements(cmp.dimensions) d
        where cmp.member=p.id order by gap,cmp.test_id,dimension_id limit 3) evidence),'[]'::jsonb))
      order by rank.combined_score desc,rank.answer_same desc,rank.answer_common desc,rank.common_tests desc,p.id)
      from page rank join pajang_private.people p on p.id=rank.member),'[]'::jsonb),
    'total',(select count(*)::integer from ranked),
    'next',case when (select count(*) from ranked)>p_offset+24 then p_offset+24 else null end) into output;
  return output;
end; $$;

create or replace function pajang_assessment_internal.send_signal(p_person uuid,p_peer uuid,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=pajang_assessment_internal.write_actor(p_person); account uuid:=auth.uid();
  today date:=(clock_timestamp() at time zone 'Asia/Seoul')::date;
  note text:=public.mask_banned(btrim(coalesce(p_note,'')));
begin
  if not pajang_assessment_internal.peer_allowed(actor,p_peer)
    or not(exists(select from pajang_assessment_internal.shared_comparisons(actor,p_peer))
      or exists(select from pajang_assessment_internal.answer_comparisons(actor,false) a where a.member=p_peer)) then
    raise exception '함께 비교할 공개 답변이나 성향검사 결과가 필요해요.' using errcode='42501';
  end if;
  if char_length(replace(note,'❤️❤️','♥'))>120 then raise exception '한마디는 120자까지 보낼 수 있어요.' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(least(actor,p_peer)::text||greatest(actor,p_peer)::text,126));
  if not exists(select from pajang_private.signals where src=actor and dst=p_peer) then
    if (select count(*) from pajang_private.signals where src=actor and day=today)>=3 then
      update pajang_private.signal_balances set paid_remaining=paid_remaining-1 where user_id=account and paid_remaining>0;
      if not found then raise exception '오늘 보낼 신호를 모두 사용했어요.' using errcode='42501'; end if;
    end if;
    insert into pajang_private.signals(src,dst,day,note,at)
      values(actor,p_peer,today,note,floor(extract(epoch from clock_timestamp())*1000));
  end if;
  return pajang_private.signal_quota(account,today)||jsonb_build_object('sent',true,
    'match',exists(select from pajang_private.signals where src=p_peer and dst=actor));
end; $$;
revoke all on function pajang_assessment_internal.comparison_pairs(jsonb)
  from public,anon,authenticated,service_role;

-- This guard applies only to the new optional metadata. Existing immutable
-- catalogue versions and their scoring definitions are left in place.
alter table pajang_private.assessment_catalog add constraint assessment_catalog_matching_check
  check(not(definition ? 'matching') or
    jsonb_array_length(pajang_assessment_internal.comparison_pairs(definition))=
      jsonb_array_length(definition->'dimensions'));

create or replace function pajang_assessment_internal.shared_comparisons(p_actor uuid,p_peer uuid)
returns table(test_id text,version integer,title text,difference numeric,dimensions jsonb)
language sql stable security invoker set search_path='' as $$
  with eligible as (
    select mine.test_id,mine.version,c.definition->>'title' as title,
      coalesce(c.definition#>>'{matching,mode}','same') as mode,
      pajang_assessment_internal.comparison_pairs(c.definition) as pairs,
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
    select e.test_id,e.version,e.title,e.mode,jsonb_array_length(e.pairs) as amount,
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
  select p.test_id,p.version,p.title,avg(abs(p.mine_position-p.peer_position)),
    jsonb_agg(jsonb_build_object('id',p.mine->>'id','label',p.mine->>'label',
      'peerId',p.peer->>'id','peerLabel',p.peer->>'label','mode',p.mode,
      'mine',p.mine_raw,'peer',p.peer_raw,'min',p.mine_min,'max',p.mine_max,
      'peerMin',p.peer_min,'peerMax',p.peer_max,
      'minePosition',p.mine_position,'peerPosition',p.peer_position) order by p.ordinal)
  from paired p
  where p.mine_position between 0 and 100 and p.peer_position between 0 and 100
    and p.mine_min<p.mine_max and p.peer_min<p.peer_max
    and p.mine_raw between p.mine_min and p.mine_max and p.peer_raw between p.peer_min and p.peer_max
  group by p.test_id,p.version,p.title,p.amount
  having count(*)=p.amount and count(distinct p.mine->>'id')=p.amount
    and count(distinct p.peer->>'id')=p.amount;
$$;

create or replace function pajang_assessment_internal.peer_results(p_peer uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=pajang_assessment_internal.actor(); output jsonb;
begin
  if not pajang_assessment_internal.peer_allowed(actor,p_peer) then
    raise exception '이 프로필을 이용할 수 없어요.' using errcode='42501';
  end if;
  with comparisons as materialized (
    select * from pajang_assessment_internal.shared_comparisons(actor,p_peer)
  ), answer_row as (
    select a.* from pajang_assessment_internal.answer_comparisons(actor,false) a where a.member=p_peer
  ), assessment_row as (
    select count(*)::integer as common_tests,round(100-avg(difference),4) as similarity
    from comparisons having count(*)>0
  ), matched as (
    select jsonb_build_object(
      'combinedScore',round(0.6*coalesce(a.percent,0)+0.4*coalesce(s.similarity,0),4),
      'answerPercent',a.percent,'answerCommon',coalesce(a.common,0),'answerSame',coalesce(a.agree,0),
      'assessmentSimilarity',s.similarity,'commonTests',coalesce(s.common_tests,0)) as summary
    from answer_row a full join assessment_row s on true
  )
  select jsonb_build_object('person',p_peer,'match',(select summary from matched),
    'intro',(select jsonb_build_object('body',i.body) from pajang_private.intros i where i.member=p_peer),
    'results',coalesce((select jsonb_agg(pajang_assessment_internal.result_json(r,false)
      ||jsonb_build_object('title',c.definition->>'title','dimensions',c.definition->'dimensions',
        'source',c.definition->'source','typeProfile',c.definition->'typeProfile',
        'adult',coalesce((c.definition->>'adult')::boolean,false))
      order by c.sort_order,c.test_id)
      from pajang_private.assessment_results r join pajang_private.assessment_catalog c
        on (c.test_id,c.version)=(r.test_id,r.version)
      where r.member=p_peer and c.enabled and r.shared_until>now() and r.sharing_consent_at is not null
        and not coalesce((c.definition->>'clinical')::boolean,false)
        and (not coalesce((c.definition->>'sensitive')::boolean,false) or r.sensitive_consent_at is not null)),'[]'::jsonb),
    'comparison',coalesce((select jsonb_agg(jsonb_build_object('testId',s.test_id,'version',s.version,
      'title',s.title,'scores',s.dimensions) order by s.test_id)
      from comparisons s),'[]'::jsonb)) into output;
  return output;
end; $$;

revoke all on function pajang_assessment_internal.shared_comparisons(uuid,uuid)
  from public,anon,authenticated,service_role;
comment on function public.pajang_assessment_matches(text,integer) is
  'Ranks adult peers by 60% literal agreement on mutually visible historical answers plus 40% descriptive similarity of mutually published nonclinical same-version tests. Missing components contribute zero and are returned as null; no relationship prediction. Exact question/slot identities, publication expiry, consent, moderation and blocks apply.';
notify pgrst,'reload schema';
