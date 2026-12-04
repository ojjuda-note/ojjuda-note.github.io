alter table ojjuda_tank_internal.rooms
  add column if not exists lobby_models jsonb not null default '{}'::jsonb;

-- The existing room service authorizes the actor and locks the room on read/join.
create or replace function public.tank_lobby_service(
  p_actor uuid, p_action text, p_room uuid default null, p_code text default null,
  p_request uuid default null, p_expected integer default null, p_options jsonb default '{}', p_next jsonb default null
) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  result jsonb;
  room jsonb;
  member_key text;
  model text := p_options->>'model';
begin
  if p_action is null or p_action not in ('create','join','choose_model') then raise exception 'invalid_action'; end if;
  if model is not null and model not in ('needle','bastion','thunder') then raise exception 'invalid_options'; end if;
  if p_action='choose_model' and model is null then raise exception 'invalid_options'; end if;
  result := public.tank_online_service(p_actor,case when p_action='choose_model' then 'read' else p_action end,
    p_room,p_code,p_request,p_expected,p_options,p_next);
  room := result->'room';
  if room->>'status' is distinct from 'waiting' or room->>'mode' is distinct from 'online' then
    if p_action='choose_model' then raise exception 'room_unavailable'; end if;
    return result;
  end if;
  member_key := room->'members'->>((result->>'seat')::integer);
  if member_key is null then raise exception 'room_not_found'; end if;
  if p_action='choose_model' then
    if room->'lobby_models'->>member_key=model then return result; end if;
    if p_expected is distinct from (room->>'version')::integer then raise exception 'state_conflict'; end if;
  elsif model is null or room->'lobby_models' ? member_key then
    return result;
  end if;
  update ojjuda_tank_internal.rooms
    set lobby_models=lobby_models||jsonb_build_object(member_key,model),
        version=version+case when p_action='choose_model' then 1 else 0 end
    where id=(room->>'id')::uuid and status='waiting' and member_key::uuid=any(members)
      and version=(room->>'version')::integer;
  if not found then raise exception 'state_conflict'; end if;
  return public.tank_online_service(p_actor,'read',(room->>'id')::uuid);
end;
$$;
revoke all on function public.tank_lobby_service(uuid,text,uuid,text,uuid,integer,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.tank_lobby_service(uuid,text,uuid,text,uuid,integer,jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
