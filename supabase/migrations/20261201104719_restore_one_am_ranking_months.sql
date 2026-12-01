-- Restore one consistent 01:00 Korea-time ranking period and original archives.
-- Remove only the three proven midnight copies, retaining a private undo record.
begin;
set local lock_timeout='5s';
do $lock$
begin
 if current_setting('transaction_isolation')<>'read committed' then
  raise exception 'archive_requires_read_committed' using errcode='25001';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('ojjuda-game-monthly-archive',0));
end;
$lock$;
lock table ojjuda_guest_internal.scores,ojjuda_guest_internal.spot_clears,
 ojjuda_photo_internal.game_clears in share mode;
lock table ojjuda_ranking_internal.guest_peaks,ojjuda_ranking_internal.picture_clears,
 ojjuda_ranking_internal.archives in access exclusive mode;

-- Full source/copy rows make this projection repair independently reversible.
-- No user-facing role may read these private identities or mutate this audit.
create table if not exists ojjuda_ranking_internal.midnight_picture_copy_removals (
 month_start date not null check(month_start=date '2026-12-01'),
 game text not null check(game='photo_ttang'),
 actor_key text not null,
 stage_key text not null,
 row_before jsonb not null check(jsonb_typeof(row_before)='object'),
 original_row jsonb not null check(jsonb_typeof(original_row)='object'),
 removed_at timestamptz not null default clock_timestamp(),
 primary key(month_start,game,actor_key,stage_key),
 check(row_before->>'month_start'='2026-12-01'),
 check(original_row->>'month_start'='2026-11-01')
);
alter table ojjuda_ranking_internal.midnight_picture_copy_removals enable row level security;
revoke all on ojjuda_ranking_internal.midnight_picture_copy_removals from public,anon,authenticated,service_role;

do $copies$
declare v_invalid integer;v_copies integer;v_originals integer;v_saved integer;v_removed integer;
begin
 if exists(select 1 from ojjuda_ranking_internal.guest_peaks
  where month_start<>date_trunc('month',(achieved_at at time zone 'Asia/Seoul')-interval '1 hour')::date) then
  raise exception 'unexpected_guest_month_boundary_records';
 end if;
 select count(*) into v_invalid from ojjuda_ranking_internal.picture_clears
  where month_start<>date_trunc('month',(achieved_at at time zone 'Asia/Seoul')-interval '1 hour')::date;
 select count(*) into v_saved from ojjuda_ranking_internal.midnight_picture_copy_removals;
 if v_invalid=0 and v_saved=3 then return;end if;
 if v_invalid<>3 or v_saved not in(0,3) then raise exception 'expected_three_midnight_picture_copies';end if;
 select count(*) into v_copies from ojjuda_ranking_internal.picture_clears d
  where d.month_start=date '2026-12-01' and d.game='photo_ttang'
   and d.achieved_at>=timestamptz '2026-11-30 15:00:00Z' and d.achieved_at<timestamptz '2026-11-30 16:00:00Z';
 select count(*) into v_originals from ojjuda_ranking_internal.picture_clears d
  join ojjuda_ranking_internal.picture_clears original on original.month_start=date '2026-11-01'
   and to_jsonb(original)-'month_start'=to_jsonb(d)-'month_start'
  where d.month_start=date '2026-12-01' and d.game='photo_ttang'
   and d.achieved_at>=timestamptz '2026-11-30 15:00:00Z' and d.achieved_at<timestamptz '2026-11-30 16:00:00Z';
 if v_copies<>3 or v_originals<>3 then raise exception 'midnight_copy_original_mismatch';end if;
 insert into ojjuda_ranking_internal.midnight_picture_copy_removals
  (month_start,game,actor_key,stage_key,row_before,original_row)
 select d.month_start,d.game,d.actor_key,d.stage_key,to_jsonb(d),to_jsonb(original)
 from ojjuda_ranking_internal.picture_clears d
 join ojjuda_ranking_internal.picture_clears original on original.month_start=date '2026-11-01'
  and to_jsonb(original)-'month_start'=to_jsonb(d)-'month_start'
 where d.month_start=date '2026-12-01' and d.game='photo_ttang'
  and d.achieved_at>=timestamptz '2026-11-30 15:00:00Z' and d.achieved_at<timestamptz '2026-11-30 16:00:00Z'
 on conflict(month_start,game,actor_key,stage_key) do nothing;
 if (select count(*) from ojjuda_ranking_internal.midnight_picture_copy_removals)<>3
  or exists(select 1 from ojjuda_ranking_internal.midnight_picture_copy_removals a
   where not exists(select 1 from ojjuda_ranking_internal.picture_clears d where to_jsonb(d)=a.row_before)
    or not exists(select 1 from ojjuda_ranking_internal.picture_clears original where to_jsonb(original)=a.original_row)) then
  raise exception 'midnight_copy_audit_mismatch';
 end if;
 delete from ojjuda_ranking_internal.picture_clears d
 using ojjuda_ranking_internal.midnight_picture_copy_removals a
 where to_jsonb(d)=a.row_before;
 get diagnostics v_removed=row_count;
 if v_removed<>3 then raise exception 'midnight_copy_removal_count_mismatch';end if;
