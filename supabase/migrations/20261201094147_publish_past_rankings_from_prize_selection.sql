-- Publish October/November using the recorded prize-selection snapshot only.
-- No 01:00 archived score is reused in these two months; all ledgers stay intact.
begin;
set local lock_timeout='5s';
create or replace function ojjuda_ranking_internal.history(p_games text[],p_month date default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();v_now timestamptz:=statement_timestamp();v_current date;
 v_month date;v_first date;v_games text[]:=ojjuda_ranking_internal.allowed_games(p_games);v_leaders jsonb:='{}';
 v_live jsonb;v_months jsonb:='[]';v_row record;v_visible jsonb;v_paid jsonb;v_operator jsonb;v_record jsonb;
 v_game text;v_ojjuda uuid;v_pending boolean:=false;v_row_pending boolean;v_has boolean;v_selected boolean;
begin
 v_current:=ojjuda_ranking_internal.month_key(v_now);
 select first_month into v_first from ojjuda_ranking_internal.settings where singleton;
 v_month:=coalesce(p_month,v_current);
 if not isfinite(v_month) or extract(day from v_month)<>1 or v_month>v_current then raise exception 'invalid_month' using errcode='22023';end if;
 if v_month<v_first then raise exception 'month_unavailable' using errcode='22023';end if;
 select p.id into v_ojjuda from public.profiles p join auth.users u on u.id=p.id
  where p.nickname='ojjuda' and not coalesce(u.is_anonymous,false);
 if v_month=v_current then v_live:=ojjuda_ranking_internal.leaders(v_games);end if;
 for v_row in select d::date as ranking_month,a.month_start is not null as has_archive,
   case when d::date>date '2026-11-01' then a.winners end as winners
  from generate_series(v_first::timestamp,v_current::timestamp,interval '1 month') d
  left join ojjuda_ranking_internal.archives a on a.month_start=d::date order by d desc loop
  v_row_pending:=v_row.ranking_month<v_current and not v_row.has_archive;
  if v_row.ranking_month=v_current then v_visible:=v_live;
  elsif v_row.ranking_month<=date '2026-11-01' then
   select exists(select 1 from ojjuda_rewards_internal.monthly_results r
    where r.month_start=v_row.ranking_month and r.game=any(v_games)) into v_selected;
   v_row_pending:=not(v_row.has_archive or v_selected);
   if v_row_pending then v_visible:=null;
   else
    select coalesce(jsonb_object_agg(r.game,jsonb_build_object(
     'nick',coalesce(p.nickname,r.winner_label,'탈퇴 회원'),'score',r.score,'_userId',r.winner_id)),'{}'::jsonb)
    into v_paid from ojjuda_rewards_internal.monthly_results r
    join ojjuda_rewards_internal.awards a on a.id=r.award_id and a.kind='monthly_game'
     and a.month_start=r.month_start and a.game=r.game and a.recipient_id is not distinct from r.winner_id
     and a.status='sent' and a.delivery_channel='private_message' and a.sent_at is not null
    join ojjuda_rewards_internal.coupon_deliveries c on c.award_id=a.id
     and a.provider_receipt ~ '^message:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and (c.message_id is null or a.provider_receipt='message:'||c.message_id::text)
    left join public.profiles p on p.id=r.winner_id
    where r.month_start=v_row.ranking_month and r.game=any(v_games);
    select coalesce(jsonb_object_agg(r.game,jsonb_build_object('nick','ojjuda','score',r.score)),'{}'::jsonb)
    into v_operator from ojjuda_rewards_internal.monthly_results r
    where r.month_start=v_row.ranking_month and r.game=any(v_games) and r.winner_id=v_ojjuda;
    v_visible:='{}'::jsonb;
    foreach v_game in array v_games loop
     if v_paid?v_game then
      -- A hidden verified recipient is not replaced with another display entry.
      v_record:=ojjuda_ranking_internal.visible_winners(v_paid,array[v_game],actor)->v_game;
     elsif v_ojjuda is not null and (
      exists(select 1 from public.user_private u where u.user_id=v_ojjuda and u.banned_until>now())
      or (v_game in('onecard','bang','tank','matgo','poker','roulette') and public.blocked_between(actor,v_ojjuda))) then
      v_record:='null'::jsonb;
     elsif v_operator?v_game then
      v_record:=(v_operator->v_game)||jsonb_build_object('me',coalesce(v_ojjuda=actor,false));
     else
      v_record:=jsonb_build_object('nick','ojjuda','score',null,'manualDisplay',true,'me',coalesce(v_ojjuda=actor,false));
     end if;
     v_visible:=v_visible||jsonb_build_object(v_game,v_record);
    end loop;
   end if;
  elsif v_row_pending then v_visible:=null;
  else v_visible:=ojjuda_ranking_internal.visible_winners(v_row.winners,v_games,actor);
  end if;
  if v_row.ranking_month=v_month then v_leaders:=coalesce(v_visible,'{}'::jsonb);v_pending:=v_row_pending;end if;
  v_has:=case when v_visible is null then null else exists(select 1 from jsonb_each(v_visible) x where x.value<>'null'::jsonb) end;
  v_months:=v_months||jsonb_build_array(jsonb_build_object('month',to_char(v_row.ranking_month,'YYYY-MM'),
   'hasRecords',v_has,'pending',v_row_pending));
 end loop;
 return jsonb_build_object('month',to_char(v_month,'YYYY-MM'),'currentMonth',to_char(v_current,'YYYY-MM'),
  'startsAt',ojjuda_ranking_internal.month_start(v_month),
  'endsAt',ojjuda_ranking_internal.month_start((v_month+interval '1 month')::date),
  'closed',v_month<v_current,'pending',v_pending,'months',v_months,'leaders',v_leaders);
end;
$$;
notify pgrst,'reload schema';
commit;
