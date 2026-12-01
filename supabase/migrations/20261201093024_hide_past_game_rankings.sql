-- Hide past ranking views without reading or changing the stored history.
begin;
set local lock_timeout='5s';
create or replace function ojjuda_ranking_internal.history(p_games text[],p_month date default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_now timestamptz:=statement_timestamp();v_current date;
 v_games text[]:=ojjuda_ranking_internal.allowed_games(p_games);v_leaders jsonb;v_has boolean;
begin
 v_current:=ojjuda_ranking_internal.month_key(v_now);
 if p_month is not null and (not isfinite(p_month) or extract(day from p_month)<>1 or p_month>v_current)
 then raise exception 'invalid_month' using errcode='22023';end if;
 v_leaders:=ojjuda_ranking_internal.leaders(v_games);
 v_has:=exists(select 1 from jsonb_each(v_leaders) x where x.value<>'null'::jsonb);
 return jsonb_build_object('month',to_char(v_current,'YYYY-MM'),'currentMonth',to_char(v_current,'YYYY-MM'),
  'startsAt',ojjuda_ranking_internal.month_start(v_current),
  'endsAt',ojjuda_ranking_internal.month_start((v_current+interval '1 month')::date),
  'closed',false,'pending',false,'leaders',v_leaders,
  'months',jsonb_build_array(jsonb_build_object('month',to_char(v_current,'YYYY-MM'),'hasRecords',v_has,'pending',false)));
end;
$$;
notify pgrst,'reload schema';
commit;
