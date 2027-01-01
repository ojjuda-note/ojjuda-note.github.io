const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {gradeFixture}=require('./janggi-grade-fixture.cjs');

test('personal grade follows accepted AI rounds once, across dates and all 21 grades',async()=>{
 const {db,claim,a,b,one,record,get,paid}=await gradeFixture();
 try {
  const progress=async(grade,wins,losses,revision,owner=a)=>{
   assert.deepEqual((await get(owner)).progress,{grade,wins,losses,revision});
  };
  const legacy=randomUUID();
  await db.exec('set role anon');
  await assert.rejects(get(),/permission denied/);
  await assert.rejects(record('win',1),/permission denied/);
  await db.exec('reset role;set role authenticated');
  await assert.rejects(get(),/not_signed_in/);
  await claim(a);
  await assert.rejects(get(b),/not_signed_in/);
  await assert.rejects(record('win',1,randomUUID(),b),/not_signed_in/);
  for(const grade of [0,null,22])await assert.rejects(record('win',grade),/invalid_janggi_result/);
  await assert.rejects(record('forged',2),/invalid_janggi_result/);
  await assert.rejects(record('win',1,null),/invalid_janggi_result/);
  await assert.rejects(one('select * from ojjuda_game_internal.janggi_grades'),/permission denied/);
  await assert.rejects(one('update ojjuda_game_internal.janggi_grades set grade=21'),/permission denied/);
  await assert.rejects(one('select * from ojjuda_game_internal.janggi_grade_rounds'),/permission denied/);
  await progress(1,0,0,0);
  await one("select public.record_practice_game_result('janggi',$1,'win','easy') v",[legacy]);
  assert.equal((await record('win',1,legacy)).counted,false);
  assert.equal((await record('win',1,paid)).counted,false);
  await progress(1,0,0,0);
  const first=randomUUID();
  const start=await record('win',3,first); // 12급 beats 10급. Counts as one consecutive win.
  assert.equal(start.counted,true);assert.equal(start.change,null);
  assert.equal(start.streak.current,2,'legacy easy win and new 10급 win, paid round excluded');
  await progress(1,1,0,1);
  await db.exec('reset role');
  await db.query("update ojjuda_game_internal.practice_results set created_at=now()-interval '32 days' where round_id=$1",[first]);
  await db.exec('set role authenticated');
  await progress(1,1,0,1);
  await record('win',3,first);
  await progress(1,1,0,1);
  await assert.rejects(record('win',4,first),/result_already_recorded/);
  await assert.rejects(record('loss',3,first),/result_already_recorded/);
  await record('win',1);
  const third=randomUUID();
  const promotion=await record('win',1,third);
  assert.deepEqual(promotion.change,{from:1,to:2,revision:3});
  assert.deepEqual((await record('win',1,third)).change,promotion.change);
  await progress(2,0,0,3);
  await record('win',1); // Lower-grade wins cannot be farmed for a promotion.
  await progress(2,0,0,4);
  await record('win',2);await record('win',4);
  await progress(2,2,0,6);
  await record('loss',2);
  await progress(2,0,1,7);
  await record('win',2);await record('win',2);
  await progress(2,2,0,9);
  await record('draw',2);
  await progress(2,2,0,10);
  assert.deepEqual((await record('win',3)).change,{from:2,to:3,revision:11});
  await record('loss',3);
  const secondLoss=randomUUID();
  assert.deepEqual((await record('loss',3,secondLoss)).change,{from:3,to:2,revision:13});
  await progress(2,0,0,13);
  const retried=await record('win',1,third);
  assert.equal(retried.progress.revision,13,'old response cannot replace current grade');
  await claim(b);await progress(1,0,0,0,b);
  await assert.rejects(record('win',1),/not_signed_in/);
  const surprise=randomUUID();
  const upset=await record('win',13,surprise,b); // 12급 vs 1단 goes to 11급.
  assert.deepEqual(upset.change,{from:1,to:2,revision:1,instant:true});
  assert.equal(upset.streak.current,1,'ordinary practice ledger still sees one win');
  await progress(2,0,0,1,b);
  assert.deepEqual((await record('win',13,surprise,b)).change,upset.change);
  await progress(2,0,0,1,b);
  await record('win',4,randomUUID(),b);
  await progress(2,1,0,2,b);
  let serial=2;
  for(let g=2;g<=18;g++){
   // Exact three-step gaps, including 3급 vs 1단, 1급 vs 3단 and 6단 vs 9단.
   const reply=await record('win',g+3,randomUUID(),b);
   assert.deepEqual(reply.change,{from:g,to:g+1,revision:++serial,instant:true});
   await progress(g+1,0,0,serial,b);
  }
  await record('loss',21,randomUUID(),b);
  await progress(19,0,1,++serial,b);
  await record('win',21,randomUUID(),b);
  await progress(19,1,0,++serial,b);
  await claim(a);
  let revision=13;
  for(let g=2;g<=21;g++){
   for(let win=1;win<=3;win++){
    const r=await record('win',g);
    assert.equal(r.progress.grade,Math.min(g+(win===3?1:0),21));
    assert.equal(r.progress.wins,win%3);assert.equal(r.progress.revision,++revision);
    assert.equal(!!r.change,win===3&&g<21);
   }
  }
  for(let g=21;g>=1;g--){
   await record('loss',g);
   const r=await record('loss',g);
   assert.equal(r.progress.grade,Math.max(g-1,1));
   assert.equal(!!r.change,g>1);revision+=2;
   await progress(Math.max(g-1,1),0,0,revision);
  }
  await db.exec('reset role');
  assert.equal(await one("select count(*)::int v from ojjuda_game_internal.janggi_grade_rounds"),revision+serial);
  assert.equal(await one("select count(distinct difficulty)::int v from ojjuda_game_internal.practice_results where game='janggi'"),6);
  assert.equal(await one("select count(*)::int v from ojjuda_note_internal.spend_requests"),1);
  await db.query('delete from public.profiles where id=$1',[a]);
  assert.equal(await one('select count(*)::int v from ojjuda_game_internal.janggi_grades'),1);
  await db.query('delete from public.profiles where id=$1',[b]);
  assert.equal(await one('select count(*)::int v from ojjuda_game_internal.janggi_grades'),0);
 } finally {await db.close()}
});
