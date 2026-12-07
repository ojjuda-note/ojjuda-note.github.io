-- Keep every numeric score ahead of unknown matches across the whole list.
-- Discovery slots stay within scored candidates; pagination happens afterwards.
set local lock_timeout = '5s';

create or replace function pajang_assessment_internal.matches(p_gender text,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=pajang_assessment_internal.actor(); output jsonb;
begin
  if p_gender is null or p_gender not in ('all','male','female') or p_offset is null or p_offset not between 0 and 10000 then
    raise invalid_parameter_value; end if;
  with candidates as materialized (
    select r.*,md5(actor::text||r.member::text||(now() at time zone 'Asia/Seoul')::date::text) as daily_order,
      case when r.summary->>'scoreStatus' in ('ready','provisional')
        and jsonb_typeof(r.summary->'combinedScore')='number' then 0 else 1 end as score_group
    from pajang_assessment_internal.match_rows(actor) r
    where p_gender='all' or pajang_private.visible_member_gender(r.member)=p_gender
  ), scored as materialized (
    select * from candidates where score_group=0
  ), exploration as materialized (
    select c.*,row_number() over(order by c.daily_order,c.member) as slot
    from scored c where c.summary->>'scoreStatus'='provisional'
    order by c.daily_order,c.member limit (select count(*)/6 from scored)
  ), regular as (
    select c.*,row_number() over(order by c.sort_score desc,c.daily_order,c.member) as slot
    from scored c where not exists(select from exploration e where e.member=c.member)
  ), ordered as (
    select e.member,e.summary,e.sort_score,e.shared_tests,e.at,e.reasons,e.score_group,e.slot*6 as place from exploration e
    union all
    select r.member,r.summary,r.sort_score,r.shared_tests,r.at,r.reasons,r.score_group,
      r.slot+least((r.slot-1)/5,(select count(*) from exploration)) as place from regular r
    union all
    select c.member,c.summary,c.sort_score,c.shared_tests,c.at,c.reasons,c.score_group,
      row_number() over(order by c.daily_order,c.member) as place
    from candidates c where c.score_group=1
  ), page as (select * from ordered order by score_group,place,member limit 24 offset p_offset)
  select jsonb_build_object('items',coalesce((select jsonb_agg(rank.summary||jsonb_build_object(
      'id',p.id,'name',p.name,'region',p.region,'interest',p.interest,
      'gender',pajang_private.visible_member_gender(p.id),'avatarId',pajang_private.public_portrait_id(p.avatar,p.gender_visibility_choice),
      'similarity',rank.summary->'assessmentSimilarity','sharedTests',rank.shared_tests,
      'match',rank.summary->'answerPercent','matchCommon',rank.summary->'answerCommon',
      'activity',jsonb_build_object('kind','assessment','text','최근 활동','at',rank.at),
      'sent',exists(select from pajang_private.signals s where s.src=actor and s.dst=p.id),
      'received',exists(select from pajang_private.signals s where s.src=p.id and s.dst=actor),
      'reasons',rank.reasons) order by rank.score_group,rank.place,p.id)
    from page rank join pajang_private.people p on p.id=rank.member),'[]'::jsonb),
    'total',(select count(*)::integer from candidates),
    'next',case when (select count(*) from candidates)>p_offset+24 then p_offset+24 else null end) into output;
  return output;
end; $$;

comment on function public.pajang_assessment_matches(text,integer) is
  'Adult peers with current public evidence. Numeric ready/provisional scores precede all unknown matches across the complete paginated list. Discovery slots after five regular results use only provisional numeric scores and the scored candidate count. Stable daily ordering; no score bonuses or private factors returned.';
notify pgrst,'reload schema';
