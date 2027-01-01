const assert=require('node:assert/strict');
const {test}=require('node:test');
const {randomUUID}=require('node:crypto');
const {createFixture,definition,read}=require('./monthly-game-rankings-fixture.cjs');

test('retired purchase and suggestion UI cannot be reached from play or either guide',()=>{
 const fs=require('node:fs'),path=require('node:path');
 for(const file of ['world.html','games/janggi/index.html','games/janggi/ai.html','games/janggi/janggi-levels.css']){
  const body=fs.readFileSync(path.resolve(__dirname,'..',file),'utf8');
  assert.equal(/buy_janggi_round_hints|jg-hint-|data-hints|bd-hint-|추천수|jg-review-toggle|move-hints\.mjs/.test(body),false,file);
 }
 assert.equal(fs.existsSync(path.resolve(__dirname,'../games/janggi/move-hints.mjs')),false);
});

test('post-game evaluation describes only the actual ply and rejects illegal or ended records',async()=>{
 const {describePly}=await import('../games/janggi/review.mjs');
 const {createJanggiStart,janggiRules:r}=await import('../games/janggi/worker-rules.mjs');
 let s=createJanggiStart();
 for(let i=0;i<8;i++){
  const before=JSON.stringify(s),move=r.moves(s)[0];
  const note=describePly(s,move);
  assert.match(note,/^AI 형세 추정 · (초|한|팽팽|여전히 팽팽)/);
  assert.doesNotMatch(note,/추천|[0-9]|최선/);
  assert.equal(JSON.stringify(s),before);
  s=r.apply(s,move);
 }
 assert.throws(()=>describePly(s,{f:99,t:19}));
 assert.throws(()=>describePly({...s,n:200},{pass:1}));
 const b=Array(90).fill('');
 for(const [sq,piece] of [[76,'K'],[13,'k'],[54,'P'],[66,'r'],[67,'r']])b[sq]=piece;
 const forced={...s,b,t:'c',n:42};
 assert.deepEqual(r.moves(forced).map(({f,t})=>({f,t})),[{f:76,t:77}]);
 assert.throws(()=>describePly(forced,{pass:1}));
 assert.ok(describePly(forced,{f:76,t:77}));
});

test('the grandmaster finds a forced mate and avoids a tempting capture that permits one',async()=>{
 const {chooseJanggiMasterMove}=await import('../games/janggi/master-ai.mjs');
 const select=state=>chooseJanggiMasterMove(state,r,{level:'grandmaster',random:()=>0});
 const {searchRules:r}=await import('../games/janggi/search-rules.mjs');
 function position(turn,pieces){
  const b=Array(90).fill('');
  for(const [square,piece] of pieces)b[square]=piece;
  return {b,t:turn,n:50,passes:0};
 }
 function mate(s){return r.isCheck(s)&&r.moves(s).length===0;}
 function forcesMate(s,move){
  const checked=r.apply(s,move);
  if(r.pointsDue(checked)||!r.isCheck(checked))return false;
  return r.moves(checked).every(reply=>{
   const next=r.apply(checked,reply);
   return !r.pointsDue(next)&&r.moves(next).some(m=>mate(r.apply(next,m)));
  });
 }
 const attack=position('c',[[13,'k'],[17,'H'],[36,'R'],[38,'R'],[42,'r'],[53,'p'],[85,'K']]);
 assert.ok(forcesMate(attack,select(attack)));
 const defense=position('h',[[0,'R'],[14,'a'],[21,'H'],[22,'k'],[27,'R'],[64,'p'],[69,'r'],[76,'K']]);
 const allowsMate=move=>{
  const next=r.apply(defense,move);
  return r.moves(next).some(attack=>forcesMate(next,attack));
 };
 assert.equal(allowsMate({f:22,t:21}),true);
 assert.equal(allowsMate(select(defense)),false);
});

test('retiring the two RPCs blocks new charges while preserving receipts, paid exclusions and regular streaks',async()=>{
 const {db,actor,claim}=await createFixture();
 try {
  const old=read('20261005053032_current_game_win_streaks.sql');
  await db.exec(`alter table ojjuda_game_internal.practice_results add primary key(user_id,round_id),alter column created_at set default clock_timestamp(),
   add constraint practice_results_difficulty_check check(difficulty in ('easy','normal','hard'));
   grant usage on schema ojjuda_game_internal to authenticated;
   alter table public.user_private add column coins integer not null default 0;
   create schema ojjuda_note_internal;
   create table ojjuda_note_internal.spend_requests(request_id uuid primary key,user_id uuid,kind text,coins int,result jsonb);`);
  await db.exec(definition(old,'ojjuda_game_internal.record_practice_game_result'));
  await db.exec(definition(old,'public.record_practice_game_result'));
  await db.exec(read('20261115105216_janggi_difficulty_streaks.sql'));
  await db.exec(read('20261128145249_janggi_paid_move_hints.sql'));
  const a=randomUUID(),b=randomUUID(),paid=randomUUID(),free=randomUUID();
  await actor(a,'tester');await actor(b,'second');
  await db.query('insert into public.user_private(user_id,coins) values($1,100) on conflict(user_id) do update set coins=100',[a]);
  await claim(a);await db.exec('set role authenticated');
  const one=async(sql,params)=>(await db.query(sql,params)).rows[0].v;
  const buy=(owner,round)=>one('select public.buy_janggi_round_hints($1,$2) v',[owner,round]);
  const record=(round,result)=>one("select public.record_practice_game_result('janggi',$1,$2,'normal') v",[round,result]);
  await assert.rejects(buy(b,paid),/not_signed_in/);
  assert.equal((await buy(a,paid)).charged,100);
  assert.deepEqual(await buy(a,paid),{ok:true,coins:0,round:paid,charged:0});
  assert.equal((await buy(a,randomUUID())).reason,'coins');
  for(const outcome of ['win','draw','loss'])assert.equal((await record(paid,outcome)).ranked,false);
  assert.equal((await record(free,'win')).streak.current,1);
  await assert.rejects(buy(a,free),/round_unavailable/);
  await db.exec('reset role');
  assert.equal(await one('select count(*)::int v from ojjuda_game_internal.practice_results where round_id=$1',[paid]),0);
  assert.equal(await one('select count(*)::int v from ojjuda_note_internal.spend_requests where request_id=$1',[paid]),1);
  await db.query('update public.user_private set coins=500 where user_id=$1',[a]);
  const retire=read('20270101155422_retire_janggi_round_hints.sql');
  await db.exec(retire);await db.exec(retire);
  await db.exec('set role authenticated');
  const blocked=randomUUID();
  await assert.rejects(buy(a,blocked),/permission denied/);
  await assert.rejects(one('select ojjuda_game_internal.buy_janggi_round_hints($1,$2) v',[a,blocked]),/permission denied/);
  assert.equal((await record(paid,'win')).ranked,false);
  assert.equal((await record(randomUUID(),'win')).streak.current,2);
  await db.exec('reset role');
  assert.equal(await one('select coins v from public.user_private where user_id=$1',[a]),500);
  assert.equal(await one('select count(*)::int v from ojjuda_note_internal.spend_requests where user_id=$1',[a]),1);
  assert.equal(await one('select count(*)::int v from ojjuda_game_internal.practice_results where round_id=$1',[paid]),0);
  await db.exec('set role anon');await assert.rejects(buy(a,randomUUID()),/permission denied/);
 } finally{await db.close();}
});
