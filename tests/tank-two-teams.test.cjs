const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {fixture,ids}=require('./tank-online-fixture.cjs');

(async()=>{
 const {newGame,createEngine,advance,teamOf}=await import('../games/tank/engine.mjs');
 const {computerCommand}=await import('../supabase/functions/tank/computer.mjs');
 for(let count=2;count<=12;count++){
  const names=Array.from({length:count},(_,i)=>String(i));
  const game=newGame(names,'teams',45,0,'city',[],true);
  const blue=game.tanks.filter((_,i)=>teamOf(i)===0),red=game.tanks.filter((_,i)=>teamOf(i)===1);
  assert.ok(blue.length-red.length<=1);
  assert.ok(Math.max(...blue.map(t=>t.x))<Math.min(...red.map(t=>t.x)));
  assert.equal(new Set(blue.map(t=>t.color)).size,1);
  assert.notEqual(blue[0].color,red[0].color);
  assert.deepEqual(createEngine(game).snapshot(),game);
  let state=game;
  for(let i=1;i<count;i+=2)state=advance(state,i,{type:'surrender'}).state;
  assert.ok(state.over,'last red tank knocked out');
  assert.equal(state.tanks.filter(t=>t.hp>0).length,blue.length);
 }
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
 }finally{await f.close();}
 console.log('PASS: 2–12 seats, team deployment, targeting, friendly fire, persistence, team victory and three play modes');
})().catch(e=>{console.error(e);process.exitCode=1;});
