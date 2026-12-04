-- Called after the game server replays the current player's unsubmitted movement.
create or replace function public.tank_energy_service(
  p_actor uuid, p_action text, p_room uuid, p_expected integer, p_request uuid, p_next jsonb
) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  result jsonb;
  room jsonb;
  previous jsonb;
  next_tanks jsonb := p_next->'tanks';
  seat integer;
  before_hp integer := (p_next->>'before')::integer;
  after_hp integer;
  balance integer;
begin
  if p_action is distinct from 'repair' or p_request is null then raise exception 'invalid_request'; end if;
  -- The existing read checks membership and account access and locks this room for the transaction.
  result := public.tank_online_service(p_actor,'read',p_room);
  room := result->'room';
  if room->'requests' ? p_request::text then return result; end if;
  if (room->>'version')::integer is distinct from p_expected then raise exception 'state_conflict'; end if;
  if room->>'status' is distinct from 'active' or room->'state'->>'equipment' is distinct from '1'
     or room->'state'->>'over' is distinct from 'false' then raise exception 'room_unavailable'; end if;
  seat := (room->'state'->>'turn')::integer;
  if room->>'mode'='local' then
    if room->>'host_id' is distinct from p_actor::text then raise exception 'not_your_turn'; end if;
  elsif seat is distinct from (result->>'seat')::integer then raise exception 'not_your_turn';
  end if;
  if room->>'mode'='online' and (room->>'deadline')::timestamptz<=clock_timestamp() then raise exception 'state_conflict'; end if;
  previous := room->'state'->'tanks'->seat;
  if previous->>'repaired'='true' then raise exception 'repair_used'; end if;
  if (previous->>'hp')::integer<=0 or before_hp<=0 then raise exception 'already_eliminated'; end if;
  if before_hp>=100 then raise exception 'energy_full'; end if;
  after_hp := least(100,before_hp+25);
  if before_hp is null or before_hp>(previous->>'hp')::integer or jsonb_typeof(next_tanks) is distinct from 'array'
     or jsonb_array_length(next_tanks) is distinct from jsonb_array_length(room->'state'->'tanks')
     or (next_tanks->seat->>'hp')::integer is distinct from after_hp or next_tanks->seat->>'repaired' is distinct from 'true'
     then raise exception 'invalid_move'; end if;
  update public.user_private set coins=coins-2 where user_id=p_actor and coins>=2 returning coins into balance;
  if not found then raise exception 'coins'; end if;
  insert into ojjuda_note_internal.spend_requests(request_id,user_id,kind,coins,result)
    values(p_request,p_actor,'tank_energy',2,jsonb_build_object('ok',true,'room_id',p_room,'price',2,'amount',after_hp-before_hp,'coins',balance))
    on conflict(request_id) do nothing;
  if not found then raise exception 'invalid_request'; end if;
  update ojjuda_tank_internal.rooms set state=jsonb_set(state,'{tanks}',next_tanks),
    version=version+1,requests=array_append(requests[greatest(1,cardinality(requests)-510):cardinality(requests)],p_request),
    last_event=jsonb_build_object('type','repair','actor',seat,'fromVersion',p_expected,'amount',after_hp-before_hp)
    where id=p_room and version=p_expected;
  if not found then raise exception 'state_conflict'; end if;
  return public.tank_online_service(p_actor,'read',p_room);
end;
$$;
revoke all on function public.tank_energy_service(uuid,text,uuid,integer,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.tank_energy_service(uuid,text,uuid,integer,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
