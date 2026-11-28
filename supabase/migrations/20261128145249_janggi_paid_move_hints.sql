-- One receipt covers all hints in a single practice round.
create or replace function ojjuda_game_internal.buy_janggi_round_hints(p_owner uuid,p_round uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid();
 balance integer;
 prior ojjuda_note_internal.spend_requests%rowtype;
begin
 if actor is null or actor is distinct from p_owner or not exists(select 1 from public.profiles where id=actor) then
  raise exception 'not_signed_in' using errcode='42501';
 end if;
 if public.is_banned(actor) then raise exception 'banned' using errcode='42501'; end if;
 if p_round is null then raise exception 'invalid_round'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_round::text,0));
 select coins into balance from public.user_private where user_id=actor for update;
 if not found then raise exception 'wallet_unavailable'; end if;
 select * into prior from ojjuda_note_internal.spend_requests where request_id=p_round;
 if found then
  if prior.user_id<>actor or prior.kind<>'janggi_round_hints' then raise exception 'request_conflict'; end if;
  return jsonb_build_object('ok',true,'round',p_round,'coins',balance,'charged',0);
 end if;
 if exists(select 1 from ojjuda_game_internal.practice_results where user_id=actor and round_id=p_round)
    or exists(select 1 from public.board_games where id=p_round) then raise exception 'round_unavailable'; end if;
 if balance<100 then return jsonb_build_object('ok',false,'reason','coins','coins',balance); end if;
 update public.user_private set coins=coins-100 where user_id=actor returning coins into balance;
 insert into ojjuda_note_internal.spend_requests(request_id,user_id,kind,coins,result)
  values(p_round,actor,'janggi_round_hints',100,jsonb_build_object('round',p_round,'ranked',false));
 return jsonb_build_object('ok',true,'round',p_round,'coins',balance,'charged',100);
end;
$$;
revoke all on function ojjuda_game_internal.buy_janggi_round_hints(uuid,uuid) from public,anon;
grant execute on function ojjuda_game_internal.buy_janggi_round_hints(uuid,uuid) to authenticated;

create or replace function public.buy_janggi_round_hints(p_owner uuid,p_round uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select ojjuda_game_internal.buy_janggi_round_hints(p_owner,p_round);
$$;
revoke all on function public.buy_janggi_round_hints(uuid,uuid) from public,anon;
grant execute on function public.buy_janggi_round_hints(uuid,uuid) to authenticated;

create or replace function ojjuda_game_internal.record_practice_game_result(p_game text,p_round uuid,p_outcome text,p_difficulty text)
returns json language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); existing ojjuda_game_internal.practice_results%rowtype;
begin
  if actor is null or not exists(select 1 from public.profiles where id=actor) then
    raise exception 'not_signed_in' using errcode='42501';
  end if;
  if public.is_banned(actor) then raise exception 'banned' using errcode='42501'; end if;
  if p_difficulty is null or not (p_difficulty in ('easy','normal','hard') or
      (p_game='janggi' and p_difficulty in ('hard_exact','pro','master','grandmaster'))) then raise exception 'invalid_difficulty'; end if;
  if p_round is null or p_game is null or p_game not in ('carom4','carom3','pool8','chess','janggi')
    or p_outcome is null or p_outcome not in ('win','loss','draw') then raise exception 'invalid_result'; end if;
  if p_game='janggi' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_round::text,0));
    if exists(select 1 from ojjuda_note_internal.spend_requests
              where request_id=p_round and user_id=actor and kind='janggi_round_hints') then
      return json_build_object('ok',true,'ranked',false);
    end if;
  end if;
  if exists(select 1 from public.board_games where id=p_round) then raise exception 'online_result_is_server_owned'; end if;
  insert into ojjuda_game_internal.practice_results(user_id,round_id,game,outcome,difficulty)
    values(actor,p_round,p_game,p_outcome,p_difficulty) on conflict(user_id,round_id) do nothing;
  select * into existing from ojjuda_game_internal.practice_results where user_id=actor and round_id=p_round;
  if existing.game<>p_game or existing.outcome<>p_outcome or existing.difficulty<>p_difficulty then raise exception 'result_already_recorded'; end if;
  if p_game='janggi' then
    return (select json_build_object('ok',true,'streak',json_build_object('current',s.current_streak,'best',s.best_streak))
      from ojjuda_game_internal.janggi_streaks_since('-infinity',actor) s where s.difficulty=p_difficulty);
  end if;
  return json_build_object('ok',true);
end;
$$;
