-- 모두의 선택 피드가 뜨지 않던 SQL 오류를 고친다.
-- pajang_balance_feed 는 page CTE 안에서 정렬을 `v.at desc` 로 적었지만 그 CTE 의
-- FROM 은 이미 voters 이고, voters 가 내보내는 열 이름은 `at` 이라 별칭 v 가 없다.
-- 그래서 호출마다 `missing FROM-clause entry for table "v"` (42P01)가 났다.
-- 정렬을 voters 의 열 이름(at)으로 바로잡고, plpgsql 변수 `page` 와 CTE 이름 `page` 가
-- 겹치지 않도록 CTE 를 page_rows, 결과 변수를 items 로 바꾼다. 반환 모양과 규칙은 그대로다.
set local lock_timeout = '5s';

create or replace function public.pajang_balance_feed(p_gender text default 'all',p_side text default 'all',
  p_order text default 'latest',p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid:=pajang_private.balance_actor();
  today date:=(now() at time zone 'Asia/Seoul')::date;
  mychoice integer;
  myregion text;
  items jsonb;
  amount integer;
begin
  if p_gender is null or p_gender not in ('all','male','female')
     or p_side is null or p_side not in ('all','same','other')
     or p_order is null or p_order not in ('latest','local')
     or p_offset is null or p_offset not between 0 and 10000 then
    raise exception '필터와 정렬 기준을 확인해 주세요.' using errcode='22023';
  end if;
  select choice into mychoice from pajang_private.balance_votes
   where day=today and member=actor and not skipped;
  if p_side in ('same','other') and mychoice is null then
    raise exception '먼저 오늘의 선택을 남겨 주세요.' using errcode='42501';
  end if;
  select region into myregion from pajang_private.people where id=actor;
  with voters as (
    select v.member,v.choice,v.reason,v.at,p.name,p.region,p.interest,
      pajang_private.visible_member_gender(p.id) as gender,
      pajang_private.public_portrait_id(p.avatar,p.gender_visibility_choice) as avatar_id,
      case when p_order='local' and myregion<>'' and p.region=myregion then 1 else 0 end as local
    from pajang_private.balance_votes v join pajang_private.people p on p.id=v.member
    where v.day=today and not v.skipped and v.member<>actor
      and pajang_private.clear_pair(actor,v.member)
      and (p_gender='all' or pajang_private.visible_member_gender(p.id)=p_gender)
      and (p_side='all' or (p_side='same' and v.choice=mychoice)
        or (p_side='other' and v.choice is distinct from mychoice))
  ), counted as (
    select count(*)::int as total from voters
  ), page_rows as (
    select * from voters order by local desc,at desc,member limit 24 offset p_offset
  )
  select coalesce((select jsonb_agg(jsonb_build_object(
      'id',member,'name',name,'region',region,'interest',interest,'gender',gender,
      'avatarId',avatar_id,'choice',choice,'reason',reason,'at',at,
      'sent',exists(select from pajang_private.signals s where s.src=actor and s.dst=member),
      'received',exists(select from pajang_private.signals s where s.src=member and s.dst=actor))
    order by local desc,at desc,member) from page_rows),'[]'::jsonb),
    (select total from counted)
  into items,amount;
  return jsonb_build_object(
    'day',today,
    'questionIndex',pajang_private.balance_question_index(today),
    'mine',jsonb_build_object('choice',mychoice),
    'remaining',greatest(0,3-(select count(*) from pajang_private.signals where src=actor and day=today)),
    'items',items,'total',amount,
    'next',case when amount>p_offset+24 then p_offset+24 else null end);
end; $$;
revoke all on function public.pajang_balance_feed(text,text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.pajang_balance_feed(text,text,text,integer) to authenticated;

comment on function public.pajang_balance_feed(text,text,text,integer) is
  'Adult member lists the members who answered today''s balance with their choice index and optional one-line reason. Gender and same/other side filters, latest or same-region order, 24 per page; my own row, blocked pairs and skips are excluded.';
