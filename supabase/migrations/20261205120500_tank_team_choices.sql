alter table ojjuda_tank_internal.rooms add column lobby_teams jsonb not null default '{}';

create function public.tank_team_service(
 p_actor uuid,p_action text,p_room uuid,p_code text default null,p_request uuid default null,
 p_expected integer default null,p_options jsonb default '{}',p_next jsonb default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare result jsonb; room jsonb; choice jsonb:=p_options->'team';
begin
 if p_action is distinct from 'choose_team' or choice is null or choice not in ('null','0','1') then raise exception 'invalid_options';end if;
 -- The membership-checked read holds the room lock through the choice and version update.
 result:=public.tank_online_service(p_actor,'read',p_room);
 room:=result->'room';
 if room->>'mode' is distinct from 'online' or room->>'status' is distinct from 'waiting' or room->>'team_battle' is distinct from 'true' then raise exception 'room_unavailable';end if;
 if coalesce(room->'lobby_teams'->(p_actor::text),'null'::jsonb)=choice then return result;end if;
 if (room->>'version')::integer is distinct from p_expected then raise exception 'state_conflict';end if;
 if choice<>'null' and (select count(*) from jsonb_each(room->'lobby_teams') where value=choice)>=6 then raise exception 'team_full';end if;
 update ojjuda_tank_internal.rooms set lobby_teams=case when choice='null' then lobby_teams-(p_actor::text)
  else jsonb_set(lobby_teams,array[p_actor::text],choice) end,version=version+1 where id=p_room;
 return public.tank_online_service(p_actor,'read',p_room);
end;
$$;
revoke all on function public.tank_team_service(uuid,text,uuid,text,uuid,integer,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.tank_team_service(uuid,text,uuid,text,uuid,integer,jsonb,jsonb) to service_role;

-- Reserve actual tank seats for balancing computers, without creating member accounts.
do $$
declare
 definition text:=pg_get_functiondef('ojjuda_tank_internal.room_service(uuid,text,uuid,text,uuid,integer,jsonb,jsonb)'::regprocedure);
 change record;
begin
 for change in select * from (values
  ($a$set members=r.members,names=r.names,host_id=$a$, $b$set members=r.members,names=r.names,lobby_teams=lobby_teams-(p_actor::text),host_id=$b$),
  ($a$if r.mode='online' and cardinality(r.members)<2 then$a$, $b$if r.mode='online' and not r.team_battle and cardinality(r.members)<2 then$b$),
  ($a$    if jsonb_typeof(p_next->'state')$a$, $b$    n:=case when r.mode='online' then cardinality(r.members) else r.capacity end;
    if r.team_battle and p_action='start' then
     declare teams jsonb:=p_next->'state'->'teams'; total integer; blue integer; blue_people integer;
     begin
      if jsonb_typeof(teams) is distinct from 'array' then raise exception 'invalid_state';end if;
      total:=jsonb_array_length(teams);
      select count(*) filter(where team='0'),count(*) filter(where idx<=n and team='0')
       into blue,blue_people from jsonb_array_elements(teams) with ordinality s(team,idx);
      if total not between 2 and 12 or blue*2<>total or 2*greatest(blue_people,n-blue_people)<>total
       or exists(select 1 from jsonb_array_elements(teams) t where t not in ('0','1'))
       or (r.mode='online' and exists(select 1 from unnest(r.members) with ordinality m(id,idx)
        where r.lobby_teams ? id::text and r.lobby_teams->(id::text) is distinct from teams->(idx::integer-1)))
       then raise exception 'invalid_state';end if;
      r.computer_seats:=array(select generate_series(n,total-1));n:=total;
     end;
    elsif r.team_battle then
     if r.state->'teams' is distinct from p_next->'state'->'teams' then raise exception 'invalid_state';end if;
     n:=jsonb_array_length(r.state->'tanks');
    end if;
    if jsonb_typeof(p_next->'state')$b$),
  ($a$jsonb_array_length(p_next->'state'->'tanks') is distinct from (case when r.mode<>'online' then r.capacity else cardinality(r.members) end)$a$,
   $b$jsonb_array_length(p_next->'state'->'tanks') is distinct from n$b$),
  ($a$or (r.mode='online' and (r.computer_seats @>$a$,
   $b$or (r.mode='local' and seat=1 and r.computer_seats @> array[(r.state->>'turn')::integer]) or (r.mode='online' and (r.computer_seats @>$b$),
  ($a$set state=p_next->'state',rank_excluded=r.rank_excluded,version=$a$,
   $b$set state=p_next->'state',computer_seats=r.computer_seats,rank_excluded=r.rank_excluded,version=$b$)
 ) as changes(anchor,new_text) loop
  if (length(definition)-length(replace(definition,change.anchor,'')))/length(change.anchor)<>1 then raise exception 'unexpected tank room definition near %',change.anchor;end if;
  definition:=replace(definition,change.anchor,change.new_text);
 end loop;
 execute definition;
end;
$$;
notify pgrst,'reload schema';
