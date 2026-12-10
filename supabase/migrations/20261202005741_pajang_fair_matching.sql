-- Evidence-aware recommendations. This is a fixed product rule, not a forecast
-- of relationship success. Existing answers and assessment source scores stay intact.
set local lock_timeout = '5s';

create function pajang_assessment_internal.starter_definition()
returns jsonb language sql immutable security invoker set search_path='' as $$
  select '{"version":1,"questions":[{"id":"relationship_goal","text":"어떤 만남을 바라나요?","options":[{"id":"friendship","text":"친구로 편하게 지내고 싶어요."},{"id":"dating","text":"연애를 시작하고 싶어요."},{"id":"marriage","text":"결혼까지 생각할 사람을 만나고 싶어요."}]},{"id":"contact_frequency","text":"연락은 어느 정도가 편한가요?","options":[{"id":"often","text":"자주 안부를 나누는 게 좋아요."},{"id":"daily","text":"하루에 한 번은 이야기하고 싶어요."},{"id":"relaxed","text":"각자 여유가 있을 때 연락하고 싶어요."}]},{"id":"reply_pace","text":"답장은 언제 하는 게 편한가요?","options":[{"id":"soon","text":"가능하면 바로 답하고 싶어요."},{"id":"after_work","text":"하던 일을 마친 뒤 답하고 싶어요."},{"id":"when_free","text":"충분히 여유가 생겼을 때 답하고 싶어요."}]},{"id":"planning","text":"함께 만날 약속은 어떻게 정하고 싶나요?","options":[{"id":"planned","text":"시간과 장소를 미리 정하고 싶어요."},{"id":"outline","text":"큰 일정만 정하고 나머지는 편하게 정해요."},{"id":"spontaneous","text":"그때그때 마음이 가는 대로 정하고 싶어요."}]},{"id":"conflict_talk","text":"서로 서운한 일이 생기면 어떻게 풀고 싶나요?","options":[{"id":"now","text":"바로 이야기하며 풀고 싶어요."},{"id":"after_pause","text":"잠깐 진정한 뒤 이야기하고 싶어요."},{"id":"after_thought","text":"충분히 생각을 정리한 뒤 이야기하고 싶어요."}]},{"id":"alone_time","text":"함께 있는 시간과 혼자 있는 시간, 어느 쪽이 편한가요?","options":[{"id":"together","text":"함께 보내는 시간이 많은 게 좋아요."},{"id":"balanced","text":"함께 있는 시간과 혼자 있는 시간이 비슷하면 좋아요."},{"id":"independent","text":"혼자 쉬는 시간이 충분히 필요해요."}]},{"id":"daily_rhythm","text":"주로 언제 활동하는 편인가요?","options":[{"id":"early","text":"일찍 일어나고 일찍 쉬는 편이에요."},{"id":"regular","text":"아침에 일어나 낮과 저녁에 활동해요."},{"id":"late","text":"늦게 일어나 밤에 활동하는 편이에요."}]},{"id":"weekend_style","text":"쉬는 날에는 어떻게 보내고 싶나요?","options":[{"id":"home","text":"집에서 편하게 쉬고 싶어요."},{"id":"outside","text":"밖에 나가 새로운 일을 하고 싶어요."},{"id":"mixed","text":"집에서 쉬는 날과 나가는 날을 고르게 보내고 싶어요."}]}]}'::jsonb;
$$;

create table pajang_private.match_starter_responses(
  member uuid primary key references pajang_private.people(id) on delete cascade,
  version integer not null default 1 check(version=1),
  answers jsonb not null check(jsonb_typeof(answers)='object'),
  revision integer not null default 1 check(revision>0),
  sharing_consent_at timestamptz,
  shared_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(shared_until is null or (sharing_consent_at is not null
    and shared_until>sharing_consent_at and shared_until<=sharing_consent_at+interval '365 days'))
);
create index match_starter_shared on pajang_private.match_starter_responses(shared_until,member)
  where shared_until is not null;
