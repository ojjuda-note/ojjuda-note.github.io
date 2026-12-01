-- December's final event prizes consume the same immutable monthly winners as
-- the leaderboard. The shared month_start function owns the Korean cutoff.
-- October/November results, awards, receipts and all delivery rules stay intact.
begin;
set local lock_timeout='5s';

create or replace function ojjuda_rewards_internal.capture_month_end()
returns jsonb language plpgsql set search_path=pg_catalog as $$
declare
 captured timestamptz:=statement_timestamp();
 month_day constant date:=date '2026-12-01';
 month_end timestamptz:=ojjuda_ranking_internal.month_start(date '2027-01-01');
 snapshot ojjuda_ranking_internal.archives%rowtype;
 cfg ojjuda_rewards_internal.policy%rowtype;
 winner record; recipient uuid; why text; award uuid; recipient_phone text;
 recorded integer:=0;
begin
 -- The announced event ends with December 2026. A late December archive may
 -- still be processed after January starts; January's rankings never qualify.
 if captured<month_end then
  return jsonb_build_object('skipped','month_not_closed','month',month_day,'cutoff',month_end);
 end if;
 perform pg_advisory_xact_lock(hashtextextended('ojjuda-monthly-game-rewards',0));
 select * into snapshot from ojjuda_ranking_internal.archives where month_start=month_day;
 if not found then
  return jsonb_build_object('skipped','archive_pending','month',month_day,'cutoff',month_end);
 end if;
 select * into strict cfg from ojjuda_rewards_internal.policy where singleton for update;
 -- The archive contains the complete game's catalog at closure. Do not query
 -- a second candidate list, recalculate scores or apply a viewer's block list.
 for winner in
  select x.key as game,nullif(x.value->>'_userId','')::uuid as user_id,
   coalesce(x.value->>'nick','손님') as nickname,(x.value->>'score')::bigint as score
  from jsonb_each(snapshot.winners) x
  where jsonb_typeof(x.value)='object' and (x.value->>'score')::bigint>0
  order by x.key
 loop
  if exists(select 1 from ojjuda_rewards_internal.monthly_results
   where month_start=month_day and game=winner.game) then continue; end if;
  why:=ojjuda_rewards_internal.exclusion_reason(winner.user_id); award:=null;
  -- An account can disappear after its immutable winner was recorded. Keep its
  -- saved label/score, but never insert a deleted auth UUID or promote a runner-up.
  select u.id into recipient from auth.users u where u.id=winner.user_id for key share;
  if recipient is null then why:=coalesce(why,'unconfirmed_member'); end if;
  if why is null then
   select ojjuda_rewards_internal.phone_hash(phone_number) into recipient_phone
    from ojjuda_account_internal.member_identity where user_id=recipient;
   insert into ojjuda_rewards_internal.awards
    (award_key,kind,recipient_id,recipient_phone_hash,amount,game,month_start,status,status_reason)
    values('monthly:'||month_day||':'||winner.game,'monthly_game',recipient,recipient_phone,
     cfg.monthly_amount,winner.game,month_day,'awaiting_coupon','coupon_upload_required') returning id into award;
  end if;
  insert into ojjuda_rewards_internal.monthly_results
   (month_start,game,winner_id,winner_label,score,captured_at,award_id,reason)
   values(month_day,winner.game,recipient,winner.nickname,winner.score,snapshot.captured_at,award,
    coalesce(why,'awaiting_coupon'));
  recorded:=recorded+1;
 end loop;
 return jsonb_build_object('recorded_games',recorded,'month',month_day,'cutoff',snapshot.ends_at);
end;
$$;

-- CREATE OR REPLACE retains the existing postgres-only execute grant. Only the
-- reward collector's schedule changes; the archive and delivery jobs do not.
do $schedule$
begin
 if exists(select 1 from pg_extension where extname='pg_cron') then
  perform cron.schedule('ojjuda_month_end_reward_snapshot','10 * * * *',
   'select ojjuda_rewards_internal.capture_month_end();');
 end if;
end;
$schedule$;
commit;
