-- Remove retired casino games. Keep historical records and the identity and
-- reporting helpers that other services still use. No table data is modified.
do $migration$
declare
  signature regprocedure := 'ojjuda_arcade_internal.friend_invite_service(text,uuid,text,text,uuid)'::regprocedure;
  definition text := pg_get_functiondef(signature);
  old_list text := $part$and (i.kind<>'roulette' or (ojjuda_roulette_internal.arcade_eligible(actor) and ojjuda_roulette_internal.arcade_eligible(i.sender_id)
     and exists(select 1 from ojjuda_roulette_internal.rooms roulette_room
      where roulette_room.code=i.room_code and roulette_room.host_id=i.sender_id and roulette_room.mode='online')))$part$;
  old_send text := $part$  elsif p_kind='roulette' then
   perform ojjuda_roulette_internal.assert_invite_room(actor,p_to,p_code);
$part$;
  old_accept text := $part$  if p_action='accept' and r.kind='roulette' then
   perform ojjuda_roulette_internal.assert_invite_room(r.sender_id,actor,r.room_code,true);
  end if;
$part$;
begin
  if strpos(definition,old_list)=0 or strpos(definition,old_send)=0 or strpos(definition,old_accept)=0
     or strpos(definition,$part$'tank','roulette','drinking'$part$)=0
     or strpos(definition,'  desired:=case when')=0 then
    raise exception 'Unexpected friend invitation definition';
  end if;
  definition := replace(definition,old_list,$part$and i.kind<>'roulette'$part$);
  definition := replace(definition,$part$'tank','roulette','drinking'$part$,$part$'tank','drinking'$part$);
  definition := replace(definition,old_send,'');
  definition := replace(definition,old_accept,'');
  definition := replace(definition,'  desired:=case when',$part$  if p_action='accept' and r.kind='roulette' then raise exception 'invite_expired';end if;
  desired:=case when$part$);
  execute definition;
end;
$migration$;

drop function
  public.poker_online_service(uuid,text,uuid,text,uuid,integer,jsonb,jsonb),
  public.roulette_action(text,jsonb),
  ojjuda_poker_internal.room_service(uuid,text,uuid,text,uuid,integer,jsonb,jsonb),
  ojjuda_poker_internal.room_result(uuid,uuid),
  ojjuda_poker_internal.wallet(uuid,boolean,uuid,boolean),
  ojjuda_poker_internal.arcade_rooms(),
  ojjuda_roulette_internal.action(text,jsonb),
  ojjuda_roulette_internal.advance(uuid,timestamptz),
  ojjuda_roulette_internal.apply_refill(uuid,uuid,boolean,timestamptz),
  ojjuda_roulette_internal.arcade_eligible(uuid),
  ojjuda_roulette_internal.arcade_rooms(),
  ojjuda_roulette_internal.assert_invite_room(uuid,uuid,text,boolean),
  ojjuda_roulette_internal.bet_total(jsonb),
  ojjuda_roulette_internal.close_betting(uuid,timestamptz),
  ojjuda_roulette_internal.depart(uuid,uuid,timestamptz),
  ojjuda_roulette_internal.new_computer_bets(),
  ojjuda_roulette_internal.payout(jsonb,integer),
  ojjuda_roulette_internal.random_int(integer),
  ojjuda_roulette_internal.refill_locked(uuid),
  ojjuda_roulette_internal.settle(uuid,uuid,timestamptz),
  ojjuda_roulette_internal.snapshot(uuid,uuid,timestamptz),
  ojjuda_roulette_internal.wallet_snapshot(uuid);