alter table pajang_private.match_starter_responses enable row level security;
revoke all on pajang_private.match_starter_responses from public,anon,authenticated,service_role;

create function pajang_assessment_internal.starter_json(p_actor uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select pajang_assessment_internal.starter_definition()||jsonb_build_object(
    'person',p_actor,'answers',coalesce(r.answers,'{}'::jsonb),'revision',coalesce(r.revision,0),
    'shared',coalesce(r.shared_until>now(),false),'sharedUntil',r.shared_until)
  from (values(1)) seed(n) left join pajang_private.match_starter_responses r on r.member=p_actor;
$$;

create function pajang_assessment_internal.read_starter()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=pajang_assessment_internal.actor();
begin return pajang_assessment_internal.starter_json(actor); end; $$;

create function pajang_assessment_internal.save_starter(p_person uuid,p_answers jsonb,p_revision integer,p_share boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=pajang_assessment_internal.write_actor(p_person);
  definition jsonb:=pajang_assessment_internal.starter_definition(); stamp timestamptz:=clock_timestamp(); saved uuid;
begin
  if p_revision is null or p_revision<0 or p_share is null
    or jsonb_typeof(p_answers) is distinct from 'object' or octet_length(p_answers::text)>4000 then
    raise exception '답변과 공개 설정을 확인해 주세요.' using errcode='22023';
  end if;
  if (select count(*) from jsonb_object_keys(p_answers)) not between 1 and 8
    or exists(select from jsonb_each(p_answers) a where jsonb_typeof(a.value) is distinct from 'string'
      or not exists(select from jsonb_array_elements(definition->'questions') q
        cross join lateral jsonb_array_elements(q->'options') o
        where q->>'id'=a.key and o->>'id'=a.value#>>'{}')) then
    raise exception '고른 답변을 다시 확인해 주세요.' using errcode='22023';
  end if;
  if p_revision=0 then
    insert into pajang_private.match_starter_responses(member,answers,sharing_consent_at,shared_until,created_at,updated_at)
    values(actor,p_answers,case when p_share then stamp end,
      case when p_share then stamp+interval '365 days' end,stamp,stamp)
    on conflict(member) do nothing returning member into saved;
  else
    update pajang_private.match_starter_responses set answers=p_answers,revision=revision+1,
      sharing_consent_at=case when p_share then stamp end,
      shared_until=case when p_share then stamp+interval '365 days' end,updated_at=stamp
    where member=actor and revision=p_revision returning member into saved;
  end if;
  if saved is null then
    raise exception '답변이 변경됐어요. 다시 열어 주세요.' using errcode='40001';
  end if;
  return pajang_assessment_internal.starter_json(actor);
end; $$;

create function pajang_assessment_internal.delete_starter(p_person uuid,p_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=pajang_assessment_internal.write_actor(p_person); existing pajang_private.match_starter_responses;
begin
  if p_revision is null or p_revision<1 then raise invalid_parameter_value; end if;
  select * into existing from pajang_private.match_starter_responses where member=actor for update;
  if existing.member is null or existing.revision is distinct from p_revision then
    raise exception '답변이 변경됐어요. 다시 열어 주세요.' using errcode='40001'; end if;
  -- Keep only the empty revision tombstone. Old revision-0 tabs and stale
  -- positive revisions must not resurrect answers after the user deletes them.
  if existing.answers<>'{}'::jsonb or existing.shared_until is not null then
    update pajang_private.match_starter_responses set answers='{}'::jsonb,revision=revision+1,
      sharing_consent_at=null,shared_until=null,updated_at=clock_timestamp() where member=actor;
  end if;
  return pajang_assessment_internal.starter_json(actor);
end; $$;

create function public.pajang_match_starter()
returns jsonb language sql stable security invoker set search_path='' as $$
  select pajang_assessment_internal.read_starter(); $$;
create function public.pajang_match_starter_save(p_person uuid,p_answers jsonb,p_revision integer,p_share boolean)
returns jsonb language sql security invoker set search_path='' as $$
  select pajang_assessment_internal.save_starter(p_person,p_answers,p_revision,p_share); $$;
create function public.pajang_match_starter_delete(p_person uuid,p_revision integer)
returns jsonb language sql security invoker set search_path='' as $$
  select pajang_assessment_internal.delete_starter(p_person,p_revision); $$;

-- Do not remove spaces or negation, stem words, infer paraphrases, or count
-- matching tokens. Unresolved text is missing evidence, never disagreement.
create function pajang_assessment_internal.match_text(p_text text)
returns text language sql immutable security invoker set search_path='' as $$
  select btrim(regexp_replace(btrim(regexp_replace(coalesce(p_text,''),'[[:space:]]+',' ','g')),'[.]+$',''));
$$;

create function pajang_assessment_internal.text_agreement(p_question text,p_mine text,p_peer text,p_choices jsonb default null)
returns numeric language plpgsql immutable security invoker set search_path='' as $$
declare mine text:=pajang_assessment_internal.match_text(p_mine); peer text:=pajang_assessment_internal.match_text(p_peer);
  mine_index integer;peer_index integer;mine_matches integer;peer_matches integer;
begin
  if nullif(btrim(p_question),'') is null or mine='' or peer=''
    or strpos(mine,'❤️❤️')>0 or strpos(peer,'❤️❤️')>0 then return null; end if;
  if p_choices is not null and jsonb_typeof(p_choices)='array' then
    if exists(select from jsonb_array_elements(p_choices) c where jsonb_typeof(c)<>'string') then return null; end if;
    select count(*) filter(where pajang_assessment_internal.match_text(c.value)=mine),
      count(*) filter(where pajang_assessment_internal.match_text(c.value)=peer),
      min(c.ordinal::integer) filter(where pajang_assessment_internal.match_text(c.value)=mine),
      min(c.ordinal::integer) filter(where pajang_assessment_internal.match_text(c.value)=peer)
      into mine_matches,peer_matches,mine_index,peer_index
      from jsonb_array_elements_text(p_choices) with ordinality c(value,ordinal);
    if mine_matches>1 or peer_matches>1 then return null; end if;
    if mine_matches=1 and peer_matches=1 then return case when mine_index=peer_index then 1 else 0 end; end if;
  end if;
  if mine=peer and char_length(replace(mine,' ',''))>=12 and mine ~ '[가-힣A-Za-z]' then return 1; end if;
  return null;
end; $$;

create function pajang_assessment_internal.answer_evidence(p_actor uuid,p_balance_only boolean default false)
returns table(member uuid,common integer,agree integer,effective_common numeric,percent numeric,at timestamptz)
language sql stable security invoker set search_path='' as $$
  with active as materialized (select w.day,w.slot from pajang_private.answer_window(now()) w),
  balance_pairs as materialized (
    select peer.member,peer.day,peer.slot,mine.question_index,
      pajang_assessment_internal.match_text(c.prompt) as prompt,
      case when peer.choice=mine.choice then 1::numeric else 0::numeric end as agreement,peer.at
    from pajang_private.visible_balance_votes mine
    join pajang_private.visible_balance_votes peer
      on (peer.day,peer.slot,peer.question_index)=(mine.day,mine.slot,mine.question_index) and peer.member<>p_actor
    left join pajang_private.balance_catalog c on c.question_index=mine.question_index
    cross join active
    where mine.member=p_actor and not mine.skipped and not peer.skipped
      and mine.choice is not null and peer.choice is not null
      and mine.day between active.day-364 and active.day and (mine.day,mine.slot)<=(active.day,active.slot)
  ), open_mine as materialized (
    select a.* from pajang_private.visible_answers a cross join active
    where not p_balance_only and a.person=p_actor and nullif(btrim(a.question_prompt),'') is not null
      and pajang_private.answer_is_visible(a.day,a.slot,a.archived,active.day,active.slot,a.publication_window_days,a.at)
      and (a.day,a.slot)<=(active.day,active.slot)
  ), open_pairs as (
    select peer.person as member,judgement.agreement,to_timestamp(peer.at/1000.0) as at
    from open_mine mine join pajang_private.visible_answers peer
      on (peer.day,peer.slot)=(mine.day,mine.slot)
      and pajang_assessment_internal.match_text(peer.question_prompt)=pajang_assessment_internal.match_text(mine.question_prompt)
      and peer.person<>p_actor
    cross join active
    left join lateral (select to_jsonb(c.choices) as choices from pajang_private.balance_catalog c
      where pajang_assessment_internal.match_text(c.prompt)=pajang_assessment_internal.match_text(mine.question_prompt)
      and (exists(select from pajang_private.visible_balance_votes v where v.question_index=c.question_index
        and v.day=mine.day and v.slot=mine.slot and v.member in(p_actor,peer.person)))
      order by c.question_index limit 1) catalog on true
    cross join lateral (select pajang_assessment_internal.text_agreement(mine.question_prompt,mine.body,peer.body,catalog.choices) as agreement) judgement
    where pajang_private.answer_is_visible(peer.day,peer.slot,peer.archived,active.day,active.slot,peer.publication_window_days,peer.at)
      and (peer.day,peer.slot)<=(active.day,active.slot)
      and not exists(select from balance_pairs b where b.member=peer.person and (b.day,b.slot)=(mine.day,mine.slot)
        and b.prompt<>'' and b.prompt=pajang_assessment_internal.match_text(mine.question_prompt))
      and judgement.agreement is not null
  ), starter_pairs as (
    select peer.member,case when mine.answers->>(q->>'id')=peer.answers->>(q->>'id') then 1::numeric else 0::numeric end as agreement,
      peer.updated_at as at
    from pajang_private.match_starter_responses mine
    join pajang_private.match_starter_responses peer on peer.member<>mine.member and peer.version=mine.version
    cross join lateral jsonb_array_elements(pajang_assessment_internal.starter_definition()->'questions') q
    where not p_balance_only and mine.member=p_actor and mine.shared_until>now() and peer.shared_until>now()
      and mine.sharing_consent_at is not null and peer.sharing_consent_at is not null
      and exists(select from jsonb_array_elements(q->'options') o where o->>'id'=mine.answers->>(q->>'id'))
      and exists(select from jsonb_array_elements(q->'options') o where o->>'id'=peer.answers->>(q->>'id'))
  ), evidence as (
    select b.member,b.agreement,1::numeric as weight,b.at from balance_pairs b
    union all select o.member,o.agreement,0.25::numeric,o.at from open_pairs o
    union all select s.member,s.agreement,1::numeric,s.at from starter_pairs s
  )
  select e.member,count(*)::integer,count(*) filter(where e.agreement=1)::integer,sum(e.weight),
    round(100*(sum(e.weight*e.agreement)+2)/(sum(e.weight)+4),4),max(e.at)
  from evidence e group by e.member;
$$;

-- Keep the old signature for dependent private callers; source count is not a
-- ranking bonus. Only evidence-aware percentages enter the new matching score.
create or replace function pajang_assessment_internal.answer_comparisons(p_actor uuid,p_balance_only boolean default false)
returns table(member uuid,common integer,agree integer,percent numeric,at timestamptz)
language sql stable security invoker set search_path='' as $$
  select e.member,e.common,e.agree,e.percent,e.at from pajang_assessment_internal.answer_evidence(p_actor,p_balance_only) e;
$$;

create function pajang_assessment_internal.match_domain(p_definition jsonb)
returns text language sql immutable security invoker set search_path='' as $$
  select case when coalesce((p_definition->>'clinical')::boolean,false) then null
    when p_definition->>'id'='ipip_type_40' then 'type'
    when p_definition->>'category'='관계' then 'relationship'
    when p_definition->>'category'='감정' then 'emotion'
    when p_definition->>'category'='성격' then 'personality'
    when p_definition->>'category'='성인 관계 취향' then 'adult' end;
$$;
create function pajang_assessment_internal.match_domain_weights()
returns table(domain text,weight numeric) language sql immutable security invoker set search_path='' as $$
  values ('relationship'::text,7::numeric),('emotion',5),('personality',4),('type',2),('adult',2);
$$;

-- A peer needs current, deliberately public evidence, never location or age
-- alone. Sensitive-only evidence additionally needs a valid mutual comparison.
create function pajang_assessment_internal.public_match_candidates(p_actor uuid)
returns table(member uuid,at timestamptz) language sql stable security invoker set search_path='' as $$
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
      and (not coalesce((c.definition->>'sensitive')::boolean,false)
        or (r.sensitive_consent_at is not null and exists(
          select from pajang_assessment_internal.shared_comparisons(p_actor,r.member) mutual where mutual.test_id=r.test_id)))
  )
  select e.member,max(e.at) from evidence e
  where pajang_assessment_internal.peer_allowed(p_actor,e.member) group by e.member;
$$;

create function pajang_assessment_internal.match_factors(p_actor uuid,p_peer uuid)
returns table(distance_score numeric,age_score numeric) language sql stable security invoker set search_path='' as $$
  with clock as (select (now() at time zone 'Asia/Seoul')::date as today), factors as (
    select extract(year from age(clock.today,mine_identity.birth_date))::integer as mine_age,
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
            *power(sin(radians((mine_location.lon-peer_location.lon)/200.0)),2))))) end as distance_km
    from pajang_private.people mine join pajang_private.people peer on peer.id=p_peer cross join clock
    left join ojjuda_account_internal.member_identity mine_identity on mine_identity.user_id=mine.owner_id
    left join ojjuda_account_internal.member_identity peer_identity on peer_identity.user_id=peer.owner_id
    left join ojjuda_account_internal.location_preferences mine_choice on mine_choice.user_id=mine.owner_id
    left join ojjuda_account_internal.location_preferences peer_choice on peer_choice.user_id=peer.owner_id
    left join pajang_private.locations mine_location on mine_location.person=mine.id
    left join pajang_private.locations peer_location on peer_location.person=peer.id where mine.id=p_actor
  )
  select case when distance_km<=2 then 100 when distance_km>=100 then 0
      else 100*(100-distance_km::numeric)/98 end,
    case when mine_age>=19 and peer_age>=19 then greatest(0,100-5*abs(mine_age-peer_age))::numeric end
  from factors;
