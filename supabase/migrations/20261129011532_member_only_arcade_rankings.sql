-- Require membership on ranking reads, including anonymous Auth sessions.

CREATE OR REPLACE FUNCTION public.community_game_monthly_history(p_games text[], p_month date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin
 if current_setting('role', true) in ('anon', 'authenticated') and
    (auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false)) then
  raise exception 'member_required' using errcode='42501';
 end if;
 return (select ojjuda_ranking_internal.history(p_games,p_month));
end;
$function$;

revoke execute on function public.community_game_monthly_history(text[],date) from public, anon;
grant execute on function public.community_game_monthly_history(text[],date) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.community_game_monthly_leaders(p_games text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin
 if current_setting('role', true) in ('anon', 'authenticated') and
    (auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false)) then
  raise exception 'member_required' using errcode='42501';
 end if;
 return (select ojjuda_ranking_internal.leaders(p_games));
end;
$function$;

revoke execute on function public.community_game_monthly_leaders(text[]) from public, anon;
grant execute on function public.community_game_monthly_leaders(text[]) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.community_game_monthly_personal(p_game text, p_guest_token text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 actor uuid:=auth.uid();
 v_now timestamptz:=statement_timestamp();
 v_month date;
 v_start timestamptz;
 v_hash text;
 v_leaders jsonb;
 v_mine jsonb;
 v_own record;
 v_before bigint;
begin
 if current_setting('role', true) in ('anon', 'authenticated') and
    (auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false)) then
  raise exception 'member_required' using errcode='42501';
 end if;
 if actor is not null then
  if exists(select 1 from auth.users u where u.id=actor and u.is_anonymous is true) then
   actor:=null;
  else
   p_guest_token:=null;
  end if;
 end if;
 if p_game is null or p_game<>all(ojjuda_ranking_internal.catalog()) then
  raise exception 'invalid_game' using errcode='22023';
 end if;

 -- Use the existing per-game member, age, moderation and block checks.
 v_leaders:=ojjuda_ranking_internal.current_rows(p_game,p_guest_token)::jsonb;
 v_month:=ojjuda_ranking_internal.month_key(v_now);
 v_start:=ojjuda_ranking_internal.month_start(v_month);

 -- A top-ten player's own row is already highlighted by `me`.
 -- Search the full list only for players outside the top ten, avoiding an
 -- extra ranking sort for the common top-ten/anonymous viewer.
 if not exists(select 1 from jsonb_array_elements(v_leaders) entry
  where entry->>'me'='true') then
  if p_guest_token ~ '^[a-f0-9]{64}$' then
   v_hash:=encode(sha256(convert_to(p_guest_token,'UTF8')),'hex');
  end if;
  if actor is not null or v_hash is not null then
   -- Look up the owner's record first. A visitor without a score must not
   -- trigger a full-list ranking sort on every page view.
   select c.* into v_own
   from ojjuda_ranking_internal.candidates(p_game,v_start,v_now+interval '1 microsecond') c
   where (p_game not in('onecard','bang','tank','matgo','poker','roulette')
    or not public.blocked_between(actor,c.user_id))
    and ((actor is not null and c.user_id=actor)
     or (v_hash is not null and c.identity_key='guest:'||v_hash))
   order by c.priority desc,c.score desc,c.achieved_at,c.identity_key limit 1;
   if found then
    select count(*) into v_before
    from ojjuda_ranking_internal.candidates(p_game,v_start,v_now+interval '1 microsecond') c
    where (p_game not in('onecard','bang','tank','matgo','poker','roulette')
     or not public.blocked_between(actor,c.user_id))
     and (c.priority>v_own.priority
      or (c.priority=v_own.priority and c.score>v_own.score)
      or (c.priority=v_own.priority and c.score=v_own.score and c.achieved_at<v_own.achieved_at)
      or (c.priority=v_own.priority and c.score=v_own.score and c.achieved_at=v_own.achieved_at
       and c.identity_key<v_own.identity_key));
    v_mine:=v_own.details||jsonb_build_object('rank',v_before+1,'nick',v_own.nick,'score',v_own.score,'me',true);
   end if;
  end if;
 end if;

 return jsonb_build_object(
  'month',to_char(v_month,'YYYY-MM'),
  'startsAt',v_start,
  'endsAt',ojjuda_ranking_internal.month_start((v_month+interval '1 month')::date),
  'leaders',v_leaders,'mine',v_mine);
end;
$function$;

