-- Use the same round conditions for the overview, the top ten, personal rank and closing.
-- Some installs already have the participation columns and RPCs from 20261127174750.
-- Reconstruct only missing storage and writers. Never backfill old games or archived winners.
begin;
set local lock_timeout='5s';

alter table ojjuda_bang_internal.results add column if not exists players smallint check(players between 4 and 7);
alter table ojjuda_guest_internal.round_records add column if not exists players smallint check(
 players is null or (game in ('tour','yut') and players between 2 and 8)
 or (game='poker' and players between 2 and 4));

-- Read the roster of the actual round. A multiplayer lobby's capacity can exceed its roster.
do $bootstrap$
begin
if to_regprocedure('ojjuda_game_internal.room_player_count(text,uuid,integer)') is null then
create function ojjuda_game_internal.room_player_count(p_game text,p_room uuid,p_round integer)
returns smallint language plpgsql stable set search_path='' as $$
declare seats integer;
begin
 case p_game
 when 'bang' then
  select case when jsonb_typeof(b.state->'players')='array' then jsonb_array_length(b.state->'players')
    when b.mode='solo' and b.options->>'count'=b.capacity::text then b.capacity end
  into seats from ojjuda_bang_internal.rooms b where b.id=p_room;
  if seats between 4 and 7 then return seats;end if;
 when 'tour' then
  select jsonb_array_length(m.state->'players') into seats from ojjuda_marble_internal.rooms m
  where m.id=p_room and jsonb_typeof(m.state->'players')='array';
  if seats between 2 and 8 then return seats;end if;
 when 'poker' then
  -- The poker service enforces four seats in every solo hand. Online rosters can change between hands.
  select case when r.round=p_round and jsonb_typeof(r.state->'players')='array' then jsonb_array_length(r.state->'players')
    when r.mode='solo' then 4 end into seats from ojjuda_poker_internal.rooms r where r.id=p_room;
  if seats between 2 and 4 then return seats;end if;
 else return null;
 end case;
 return null;
end;$$;
revoke all on function ojjuda_game_internal.room_player_count(text,uuid,integer) from public,anon,authenticated;

end if;
if to_regprocedure('ojjuda_game_internal.capture_room_player_count()') is null then
create function ojjuda_game_internal.capture_room_player_count()
returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_schema='ojjuda_bang_internal' then
  new.players:=ojjuda_game_internal.room_player_count('bang',new.room_id,1);
 else
  new.players:=ojjuda_game_internal.room_player_count(new.game,new.round_id,new.round_no);
 end if;
 return new;
end;$$;
revoke all on function ojjuda_game_internal.capture_room_player_count() from public,anon,authenticated;
end if;
if not exists(select from pg_trigger where tgrelid='ojjuda_bang_internal.results'::regclass and tgname='capture_bang_players') then
create trigger capture_bang_players before insert on ojjuda_bang_internal.results
for each row execute function ojjuda_game_internal.capture_room_player_count();
end if;
if not exists(select from pg_trigger where tgrelid='ojjuda_guest_internal.round_records'::regclass and tgname='capture_table_players') then
create trigger capture_table_players before insert on ojjuda_guest_internal.round_records
for each row when (new.game='poker' or (new.game='tour' and new.source='online'))
execute function ojjuda_game_internal.capture_room_player_count();


end if;
end;$bootstrap$;