$$;

create or replace function pajang_assessment_internal.combined_match_score(
  p_actor uuid,p_peer uuid,p_answer_percent numeric,p_assessment_similarity numeric)
returns numeric language sql stable security invoker set search_path='' as $$
  select round(0.3*coalesce(p_answer_percent,50)+0.2*coalesce(p_assessment_similarity,50)
    +0.3*coalesce(f.distance_score,50)+0.2*coalesce(f.age_score,50),4)
  from pajang_assessment_internal.match_factors(p_actor,p_peer) f;
$$;

create function pajang_assessment_internal.match_calculation(p_actor uuid,p_peer uuid,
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
    'scoreStatus',a.status,'scoreVersion','2026-12-02-v1','answerPercent',p_answer_percent,
    'answerCommon',coalesce(p_common,0),'answerSame',coalesce(p_agree,0),
    'assessmentSimilarity',p_assessment_similarity,'commonTests',coalesce(p_common_tests,0)),a.score
  from assessed a;
$$;

-- One shared read model powers the feed and peer summary. Shared comparisons
-- keep their existing source scoring, visibility, consent and role semantics.
create function pajang_assessment_internal.match_rows(p_actor uuid,p_peer uuid default null)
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
      select cmp.test_id,d->>'id' as dimension_id,
        abs((d->>'minePosition')::numeric-(d->>'peerPosition')::numeric) as gap,
        d||jsonb_build_object('testId',cmp.test_id,'testTitle',cmp.title,'title',cmp.title,'dimension',d->>'id',
          'difference',abs((d->>'minePosition')::numeric-(d->>'peerPosition')::numeric)) as reason
      from comparisons cmp cross join lateral jsonb_array_elements(cmp.dimensions) d
      where cmp.member=p.member order by gap,cmp.test_id,dimension_id limit 3) evidence),'[]'::jsonb)
  from candidates p left join answers a on a.member=p.member left join weighted s on s.member=p.member
  cross join lateral pajang_assessment_internal.match_calculation(p_actor,p.member,a.percent,a.common,a.agree,a.effective_common,
    s.similarity,s.known_weight,s.common_tests) computed;
