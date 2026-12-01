const assert=require('node:assert/strict');
const {test}=require('node:test');
const {fixture,account,person,answersFor,fixtureTest,clinical,smcl,typeTest,smAnswers,shareTest}=require('./fixtures/pajang-assessment-fixture.cjs');

test('reciprocal roles compare opposite source totals symmetrically, preserving raw zero and original scoring',async t=>{
  const f=await fixture(t);
  const mine=await shareTest(f,1,smcl,smAnswers(4,0));
  await shareTest(f,2,smcl,smAnswers(0,4));
  await shareTest(f,3,smcl,smAnswers(4,0));
  assert.deepEqual(mine.scores.map(s=>[s.id,s.raw,s.min,s.max]),[
    ['dominance',96,0,96],['submission',0,0,96]]);
  const pair=(await f.peer(1,2)).comparison[0];
  assert.deepEqual(pair.scores.map(s=>[s.id,s.peerId,s.mine,s.peer,s.mode]),[
    ['dominance','submission',96,96,'reciprocal'],['submission','dominance',0,0,'reciprocal']]);
  assert.equal(pair.scores[0].label,'주도 역할의 즐거움');
  assert.equal(pair.scores[0].peerLabel,'받는 역할의 즐거움');
  const forward=await f.matches(1);const reverse=await f.matches(2);
  assert.deepEqual(forward.items.map(p=>[p.id,p.assessmentSimilarity,p.combinedScore]),[
    [person(2),100,46.6667],[person(3),0,33.3333]]);
  assert.equal(reverse.items.find(p=>p.id===person(1)).assessmentSimilarity,100);
  assert.equal(forward.items[0].answerPercent,null);assert.equal(forward.items[0].answerCommon,0);
  assert.ok(forward.items[0].reasons.every(r=>r.mode==='reciprocal'&&r.id!==r.peerId));
  const shared=(await f.peer(1,2)).results[0];
  assert.equal(shared.adult,true);assert.equal(shared.sensitive,true);assert.equal('answers' in shared,false);
  assert.deepEqual(shared.source,smcl.source);
});

test('legacy axes keep same-axis scoring and peers receive the source type profile without private responses',async t=>{
  const f=await fixture(t);
  for(const n of [1,2])await shareTest(f,n,typeTest,answersFor(typeTest,3));
  const view=await f.peer(1,2);const result=view.results[0];
  assert.deepEqual(result.typeProfile,typeTest.typeProfile);assert.equal(result.adult,false);
  assert.equal('answers' in result,false);assert.equal(view.comparison[0].scores.length,4);
  for(const axis of view.comparison[0].scores){
    assert.equal(axis.id,axis.peerId);assert.equal(axis.label,axis.peerLabel);assert.equal(axis.mode,'same');
    assert.equal(axis.mine,30);assert.equal(axis.peer,30);assert.equal(axis.min,10);assert.equal(axis.max,50);
  }
  for(const n of [1,2])await f.share(n,await f.save(n));
  const legacy=(await f.peer(1,2)).comparison.find(r=>r.testId==='fixture');
  assert.deepEqual(legacy.scores.map(s=>[s.id,s.mine,s.peer]),[['first',5,5],['second',16,16]]);
  assert.equal((await f.matches(1)).items[0].commonTests,2);
});

test('invalid reciprocal maps and incomplete or corrupt score axes fail closed',async t=>{
  const f=await fixture(t);
  const badMaps=[null,{},[],{mode:'same',pairs:smcl.matching.pairs},
    {...smcl.matching,extra:true},{mode:'reciprocal',pairs:[]},
    {mode:'reciprocal',pairs:[{mine:'dominance',peer:'submission'}]},
    {mode:'reciprocal',pairs:[{mine:'dominance',peer:'submission'},{mine:'dominance',peer:'submission'}]},
    {mode:'reciprocal',pairs:[{mine:'dominance',peer:'unknown'},{mine:'submission',peer:'dominance'}]},
    {mode:'reciprocal',pairs:[{mine:'dominance',peer:'dominance'},{mine:'submission',peer:'submission'}]},
    {mode:'reciprocal',pairs:[{mine:'dominance',peer:'submission',weight:2},{mine:'submission',peer:'dominance'}]}];
  for(let i=0;i<badMaps.length;i++)await assert.rejects(
    ()=>f.insert({...smcl,id:`invalid_${i}`,matching:badMaps[i]}),e=>e.code==='22023');
  await shareTest(f,1,smcl,smAnswers(4,0));
  const peer=await shareTest(f,2,smcl,smAnswers(0,4));
  for(const scores of [[],peer.scores.slice(0,1),[peer.scores[0],peer.scores[0]],
    [peer.scores[0],{...peer.scores[1],id:'unknown'}],
    [peer.scores[0],{...peer.scores[1],position:null}],
    [peer.scores[0],{...peer.scores[1],position:101}],
    [peer.scores[0],{...peer.scores[1],min:96,max:96}]]){
    await f.db.query('update pajang_private.assessment_results set scores=$1 where member=$2',[scores,person(2)]);
    assert.equal((await f.matches(1)).total,0);
    assert.deepEqual((await f.peer(1,2)).comparison,[]);
  }
  await f.db.query('update pajang_private.assessment_results set scores=$1 where member=$2',[peer.scores,person(2)]);
  assert.equal((await f.matches(1)).total,1);
});