-- A retry can confirm the original field, never give an old or duplicate win a new size.
create or replace function ojjuda_guest_internal.record_sized_result(p_game text,p_round uuid,p_won boolean,p_guest_token text,p_players integer)
returns json language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); key text; receipt json; saved smallint;
begin
 if p_players is null or p_players not between 2 and 8 then
  return json_build_object('ok',false,'reason','invalid');
 end if;
 case p_game
 when 'yut' then receipt:=ojjuda_guest_internal.record_yut_result(p_round,p_won,p_guest_token);
 when 'tour' then receipt:=ojjuda_guest_internal.record_marble_result(p_round,p_won,p_guest_token);
 else return json_build_object('ok',false,'reason','invalid');
 end case;
 if not coalesce((receipt->>'ok')::boolean,false) then return receipt;end if;
 key:=coalesce('member:'||actor::text,'guest:'||encode(sha256(convert_to(p_guest_token,'UTF8')),'hex'));
 select r.players into strict saved from ojjuda_guest_internal.round_records r
 where r.game=p_game and r.actor_key=key and r.round_id=p_round and r.round_no=1 and r.value=p_won::integer for update;
 if saved is null and coalesce((receipt->>'duplicate')::boolean,false) then
  return receipt; -- The older app already recorded the outcome without a roster.
 elsif saved is null then
  update ojjuda_guest_internal.round_records set players=p_players
  where game=p_game and actor_key=key and round_id=p_round and round_no=1;
 elsif saved<>p_players then
  return json_build_object('ok',false,'reason','request_conflict');
 end if;
 return receipt;
end;$$;
revoke all on function ojjuda_guest_internal.record_sized_result(text,uuid,boolean,text,integer) from public;
grant execute on function ojjuda_guest_internal.record_sized_result(text,uuid,boolean,text,integer) to anon,authenticated;
create or replace function public.record_yut_result(p_round uuid,p_won boolean,p_guest_token text,p_players integer)
returns json language sql security invoker set search_path='' as $$
 select ojjuda_guest_internal.record_sized_result('yut',p_round,p_won,p_guest_token,p_players);
$$;
create or replace function public.record_marble_result(p_round uuid,p_won boolean,p_guest_token text,p_players integer)
returns json language sql security invoker set search_path='' as $$
 select ojjuda_guest_internal.record_sized_result('tour',p_round,p_won,p_guest_token,p_players);
$$;
revoke all on function public.record_yut_result(uuid,boolean,text,integer),public.record_marble_result(uuid,boolean,text,integer) from public;
grant execute on function public.record_yut_result(uuid,boolean,text,integer),public.record_marble_result(uuid,boolean,text,integer) to anon,authenticated;

-- Keep the ongoing December contest comparable with scores from clients that
-- did not save room sizes. Until the January KST 01:00 reset, compare streak
-- first, then the minimum size sustained through every win (unknown ranks last).
-- Thereafter count wins separately by field size within each unbeaten run.
-- The upper bound is exclusive, including for the final December archive.
create or replace function ojjuda_ranking_internal.field_streaks(
 p_game text,p_start timestamptz,p_end timestamptz
) returns table(user_id uuid,identity_key text,nick text,score bigint,achieved_at timestamptz,priority integer,details jsonb)
language sql stable security invoker set search_path='' as $field$
 with events as (
  select r.actor_key,r.user_id,r.round_id,r.round_no,r.achieved_at,r.value=1 won,r.players
  from ojjuda_guest_internal.round_records r
  where p_game in ('tour','yut') and r.game=p_game and r.achieved_at>=p_start and r.achieved_at<p_end
  union all
  select 'member:'||r.user_id::text,r.user_id,r.room_id,1,r.achieved_at,r.won,r.players
  from ojjuda_bang_internal.results r
  where p_game='bang' and r.achieved_at>=p_start and r.achieved_at<p_end
   -- As in bang_participants, a timed-out solo room without a forfeit is not a loss.
   and not exists (
    select 1 from ojjuda_bang_internal.rooms b where b.id=r.room_id
     and b.mode='solo' and b.status='closed' and b.state->>'winner' is null
     and r.won=false and r.achieved_at=b.expires_at
     and not coalesce(b.state->'forfeited' @> jsonb_build_array(array_position(b.members,r.user_id)-1),false)
   )
 ), segmented as (
  select e.*,count(*) filter(where not e.won) over(partition by e.actor_key
   order by e.achieved_at,e.round_id,e.round_no rows unbounded preceding) run,
   case when p_end>timestamptz '2027-01-01 01:00:00+09' then e.players end field_size
  from events e
 ), runs as (
  select e.actor_key,e.user_id,e.run,e.field_size,count(*) wins,max(e.achieved_at) reached,
   case when count(e.players)=count(*) then min(e.players) end fewest,
   case when count(e.players)=count(*) then max(e.players) end most
  from segmented e where e.won group by e.actor_key,e.user_id,e.run,e.field_size
 ), ranked as (
  select r.*,
   -- Store the sorting key only in priority. The display score remains real wins.
   case when p_end>timestamptz '2027-01-01 01:00:00+09' then coalesce(r.field_size,0)::integer
        else (least(r.wins,214748363)*10+coalesce(r.fewest,0))::integer end sort_key
  from runs r
 ), best as (
  select distinct on(r.actor_key) r.* from ranked r
  order by r.actor_key,r.sort_key desc,r.wins desc,r.reached,r.run
 )
 select b.user_id,b.actor_key,coalesce(p.nickname,'손님'),b.wins,b.reached,b.sort_key,
  jsonb_build_object('source','best_streak')||
  case when b.fewest is null then '{}'::jsonb
       when b.fewest=b.most then jsonb_build_object('players',b.fewest)
       else jsonb_build_object('minPlayers',b.fewest,'maxPlayers',b.most) end
 from best b left join public.profiles p on p.id=b.user_id
 where (p.id is not null or (b.user_id is null and p_game in ('tour','yut')))
  and not exists(select from public.user_private ban where ban.user_id=b.user_id and ban.banned_until>now());
