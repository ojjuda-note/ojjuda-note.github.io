const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {fixture,ids}=require('./tank-online-fixture.cjs');
(async()=>{
 const f=await fixture(),{db,call,create,join,start,move}=f,[a,b,c]=ids;
 const ok=r=>{assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.ok,true);return r.room;};
 const command=(weapon=0)=>({weapon,angle:90,power:50,moves:[]});
 try{
  assert.equal((await call(null,{action:'mine'})).error,'not_signed_in');
  await db.query('update auth.users set is_anonymous=true where id=$1',[c]);assert.equal((await call(c,{action:'mine'})).error,'not_signed_in');await db.query('update auth.users set is_anonymous=false where id=$1',[c]);
  let room=ok(await create(a,2));assert.equal((await start(a,room)).error,'need_players');
  assert.equal((await call(c,{action:'read',room_id:room.id})).error,'room_not_found');
  assert.equal((await call(b,{action:'list'})).rooms[0].code,room.code);
  const race=await Promise.all([join(b,room),join(c,room)]);assert.equal(race.filter(r=>r.ok).length,1);
  const guest=race[0].ok?b:c;room=ok(race.find(r=>r.ok));
  assert.equal((await start(guest,room)).error,'not_room_owner');
  const unselected=await db.query("update ojjuda_tank_internal.rooms set lobby_models=lobby_models-$2::text where id=$1 returning version",[room.id,guest]);
  assert.equal(unselected.rows[0].version,room.version);
  assert.equal((await start(a,room)).error,'choose_models','the host waits for invited players to pick');
  const noAccess=await call(ids[12],{action:'choose_model',model:'thunder',room_id:room.id,version:room.version});
  assert.equal(noAccess.error,'room_not_found');
  room=ok(await call(guest,{action:'choose_model',model:'bastion',version:room.version,room_id:room.id}));
  assert.deepEqual(room.lobbyModels,['needle','bastion']);
  assert.equal((await call(a,{action:'start',models:['thunder','thunder'],room_id:room.id,version:room.version,request_id:randomUUID()})).error,'invalid_options');
  room=ok(await start(a,room));assert.deepEqual(room.game.tanks.map(t=>t.model),['needle','bastion']);
  assert.equal((await call(guest,{action:'choose_model',model:'thunder',version:room.version,room_id:room.id})).error,'room_unavailable');
  assert.equal((await move(a,room,{...command(6),model:'thunder'})).error,'model_locked');
  // A previously active room may contain armed infantry beside a tank. Cached clients must also see a tank-only game.
  const oldSoldiers=[{seat:1,x:room.game.tanks[0].x,y:room.game.tanks[0].y,dir:1,hp:3,exit:0,cooldown:0,phase:0,pose:'fire'}];
  await db.query("update ojjuda_tank_internal.rooms set state=jsonb_set(jsonb_set(state,'{soldiers}',$2::jsonb),'{tanks,1,crewPending}','true') where id=$1",[room.id,JSON.stringify(oldSoldiers)]);
  assert.deepEqual(ok(await call(guest,{action:'read',room_id:room.id})).game,room.game);
  assert.equal((await move(guest,room,command())).error,'not_your_turn');
  assert.equal((await move(a,room,{...command(),moves:Array(251).fill(1)})).error,'bad_request');
  assert.equal((await move(a,room,{...command(),power:101})).error,'bad_request');
  assert.equal((await move(a,room,{...command(),basicWeapon:8})).error,'bad_request');
  assert.equal((await move(a,room,command(15))).error,'bad_request','unknown ammo cannot bypass the server catalog');
  // Forged client cost and state never change authoritative prices or health.
  const request=randomUUID(),before=room;
  const shotStarted=Date.now();
  room=ok(await move(a,room,{...command(6),basicWeapon:2,price:0,hp:999,type:'timeout',windTime:1,wind:999},request));
  assert.ok(room.event.command.windTime>=shotStarted,'server chooses shot timing, ignoring the client override');
  assert.equal(room.event.command.wind,undefined,'clients cannot set the turn wind');
  assert.notEqual(room.game.wind,before.game.wind,'the next player receives new wind');
  assert.equal(room.game.tanks[0].basicWeapon,0,'an old free selection resets to the standard round');
  assert.equal(room.coins,99);assert.equal(room.game.shotNo,1);
  const replay=ok(await move(a,before,command(6),request));assert.equal(replay.coins,99);assert.equal(replay.version,room.version);
  assert.equal((await db.query('select count(*)::integer n from ojjuda_note_internal.spend_requests')).rows[0].n,1);
  assert.equal((await move(a,before,command())).error,'state_conflict');
  // Retired rounds fail without changing the turn or the wallet.
  for(const id of [1,2,4,5,7,9,10,11,12,13,14]){
   assert.equal((await move(guest,room,command(id))).error,'invalid_move');
  }
  await db.query('update public.user_private set coins=0 where user_id=$1',[guest]);
  assert.equal((await move(guest,room,command(6))).error,'coins');
  const unchanged=ok(await call(guest,{action:'read',room_id:room.id}));
  assert.equal(unchanged.coins,0);assert.deepEqual(unchanged.game,room.game);
  room=ok(await move(guest,room,command(0)));assert.equal(room.coins,0);
  for(let i=0;room.game.turn!==0&&i<2;i++)room=ok(await move(guest,room,{weapon:0,angle:room.game.tanks[1].x<room.game.width/2?180:0,power:100,moves:[]}));
  assert.equal(room.game.turn,0,'the owner gets a turn even when a shuffled round starts with the guest');
  assert.equal(room.game.tanks[0].w,0,'returning to an online turn restores the remembered basic shell');
  const digRequest=randomUUID();
  const dupe=await Promise.all([move(a,room,command(6),digRequest),move(a,room,command(6),digRequest)]);assert.equal(dupe.filter(r=>r.ok).length,2);
  room=ok(dupe.find(r=>r.ok));
  assert.equal(room.coins,98,'digging costs exactly 1 jju even with concurrent retry');
  assert.equal(dupe[0].room.version,dupe[1].room.version);
  assert.equal((await db.query('select count(*)::integer n from ojjuda_note_internal.spend_requests')).rows[0].n,2);
  // A missing player cannot hold the room forever.
  await db.query("update ojjuda_tank_internal.rooms set deadline=now()-interval '1 second' where id=$1",[room.id]);
  const timedOut=room;room=ok(await call(a,{action:'read',room_id:room.id}));assert.equal(room.version,timedOut.version+1);assert.equal(room.event.type,'fire');assert.equal(room.event.timeout,true);assert.equal(room.event.computer,true);assert.equal(room.game.shotNo,timedOut.game.shotNo+1);assert.ok(room.rankExcluded.includes(timedOut.game.turn));assert.deepEqual(room.computerSeats,[],'deadline assistance does not evict the returning human');
  room=ok(await call(a,{action:'surrender',room_id:room.id,version:room.version,request_id:randomUUID()}));assert.equal(room.status,'finished');
  const wins=(await db.query('select * from ojjuda_tank_internal.wins')).rows;
  if(timedOut.game.turn===1)assert.equal(wins.length,0,'an AI-assisted survivor cannot receive a ranked win');
  else{assert.equal(wins.length,1);assert.equal(wins[0].user_id,guest,'only the authoritative surviving human receives a win');}
  assert.ok(!JSON.stringify(room).includes(a));assert.ok(!JSON.stringify(room).includes('requests'));
  // The server owns energy, item inventory, and the price even if the client spoofs them.
  let rescue=ok(await call(c,{action:'create',request_id:randomUUID(),options:{mode:'local',title:'방어 아이템 검사',capacity:2}}));
  rescue=ok(await start(c,rescue));
  const setHP=(seat,hp)=>db.query("update ojjuda_tank_internal.rooms set state=jsonb_set(state,array['tanks',$2,'hp'],to_jsonb($3::integer)) where id=$1",[rescue.id,String(seat),hp]);
  await setHP(0,20);
  const nuclear={...command(8),angle:0,power:100,hp:1,price:0,defense:'cushion'};
  assert.equal((await move(c,rescue,nuclear)).error,'nuclear_locked');
  assert.equal((await move(c,rescue,{...command(),defense:'made-up'})).error,'bad_request');
  const waiting=ok(await call(c,{action:'read',room_id:rescue.id}));assert.equal(waiting.version,rescue.version);
  assert.equal(waiting.game.tanks[0].usedDefense,undefined);
  await setHP(0,19);const nonce=randomUUID();
  const fired=ok(await move(c,rescue,nuclear,nonce)),repeat=ok(await move(c,rescue,nuclear,nonce));
  assert.equal(fired.coins,waiting.coins-5);assert.equal(repeat.coins,fired.coins);
  assert.equal(fired.version,repeat.version);assert.equal(fired.event.command.defense,'cushion');
  assert.deepEqual(fired.game.tanks[0].usedDefense,['cushion']);
  await call(c,{action:'leave',room_id:rescue.id});
  const [buyer,opponent]=ids.slice(10,12);
  let packRoom=ok(await create(buyer,2));packRoom=ok(await join(opponent,packRoom));packRoom=ok(await start(buyer,packRoom));
  assert.equal((await move(buyer,packRoom,{...command(3),hp:40,price:0})).error,'piercing_locked');
  const buy=(actor,r,key=randomUUID(),moves=[])=>call(actor,{action:'repair',room_id:r.id,version:r.version,request_id:key,moves,hp:100,price:0});
  assert.equal((await buy(opponent,packRoom)).error,'not_your_turn');
  assert.equal((await buy(buyer,packRoom)).error,'energy_full');
  await db.query("update ojjuda_tank_internal.rooms set state=jsonb_set(state,'{tanks,0,hp}','9') where id=$1",[packRoom.id]);
  await db.query('update public.user_private set coins=1 where user_id=$1',[buyer]);
  assert.equal((await buy(buyer,packRoom)).error,'coins');
  assert.equal((await move(buyer,packRoom,command(3))).error,'coins');
  assert.equal(ok(await call(buyer,{action:'read',room_id:packRoom.id})).game.tanks[0].hp,9);
  await db.query('update public.user_private set coins=4 where user_id=$1',[buyer]);
  const transaction=randomUUID(),orders=await Promise.all([buy(buyer,packRoom,transaction,[1]),buy(buyer,packRoom,transaction,[1])]);
  const paid=ok(orders[0]);assert.deepEqual(ok(orders[1]).game,paid.game);
  assert.equal(paid.coins,2);assert.equal(paid.game.tanks[0].hp,34);assert.equal(paid.game.tanks[0].repaired,true);
  assert.equal(paid.game.turn,packRoom.game.turn);assert.equal(paid.game.shotNo,packRoom.game.shotNo);
  assert.equal(paid.game.wind,packRoom.game.wind);assert.equal(paid.deadline,packRoom.deadline);
  assert.equal((await buy(buyer,paid)).error,'repair_used');assert.equal((await move(buyer,paid,command(8))).error,'nuclear_locked');
  assert.equal((await db.query("select count(*)::integer n from ojjuda_note_internal.spend_requests where request_id=$1 and coins=2 and kind='tank_energy'",[transaction])).rows[0].n,1);
  const pierceRequest=randomUUID(),piercing={...command(3),price:0};
  const shotAfterRepair=ok(await move(buyer,paid,piercing,pierceRequest));
  const retryPierce=ok(await move(buyer,paid,piercing,pierceRequest));
  assert.equal(shotAfterRepair.coins,paid.coins-2);assert.equal(retryPierce.coins,shotAfterRepair.coins);
  const spent=await db.query("select coins from ojjuda_note_internal.spend_requests where request_id=$1 and kind='tank_ammo'",[pierceRequest]);
  assert.deepEqual(spent.rows,[{coins:2}]);
  if(shotAfterRepair.status==='active')ok(await call(opponent,{action:'surrender',room_id:packRoom.id,version:shotAfterRepair.version,request_id:randomUUID()}));
  // Full 12-person admission, membership and reconnect; a 13th cannot enter.
  let large=ok(await create(a,12));for(const id of ids.slice(1,12))large=ok(await join(id,large));
  assert.equal(large.names.length,12);assert.equal((await join(ids[12],large)).error,'room_full');
  ok(await call(a,{action:'leave',room_id:large.id}));large=ok(await call(b,{action:'read',room_id:large.id}));assert.equal(large.hostSeat,0);assert.equal(large.seat,0);
  large=ok(await start(b,large));for(const id of ids.slice(1,12))assert.deepEqual(ok(await call(id,{action:'read',room_id:large.id})).game,large.game);
  for(const role of ['anon','authenticated']){
   await assert.rejects(()=>db.transaction(async tx=>{await tx.exec('set local role '+role);await tx.query("select public.tank_energy_service($1,'repair',$2,0,$3,'{}')",[a,large.id,randomUUID()]);}),/permission denied/);
   await assert.rejects(()=>db.transaction(async tx=>{await tx.exec('set local role '+role);await tx.query("select public.tank_online_service($1,'mine')",[a]);}),/permission denied/);
   await assert.rejects(()=>db.transaction(async tx=>{await tx.exec('set local role '+role);await tx.query('select * from ojjuda_tank_internal.rooms');}),/permission denied/);
  }
  assert.equal((await f.handler(f.request(a,{action:'mine'},{origin:'https://evil.test'}))).status,403);
  console.log('PASS: 12 players, capacity race, authentication, private state, deterministic reconnect, authoritative fire, free basic ammo, atomic paid ammo, insufficient funds, duplicate retries, timeout and host transfer');
 }finally{await f.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