revoke execute on function public.community_game_monthly_personal(text,text) from public, anon;
grant execute on function public.community_game_monthly_personal(text,text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.community_game_monthly_ranking(p_game text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin
 if current_setting('role', true) in ('anon', 'authenticated') and
    (auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false)) then
  raise exception 'member_required' using errcode='42501';
 end if;
 if p_game='onecard' then return (public.community_game_monthly_personal(p_game,null)->'leaders')::json;end if;
 if p_game='yut' then return (public.community_game_monthly_personal(p_game,null)->'leaders')::json;end if;
 if p_game='archery' then return ojjuda_archery_internal.ranking('month');end if;
 if p_game='bang' then return ojjuda_bang_internal.ranking();end if;
   if p_game in ('tour','tank','ttang','spot','matgo','poker','billiards','carom4','carom3','pool8','janggi','chess','roulette') then
    return ojjuda_guest_internal.criteria_ranking(p_game,case when p_game='tour' and 'month'='all' then 'day' else 'month' end,null);end if;
 if p_game='poker' then return ojjuda_poker_internal.ranking(true);end if;
 if p_game='tank' then return public.tank_monthly_ranking();end if;
 if p_game='sacheonseong' or ojjuda_guest_internal.score_limit(p_game) is not null then return ojjuda_guest_internal.ranking(p_game,'month',null);end if;
 return ojjuda_game_internal.community_game_monthly_ranking(p_game);
end;$function$;

revoke execute on function public.community_game_monthly_ranking(text) from public, anon;
grant execute on function public.community_game_monthly_ranking(text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.community_game_ranking(p_game text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin
 if current_setting('role', true) in ('anon', 'authenticated') and
    (auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false)) then
  raise exception 'member_required' using errcode='42501';
 end if;
 if p_game='archery' then return ojjuda_archery_internal.ranking('all');end if;
 if p_game='bang' then return ojjuda_bang_internal.ranking();end if;
   if p_game in ('tour','tank','ttang','spot','matgo','poker','billiards','carom4','carom3','pool8','janggi','chess','roulette') then
    return ojjuda_guest_internal.criteria_ranking(p_game,case when p_game='tour' and 'all'='all' then 'day' else 'all' end,null);end if;
 if p_game='poker' then return ojjuda_poker_internal.ranking(false);end if;
 if ojjuda_guest_internal.score_limit(p_game) is not null then return ojjuda_guest_internal.ranking(p_game,'day',null);end if;
 return ojjuda_game_internal.community_game_ranking(p_game);
end;$function$;

revoke execute on function public.community_game_ranking(text) from public, anon;
grant execute on function public.community_game_ranking(text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.game_ranking(p_game text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if current_setting('role', true) in ('anon', 'authenticated') and
    (auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false)) then
  raise exception 'member_required' using errcode='42501';
 end if;
 return (select coalesce(json_agg(x order by x.score desc),'[]'::json) from (
    select max(g.nick) nick,max(g.score) score,(g.user_id=auth.uid()) me
    from public.game_scores g where g.game=p_game and g.verified
      and g.created_at>=(date_trunc('day',now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')
    group by g.user_id order by max(g.score) desc limit 10
  )x);
end;
$function$;

revoke execute on function public.game_ranking(text) from public, anon;
grant execute on function public.game_ranking(text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guest_game_ranking(p_game text, p_period text DEFAULT 'day'::text, p_guest_token text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin
 if current_setting('role', true) in ('anon', 'authenticated') and
    (auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false)) then
  raise exception 'member_required' using errcode='42501';
 end if;
 if p_game='archery' then return ojjuda_archery_internal.ranking(p_period);end if;
 if p_game in ('tour','ttang','spot') then return ojjuda_guest_internal.criteria_ranking(p_game,p_period,p_guest_token);end if;
 return ojjuda_guest_internal.ranking(p_game,p_period,p_guest_token);
end;$function$;

revoke execute on function public.guest_game_ranking(text,text,text) from public, anon;
grant execute on function public.guest_game_ranking(text,text,text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.tank_monthly_ranking()
 RETURNS json
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin
 if current_setting('role', true) in ('anon', 'authenticated') and
    (auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false)) then
  raise exception 'member_required' using errcode='42501';
 end if;
 if auth.uid() is null then raise exception 'not_signed_in';end if;
 if public.is_banned(auth.uid()) then raise exception 'banned';end if;
 return ojjuda_guest_internal.criteria_ranking('tank','month',null);
end;$function$;

revoke execute on function public.tank_monthly_ranking() from public, anon;
grant execute on function public.tank_monthly_ranking() to authenticated, service_role;