$field$;
revoke all on function ojjuda_ranking_internal.field_streaks(text,timestamptz,timestamptz) from public,anon,authenticated;

-- Do not replace unrelated game logic or the caller's access checks.
do $patch$
declare original text; revised text; anchor text;
begin
 original:=pg_get_functiondef('ojjuda_ranking_internal.candidates(text,timestamptz,timestamptz)'::regprocedure);
 if position('ojjuda_ranking_internal.field_streaks(' in original)=0 then
  anchor:=$a$score_cap integer;
begin$a$;
  revised:=replace(original,anchor,anchor||$insert$
 if p_game in ('bang','yut','tour') then
  return query select f.* from ojjuda_ranking_internal.field_streaks(p_game,p_start,p_end) f;
  return;
 end if;$insert$);
  if revised=original then raise exception 'Unknown monthly ranking source'; end if;
  execute revised;
 end if;

 -- The daily and all-time Marble result panels share the same comparisons.
 original:=pg_get_functiondef('ojjuda_guest_internal.criteria_ranking(text,text,text)'::regprocedure);
 if position('ojjuda_ranking_internal.field_streaks(' in original)=0 then
  anchor:=$a$if p_game='tank' then$a$;
  if split_part(original,anchor,2)='' or split_part(original,anchor,3)<>'' or
     position('v_hash:=encode' in split_part(original,anchor,1))=0 then
   raise exception 'Unknown daily ranking source';
  end if;
  revised:=replace(original,anchor,$insert$if p_game='tour' then
  select coalesce(json_agg(r.item order by r.priority desc,r.score desc,r.achieved_at,r.identity_key),'[]'::json)
   into result
  from (
   select f.*,f.details||jsonb_build_object('nick',f.nick,'score',f.score,
    'me',coalesce(f.user_id=actor,f.identity_key='guest:'||v_hash,false)) item
   from ojjuda_ranking_internal.field_streaks(p_game,v_start,v_now+interval '1 microsecond') f
   order by f.priority desc,f.score desc,f.achieved_at,f.identity_key limit 10
  ) r;
  return result;
 end if;
 $insert$||anchor);
  execute revised;
 end if;
end;$patch$;
notify pgrst,'reload schema';
commit;