$$;

create or replace function pajang_assessment_internal.matches(p_gender text,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=pajang_assessment_internal.actor(); output jsonb;
begin
  if p_gender is null or p_gender not in ('all','male','female') or p_offset is null or p_offset not between 0 and 10000 then
    raise invalid_parameter_value; end if;
  with candidates as materialized (
    select r.*,md5(actor::text||r.member::text||(now() at time zone 'Asia/Seoul')::date::text) as daily_order
    from pajang_assessment_internal.match_rows(actor) r
    where p_gender='all' or pajang_private.visible_member_gender(r.member)=p_gender
  ), exploration as materialized (
    select c.*,row_number() over(order by c.daily_order,c.member) as slot
    from candidates c where c.summary->>'scoreStatus'<>'ready'
    order by c.daily_order,c.member limit (select count(*)/6 from candidates)
  ), regular as (
    select c.*,row_number() over(order by c.sort_score desc,c.daily_order,c.member) as slot
    from candidates c where not exists(select from exploration e where e.member=c.member)
  ), ordered as (
    select e.member,e.summary,e.sort_score,e.shared_tests,e.at,e.reasons,e.slot*6 as place from exploration e
    union all
    select r.member,r.summary,r.sort_score,r.shared_tests,r.at,r.reasons,
      r.slot+least((r.slot-1)/5,(select count(*) from exploration)) as place from regular r
  ), page as (select * from ordered order by place,member limit 24 offset p_offset)
  select jsonb_build_object('items',coalesce((select jsonb_agg(rank.summary||jsonb_build_object(
      'id',p.id,'name',p.name,'region',p.region,'interest',p.interest,
      'gender',pajang_private.visible_member_gender(p.id),'avatarId',pajang_private.public_portrait_id(p.avatar,p.gender_visibility_choice),
      'similarity',rank.summary->'assessmentSimilarity','sharedTests',rank.shared_tests,
      'match',rank.summary->'answerPercent','matchCommon',rank.summary->'answerCommon',
      'activity',jsonb_build_object('kind','assessment','text','최근 활동','at',rank.at),
      'sent',exists(select from pajang_private.signals s where s.src=actor and s.dst=p.id),
      'received',exists(select from pajang_private.signals s where s.src=p.id and s.dst=actor),
      'reasons',rank.reasons) order by rank.place,p.id)
    from page rank join pajang_private.people p on p.id=rank.member),'[]'::jsonb),
    'total',(select count(*)::integer from candidates),
    'next',case when (select count(*) from candidates)>p_offset+24 then p_offset+24 else null end) into output;
  return output;
end; $$;

create or replace function pajang_assessment_internal.peer_results(p_peer uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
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
        'adult',coalesce((c.definition->>'adult')::boolean,false)) order by c.sort_order,c.test_id)
      from pajang_private.assessment_results r join pajang_private.assessment_catalog c
        on (c.test_id,c.version)=(r.test_id,r.version)
      where r.member=p_peer and c.enabled and r.shared_until>now() and r.sharing_consent_at is not null
        and not coalesce((c.definition->>'clinical')::boolean,false)
        and (not coalesce((c.definition->>'sensitive')::boolean,false) or r.sensitive_consent_at is not null)),'[]'::jsonb),
    'comparison',coalesce((select jsonb_agg(jsonb_build_object('testId',s.test_id,'version',s.version,
      'title',s.title,'scores',s.dimensions) order by s.test_id) from comparisons s),'[]'::jsonb)) into output;
  return output;
