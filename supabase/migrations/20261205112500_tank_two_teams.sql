-- Store the rules with the room. Retries of the same create request keep the original choice.
alter table ojjuda_tank_internal.rooms add column team_battle boolean not null default false;

do $$
declare
 definition text := pg_get_functiondef('ojjuda_tank_internal.room_service(uuid,text,uuid,text,uuid,integer,jsonb,jsonb)'::regprocedure);
 change record;
begin
 for change in select * from (values
   ($a$title,capacity,create_request,mode)$a$,
    $b$title,capacity,create_request,mode,team_battle,rank_excluded)$b$),
   ($a$title_value,cap,p_request,coalesce(p_options->>'mode','online'))$a$,
    $b$title_value,cap,p_request,coalesce(p_options->>'mode','online'),p_options @> '{"teamBattle":true}',
       case when p_options @> '{"teamBattle":true}' then array(select generate_series(0,cap-1)) else '{}'::integer[] end)$b$),
   ($a$'players',cardinality(q.members),'capacity',q.capacity)$a$,
    $b$'players',cardinality(q.members),'capacity',q.capacity,'teamBattle',q.team_battle)$b$),
   ($a$(status<>'active' or mode<>'online' or coalesce((state->'tanks'$a$,
    $b$(status<>'active' or mode<>'online' or team_battle or coalesce((state->'tanks'$b$)
 ) as changes(anchor,new_text) loop
  if (length(definition)-length(replace(definition,change.anchor,'')))/length(change.anchor)<>1 then
   raise exception 'unexpected tank room definition near %',change.anchor;
  end if;
  definition:=replace(definition,change.anchor,change.new_text);
 end loop;
 execute definition;
end;
$$;
