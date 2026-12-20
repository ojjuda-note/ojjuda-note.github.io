const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const migration=fs.readFileSync(path.resolve(__dirname,'../supabase/migrations/20261220225900_agit_v2_private_rooftop.sql'),'utf8');
test('Rooftop keeps group credentials private, protects votes and enforces spectator rules',async()=>{
 const db=new PGlite();
 try{
  await db.exec("create role anon;create role authenticated;create function public.mask_banned(text) returns text language sql as 'select $1';"+migration);
  const keys=Array.from({length:4},()=>crypto.randomUUID());
  let rid=null;
  const send=async(op,index,args={})=>{
   await db.exec("update agit_v2.seats set wrote=null");
   return (await db.query("select public.agit_v2_call($1,$2,$3,$4) as response",[op,keys[index],rid,args])).rows[0].response;
  };
  const host=await send('create',0,{nick:'달',title:'우리 옥상'});rid=host.id;
  assert.equal((await db.query("select has_table_privilege('anon','agit_v2.rooms','select') as allowed")).rows[0].allowed,false);
  await assert.rejects(send('read',1));
  const guest=await send('join',1,{nick:'별',invite:host.invite});
  assert.equal(guest.invite,null);assert.ok(keys.every(key=>!JSON.stringify(guest).includes(key)));
  const rotated=await send('rotate',0);
  await assert.rejects(send('join',2,{nick:'산',invite:host.invite}));
  await send('join',2,{nick:'산',invite:rotated.invite});
  const proposed=await send('propose',0,{place:'다리',when:new Date(Date.now()+600000)});
  const id=proposed.plans[0].id;
  await assert.rejects(send('confirm',1,{id}));
  assert.equal((await send('vote',1,{id})).plans[0].votes.length,2);
  await send('confirm',0,{id});
  await assert.rejects(send('vote',1,{id}));
  assert.equal((await send('next',0)).saved.length,1);
  await send('sit',0);const game=(await send('sit',1)).board.id;
  await assert.rejects(send('play',2,{game,pos:0}));
  await assert.rejects(send('play',1,{game,pos:0}));
  for(const [i,pos] of [0,1,5,2,10].entries())await send('play',i%2,{game,pos});
  assert.deepEqual((await send('read',2)).board.line,[0,5,10]);
  await assert.rejects(send('play',1,{game,pos:3}));
  await assert.rejects(send('close',1));
  await send('leave',1);await assert.rejects(send('read',1));await send('close',0);await assert.rejects(send('read',2));
 }finally{await db.close()}
});