test('SM processing and publication consents remain separate; clinical responses never enter comparison',async t=>{
  const f=await fixture(t);const answers=smAnswers(0,0);
  await assert.rejects(()=>f.save(1,smcl.id,answers),e=>e.code==='42501');
  const mine=await f.save(1,smcl.id,answers,true);
  assert.equal(mine.shared,false);assert.equal((await f.peer(2,1)).results.length,0);
  await assert.rejects(()=>f.share(1,mine),e=>e.code==='42501');
  await f.share(1,mine,true,true);assert.equal((await f.matches(1)).total,0);
  let peer=await shareTest(f,2,smcl,answers);
  assert.equal((await f.matches(1)).items[0].assessmentSimilarity,100,'zero is a valid source answer');
  const stored=(await f.db.query(`select sensitive_consent_at,sharing_consent_at,shared_until
    from pajang_private.assessment_results where member=$1 and test_id=$2`,[person(1),smcl.id])).rows[0];
  assert.ok(stored.sensitive_consent_at&&stored.sharing_consent_at);
  assert.equal(new Date(stored.shared_until)-new Date(stored.sharing_consent_at),365*86400000);
  peer=await f.share(2,peer,false);assert.equal((await f.matches(1)).total,0);
  await f.share(2,peer,true,true);
  await f.db.query(`update pajang_private.assessment_results
    set sharing_consent_at=now()-interval '366 days',shared_until=now()-interval '1 day' where member=$1`,[person(2)]);
  assert.equal((await f.matches(1)).total,0);assert.equal((await f.peer(1,2)).results.length,0);
  const phq=clinical.find(d=>d.id==='phq9');
  for(const n of [1,2]){
    const r=await f.save(n,phq.id,answersFor(phq,0),true);
    await assert.rejects(()=>f.share(n,r,true,true),e=>e.code==='42501');
  }
  assert.equal((await f.matches(1)).total,0);
  await assert.rejects(()=>f.db.query(`update pajang_private.assessment_results set sensitive_consent_at=null
    where member=$1 and test_id=$2`,[person(1),smcl.id]),e=>e.code==='42501');
});

test('recommendations preserve the 60/40 component, unavailable values and deterministic ordering',async t=>{
  const f=await fixture(t);
  await shareTest(f,1,smcl,smAnswers(4,0));
  await shareTest(f,2,smcl,smAnswers(2,2)); // role similarity 50
  await shareTest(f,4,smcl,smAnswers(0,4)); // role similarity 100, no common answers
  for(const n of [1,2,3])await f.vote(n,1,'am',10,0);
  await f.vote(1,2,'pm',11,1);await f.vote(2,2,'pm',11,1);
  const rows=(await f.matches(1)).items;
  assert.deepEqual(rows.map(p=>[p.id,p.combinedScore,p.answerPercent,p.answerCommon,p.answerSame,
    p.assessmentSimilarity,p.commonTests]),[
    [person(2),60,100,2,2,50,1],
    [person(3),53.3333,100,1,1,null,0],
    [person(4),46.6667,null,0,0,100,1]
  ]);
  assert.equal(rows[1].similarity,null);assert.deepEqual(rows[1].reasons,[]);
  assert.equal(rows[2].match,null);assert.equal(rows[1].match,100);
  for(const row of rows)assert.deepEqual((await f.peer(1,Number(row.id.slice(-1)))).match,
    Object.fromEntries(['combinedScore','answerPercent','answerCommon','answerSame','assessmentSimilarity','commonTests']
      .map(key=>[key,row[key]])),'profile and feed use the same weighted evidence');
  assert.equal((await f.peer(1,5)).match,null);
  assert.deepEqual((await f.matches(1,'female')).items.map(p=>p.id),[person(2),person(4)]);
  assert.deepEqual((await f.matches(1,'all',1)).items.map(p=>p.id),[person(3),person(4)]);
  await f.vote(5,1,'am',10,0);await f.vote(6,1,'am',10,0);
  assert.deepEqual((await f.matches(1)).items.map(p=>p.id),[person(2),person(3),person(5),person(6),person(4)]);
  await f.vote(5,2,'pm',11,1);
  assert.deepEqual((await f.matches(1)).items.map(p=>p.id),[person(2),person(5),person(3),person(6),person(4)]);
});