end; $$;

-- Preserve the live quota, paid-signal, locking and masking code exactly. Only
-- eligibility changes, using the same public-evidence helper as both readers.
do $migration$
declare definition text:=pg_get_functiondef('pajang_assessment_internal.send_signal(uuid,uuid,text)'::regprocedure);
  previous text:=$old$  if not pajang_assessment_internal.peer_allowed(actor,p_peer)
    or not(exists(select from pajang_assessment_internal.shared_comparisons(actor,p_peer))
      or exists(select from pajang_assessment_internal.answer_comparisons(actor,false) a where a.member=p_peer)) then$old$;
  replacement text:=$new$  if not exists(select from pajang_assessment_internal.public_match_candidates(actor) candidate
    where candidate.member=p_peer) then$new$;
begin
  if length(definition)-length(replace(definition,previous,''))<>length(previous) then
    raise exception 'Pajang signal eligibility changed; review before applying fair matching.';
  end if;
  execute replace(definition,previous,replacement);
end; $migration$;

revoke all on function pajang_assessment_internal.starter_definition(),
  pajang_assessment_internal.starter_json(uuid),pajang_assessment_internal.read_starter(),
  pajang_assessment_internal.save_starter(uuid,jsonb,integer,boolean),pajang_assessment_internal.delete_starter(uuid,integer),
  pajang_assessment_internal.match_text(text),pajang_assessment_internal.text_agreement(text,text,text,jsonb),
  pajang_assessment_internal.answer_evidence(uuid,boolean),pajang_assessment_internal.answer_comparisons(uuid,boolean),
  pajang_assessment_internal.match_domain(jsonb),pajang_assessment_internal.match_domain_weights(),
  pajang_assessment_internal.public_match_candidates(uuid),pajang_assessment_internal.match_factors(uuid,uuid),
  pajang_assessment_internal.combined_match_score(uuid,uuid,numeric,numeric),
  pajang_assessment_internal.match_calculation(uuid,uuid,numeric,integer,integer,numeric,numeric,numeric,integer),
  pajang_assessment_internal.match_rows(uuid,uuid),public.pajang_match_starter(),
  public.pajang_match_starter_save(uuid,jsonb,integer,boolean),public.pajang_match_starter_delete(uuid,integer)
  from public,anon,authenticated,service_role;
