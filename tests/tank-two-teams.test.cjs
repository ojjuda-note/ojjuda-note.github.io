const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {fixture,ids}=require('./tank-online-fixture.cjs');

(async()=>{
 const {newGame,createEngine,advance,teamOf,planTeams}=await import('../games/tank/engine.mjs');
 const {computerCommand}=await import('../supabase/functions/tank/computer.mjs');
 function mixedOrder(game){
  const seats=game.tanks.map((_,i)=>i).sort((a,b)=>game.tanks[a].x-game.tanks[b].x);
  assert.equal(new Set(game.tanks.map(t=>t.x)).size,seats.length);
  for(let i=0;i<seats.length;i+=2)assert.notEqual(game.teams[seats[i]],game.teams[seats[i+1]]);
  return seats;
 }
 for(let count=2;count<=12;count+=2){
  const names=Array.from({length:count},(_,i)=>String(i));
  const game=newGame(names,'teams',45,0,'city',[],true);
  const blue=game.tanks.filter((_,i)=>teamOf(i)===0),red=game.tanks.filter((_,i)=>teamOf(i)===1);
  assert.ok(blue.length-red.length<=1);
  mixedOrder(game);
  assert.equal(new Set(blue.map(t=>t.color)).size,1);
  assert.notEqual(blue[0].color,red[0].color);
  assert.deepEqual(createEngine(game).snapshot(),game);
  let state=game;
  for(let i=1;i<count;i+=2)state=advance(state,i,{type:'surrender'}).state;
  assert.ok(state.over,'last red tank knocked out');
  assert.equal(state.tanks.filter(t=>t.hp>0).length,blue.length);
 }
 assert.deepEqual(planTeams([1,1,0]),[1,1,0,0]);
 assert.deepEqual(planTeams([1,1,null,null]),[1,1,0,0]);
 assert.deepEqual(planTeams([null]),[0,1]);
 assert.throws(()=>planTeams(Array(7).fill(1)),/team_full/);
 assert.throws(()=>newGame(['a','b','c'],'odd',1,0,'city',[],true),/invalid_options/);
 const custom=newGame(['a','b','c','cpu'],'custom',1,0,'city',[],true,[1,1,0,0]);
 assert.deepEqual(custom.turnOrder,[0,2,1,3]);
 const orders=new Set(),leftTeams=new Set();
 for(let seed=0;seed<24;seed++){
  const game=newGame(custom.names,'custom',seed,0,'random',[],true,custom.teams);
  const seats=mixedOrder(game);
  leftTeams.add(game.teams[seats[0]]);orders.add(seats.join(','));
  assert.deepEqual(game,newGame(custom.names,'custom',seed,0,'random',[],true,custom.teams));
 }
 assert.equal(leftTeams.size,2);assert.ok(orders.size>4);
 const oldPositions=structuredClone(custom);
 oldPositions.tanks.forEach((t,i)=>{t.x=100+i*140;});
 assert.deepEqual(createEngine(oldPositions).snapshot().tanks,oldPositions.tanks);
 assert.equal(custom.tanks[0].color,custom.tanks[1].color);
 assert.deepEqual(createEngine(custom).snapshot().teams,[1,1,0,0]);
 const shot=structuredClone(custom);shot.terrain.fill(150);
 shot.tanks.forEach((t,i)=>Object.assign(t,{x:[250,180,530,640][i],y:300,hp:i===0?40:100}));
 assert.ok(computerCommand(shot,0).angle<90,'custom teammates are not targets');
 shot.tanks[1].x=400;
 const path=advance(shot,0,{type:'fire',weapon:3,angle:0,power:50,moves:[]}).state;
 assert.deepEqual(path.tanks.map(t=>t.hp),[40,100,85,85]);
 let legacy=structuredClone(custom);delete legacy.teams;
 assert.equal(advance(legacy,1,{type:'surrender'}).state.teams,undefined);
 const field=newGame(['A','B','C','D'],'shot',21,0,'beach',[],true);
 field.terrain.fill(150);
 field.tanks.forEach((t,i)=>Object.assign(t,{x:[200,560,120,680][i],y:300,hp:i===0?40:100}));
 const cpu=computerCommand(field,0);
 assert.ok(cpu.angle<90,'ignore a nearer blue teammate on the opposite side');
 field.tanks[2].x=410;field.tanks[2].defense='reflect';
 const pierced=advance(field,0,{type:'fire',weapon:3,angle:0,power:50,moves:[]}).state;
 assert.deepEqual(pierced.tanks.map(t=>t.hp),[40,85,100,85]);
 assert.equal(pierced.tanks[2].defense,'reflect');
 const blast=newGame(['A','B','C','D'],'blast',21,0,'beach',[],true);
 blast.terrain.fill(150);
 blast.tanks.forEach((t,i)=>Object.assign(t,{x:[200,320,320,800][i],y:300,hp:100}));
 blast.tanks[2].defense='cushion';
 const hit=advance(blast,0,{type:'fire',weapon:0,angle:0,power:100,moves:[]}).state;
 assert.ok(hit.tanks[1].hp<100);assert.equal(hit.tanks[2].hp,100);assert.equal(hit.tanks[2].defense,'cushion');
 const f=await fixture();
 try{
  for(const [index,mode] of ['online','solo','local'].entries()){
   const host=ids[index*4],request=randomUUID();
   const options={title:'두 팀전',capacity:4,mode,teamBattle:true};
   let result=await f.call(host,{action:'create',request_id:request,options});
   assert.equal(result.room?.teamBattle,true,result.error);
   const retry=await f.call(host,{action:'create',request_id:request,options:{...options,teamBattle:false}});
   assert.equal(retry.room.teamBattle,true);
   if(mode==='online'){
    assert.ok((await f.call(ids[1],{action:'list'})).rooms.some(r=>r.code===result.room.code&&r.teamBattle));
    for(const guest of ids.slice(1,4))result=await f.join(guest,result.room);
   }
   result=await f.start(host,result.room);
   assert.ok(result.room?.game?.teamBattle,result.error);
   const room=result.room.id;
   const act=(actor,room,action)=>f.call(actor,{room_id:room.id,version:room.version,request_id:randomUUID(),action});
   result=await act(host,result.room,'surrender');
   assert.equal(result.room.status,'active');
   assert.equal((await f.call(host,{action:'mine'})).room.id,room);
   if(mode==='solo'){
    result=await act(host,result.room,'cpu');
    assert.ok(result.room.game.shotNo>0,'CPU plays on after human elimination');
   }
   if(mode==='online'){
    result=await act(ids[2],result.room,'surrender');
    assert.equal(result.room.status,'finished');
    assert.deepEqual(result.room.game.tanks.map(t=>t.hp),[0,100,0,100]);
    assert.equal((await f.db.query('select count(*)::int n from ojjuda_tank_internal.wins where room_id=$1',[room])).rows[0].n,0);
   }
  }
  const createTeam=async(actor,mode,capacity)=>(await f.call(actor,{action:'create',request_id:randomUUID(),options:{title:'팀 선택',teamBattle:true,mode,capacity}})).room;
  const select=(actor,r,team)=>f.call(actor,{action:'choose_team',room_id:r.id,version:r.version,team});
  const cmd=(actor,r,action)=>f.call(actor,{action,room_id:r.id,version:r.version,request_id:randomUUID()});
  const host=ids[9];
  let room=await createTeam(host,'online',5);
  room=(await f.join(ids[10],room)).room;room=(await f.join(ids[11],room)).room;
  room=(await select(host,room,1)).room;
  assert.equal((await select(ids[13],room,0)).error,'room_not_found');
  const old=room;
  room=(await select(ids[10],room,1)).room;
  assert.equal((await select(ids[11],old,0)).error,'state_conflict');
  room=(await select(ids[11],room,0)).room;
  assert.deepEqual((await f.call(host,{action:'read',room_id:room.id})).room.teamPicks,[1,1,0]);
  room=(await f.start(host,room)).room;
  assert.deepEqual(room.game.teams,[1,1,0,0]);assert.deepEqual(room.computerSeats,[3]);mixedOrder(room.game);
  assert.equal(room.game.names[3],'컴퓨터 1');
  assert.equal((await select(host,room,0)).error,'room_unavailable');
  assert.equal((await cmd(host,room,'cpu')).error,'not_your_turn');
  // Reach the extra seat via real turns, then expire only that seat's deadline.
  for(const seat of [0,2,1]){
   assert.equal(room.game.turn,seat);
   room=(await f.move([host,ids[10],ids[11]][seat],room,{weapon:0,angle:45,power:5,moves:[]})).room;
  }
  assert.equal(room.game.turn,3);
  const before=room.game.shotNo;
  await f.db.query("update ojjuda_tank_internal.rooms set deadline=clock_timestamp()-interval '1 second' where id=$1",[room.id]);
  room=(await f.call(host,{action:'read',room_id:room.id})).room;
  assert.equal(room.game.shotNo,before+1);assert.equal(room.event.actor,3);assert.equal(room.event.computer,true);
  assert.deepEqual(room.game.teams,[1,1,0,0]);
  let single=await createTeam(ids[3],'online',2);
  single=(await select(ids[3],single,1)).room;
  single=(await f.start(ids[3],single)).room;
  assert.deepEqual(single.game.teams,[1,0]);assert.deepEqual(single.computerSeats,[1]);
  let local=await createTeam(ids[12],'local',3);
  local=(await f.call(ids[12],{action:'start',room_id:local.id,version:local.version,request_id:randomUUID(),teams:[0,0,0]})).room;
  assert.deepEqual(local.game.teams,[0,0,0,1,1,1]);assert.deepEqual(local.computerSeats,[3,4,5]);mixedOrder(local.game);
  local=(await f.move(ids[12],local,{weapon:0,angle:45,power:5,moves:[]})).room;
  assert.equal(local.game.turn,3);
  assert.equal((await f.move(ids[12],local,{weapon:0,angle:45,power:5,moves:[]})).error,'not_your_turn');
  assert.equal((await cmd(ids[12],local,'cpu')).room.event.actor,3);
  let solo=await createTeam(ids[13],'solo',3);
  solo=(await f.start(ids[13],solo)).room;
  assert.deepEqual(solo.game.teams,[0,1,0,1]);assert.equal(new Set(solo.game.names).size,4);
 }finally{await f.close();}
 console.log('PASS: even team sizes, multiplayer team choices, automatic CPU seats and turns, legacy replay and team victory');
})().catch(e=>{console.error(e);process.exitCode=1;});