test('historical answers match the exact question and slot, with literal whitespace-only text comparison',async t=>{
  const f=await fixture(t);
  await f.vote(1,1,'am',1,0);await f.vote(1,1,'pm',2,1);
  await f.vote(2,1,'am',1,0);await f.vote(2,1,'pm',2,0);
  await f.vote(3,1,'am',999,0);await f.vote(3,1,'pm',1,0);
  await f.vote(1,2,'am',3,0);await f.vote(2,2,'am',3,null,true);
  await f.answer(1,'  함께\n  산책  ',1,'am','오늘의 공식 질문');
  await f.answer(2,'함께 산책',1,'am','오늘의 공식 질문');
  await f.answer(3,'함께 산책',1,'am','다른 공식 질문');
  await f.answer(1,'coffee',2,'pm','내가 좋아하는 것');
  await f.answer(2,'Coffee',2,'pm','내가 좋아하는 것');
  const rows=(await f.matches(1)).items;
  assert.deepEqual(rows.map(p=>[p.id,p.answerCommon,p.answerSame,p.answerPercent,p.combinedScore]),[
    [person(2),4,2,50,43.3333]
  ]);
  const balances=(await f.db.query('select * from pajang_assessment_internal.answer_comparisons($1,true)',[person(1)])).rows;
  assert.deepEqual(balances.map(p=>[p.member,p.common,p.agree,Number(p.percent)]),[[person(2),2,1,50]]);
});

test('answer matching excludes private, expired, hidden, unknown, masked and future content on either side',async t=>{
  const f=await fixture(t);
  for(const n of [1,2]){
    await f.answer(n,'가',1,'am','현재도 공개된 질문',true,365);
    await f.answer(n,'가',2,'am','이전 창만 공개',false,365);
    await f.answer(n,'가',30,'am','30일 지난 답변',true,30);
    await f.answer(n,'가',365,'am','365일 지난 답변',true,365);
    await f.answer(n,'가',-1,'am','미래 답변',true,365);
    await f.answer(n,'가',3,'am',null,true,365);
    await f.answer(n,' \t\n ',4,'am','빈 응답',true,365);
    await f.answer(n,'❤️❤️',5,'am','마스킹',true,365);
    await f.answer(n,'같은 ❤️❤️',6,'am','일부 마스킹',true,365);
    await f.vote(n,365,'am',99,0);await f.vote(n,-1,'am',98,0);
  }
  let items=(await f.matches(1)).items;assert.equal(items.length,1);assert.equal(items[0].answerCommon,1);
  await f.db.query(`insert into ojjuda_admin_internal.pajang_answer_moderation
    select person,day,slot from pajang_private.answers where person=$1 and question_prompt='현재도 공개된 질문'`,[person(2)]);
  assert.equal((await f.matches(1)).total,0);
  await f.db.exec('delete from ojjuda_admin_internal.pajang_answer_moderation');
  await f.db.query(`insert into ojjuda_admin_internal.pajang_answer_moderation
    select person,day,slot from pajang_private.answers where person=$1 and question_prompt='현재도 공개된 질문'`,[person(1)]);
  assert.equal((await f.matches(1)).total,0);
  await f.vote(1,1,'am',1,0);await f.vote(2,1,'am',1,0);
  assert.equal((await f.matches(1)).items[0].answerCommon,1);
  await f.db.query(`insert into ojjuda_admin_internal.pajang_balance_moderation
    select member,day,slot from pajang_private.balance_votes where member=$1 and question_index=1`,[person(1)]);
  assert.equal((await f.matches(1)).total,0);
});

