const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {createFixture,installYutRankings,read}=require('./monthly-game-rankings-fixture.cjs');

test('field size, actual wins, ties, receipt retries, personal place and month close',async t=>{
 const {db,actor,claim,clock}=await createFixture();
 t.after(()=>db.close());
 await installYutRankings(db);
 await db.exec(`
  create schema ojjuda_marble_internal;
  create table ojjuda_marble_internal.rooms(id uuid primary key,state jsonb);
  create table ojjuda_bang_internal.rooms(id uuid primary key,state jsonb,mode text,status text,
   expires_at timestamptz,members uuid[],options jsonb,capacity int);
 `);
 const one=async(q,a=[])=> (await db.query(q,a)).rows[0].v;
 const migration=read('20261210061341_arcade_rank_conditions.sql');
 await db.exec(migration);
 await db.exec(migration);
 const member=async name=>{const id=randomUUID();await actor(id,name);return id};
 const old=await member('old'),a=await member('a'),b=await member('b'),c=await member('c');
 const dec='2026-12-01 01:00+09',jan='2027-01-01 01:00+09',feb='2027-02-01 01:00+09';
 const before=async(game,start=dec,end=jan)=>(await db.query(`
  select nick,score::int wins,details from ojjuda_ranking_internal.candidates($1,$2,$3)
  order by priority desc,score desc,achieved_at,identity_key`,[game,start,end])).rows;
 await clock('2026-12-10T00:00Z');await claim(old);
 const receipt=randomUUID();
 assert.equal((await one('select public.record_yut_result($1,true,null) v',[receipt])).ok,true);
 const sized=(id,n)=>one('select public.record_yut_result($1,true,null,$2) v',[id,n]);
 assert.equal((await sized(receipt,8)).duplicate,true);
 assert.equal(await one('select players v from ojjuda_guest_internal.round_records where round_id=$1',[receipt]),null);
 await claim(a);const run=randomUUID();
 await db.exec('set role authenticated');
 assert.equal((await sized(run,9)).reason,'invalid');
 assert.equal((await sized(run,4)).ok,true);
 assert.equal((await sized(run,4)).duplicate,true);
 assert.equal((await sized(run,8)).reason,'request_conflict');
 await db.exec('reset role');
 const write=async(game,id,day,seats,won=true)=>{
  const rid=randomUUID();
  if(game==='bang'){
   await db.query("insert into ojjuda_bang_internal.rooms(id,state) values($1,jsonb_build_object('players',to_jsonb(array_fill(1,array[$2::int]))))",[rid,seats]);
   await db.query("insert into ojjuda_bang_internal.results(room_id,user_id,won,achieved_at) values($1,$2,$3,$4)",[rid,id,won,day]);
  }else await db.query(`insert into ojjuda_guest_internal.round_records(game,actor_key,user_id,round_id,value,source,achieved_at,players)
  values($1,'member:'||$2,$2::uuid,$3,$4,'solo',$5,$6)`,[game,id,rid,+won,day,seats]);
 };
 const d=i=>'2026-12-10 01:'+String(i).padStart(2,'0')+':00Z';
 const j=i=>'2027-01-03 01:'+String(i).padStart(2,'0')+':00Z';
 for(let i=0;i<9;i++)await write('yut',old,d(i),null);
 await write('yut',a,d(11),8);
 await write('yut',b,d(12),6);await write('yut',b,d(13),6);
 await write('yut',c,d(14),8);
 const december=await before('yut');
 assert.deepEqual(december.map(r=>[r.nick,r.wins]),[['old',10],['b',2],['a',2],['c',1]]);
 assert.deepEqual(december[0].details,{source:'best_streak'});
 assert.deepEqual(december[2].details,{source:'best_streak',minPlayers:4,maxPlayers:8});
 await clock('2027-01-15T00:00Z');
 for(const game of ['bang','tour','yut']){
  for(let i=0;i<5;i++)await write(game,a,j(i),4);
  await write(game,b,jan,7);await write(game,b,j(1),4);await write(game,b,j(2),7);
  await write(game,b,j(3),5,false);await write(game,b,j(4),7);
  await write(game,c,j(5),7);await write(game,c,j(6),7);
  await write(game,c,feb,7);
  const rows=await before(game,jan,feb);
  assert.deepEqual(rows.map(r=>[r.nick,r.details.players,r.wins]),[['b',7,2],['c',7,2],['a',4,5]],game);
  const leaders=await one('select ojjuda_ranking_internal.current_rows($1)::jsonb v',[game]);
  assert.deepEqual(leaders.map(r=>[r.nick,r.players,r.score]),[['b',7,2],['c',7,2],['a',4,5]]);
 }
 for(let i=0;i<10;i++)await write('yut',await member('p'+i),j(10+i),5);
 const personal=await one("select public.community_game_monthly_personal('yut',null) v");
 assert.equal(personal.mine.rank,13);assert.equal(personal.mine.players,4);assert.equal(personal.mine.score,5);
 assert.deepEqual(await before('yut'),december);
 assert.equal(await one("select has_function_privilege('authenticated','ojjuda_ranking_internal.field_streaks(text,timestamptz,timestamptz)','EXECUTE') v"),false);
 await clock('2027-02-02T00:00Z');
 for(const [month,name] of [['2026-12-01','old'],['2027-01-01','b']]){
  await db.query('select ojjuda_ranking_internal.close_month($1)',[month]);
  assert.equal(await one("select winners->'yut'->>'nick' v from ojjuda_ranking_internal.archives where month_start=$1",[month]),name);
 }
});
