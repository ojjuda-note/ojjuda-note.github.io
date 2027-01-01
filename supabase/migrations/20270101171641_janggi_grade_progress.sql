-- Personal grade is independent of monthly ladders and the six existing
-- difficulty streaks. The server serializes grades per member and links
-- every change to a single, accepted Janggi AI result.
set local lock_timeout = '5s';

create table ojjuda_game_internal.janggi_grades (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  grade smallint not null default 1 check (grade between 1 and 21),
  wins smallint not null default 0 check (wins between 0 and 2),
  losses smallint not null default 0 check (losses between 0 and 1),
  revision bigint not null default 0 check (revision >= 0),
  check (wins = 0 or losses = 0)
);

create table ojjuda_game_internal.janggi_grade_rounds (
  user_id uuid not null,
  round_id uuid not null,
  opponent smallint not null check (opponent between 1 and 21),
  prior_grade smallint not null check (prior_grade between 1 and 21),
  new_grade smallint not null check (new_grade between 1 and 21),
  revision bigint not null,
  primary key (user_id, round_id),
  foreign key (user_id, round_id)
    references ojjuda_game_internal.practice_results(user_id, round_id) on delete cascade,
  check (abs(new_grade - prior_grade) <= 1)
);

alter table ojjuda_game_internal.janggi_grades enable row level security;
alter table ojjuda_game_internal.janggi_grade_rounds enable row level security;
revoke all on table ojjuda_game_internal.janggi_grades,
  ojjuda_game_internal.janggi_grade_rounds from public, anon, authenticated;

-- Only this routine may change a private grade. p_owner also guards a
-- delayed retry after the signed-in account changes on a shared device.
create function ojjuda_game_internal.janggi_grade_result(
  p_owner uuid, p_round uuid, p_outcome text, p_grade integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  progress ojjuda_game_internal.janggi_grades%rowtype;
  receipt ojjuda_game_internal.janggi_grade_rounds%rowtype;
  bucket text;
  existing boolean;
  result jsonb := '{"ok":true}'::jsonb;
  before_grade integer;
begin
  if actor is null or actor is distinct from p_owner or
      not exists(select 1 from public.profiles where id = actor) then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if public.is_banned(actor) then
    raise exception 'banned' using errcode = '42501';
  end if;
  if p_round is null and p_outcome is null and p_grade is null then
    select * into progress from ojjuda_game_internal.janggi_grades where user_id = actor;
  else
    if p_round is null or p_outcome is null or p_outcome not in ('win','loss','draw')
       or p_grade is null or p_grade not between 1 and 21 then
      raise exception 'invalid_janggi_result' using errcode = '22023';
    end if;
    bucket := case when p_grade <= 4 then 'easy' when p_grade <= 8 then 'normal'
      when p_grade <= 12 then 'hard_exact' when p_grade <= 15 then 'pro'
      when p_grade <= 18 then 'master' else 'grandmaster' end;

    -- Use the original RPC's round lock, including for old clients and
    -- past paid rounds. Never upgrade an already-recorded legacy result.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_round::text,0));
    existing := exists(select 1 from ojjuda_game_internal.practice_results
      where user_id = actor and round_id = p_round);
    insert into ojjuda_game_internal.janggi_grades(user_id) values(actor)
      on conflict (user_id) do nothing;
    select * into strict progress from ojjuda_game_internal.janggi_grades
      where user_id = actor for update;
    result := ojjuda_game_internal.record_practice_game_result(
      'janggi', p_round, p_outcome, bucket)::jsonb;
    if result->>'ok' is distinct from 'true' then
      raise exception 'result_not_saved';
    end if;
    if existing then
      select * into receipt from ojjuda_game_internal.janggi_grade_rounds
        where user_id = actor and round_id = p_round;
      if found and receipt.opponent <> p_grade then
        raise exception 'result_already_recorded';
      end if;
    elsif (result->>'ranked') is distinct from 'false' then
      before_grade := progress.grade;
      -- A win three or more steps up advances a single grade immediately.
      -- A lower-rated win clears losses without advancing the counter.
      -- A draw preserves both counters. Dates never enter the calculation.
      if p_outcome = 'win' then
        progress.losses := 0;
        if p_grade >= progress.grade then
          progress.wins := progress.wins + 1;
          if p_grade >= progress.grade + 3 or progress.wins = 3 then
            progress.grade := least(21, progress.grade + 1);
            progress.wins := 0;
          end if;
        end if;
      elsif p_outcome = 'loss' then
        progress.wins := 0;
        progress.losses := progress.losses + 1;
        if progress.losses = 2 then
          progress.grade := greatest(1, progress.grade - 1);
          progress.losses := 0;
        end if;
      end if;
      update ojjuda_game_internal.janggi_grades
        set grade = progress.grade, wins = progress.wins, losses = progress.losses,
            revision = progress.revision + 1
        where user_id = actor returning * into progress;
      insert into ojjuda_game_internal.janggi_grade_rounds
        (user_id,round_id,opponent,prior_grade,new_grade,revision)
        values (actor,p_round,p_grade,before_grade,progress.grade,progress.revision)
        returning * into receipt;
    end if;
  end if;
  return result || jsonb_build_object(
    'progress', jsonb_build_object('grade',coalesce(progress.grade,1),
      'wins',coalesce(progress.wins,0), 'losses',coalesce(progress.losses,0),
      'revision',coalesce(progress.revision,0)),
    'change', case when receipt.new_grade <> receipt.prior_grade then
      jsonb_build_object('from',receipt.prior_grade,'to',receipt.new_grade,'revision',receipt.revision)
      || case when receipt.new_grade > receipt.prior_grade and receipt.opponent >= receipt.prior_grade + 3
         then '{"instant":true}'::jsonb else '{}'::jsonb end end,
    'counted', receipt.revision is not null);
end;
$$;

create function public.get_janggi_grade(p_owner uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select ojjuda_game_internal.janggi_grade_result(p_owner, null, null, null);
$$;
create function public.record_janggi_grade_result(
  p_owner uuid, p_round uuid, p_outcome text, p_grade integer
) returns jsonb language sql security invoker set search_path = '' as $$
  select ojjuda_game_internal.janggi_grade_result(p_owner, p_round, p_outcome, p_grade);
$$;
revoke all on function ojjuda_game_internal.janggi_grade_result(uuid,uuid,text,integer),
  public.get_janggi_grade(uuid), public.record_janggi_grade_result(uuid,uuid,text,integer)
  from public, anon, authenticated;
grant execute on function ojjuda_game_internal.janggi_grade_result(uuid,uuid,text,integer),
  public.get_janggi_grade(uuid), public.record_janggi_grade_result(uuid,uuid,text,integer)
  to authenticated;
