-- Team selections are immutable after start. The first team release used alternating seats.
create function ojjuda_tank_internal.ranking_team(snapshot jsonb, seat integer)
returns integer language sql immutable strict set search_path=pg_catalog as $$
 select coalesce((snapshot->'teams'->>seat)::integer,seat%2);
$$;
revoke all on function ojjuda_tank_internal.ranking_team(jsonb,integer) from public,anon,authenticated;

create or replace function ojjuda_guest_internal.capture_tank_opponents()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.game='tank' then
  select case when r.team_battle then
   (select count(*) from generate_series(0,jsonb_array_length(r.state->'tanks')-1) s(seat)
    where ojjuda_tank_internal.ranking_team(r.state,s.seat)<>
          ojjuda_tank_internal.ranking_team(r.state,array_position(r.members,new.user_id)-1))
   else jsonb_array_length(r.state->'tanks')-1 end
  into new.opponents from ojjuda_tank_internal.rooms r where r.id=new.round_id
   and jsonb_typeof(r.state->'tanks')='array' and jsonb_array_length(r.state->'tanks') between 2 and 12;
 end if;
 return new;
end;
$$;

create function ojjuda_tank_internal.record_team_round(r ojjuda_tank_internal.rooms, finished_at timestamptz)
returns void language sql set search_path=pg_catalog as $$
 with live_sides as (
  select distinct ojjuda_tank_internal.ranking_team(r.state,(s.n-1)::integer) team
  from jsonb_array_elements(r.state->'tanks') with ordinality s(tank,n)
  where (s.tank->>'hp')::integer>0
 ), outcome as (
  select case when count(*)=1 then min(team) end as winning_team from live_sides
 )
 insert into ojjuda_guest_internal.round_records(game,actor_key,user_id,round_id,value,source,achieved_at)
 select 'tank','member:'||m.account::text,m.account,r.id,
  case when ojjuda_tank_internal.ranking_team(r.state,(m.n-1)::integer)=outcome.winning_team then 1 else 0 end,
  r.mode,finished_at
 from unnest(r.members) with ordinality m(account,n) cross join outcome
 join public.profiles p on p.id=m.account
 where r.team_battle and r.mode in ('online','solo') and r.state->>'over'='true'
  and r.status in ('finished','closed') and not (r.rank_excluded @> array[(m.n-1)::integer])
 on conflict (game,actor_key,round_id,round_no) do nothing;
$$;
revoke all on function ojjuda_tank_internal.record_team_round(ojjuda_tank_internal.rooms,timestamptz) from public,anon,authenticated;

create function ojjuda_tank_internal.capture_team_round()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 perform ojjuda_tank_internal.record_team_round(new,clock_timestamp());
 return new;
end;
$$;
revoke all on function ojjuda_tank_internal.capture_team_round() from public,anon,authenticated;

create or replace trigger ranking_tank after update of status on ojjuda_tank_internal.rooms
 for each row when (not new.team_battle) execute function ojjuda_game_internal.capture_ranked_round();
create trigger ranking_tank_team after update of status on ojjuda_tank_internal.rooms
 for each row when (new.team_battle and new.mode<>'local' and old.status='active' and new.status='finished')
 execute function ojjuda_tank_internal.capture_team_round();

-- Keep timeout and departure exclusions. Only remove the blanket exclusion assigned on creation.
do $$
declare
 def text:=pg_get_functiondef('ojjuda_tank_internal.room_service(uuid,text,uuid,text,uuid,integer,jsonb,jsonb)'::regprocedure);
 blanket text:=$old$case when p_options @> '{"teamBattle":true}' then array(select generate_series(0,cap-1)) else '{}'::integer[] end$old$;
 solo_win text:=$old$if r.mode<>'local' and r.status='finished' and (select count(*)$old$;
begin
 if (length(def)-length(replace(def,blanket,'')))/length(blanket)<>1 or
    (length(def)-length(replace(def,solo_win,'')))/length(solo_win)<>1 then raise exception 'unexpected tank room definition';end if;
 def:=replace(def,blanket,$new$'{}'::integer[]$new$);
 -- The old wins table is one row per room and is also used by non-ranking consumers.
 execute replace(def,solo_win,$new$if not r.team_battle and r.mode<>'local' and r.status='finished' and (select count(*)$new$);
end;
$$;

update ojjuda_tank_internal.rooms r set rank_excluded='{}'
where r.team_battle and (r.mode='solo' or r.status='waiting')
 and r.rank_excluded=array(select generate_series(0,r.capacity-1));

-- The final gameplay commit sets the 24-hour expiry. Leaving a finished private room
-- changes its status to closed but preserves that timestamp and the final snapshot.
select ojjuda_tank_internal.record_team_round(r,r.expires_at-interval '24 hours')
from ojjuda_tank_internal.rooms r where r.team_battle and r.mode in ('solo','online')
 and r.status in ('finished','closed') and r.state->>'over'='true';