end;
$copies$;

alter table ojjuda_ranking_internal.guest_peaks drop constraint guest_peaks_check;
alter table ojjuda_ranking_internal.picture_clears drop constraint picture_clears_check;
alter table ojjuda_ranking_internal.archives drop constraint archives_check,drop constraint archives_check1;
create or replace function ojjuda_ranking_internal.month_key(p_at timestamptz)
returns date language sql immutable strict parallel safe set search_path='' as $$
 select date_trunc('month',(p_at at time zone 'Asia/Seoul')-interval '1 hour')::date;
$$;
create or replace function ojjuda_ranking_internal.month_start(p_month date)
returns timestamptz language sql immutable strict parallel safe set search_path='' as $$
 select (p_month::timestamp+interval '1 hour') at time zone 'Asia/Seoul';
$$;
alter table ojjuda_ranking_internal.guest_peaks add constraint guest_peaks_check
 check(month_start=ojjuda_ranking_internal.month_key(achieved_at));
alter table ojjuda_ranking_internal.picture_clears add constraint picture_clears_check
 check(month_start=ojjuda_ranking_internal.month_key(achieved_at));
alter table ojjuda_ranking_internal.archives add constraint archives_check
 check(starts_at=ojjuda_ranking_internal.month_start(month_start)),
 add constraint archives_check1 check(ends_at=ojjuda_ranking_internal.month_start((month_start+interval '1 month')::date));
do $boundaries$
begin
 if ojjuda_ranking_internal.month_start(date '2026-11-01')<>timestamptz '2026-10-31 16:00:00Z'
  or ojjuda_ranking_internal.month_start(date '2026-12-01')<>timestamptz '2026-11-30 16:00:00Z'
  or ojjuda_ranking_internal.month_key(timestamptz '2026-11-30 15:59:59.999999Z')<>date '2026-11-01'
  or ojjuda_ranking_internal.month_key(timestamptz '2026-11-30 16:00:00Z')<>date '2026-12-01' then
  raise exception 'one_am_ranking_boundary_mismatch';
 end if;
end;
$boundaries$;

-- All closed months read the original archive only. The private midnight
-- correction remains available for audit but has no public display effect.
CREATE OR REPLACE FUNCTION ojjuda_ranking_internal.history(p_games text[], p_month date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid();v_now timestamptz:=statement_timestamp();v_current date;
 v_month date;v_first date;v_games text[]:=ojjuda_ranking_internal.allowed_games(p_games);v_leaders jsonb:='{}';
 v_live jsonb;v_months jsonb:='[]';v_row record;v_visible jsonb;
 v_pending boolean:=false;v_has boolean;
begin
 v_current:=ojjuda_ranking_internal.month_key(v_now);
 select first_month into v_first from ojjuda_ranking_internal.settings where singleton;
 v_month:=coalesce(p_month,v_current);
 if not isfinite(v_month) or extract(day from v_month)<>1 or v_month>v_current then raise exception 'invalid_month' using errcode='22023';end if;
 if v_month<v_first then raise exception 'month_unavailable' using errcode='22023';end if;
 if v_month=v_current then v_live:=ojjuda_ranking_internal.leaders(v_games);v_leaders:=v_live;
 else
  select a.winners into v_visible from ojjuda_ranking_internal.archives a where a.month_start=v_month;
  if found then v_leaders:=ojjuda_ranking_internal.visible_winners(v_visible,v_games,actor);
  else v_pending:=true;end if;
 end if;
 for v_row in select d::date as ranking_month,a.winners from generate_series(v_first::timestamp,v_current::timestamp,interval '1 month') d
  left join ojjuda_ranking_internal.archives a on a.month_start=d::date order by d desc loop
  v_visible:=case when v_row.ranking_month=v_current then v_live when v_row.winners is not null
   then ojjuda_ranking_internal.visible_winners(v_row.winners,v_games,actor) else null end;
  v_has:=case when v_visible is null then null else exists(select 1 from jsonb_each(v_visible) x where x.value<>'null'::jsonb) end;
  v_months:=v_months||jsonb_build_array(jsonb_build_object('month',to_char(v_row.ranking_month,'YYYY-MM'),
   'hasRecords',v_has,'pending',v_row.ranking_month<v_current and v_row.winners is null));
 end loop;
 return jsonb_build_object('month',to_char(v_month,'YYYY-MM'),'currentMonth',to_char(v_current,'YYYY-MM'),
  'startsAt',ojjuda_ranking_internal.month_start(v_month),
  'endsAt',ojjuda_ranking_internal.month_start((v_month+interval '1 month')::date),
  'closed',v_month<v_current,'pending',v_pending,'months',v_months,'leaders',v_leaders);
end;
$function$;

-- Future rewards already read this same immutable archive and obtain their
-- cutoff from month_start(2027-01-01), which is now 01:00 KST as well.
do $schedule$
begin
 if exists(select 1 from pg_extension where extname='pg_cron') then
  perform cron.schedule('ojjuda_game_monthly_archive','0 16 $ * *','select ojjuda_ranking_internal.close_due_months();');
 end if;
end;
$schedule$;
notify pgrst,'reload schema';
commit;
