-- 개미 사냥(ant): 한 판에서 쫓아낸 개미 수를 오락실 월간 게임 순위에 기록한다.
-- 기존 제출 경로의 검증·쿨다운·영수증·보상·권한은 그대로 두고, 게임 목록과
-- 점수 상한, 순위 카탈로그에 'ant'만 추가한다.
begin;
set local lock_timeout='5s';

do $migration$
declare
  definition text;
  updated text;
begin
  -- 1) 개인 최고 점수 게임의 점수 상한(이 값이 있으면 일간·월간 점수판 대상이다).
  --    한 판 155초에 도달 가능한 처치 수보다 넉넉하고, 비정상 값은 잘라 낸다.
  --    운영 DB의 score_limit은 검색 CASE(`WHEN p_game='spot' THEN 6`) 형태라 그 표기를 따른다.
  definition:=pg_get_functiondef('ojjuda_guest_internal.score_limit(text)'::regprocedure);
  if position('''ant''' in definition)=0 then
    updated:=regexp_replace(definition,
      '(when[[:space:]]+p_game[[:space:]]*=[[:space:]]*''spot''[[:space:]]+then[[:space:]]+6)',
      'WHEN p_game=''ant'' THEN 200000 \1','i');
    if updated=definition then raise exception 'Expected score limit anchor missing'; end if;
    execute updated;
  end if;

  -- 2) 오락실 한 판 제출 RPC가 새 게임 id를 받아들인다.
  definition:=pg_get_functiondef('ojjuda_guest_internal.submit_arcade_round(text,integer,uuid,timestamptz,text,uuid)'::regprocedure);
  if position('''ant''' in definition)=0 then
    updated:=replace(definition,
      '''breakout'',''chacha_rush'',''mines'',''solitaire'')',
      '''breakout'',''chacha_rush'',''mines'',''solitaire'',''ant'')');
    if updated=definition then raise exception 'Expected arcade round game list missing'; end if;
    execute updated;
  end if;

  -- 3) 이번 달 1위 조회와 월말 보관 집계 목록에 게임을 넣는다.
  definition:=pg_get_functiondef('ojjuda_ranking_internal.catalog()'::regprocedure);
  if position('''ant''' in definition)=0 then
    updated:=replace(definition,'''mines''','''mines'',''ant''');
    if updated=definition then raise exception 'Expected ranking catalog entry missing'; end if;
    execute updated;
  end if;
end;
$migration$;

-- 4) game_scores 허용 게임 목록에 'ant'를 더한다. 기존 행은 모두 그대로 유효하다.
do $constraint$
declare
  constraint_definition text;
  updated text;
begin
  select pg_get_constraintdef(oid) into constraint_definition from pg_constraint
   where conrelid='public.game_scores'::regclass and conname='game_scores_game_check';
  if constraint_definition is null then raise exception 'Missing game score constraint'; end if;
  if position('''ant''' in constraint_definition)=0 then
    updated:=replace(constraint_definition,'''mines''::text','''ant''::text, ''mines''::text');
    if updated=constraint_definition then raise exception 'Unexpected game score constraint'; end if;
    alter table public.game_scores drop constraint game_scores_game_check;
    execute 'alter table public.game_scores add constraint game_scores_game_check '||updated;
  end if;
end;
$constraint$;

notify pgrst,'reload schema';
commit;
