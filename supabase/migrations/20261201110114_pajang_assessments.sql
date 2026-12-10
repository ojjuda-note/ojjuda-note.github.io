-- Versioned, source-attributed questionnaires. Raw responses belong only to the
-- responding adult; publication is a separate explicit action. Clinical screens
-- cannot be published or used for recommendations, including through direct RPC.
set local lock_timeout = '5s';

create schema if not exists pajang_assessment_internal;
revoke all on schema pajang_assessment_internal from public,anon,authenticated,service_role;
grant usage on schema pajang_assessment_internal to authenticated;

create table pajang_private.assessment_catalog(
  test_id text not null check(test_id ~ '^[a-z][a-z0-9_-]{1,63}$'),
  version integer not null check(version>0),
  enabled boolean not null default false,
  sort_order integer not null default 0,
  definition jsonb not null,
  created_at timestamptz not null default now(),
  primary key(test_id,version),
  check(jsonb_typeof(definition)='object'),
  check(definition->>'id'=test_id and (definition->>'version')::integer=version),
  check(jsonb_typeof(definition->'questions')='array' and jsonb_array_length(definition->'questions') between 1 and 300),
  check(jsonb_typeof(definition->'dimensions')='array' and jsonb_array_length(definition->'dimensions') between 1 and 40),
  check(coalesce(definition#>>'{source,url}','')<>'' and coalesce(definition#>>'{source,license}','')<>'')
);
create unique index assessment_catalog_one_enabled on pajang_private.assessment_catalog(test_id) where enabled;
alter table pajang_private.assessment_catalog enable row level security;
revoke all on table pajang_private.assessment_catalog from public,anon,authenticated,service_role;

create table pajang_private.assessment_results(
  member uuid not null references pajang_private.people(id) on delete cascade,
  test_id text not null,
  version integer not null,
  revision integer not null default 1 check(revision>0),
  answers jsonb not null check(jsonb_typeof(answers)='object'),
  scores jsonb not null check(jsonb_typeof(scores)='array'),
  sensitive_consent_at timestamptz,
  sharing_consent_at timestamptz,
  shared_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(member,test_id),
  foreign key(test_id,version) references pajang_private.assessment_catalog(test_id,version),
  check(shared_until is null or (sharing_consent_at is not null and shared_until>sharing_consent_at
    and shared_until<=sharing_consent_at+interval '365 days'))
);
create index assessment_results_shared on pajang_private.assessment_results(test_id,version,shared_until,member)
  where shared_until is not null;
alter table pajang_private.assessment_results enable row level security;
revoke all on table pajang_private.assessment_results from public,anon,authenticated,service_role;

-- The retained short introduction follows the shared mask-length rule: a saved
-- ❤️❤️ span occupies one character, including when editing an existing intro.
alter table pajang_private.intros drop constraint if exists intros_body_check;
alter table pajang_private.intros add constraint intros_body_check
  check(char_length(replace(body,'❤️❤️','♥')) between 1 and 300);

create function pajang_assessment_internal.immutable_catalog()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.test_id is distinct from old.test_id or new.version is distinct from old.version
    or new.definition is distinct from old.definition then
    raise exception '검사 문항과 채점 기준은 새 버전으로 등록해 주세요.' using errcode='22023';
  end if;
  return new;
end; $$;
create trigger assessment_catalog_immutable before update on pajang_private.assessment_catalog
  for each row execute function pajang_assessment_internal.immutable_catalog();

create function pajang_assessment_internal.result_policy()
returns trigger language plpgsql security invoker set search_path='' as $$
declare definition jsonb;
begin
  select c.definition into definition from pajang_private.assessment_catalog c
    where (c.test_id,c.version)=(new.test_id,new.version);
  if coalesce((definition->>'clinical')::boolean,false) and new.shared_until is not null then
    raise exception '마음건강 검사 결과는 본인만 볼 수 있어요.' using errcode='42501';
  end if;
  if (coalesce((definition->>'clinical')::boolean,false) or coalesce((definition->>'sensitive')::boolean,false))
    and new.sensitive_consent_at is null then
    raise exception '민감한 검사 정보의 저장 동의가 필요해요.' using errcode='42501';
  end if;
  return new;
end; $$;
create trigger assessment_results_policy before insert or update on pajang_private.assessment_results
  for each row execute function pajang_assessment_internal.result_policy();

create function pajang_assessment_internal.actor()
returns uuid language plpgsql stable security invoker set search_path='' as $$
declare account uuid:=ojjuda_restaurants_internal.require_member(); person uuid;
begin
  if auth.uid() is null or public.pajang_age_group() is distinct from 'adult'
    or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
    raise exception '성향검사는 만 19세 이상 파장 회원만 이용할 수 있어요.' using errcode='42501';
  end if;
  select p.id into person from pajang_private.people p where p.owner_id=account;
  if person is null then raise exception '먼저 파장에 참여해 주세요.' using errcode='42501'; end if;
  return person;
end; $$;

-- No caller chooses a different respondent. Compare the rendered profile with
-- the currently authenticated profile before any response or visibility write.
create function pajang_assessment_internal.write_actor(p_person uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare actor uuid:=pajang_assessment_internal.actor();
begin
  if p_person is distinct from actor then
    raise exception '계정이 바뀌었어요. 성향검사를 다시 열어 주세요.' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,125));
  return actor;
end; $$;

create function pajang_assessment_internal.peer_allowed(p_actor uuid,p_peer uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select p_peer is not null and p_actor<>p_peer and pajang_private.clear_pair(p_actor,p_peer)
    and exists(select from pajang_private.people p
      join ojjuda_account_internal.member_identity i on i.user_id=p.owner_id
      join auth.users u on u.id=p.owner_id
      where p.id=p_peer and i.birth_date is not null
        and extract(year from age((now() at time zone 'Asia/Seoul')::date,i.birth_date))>=19
        and ojjuda_restaurants_internal.author_visible(p.owner_id)
        and (u.banned_until is null or u.banned_until<=now())
        and not exists(select from public.user_private v where v.user_id=p.owner_id and v.banned_until>now()));
$$;

-- Only original-key arithmetic: all required answers are present, every value
-- is an integer in that item's response range, and all unknown keys are refused.
-- Optional unscored questions (e.g. clinical functional impact) may be omitted.
create function pajang_assessment_internal.score(p_definition jsonb,p_answers jsonb)
returns jsonb language plpgsql immutable security invoker set search_path='' as $$
declare
  question jsonb; dimension jsonb; keyed jsonb; question_id text;
  answer_value numeric; value_min numeric; value_max numeric; weight numeric;
  total numeric; lower_bound numeric; upper_bound numeric; divisor numeric;
  offset_value numeric; multiplier_value numeric; raw_value numeric; position_value numeric;
  item_count integer; output jsonb:='[]'::jsonb; method text; tmp numeric;
begin
  if jsonb_typeof(p_answers) is distinct from 'object' or octet_length(p_answers::text)>40000 then
    raise exception '검사 응답 형식을 확인해 주세요.' using errcode='22023';
  end if;
  if (select count(*) from jsonb_object_keys(p_answers))>jsonb_array_length(p_definition->'questions')
    or exists(select from jsonb_object_keys(p_answers) a(key)
      where not exists(select from jsonb_array_elements(p_definition->'questions') q where q->>'id'=a.key)) then
    raise exception '알 수 없는 검사 응답이 있어요.' using errcode='22023';
  end if;
  if (select count(distinct q->>'id') from jsonb_array_elements(p_definition->'questions') q)
    <>jsonb_array_length(p_definition->'questions') then
    raise exception '검사 문항 구성을 확인해 주세요.' using errcode='22023';
  end if;
  for question in select value from jsonb_array_elements(p_definition->'questions') loop
    question_id:=question->>'id';
    if not(p_answers ? question_id) and (question->>'required')::boolean is false then continue; end if;
    if jsonb_typeof(p_answers->question_id) is distinct from 'number' then
      raise exception '모든 필수 문항에 답해 주세요.' using errcode='22023';
    end if;
    answer_value:=(p_answers->>question_id)::numeric;
    value_min:=coalesce((question#>>'{scale,min}')::numeric,(p_definition#>>'{scale,min}')::numeric);
    value_max:=coalesce((question#>>'{scale,max}')::numeric,(p_definition#>>'{scale,max}')::numeric);
    if value_min is null or value_max is null or value_min>=value_max
      or answer_value<>trunc(answer_value) or answer_value<value_min or answer_value>value_max then
      raise exception '검사 응답 범위를 확인해 주세요.' using errcode='22023';
    end if;
  end loop;
  for dimension in select value from jsonb_array_elements(p_definition->'dimensions') loop
    total:=0; lower_bound:=0; upper_bound:=0; divisor:=0; item_count:=0;
    method:=coalesce(dimension->>'method','mean');
    if method not in ('mean','sum') or jsonb_typeof(dimension->'items') is distinct from 'array'
      or jsonb_array_length(dimension->'items')=0 then
      raise exception '검사 채점 구성을 확인해 주세요.' using errcode='22023';
    end if;
    if (select count(distinct item->>'id') from jsonb_array_elements(dimension->'items') item)
      <>jsonb_array_length(dimension->'items') then
      raise exception '검사 채점 문항이 중복되었어요.' using errcode='22023';
    end if;
    for keyed in select value from jsonb_array_elements(dimension->'items') loop
      select q into question from jsonb_array_elements(p_definition->'questions') q where q->>'id'=keyed->>'id';
      if question is null or not(p_answers ? (keyed->>'id')) then
        raise exception '채점에 필요한 응답이 없어요.' using errcode='22023';
      end if;
      value_min:=coalesce((question#>>'{scale,min}')::numeric,(p_definition#>>'{scale,min}')::numeric);
      value_max:=coalesce((question#>>'{scale,max}')::numeric,(p_definition#>>'{scale,max}')::numeric);
      answer_value:=(p_answers->>(keyed->>'id'))::numeric;
      if coalesce((keyed->>'reverse')::boolean,false) then answer_value:=value_min+value_max-answer_value; end if;
      weight:=coalesce((keyed->>'weight')::numeric,1);
      if weight=0 or abs(weight)>100 or (method='mean' and weight<0) then
        raise exception '검사 채점 가중치를 확인해 주세요.' using errcode='22023';
      end if;
      total:=total+answer_value*weight;
      lower_bound:=lower_bound+least(value_min*weight,value_max*weight);
      upper_bound:=upper_bound+greatest(value_min*weight,value_max*weight);
      divisor:=divisor+weight; item_count:=item_count+1;
    end loop;
    if method='mean' then total:=total/divisor; lower_bound:=lower_bound/divisor; upper_bound:=upper_bound/divisor; end if;
    offset_value:=coalesce((dimension->>'offset')::numeric,0);
    multiplier_value:=coalesce((dimension->>'multiplier')::numeric,1);
    if multiplier_value=0 then raise exception '검사 채점 배율을 확인해 주세요.' using errcode='22023'; end if;
    raw_value:=offset_value+multiplier_value*total;
    tmp:=lower_bound;
    lower_bound:=least(offset_value+multiplier_value*lower_bound,offset_value+multiplier_value*upper_bound);
    upper_bound:=greatest(offset_value+multiplier_value*tmp,offset_value+multiplier_value*upper_bound);
    position_value:=100*(raw_value-lower_bound)/(upper_bound-lower_bound);
    output:=output||jsonb_build_array(jsonb_build_object('id',dimension->>'id','label',dimension->>'label',
      'raw',round(raw_value,4),'min',round(lower_bound,4),'max',round(upper_bound,4),
      'position',round(position_value,4),'items',item_count));
  end loop;
  return output;
end; $$;

create function pajang_assessment_internal.result_json(p_result pajang_private.assessment_results,p_owner boolean)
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
  from pajang_private.assessment_catalog c where (c.test_id,c.version)=(p_result.test_id,p_result.version);
$$;

create function pajang_assessment_internal.read_all()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=pajang_assessment_internal.actor(); output jsonb;
begin
  select jsonb_build_object('person',actor,
    'catalog',coalesce((select jsonb_agg(c.definition||jsonb_build_object('enabled',c.enabled)
      order by c.sort_order,c.test_id,c.version desc) from pajang_private.assessment_catalog c
      where c.enabled or exists(select from pajang_private.assessment_results r
        where r.member=actor and (r.test_id,r.version)=(c.test_id,c.version))),'[]'::jsonb),
    'results',coalesce((select jsonb_agg(pajang_assessment_internal.result_json(r,true) order by r.updated_at desc)
      from pajang_private.assessment_results r where r.member=actor),'[]'::jsonb),
    'intro',(select jsonb_build_object('body',i.body,'createdAt',i.created_at,'updatedAt',i.updated_at)
      from pajang_private.intros i where i.member=actor)) into output;
  return output;
end; $$;

create function pajang_assessment_internal.save_result(p_person uuid,p_test text,p_version integer,p_answers jsonb,p_sensitive_consent boolean)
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
    sensitive_consent_at=excluded.sensitive_consent_at,sharing_consent_at=null,shared_until=null,
    revision=previous.revision+1,updated_at=excluded.updated_at returning * into saved;
  return pajang_assessment_internal.result_json(saved,true);
end; $$;

create function pajang_assessment_internal.share_result(p_person uuid,p_test text,p_version integer,p_revision integer,p_share boolean,p_sensitive_consent boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=pajang_assessment_internal.write_actor(p_person); saved pajang_private.assessment_results;
  catalog pajang_private.assessment_catalog; stamp timestamptz:=clock_timestamp();
begin
  if p_share is null then raise exception '공개 설정을 확인해 주세요.' using errcode='22023'; end if;
  select * into saved from pajang_private.assessment_results r where r.member=actor and r.test_id=p_test for update;
  if saved.member is null or saved.version is distinct from p_version or saved.revision is distinct from p_revision then
    raise exception '결과가 변경되었어요. 내 결과를 다시 열어 주세요.' using errcode='40001';
  end if;
  select * into catalog from pajang_private.assessment_catalog c where (c.test_id,c.version)=(saved.test_id,saved.version) for share;
  if p_share and coalesce((catalog.definition->>'clinical')::boolean,false) then
    raise exception '마음건강 검사 결과는 본인만 볼 수 있어요.' using errcode='42501';
  end if;
  if p_share and not catalog.enabled then raise exception '지금은 이 검사를 공개할 수 없어요.' using errcode='22023'; end if;
  if p_share and coalesce((catalog.definition->>'sensitive')::boolean,false) and p_sensitive_consent is distinct from true then
    raise exception '민감한 검사 결과의 공개 동의가 필요해요.' using errcode='42501';
  end if;
  update pajang_private.assessment_results r set sharing_consent_at=case when p_share then stamp end,
    shared_until=case when p_share then stamp+interval '365 days' end,updated_at=stamp,revision=r.revision+1
    where r.member=actor and r.test_id=p_test returning * into saved;
  return pajang_assessment_internal.result_json(saved,true);
end; $$;

create function pajang_assessment_internal.delete_result(p_person uuid,p_test text,p_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=pajang_assessment_internal.write_actor(p_person); saved pajang_private.assessment_results;
begin
  select * into saved from pajang_private.assessment_results r where r.member=actor and r.test_id=p_test for update;
  if saved.member is null then return jsonb_build_object('deleted',true); end if;
  if saved.revision is distinct from p_revision then
    raise exception '결과가 변경되었어요. 내 결과를 다시 열어 주세요.' using errcode='40001';
  end if;
  delete from pajang_private.assessment_results r where r.member=actor and r.test_id=p_test;
  return jsonb_build_object('deleted',true);
end; $$;

create function pajang_assessment_internal.save_intro(p_person uuid,p_body text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=pajang_assessment_internal.write_actor(p_person);
  keeps text:=public.mask_banned(btrim(coalesce(p_body,''))); stamp timestamptz:=clock_timestamp(); output jsonb;
begin
  if char_length(replace(keeps,'❤️❤️','♥')) not between 1 and 300 then
    raise exception '짧은 소개를 1~300자로 적어 주세요.' using errcode='22023';
  end if;
  insert into pajang_private.intros(member,body,created_at,updated_at) values(actor,keeps,stamp,stamp)
    on conflict(member) do update set body=excluded.body,updated_at=excluded.updated_at;
  select jsonb_build_object('body',body,'createdAt',created_at,'updatedAt',updated_at) into output
    from pajang_private.intros where member=actor;
  return output;
end; $$;
create function pajang_assessment_internal.delete_intro(p_person uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform pajang_assessment_internal.write_actor(p_person);
  return public.pajang_intro_delete();
end; $$;

-- This helper is never granted to API roles. Both sides must have explicitly
-- published the same nonclinical version. Optional sensitive scores also need
-- stored processing and sharing consent, even if a legacy row is malformed.
create function pajang_assessment_internal.shared_comparisons(p_actor uuid,p_peer uuid)
returns table(test_id text,version integer,title text,difference numeric,dimensions jsonb)
language sql stable security invoker set search_path='' as $$
  select mine.test_id,mine.version,c.definition->>'title',
    avg(abs((a.value->>'position')::numeric-(b.value->>'position')::numeric)),
    jsonb_agg(jsonb_build_object('id',a.value->>'id','label',a.value->>'label',
      'mine',(a.value->>'raw')::numeric,'peer',(b.value->>'raw')::numeric,
      'min',(a.value->>'min')::numeric,'max',(a.value->>'max')::numeric,
      'minePosition',(a.value->>'position')::numeric,'peerPosition',(b.value->>'position')::numeric)
      order by a.position)
  from pajang_private.assessment_results mine
  join pajang_private.assessment_results peer on (peer.test_id,peer.version)=(mine.test_id,mine.version) and peer.member=p_peer
  join pajang_private.assessment_catalog c on (c.test_id,c.version)=(mine.test_id,mine.version)
  cross join lateral jsonb_array_elements(mine.scores) with ordinality a(value,position)
  join lateral jsonb_array_elements(peer.scores) b(value) on b.value->>'id'=a.value->>'id'
  where mine.member=p_actor and c.enabled and not coalesce((c.definition->>'clinical')::boolean,false)
    and mine.shared_until>now() and peer.shared_until>now()
    and mine.sharing_consent_at is not null and peer.sharing_consent_at is not null
    and (not coalesce((c.definition->>'sensitive')::boolean,false)
      or (mine.sensitive_consent_at is not null and peer.sensitive_consent_at is not null))
  group by mine.test_id,mine.version,c.definition->>'title';
$$;

create function pajang_assessment_internal.peer_results(p_peer uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=pajang_assessment_internal.actor(); output jsonb;
begin
  if not pajang_assessment_internal.peer_allowed(actor,p_peer) then
    raise exception '이 프로필을 이용할 수 없어요.' using errcode='42501';
  end if;
  select jsonb_build_object('person',p_peer,
    'intro',(select jsonb_build_object('body',i.body) from pajang_private.intros i where i.member=p_peer),
    'results',coalesce((select jsonb_agg(pajang_assessment_internal.result_json(r,false)
      ||jsonb_build_object('title',c.definition->>'title','dimensions',c.definition->'dimensions','source',c.definition->'source')
      order by c.sort_order,c.test_id)
      from pajang_private.assessment_results r join pajang_private.assessment_catalog c
        on (c.test_id,c.version)=(r.test_id,r.version)
      where r.member=p_peer and c.enabled and r.shared_until>now() and r.sharing_consent_at is not null
        and not coalesce((c.definition->>'clinical')::boolean,false)
        and (not coalesce((c.definition->>'sensitive')::boolean,false) or r.sensitive_consent_at is not null)),'[]'::jsonb),
    'comparison',coalesce((select jsonb_agg(jsonb_build_object('testId',s.test_id,'version',s.version,
      'title',s.title,'scores',s.dimensions) order by s.test_id)
      from pajang_assessment_internal.shared_comparisons(actor,p_peer) s),'[]'::jsonb)) into output;
  return output;
end; $$;

create function pajang_assessment_internal.matches(p_gender text,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=pajang_assessment_internal.actor(); output jsonb;
begin
  if p_gender is null or p_gender not in ('all','male','female')
    or p_offset is null or p_offset not between 0 and 10000 then raise invalid_parameter_value; end if;
  with candidates as materialized (
    select distinct other.member from pajang_private.assessment_results mine
    join pajang_private.assessment_results other on (other.test_id,other.version)=(mine.test_id,mine.version)
    join pajang_private.assessment_catalog c on (c.test_id,c.version)=(mine.test_id,mine.version)
    where mine.member=actor and mine.shared_until>now() and other.shared_until>now()
      and c.enabled and not coalesce((c.definition->>'clinical')::boolean,false)
      and pajang_assessment_internal.peer_allowed(actor,other.member)
      and (p_gender='all' or pajang_private.visible_member_gender(other.member)=p_gender)
  ), comparisons as materialized (
    select p.member,s.* from candidates p cross join lateral pajang_assessment_internal.shared_comparisons(actor,p.member) s
  ), ranked as materialized (
    select member,count(*)::integer as common_tests,round(100-avg(difference),4) as similarity,
      jsonb_agg(test_id order by test_id) as shared_tests
    from comparisons group by member
  ), page as (
    select * from ranked order by similarity desc,common_tests desc,member limit 24 offset p_offset
  )
  select jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object(
      'id',p.id,'name',p.name,'region',p.region,'interest',p.interest,
      'gender',pajang_private.visible_member_gender(p.id),
      'avatarId',pajang_private.public_portrait_id(p.avatar,p.gender_visibility_choice),
      'commonTests',rank.common_tests,'similarity',rank.similarity,'sharedTests',rank.shared_tests,
      'match',null,'matchCommon',0,'activity',jsonb_build_object('kind','assessment',
        'text','공개한 성향검사 '||rank.common_tests||'개를 함께 비교했어요.',
        'at',(select max(r.updated_at) from pajang_private.assessment_results r
          where r.member=p.id and rank.shared_tests ? r.test_id)),
      'sent',exists(select from pajang_private.signals s where s.src=actor and s.dst=p.id),
      'received',exists(select from pajang_private.signals s where s.src=p.id and s.dst=actor),
      'reasons',coalesce((select jsonb_agg(reason order by gap,test_id,dimension_id) from (
        select cmp.test_id,d->>'id' as dimension_id,
          abs((d->>'minePosition')::numeric-(d->>'peerPosition')::numeric) as gap,
          d||jsonb_build_object('testId',cmp.test_id,'testTitle',cmp.title,'title',cmp.title,'dimension',d->>'id',
            'difference',abs((d->>'minePosition')::numeric-(d->>'peerPosition')::numeric)) as reason
        from comparisons cmp cross join lateral jsonb_array_elements(cmp.dimensions) d
        where cmp.member=p.id order by gap,cmp.test_id,dimension_id limit 3) evidence),'[]'::jsonb))
      order by rank.similarity desc,rank.common_tests desc,p.id)
      from page rank join pajang_private.people p on p.id=rank.member),'[]'::jsonb),
    'total',(select count(*)::integer from ranked),
    'next',case when (select count(*) from ranked)>p_offset+24 then p_offset+24 else null end) into output;
  return output;
end; $$;

create function pajang_assessment_internal.send_signal(p_person uuid,p_peer uuid,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=pajang_assessment_internal.write_actor(p_person); account uuid:=auth.uid();
  today date:=(clock_timestamp() at time zone 'Asia/Seoul')::date;
  note text:=public.mask_banned(btrim(coalesce(p_note,'')));
begin
  if not pajang_assessment_internal.peer_allowed(actor,p_peer)
    or not exists(select from pajang_assessment_internal.shared_comparisons(actor,p_peer)) then
    raise exception '서로 공개한 성향검사 결과를 확인해 주세요.' using errcode='42501';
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

create function pajang_assessment_internal.admin_catalog()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or public.is_admin() is not true then raise insufficient_privilege; end if;
  return jsonb_build_object('items',coalesce((select jsonb_agg(c.definition||jsonb_build_object('enabled',c.enabled,
    'resultCount',(select count(*) from pajang_private.assessment_results r where (r.test_id,r.version)=(c.test_id,c.version)),
    'sharedCount',(select count(*) from pajang_private.assessment_results r where (r.test_id,r.version)=(c.test_id,c.version)
      and r.shared_until>now() and not coalesce((c.definition->>'clinical')::boolean,false)))
    order by c.sort_order,c.test_id,c.version desc) from pajang_private.assessment_catalog c),'[]'::jsonb));
end; $$;

create function pajang_assessment_internal.admin_set_enabled(p_test text,p_version integer,p_enabled boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare catalog pajang_private.assessment_catalog;
begin
  if auth.uid() is null or public.is_admin() is not true then raise insufficient_privilege; end if;
  if p_enabled is null then raise invalid_parameter_value; end if;
  perform pg_advisory_xact_lock(hashtextextended(coalesce(p_test,''),312));
  select * into catalog from pajang_private.assessment_catalog c where (c.test_id,c.version)=(p_test,p_version) for update;
  if not found then raise exception '검사를 찾을 수 없어요.' using errcode='22023'; end if;
  if p_enabled then update pajang_private.assessment_catalog set enabled=false where test_id=p_test and version<>p_version; end if;
  update pajang_private.assessment_catalog set enabled=p_enabled where (test_id,version)=(p_test,p_version);
  return jsonb_build_object('testId',p_test,'version',p_version,'enabled',p_enabled);
end; $$;

create function public.pajang_assessments() returns jsonb language sql stable security invoker set search_path=''
as $$ select pajang_assessment_internal.read_all(); $$;
create function public.pajang_assessment_save(p_person uuid,p_test text,p_version integer,p_answers jsonb,p_sensitive_consent boolean default false)
returns jsonb language sql security invoker set search_path=''
as $$ select pajang_assessment_internal.save_result(p_person,p_test,p_version,p_answers,p_sensitive_consent); $$;
create function public.pajang_assessment_share(p_person uuid,p_test text,p_version integer,p_revision integer,p_share boolean,p_sensitive_consent boolean default false)
returns jsonb language sql security invoker set search_path=''
as $$ select pajang_assessment_internal.share_result(p_person,p_test,p_version,p_revision,p_share,p_sensitive_consent); $$;
create function public.pajang_assessment_delete(p_person uuid,p_test text,p_revision integer)
returns jsonb language sql security invoker set search_path=''
as $$ select pajang_assessment_internal.delete_result(p_person,p_test,p_revision); $$;
create function public.pajang_assessment_intro_save(p_person uuid,p_body text)
returns jsonb language sql security invoker set search_path=''
as $$ select pajang_assessment_internal.save_intro(p_person,p_body); $$;
create function public.pajang_assessment_intro_delete(p_person uuid)
returns jsonb language sql security invoker set search_path=''
as $$ select pajang_assessment_internal.delete_intro(p_person); $$;
create function public.pajang_assessment_peer(p_peer uuid) returns jsonb language sql stable security invoker set search_path=''
as $$ select pajang_assessment_internal.peer_results(p_peer); $$;
create function public.pajang_assessment_matches(p_gender text default 'all',p_offset integer default 0) returns jsonb language sql stable security invoker set search_path=''
as $$ select pajang_assessment_internal.matches(p_gender,p_offset); $$;
create function public.pajang_assessment_signal(p_person uuid,p_peer uuid,p_note text default '') returns jsonb language sql security invoker set search_path=''
as $$ select pajang_assessment_internal.send_signal(p_person,p_peer,p_note); $$;
create function public.admin_pajang_assessments() returns jsonb language sql stable security invoker set search_path=''
as $$ select pajang_assessment_internal.admin_catalog(); $$;
create function public.admin_pajang_assessment_set_enabled(p_test text,p_version integer,p_enabled boolean)
returns jsonb language sql security invoker set search_path=''
as $$ select pajang_assessment_internal.admin_set_enabled(p_test,p_version,p_enabled); $$;

revoke all on all functions in schema pajang_assessment_internal from public,anon,authenticated,service_role;
grant execute on function pajang_assessment_internal.read_all(),
  pajang_assessment_internal.save_result(uuid,text,integer,jsonb,boolean),
  pajang_assessment_internal.share_result(uuid,text,integer,integer,boolean,boolean),
  pajang_assessment_internal.delete_result(uuid,text,integer),pajang_assessment_internal.peer_results(uuid),
  pajang_assessment_internal.save_intro(uuid,text),pajang_assessment_internal.delete_intro(uuid),
  pajang_assessment_internal.matches(text,integer),pajang_assessment_internal.send_signal(uuid,uuid,text),
  pajang_assessment_internal.admin_catalog(),pajang_assessment_internal.admin_set_enabled(text,integer,boolean)
  to authenticated;
revoke all on function public.pajang_assessments(),public.pajang_assessment_save(uuid,text,integer,jsonb,boolean),
  public.pajang_assessment_share(uuid,text,integer,integer,boolean,boolean),public.pajang_assessment_delete(uuid,text,integer),
  public.pajang_assessment_intro_save(uuid,text),public.pajang_assessment_intro_delete(uuid),
  public.pajang_assessment_peer(uuid),public.pajang_assessment_matches(text,integer),public.pajang_assessment_signal(uuid,uuid,text),
  public.admin_pajang_assessments(),public.admin_pajang_assessment_set_enabled(text,integer,boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.pajang_assessments(),public.pajang_assessment_save(uuid,text,integer,jsonb,boolean),
  public.pajang_assessment_share(uuid,text,integer,integer,boolean,boolean),public.pajang_assessment_delete(uuid,text,integer),
  public.pajang_assessment_intro_save(uuid,text),public.pajang_assessment_intro_delete(uuid),
  public.pajang_assessment_peer(uuid),public.pajang_assessment_matches(text,integer),public.pajang_assessment_signal(uuid,uuid,text),
  public.admin_pajang_assessments(),public.admin_pajang_assessment_set_enabled(text,integer,boolean)
  to authenticated;

comment on table pajang_private.assessment_results is
  'One current questionnaire response per adult member and test. Private by default, source-key server scoring, explicit 365-day publication; clinical results always private. Cascade with Pajang member erasure.';
comment on function public.pajang_assessment_matches(text,integer) is
  'Ranks explicit public nonclinical same-version questionnaires by mean normalized dimension distance, equal weight per test. Similarity is descriptive, not a prediction of relationship success. No raw answers or clinical data are exposed.';
notify pgrst,'reload schema';
