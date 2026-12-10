-- From December 2026, ranking periods follow Korea's calendar-month midnight.
-- Retain the frozen October/November archives and original source buckets.
begin;
set local lock_timeout='5s';

-- Drain the existing capture paths before changing their shared month helpers.
lock table ojjuda_guest_internal.scores,ojjuda_guest_internal.spot_clears,
 ojjuda_photo_internal.game_clears in share mode;
lock table ojjuda_ranking_internal.guest_peaks,ojjuda_ranking_internal.picture_clears,
 ojjuda_ranking_internal.archives in access exclusive mode;

alter table ojjuda_ranking_internal.guest_peaks drop constraint guest_peaks_check;
alter table ojjuda_ranking_internal.picture_clears drop constraint picture_clears_check;
alter table ojjuda_ranking_internal.archives drop constraint archives_check,drop constraint archives_check1;

create or replace function ojjuda_ranking_internal.month_key(p_at timestamptz)
returns date language sql immutable strict parallel safe set search_path='' as $$
 select date_trunc('month',p_at at time zone 'Asia/Seoul')::date;
$$;
create or replace function ojjuda_ranking_internal.month_start(p_month date)
returns timestamptz language sql immutable strict parallel safe set search_path='' as $$
 select p_month::timestamp at time zone 'Asia/Seoul';
$$;

-- Legacy buckets remain valid only through November. New December+ buckets
-- must agree with the calendar month; late historical submissions may use it too.
alter table ojjuda_ranking_internal.guest_peaks add constraint guest_peaks_check check(
 month_start=ojjuda_ranking_internal.month_key(achieved_at)
 or (month_start<date '2026-12-01' and month_start=
  date_trunc('month',(achieved_at at time zone 'Asia/Seoul')-interval '1 hour')::date));
alter table ojjuda_ranking_internal.picture_clears add constraint picture_clears_check check(
 month_start=ojjuda_ranking_internal.month_key(achieved_at)
 or (month_start<date '2026-12-01' and month_start=
  date_trunc('month',(achieved_at at time zone 'Asia/Seoul')-interval '1 hour')::date));
alter table ojjuda_ranking_internal.archives add constraint archives_check check(
 starts_at=case when month_start<date '2026-12-01'
  then (month_start::timestamp+interval '1 hour') at time zone 'Asia/Seoul'
  else ojjuda_ranking_internal.month_start(month_start) end),
 add constraint archives_check1 check(
 ends_at=case when month_start<date '2026-12-01'
  then ((month_start+interval '1 month')::timestamp+interval '1 hour') at time zone 'Asia/Seoul'
  else ojjuda_ranking_internal.month_start((month_start+interval '1 month')::date) end);

-- Only proven completions from Dec 1 00:00-00:59 KST are copied. The original
-- calendar ledgers also recover a stage that November's unique key had deduped.
with completions as (
 select game,actor_key,user_id,guest_hash,stage_key,achieved_at
 from ojjuda_ranking_internal.picture_clears
 where month_start=date '2026-11-01'
  and achieved_at>=timestamptz '2026-11-30 15:00:00Z' and achieved_at<timestamptz '2026-11-30 16:00:00Z'
 union all
 select 'spot',actor_key,user_id,guest_hash,stage::text,achieved_at
 from ojjuda_guest_internal.spot_clears
 where month_start=date '2026-12-01'
  and achieved_at>=timestamptz '2026-11-30 15:00:00Z' and achieved_at<timestamptz '2026-11-30 16:00:00Z'
 union all
 select 'photo_ttang','member:'||c.user_id::text,c.user_id,null,c.stage_key,c.cleared_at
 from ojjuda_photo_internal.game_clears c join public.profiles p on p.id=c.user_id
 where c.month_start=date '2026-12-01'
  and c.cleared_at>=timestamptz '2026-11-30 15:00:00Z' and c.cleared_at<timestamptz '2026-11-30 16:00:00Z'
), earliest as (
 select distinct on(game,actor_key,stage_key) * from completions
 order by game,actor_key,stage_key,achieved_at
)
insert into ojjuda_ranking_internal.picture_clears as saved(game,actor_key,user_id,guest_hash,stage_key,month_start,achieved_at)
 select game,actor_key,user_id,guest_hash,stage_key,date '2026-12-01',achieved_at from earliest
on conflict(game,actor_key,month_start,stage_key) do update
 set achieved_at=least(saved.achieved_at,excluded.achieved_at)
 where excluded.achieved_at<saved.achieved_at;

-- Daily guest bests retain a lower December attempt even if November's greater
-- monthly peak masked it. Merge exact saved values; never infer a missing score.
with peaks as (
 select game,guest_hash,score,achieved_at from ojjuda_ranking_internal.guest_peaks
 where month_start=date '2026-11-01'
  and achieved_at>=timestamptz '2026-11-30 15:00:00Z' and achieved_at<timestamptz '2026-11-30 16:00:00Z'
 union all
 select game,guest_hash,score,achieved_at from ojjuda_guest_internal.scores
 where day=date '2026-12-01'
  and achieved_at>=timestamptz '2026-11-30 15:00:00Z' and achieved_at<timestamptz '2026-11-30 16:00:00Z'
), best as (
 select distinct on(game,guest_hash) * from peaks order by game,guest_hash,score desc,achieved_at
)
insert into ojjuda_ranking_internal.guest_peaks as saved(month_start,game,guest_hash,score,achieved_at)
 select date '2026-12-01',game,guest_hash,score,achieved_at from best
on conflict(month_start,game,guest_hash) do update set
 score=greatest(saved.score,excluded.score),
 achieved_at=case when excluded.score>saved.score then excluded.achieved_at
  when excluded.score=saved.score then least(saved.achieved_at,excluded.achieved_at) else saved.achieved_at end
 where excluded.score>saved.score or (excluded.score=saved.score and excluded.achieved_at<saved.achieved_at);

-- Other games query immutable event timestamps, so the new period bounds include
-- their first-hour December records without moving or rewriting source records.
do $schedule$
begin
 if exists(select 1 from pg_extension where extname='pg_cron') then
  perform cron.schedule('ojjuda_game_monthly_archive','0 15 $ * *','select ojjuda_ranking_internal.close_due_months();');
 end if;
end;
$schedule$;

notify pgrst,'reload schema';
commit;