grant execute on function pajang_assessment_internal.read_starter(),
  pajang_assessment_internal.save_starter(uuid,jsonb,integer,boolean),pajang_assessment_internal.delete_starter(uuid,integer),
  public.pajang_match_starter(),public.pajang_match_starter_save(uuid,jsonb,integer,boolean),
  public.pajang_match_starter_delete(uuid,integer) to authenticated;

comment on function public.pajang_match_starter_save(uuid,jsonb,integer,boolean) is
  'Adult owner only. Fixed 8 starter questions, partial answers allowed, optimistic revision. Explicit opt-in uses answers only for recommendation comparison for 365 days; private answers are never returned to peers.';
comment on function pajang_assessment_internal.combined_match_score(uuid,uuid,numeric,numeric) is
  'Private product ranking: answer 30%, domain-weighted assessment 20%, distance 30%, age 20%. Unknown factors use neutral 50 only as an internal estimate, not incompatibility. Unknown rows expose no score; provisional status marks limited evidence. Distance 2..100 km, age gap 0..20 years.';
comment on function public.pajang_assessment_matches(text,integer) is
  'Adult peers with current public evidence. Question evidence uses a 50-point/4-item prior and deduplicates only the same actual question. Fixed assessment domains 7/5/4/2/2. One evidence-limited discovery position after each five regular results uses stable daily ordering without score bonuses. No private factor or raw starter answers returned.';
notify pgrst,'reload schema';