test('only opened Seoul slots count while current-round public answers remain available',async t=>{
  const f=await fixture(t);
  await f.db.exec(`create or replace function pajang_private.answer_window(instant timestamptz)
    returns table(day date,slot text,next_at timestamptz) language sql stable strict set search_path='' as $$
    select (instant at time zone 'Asia/Seoul')::date,'am'::text,instant+interval '12 hours'; $$;`);
  for(const n of [1,2]){
    await f.vote(n,0,'am',1,0);await f.vote(n,0,'pm',2,0);
    await f.answer(n,'같은 답변',0,'am','오전 질문',false);
    await f.answer(n,'같은 답변',0,'pm','오후 질문',true);
  }
  assert.equal((await f.matches(1)).items[0].answerCommon,2);
  assert.equal((await f.matches(1)).items[0].answerSame,2);
});

test('new recommendation routes keep authentication, owner, block, adult, suspension, pause and same-version guards',async t=>{
  const f=await fixture(t);
  for(const n of [1,2,3,4,5,6])await shareTest(f,n,smcl,smAnswers(2,2));
  for(const n of [0,7,8])await assert.rejects(()=>f.matches(n),e=>e.code==='42501');
  await assert.rejects(()=>f.peer(1,1),e=>e.code==='42501');
  await assert.rejects(()=>f.save(2,smcl.id,smAnswers(1,1),true,1,1),e=>e.code==='42501');
  await f.db.query('insert into pajang_private.blocks values($1,$2)',[person(2),person(1)]);
  await assert.rejects(()=>f.peer(1,2),e=>e.code==='42501');
  await f.db.query("update auth.users set banned_until=now()+interval '1 day' where id=$1",[account(3)]);
  await f.db.query('update ojjuda_account_internal.member_identity set birth_date=null where user_id=$1',[account(4)]);
  await f.db.query('update auth.users set deleted_at=now() where id=$1',[account(5)]);
  await f.db.query("update public.user_private set banned_until=now()+interval '1 day' where user_id=$1",[account(6)]);
  assert.equal((await f.matches(1)).total,0);
  await f.db.exec('delete from pajang_private.blocks');
  await f.db.query('update pajang_private.assessment_catalog set enabled=false where test_id=$1',[smcl.id]);
  assert.equal((await f.matches(1)).total,0);
  await f.insert({...smcl,version:2});
  await f.share(1,await f.save(1,smcl.id,smAnswers(2,2),true,2),true,true);
  assert.equal((await f.matches(1)).total,0);
  await f.db.exec('set role authenticated');
  assert.equal((await f.matches(1)).total,0);
  await assert.rejects(()=>f.db.query('select pajang_assessment_internal.comparison_pairs($1)',[smcl]),e=>e.code==='42501');
  await assert.rejects(()=>f.db.query('select * from pajang_assessment_internal.answer_comparisons($1)',[person(1)]),e=>e.code==='42501');
  await assert.rejects(()=>f.db.query('select * from pajang_assessment_internal.shared_comparisons($1,$2)',[person(1),person(2)]),e=>e.code==='42501');
  await f.db.exec('reset role;set role anon');
  await assert.rejects(()=>f.matches(1),e=>e.code==='42501');
  await f.db.exec('reset role');
});

test('answer-only candidates can send signals with owner and quota guards and no duplicate charge',async t=>{
  const f=await fixture(t);
  for(const n of [1,2,3,4,5,6])await f.vote(n);
  await assert.rejects(()=>f.as(1,()=>f.call('select public.pajang_assessment_signal($1,$2,$3) as value',
    [person(2),person(3),''])),e=>e.code==='42501');
  const sent=await f.signal(1,2);assert.equal(sent.sent,true);assert.equal(sent.remaining,2);
  assert.equal((await f.signal(1,2)).remaining,2);assert.equal((await f.signal(2,1)).match,true);
  await f.signal(1,3);await f.signal(1,4);
  await assert.rejects(()=>f.signal(1,5),e=>e.code==='42501');
  await f.db.query('insert into pajang_private.signal_balances values($1,1)',[account(1)]);
  assert.equal((await f.signal(1,5)).paidRemaining,0);
  assert.equal((await f.signal(1,5)).paidRemaining,0);
  await f.db.query('insert into pajang_private.blocks values($1,$2)',[person(6),person(1)]);
  await assert.rejects(()=>f.signal(1,6),e=>e.code==='42501');
  await f.db.exec('delete from pajang_private.blocks');
  await f.db.query('delete from pajang_private.balance_votes where member=$1',[person(6)]);
  await assert.rejects(()=>f.signal(1,6),e=>e.code==='42501');
});
