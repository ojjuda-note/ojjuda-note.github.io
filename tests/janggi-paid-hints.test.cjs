const assert=require('node:assert/strict');
const {test}=require('node:test');
const {randomUUID}=require('node:crypto');
const {createFixture,definition,read}=require('./monthly-game-rankings-fixture.cjs');

test('each side gets distinct legal hints for its position; a forced reply has one choice',async()=>{
 const {recommendMoves,hintArrow,hintPanel}=await import('../games/janggi/move-hints.mjs');
 const {createJanggiStart,janggiRules:r}=await import('../games/janggi/worker-rules.mjs');
 let s=createJanggiStart();
 for(let i=0;i<4;i++){
  const before=JSON.stringify(s),moves=recommendMoves(s),legal=r.moves(s);
  assert.equal(JSON.stringify(s),before);
  assert.equal(moves.length,3);
  assert.equal(new Set(moves.map(m=>m.f+','+m.t)).size,3);
  assert.ok(moves.every(m=>legal.some(candidate=>candidate.f===m.f&&candidate.t===m.t)));
  const hints={moves,position:s,index:0};
  assert.match(hintPanel(hints,s),/aria-pressed="true"/);
  assert.match(hintArrow(hints,s,square=>[square%9,Math.floor(square/9)]),/pointer-events="none"/);
  s=r.apply(s,moves[0]);
  assert.equal(hintArrow(hints,s,()=>[0,0]),'');
 }
 const b=Array(90).fill('');
 for(const [sq,piece] of [[76,'K'],[13,'k'],[54,'P'],[66,'r'],[67,'r']])b[sq]=piece;
 assert.deepEqual(recommendMoves({...s,b,t:'c',n:42}),[{f:76,t:77}]);
 const done={...s,n:200};
 assert.deepEqual(recommendMoves(done),[]);
});

test('a paid round costs 100 once and is excluded from records even when submitted directly',async()=>{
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
  await db.exec('set role anon');await assert.rejects(buy(a,randomUUID()),/permission denied/);
 } finally{await db.close();}
});
