-- Closed months show the recorded monthly settlement when one exists.
-- This is a read-only projection: prize selection, delivery, calendars and the
-- immutable ranking archive remain unchanged. Existing access checks still run.
begin;
set local lock_timeout='5s';

create or replace function ojjuda_ranking_internal.history(p_games text[],p_month date default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();v_now timestamptz:=statement_timestamp();v_current date;
 v_month date;v_first date;v_games text[]:=ojjuda_ranking_internal.allowed_games(p_games);v_leaders jsonb:='{}';
 v_live jsonb;v_months jsonb:='[]';v_row record;v_visible jsonb;
 v_pending boolean:=false;v_row_pending boolean;v_has boolean;v_pending_games text[]:='{}';
begin
 v_current:=ojjuda_ranking_internal.month_key(v_now);
 select first_month into v_first from ojjuda_ranking_internal.settings where singleton;
 v_month:=coalesce(p_month,v_current);
 if not isfinite(v_month) or extract(day from v_month)<>1 or v_month>v_current then raise exception 'invalid_month' using errcode='22023';end if;
 if v_month<v_first then raise exception 'month_unavailable' using errcode='22023';end if;
 if v_month=v_current then v_live:=ojjuda_ranking_internal.leaders(v_games);end if;

 for v_row in
  select d::date as ranking_month,a.winners,s.winners as settled
  from generate_series(v_first::timestamp,v_current::timestamp,interval '1 month') d
  left join ojjuda_ranking_internal.archives a on a.month_start=d::date
  left join lateral (
   select jsonb_object_agg(r.game,jsonb_build_object(
    'nick',coalesce(p.nickname,r.winner_label,'회원'),
    'score',r.score,'_userId',r.winner_id,
    'source','monthly_result','resultSource','monthly_settlement',
    'capturedAt',r.captured_at,
    'rewardStatus',case
     when w.id is null then 'not_awarded'
     -- An existing but mismatched award does not prove payment or nonpayment.
     when w.kind is distinct from 'monthly_game'
      or w.recipient_id is distinct from r.winner_id
      or w.month_start is distinct from r.month_start or w.game is distinct from r.game then 'unknown'
     when w.status='sent' then 'sent'
     when w.status in('awaiting_provider','awaiting_coupon','ready','sending') then 'pending'
     when w.status in('blocked','failed') then 'not_awarded'
     else 'unknown' end
   )) as winners
   from ojjuda_rewards_internal.monthly_results r
   left join public.profiles p on p.id=r.winner_id
   left join ojjuda_rewards_internal.awards w on w.id=r.award_id
   where r.month_start=d::date and d::date<v_current and r.game=any(v_games)
  ) s on true
  order by d desc
 loop
  v_row_pending:=v_row.ranking_month<v_current and v_row.winners is null and v_row.settled is null;
  if v_row.ranking_month=v_current then
   v_visible:=v_live;
  elsif v_row_pending then
   v_visible:=null;
  else
   select coalesce(jsonb_object_agg(x.key,case when x.value='null'::jsonb then x.value
    else x.value||jsonb_build_object('resultSource','ranking_archive') end),'{}'::jsonb)
   into v_visible from jsonb_each(coalesce(v_row.winners,'{}'::jsonb)) x
   where x.key=any(v_games);
   -- Replace the entire record. Another player's archived stage, difficulty or
   -- opponent count must never be attached to the settlement winner.
   v_visible:=ojjuda_ranking_internal.visible_winners(
    v_visible||coalesce(v_row.settled,'{}'::jsonb),v_games,actor);
  end if;
  if v_row.ranking_month=v_month then
   v_leaders:=coalesce(v_visible,'{}'::jsonb);v_pending:=v_row_pending;
   if v_row.ranking_month<v_current and v_row.winners is null then
    select coalesce(array_agg(g order by g),'{}'::text[]) into v_pending_games
    from unnest(v_games) g where not coalesce(v_row.settled,'{}'::jsonb)?g;
   end if;
  end if;
  v_has:=case when v_visible is null then null else exists(select 1 from jsonb_each(v_visible) x where x.value<>'null'::jsonb) end;
  v_months:=v_months||jsonb_build_array(jsonb_build_object('month',to_char(v_row.ranking_month,'YYYY-MM'),
   'hasRecords',v_has,'pending',v_row_pending));
 end loop;
 return jsonb_build_object('month',to_char(v_month,'YYYY-MM'),'currentMonth',to_char(v_current,'YYYY-MM'),
  'startsAt',ojjuda_ranking_internal.month_start(v_month),
  'endsAt',ojjuda_ranking_internal.month_start((v_month+interval '1 month')::date),
  'closed',v_month<v_current,'pending',v_pending,'pendingGames',v_pending_games,'months',v_months,'leaders',v_leaders);
end;
$$;

-- CREATE OR REPLACE preserves the existing owner and grants. No new public
-- endpoint or private-table privilege is introduced.
notify pgrst,'reload schema';
commit;
