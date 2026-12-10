const assert=require('node:assert/strict');
const {test}=require('node:test');
const {fixture,starter,starterAnswers,account,person,answersFor,fixtureTest,personality,clinical,smcl,smAnswers,shareTest}=require('./fixtures/pajang-fair-match-fixture.cjs');
const textCases=require('./pajang-match-text-cases.json');
const summaryKeys=['combinedScore','scoreStatus','scoreVersion','answerPercent','answerCommon','answerSame','assessmentSimilarity','commonTests'];
const summary=row=>Object.fromEntries(summaryKeys.map(k=>[k,row[k]]));
const pick=(f,n,target)=>f.matches(n).then(r=>r.items.find(p=>p.id===person(target)));
function noPrivateFactors(value){
  const forbidden=new Set(['birthDate','birth_date','age','ageGap','ageScore','age_score','distanceScore','distance_score',
    'distanceKm','distance_km','lat','lon','coordinates','knownWeight','known_weight','effective_common','sort_score','answers']);
  function visit(v){if(!v||typeof v!=='object')return;for(const[k,x]of Object.entries(v)){assert.equal(forbidden.has(k),false,k);visit(x);}}
  visit(value);
}

test('fixed starter questions save privately, explicitly share for 365 days, and use revisions across deletion',async t=>{
  const f=await fixture(t);const first=await f.startRead(1);
  assert.deepEqual({version:first.version,questions:first.questions},starter);
  assert.deepEqual(first.answers,{});assert.equal(first.revision,0);assert.equal(first.shared,false);
  const answers=starterAnswers(3);let mine=await f.startSave(1,answers,0,false);
  assert.equal(mine.revision,1);assert.equal(mine.shared,false);assert.equal(mine.sharedUntil,null);
  assert.equal((await f.matches(2)).total,0);
  assert.deepEqual((await f.peer(2,1)).results,[]);assert.equal((await f.peer(2,1)).match,null);
  await assert.rejects(()=>f.startSave(1,answers,0,true),e=>e.code==='40001');
  mine=await f.startSave(1,answers,mine.revision,true);assert.equal(mine.shared,true);
  const stored=(await f.db.query('select sharing_consent_at,shared_until from pajang_private.match_starter_responses where member=$1',[person(1)])).rows[0];
  assert.equal(new Date(stored.shared_until)-new Date(stored.sharing_consent_at),365*86400000);
  const peer=await f.peer(2,1);assert.equal(peer.match.scoreStatus,'unknown');assert.equal(peer.match.combinedScore,null);
  noPrivateFactors(peer);assert.equal(JSON.stringify(peer).includes('relationship_goal'),false);
  const expiredRevision=mine.revision;
  mine=await f.startSave(1,answers,mine.revision,false);assert.equal((await f.matches(2)).total,0);
  await assert.rejects(()=>f.startDelete(1,expiredRevision),e=>e.code==='40001');
  const deleted=await f.startDelete(1,mine.revision);
  assert.deepEqual(deleted.answers,{});assert.equal(deleted.shared,false);assert.equal(deleted.sharedUntil,null);
  assert.equal(deleted.revision,mine.revision+1);
  const tombstone=(await f.db.query('select answers,sharing_consent_at,shared_until from pajang_private.match_starter_responses where member=$1',[person(1)])).rows[0];
  assert.deepEqual(tombstone,{answers:{},sharing_consent_at:null,shared_until:null});
  await assert.rejects(()=>f.startSave(1,answers,0,true),e=>e.code==='40001');
  await assert.rejects(()=>f.startSave(1,answers,mine.revision,true),e=>e.code==='40001');
  assert.deepEqual(await f.startDelete(1,deleted.revision),deleted,'deleting an already empty current revision is idempotent');
  const again=await f.startSave(1,starterAnswers(1),deleted.revision,true);assert.equal(again.revision,deleted.revision+1);
  assert.equal((await f.startRead(2)).revision,0,'another account never sees this private draft');
});

test('starter validation and adult ownership enforce all current API gates',async t=>{
  const f=await fixture(t);
  for(const bad of [null,[],{},'yes',{unknown:'x'},{relationship_goal:'missing'},
    {relationship_goal:null},{relationship_goal:1},{relationship_goal:['friendship']},
    {...starterAnswers(),extra:'value'}])await assert.rejects(()=>f.startSave(1,bad),e=>e.code==='22023');
  for(const [revision,share]of [[null,true],[-1,true],[0,null]])
    await assert.rejects(()=>f.startSave(1,starterAnswers(1),revision,share),e=>e.code==='22023');
  await assert.rejects(()=>f.startSave(1,starterAnswers(1),0,true,2),e=>e.code==='42501');
  await assert.rejects(()=>f.startRead(7),e=>e.code==='42501');await assert.rejects(()=>f.startRead(8),e=>e.code==='42501');
  await assert.rejects(()=>f.startRead(0),e=>e.code==='42501');
  await f.db.exec('set role authenticated');
  assert.equal((await f.startSave(1,starterAnswers(1))).shared,true);
  await assert.rejects(()=>f.db.query('select * from pajang_private.match_starter_responses'),e=>e.code==='42501');
  await assert.rejects(()=>f.db.query('select pajang_assessment_internal.starter_json($1)',[person(1)]),e=>e.code==='42501');
  await assert.rejects(()=>f.db.query('select * from pajang_assessment_internal.match_rows($1)',[person(1)]),e=>e.code==='42501');
  await f.db.exec('reset role;set role anon');
  await assert.rejects(()=>f.startRead(1),e=>e.code==='42501');await f.db.exec('reset role');
  for(const role of ['anon','authenticated','service_role']){
    const rows=(await f.db.query(`select p.proname,has_function_privilege($1,p.oid,'EXECUTE') as allowed
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='pajang_assessment_internal'
      and p.proname in ('answer_evidence','match_text','text_agreement','match_factors','match_calculation',
        'match_rows','match_domain','match_domain_weights','public_match_candidates','starter_json')`,[role])).rows;
    assert.ok(rows.length>=10);assert.ok(rows.every(r=>r.allowed===false),role);
  }
  await f.db.query('update auth.users set banned_until=now()+interval \'1 day\' where id=$1',[account(1)]);
  await assert.rejects(()=>f.startRead(1),e=>e.code==='42501');
});

test('shared starter IDs bridge signup dates; one success and forty successes have different confidence',async t=>{
  const f=await fixture(t);
  await f.startSave(1,starterAnswers());await f.startSave(2,starterAnswers(1));
  await f.db.query("update pajang_private.match_starter_responses set created_at=now()-interval '20 days',updated_at=now()-interval '20 days' where member=$1",[person(1)]);
  let row=await pick(f,1,2);assert.equal(row.answerPercent,60);assert.equal(row.scoreStatus,'provisional');
  assert.equal(row.answerCommon,1);assert.equal(row.combinedScore,63);
  const before=summary(row);
  for(let i=1;i<=39;i++)await f.vote(1,i,'am',i,0);
  assert.deepEqual(summary(await pick(f,1,2)),before,'unpaired activity adds no score');
  for(let i=1;i<=39;i++)await f.vote(2,i,'am',i,0);
  row=await pick(f,1,2);assert.equal(row.answerCommon,40);assert.equal(row.answerPercent,95.4545);
  assert.equal(row.combinedScore,73.6364);
  assert.deepEqual((await f.peer(1,2)).match,summary(row));
  assert.deepEqual((await f.peer(2,1)).match,summary(row),'input order is symmetric');
  noPrivateFactors(await f.matches(1));noPrivateFactors(await f.peer(1,2));
});

test('only the same actual mixed question is deduplicated; uncertain text is not counted as disagreement',async t=>{
  const f=await fixture(t);const long='쉬는 날에는 가까운 공원에서 함께 산책하고 싶어요.';
  await f.catalog(1,'쉬는 날에는 무엇을 하고 싶나요?');
  for(const n of[1,2]){await f.vote(n,1,'am',1,0);await f.answer(n,long,1,'am','쉬는 날에는 무엇을 하고 싶나요?');}
  let e=await f.evidence(1,2);assert.equal(e.common,1);assert.equal(Number(e.effective_common),1);assert.equal(Number(e.percent),60);
  await f.catalog(2,'어떤 음식을 좋아하나요?');
  for(const n of[1,2]){await f.vote(n,2,'am',2,0);await f.answer(n,long,2,'am','주말에는 무엇을 하고 싶나요?');}
  e=await f.evidence(1,2);assert.equal(e.common,3);assert.equal(Number(e.effective_common),2.25);
  assert.equal(Number(e.percent),68,'two objective and one quarter-weight text item');
  await f.answer(1,'매일 연락하며 지내는 관계가 좋아요.',3,'pm','연락은 어떻게 하고 싶나요?');
  await f.answer(2,'매일 연락하며 지내는 관계가 싫어요.',3,'pm','연락은 어떻게 하고 싶나요?');
  assert.deepEqual(await f.evidence(1,2),e,'unvalidated negation is unknown, not a fabricated semantic score');
  const choices=['매일 편하게 안부를 주고받고 싶어요.','각자 여유가 생겼을 때 이야기하고 싶어요.'];
  await f.catalog(4,'어떤 연락 방식이 편한가요?',choices);await f.vote(1,4,'pm',4,0);
  await f.answer(1,choices[0],4,'pm','어떤 연락 방식이 편한가요?');await f.answer(2,choices[1],4,'pm','어떤 연락 방식이 편한가요?');
  e=await f.evidence(1,2);assert.equal(e.common,4);assert.equal(e.agree,3);assert.equal(Number(e.effective_common),2.5);
  assert.equal(Number(e.percent),65.3846,'whole-choice mapping gives a quarter-weight confirmed disagreement');
  await f.db.query('insert into ojjuda_admin_internal.pajang_answer_moderation values($1,(now() at time zone \'Asia/Seoul\')::date-4,\'pm\')',[person(2)]);
  assert.equal(Number((await f.evidence(1,2)).percent),68,'hidden answers no longer contribute');
});

test('Korean text comparison resolves only verified whole answers',async t=>{
  const f=await fixture(t);
  for(const c of[...textCases.comparisonCases,...textCases.choiceMappingCases])await t.test(c.id,async()=>{
    for(const[mine,peer]of[[c.mine,c.peer],[c.peer,c.mine]]){
      const value=(await f.db.query('select pajang_assessment_internal.text_agreement($1,$2,$3,$4) as value',
        [c.question,mine,peer,c.choices?JSON.stringify(c.choices):null])).rows[0].value;
      assert.equal(value===null?null:Number(value),c.expected,c.note);
    }
  });
});

test('fixed assessment domains cap MBTI and prevent more tests from multiplying an area',async t=>{
  const f=await fixture(t);for(const n of[1,2])await f.startSave(n,starterAnswers());
  await f.locate(1);await f.locate(2);
  await f.share(1,await f.selectType(1,'INFP'));await f.share(2,await f.selectType(2,'ENFJ'));
  let row=await pick(f,1,2);assert.equal(row.assessmentSimilarity,55,'perfect MBTI adds only 1 above neutral 10/20');
  assert.equal(row.combinedScore,86);assert.equal(row.scoreStatus,'provisional','82 known points does not meet 85');
  const peerType=(await f.peer(1,2)).results.find(r=>r.testId==='ipip_type_40');assert.equal(peerType.typeCode,'ENFJ');
  const emotion=personality.find(d=>d.id==='ipip_positive_expressivity');
  for(const n of[1,2])await shareTest(f,n,emotion,answersFor(emotion,3));
  row=await pick(f,1,2);assert.equal(row.assessmentSimilarity,67.5);assert.equal(row.combinedScore,88.5);assert.equal(row.scoreStatus,'ready');
  const another={...fixtureTest,id:'extra_emotion',category:'감정'};await f.insert(another);
  for(const n of[1,2])await shareTest(f,n,another,answersFor(another,3));
  assert.equal((await pick(f,1,2)).assessmentSimilarity,67.5,'a second perfect emotion test does not double its domain');
  await shareTest(f,1,smcl,smAnswers(4,0));await shareTest(f,2,smcl,smAnswers(0,4));
  row=await pick(f,1,2);assert.equal(row.assessmentSimilarity,72.5);assert.equal(row.combinedScore,89.5);
  const comparison=(await f.peer(1,2)).comparison.find(r=>r.testId===smcl.id);
  assert.ok(comparison.scores.every(s=>s.mode==='reciprocal'&&s.id!==s.peerId));
  assert.ok((await f.peer(1,2)).results.every(r=>!('answers'in r)));
});

test('text confidence uses effective quarter-weight evidence rather than raw answer count',async t=>{
  const f=await fixture(t);const relation=personality.find(d=>d.id==='ipip_love');
  for(const n of[1,2]){await f.locate(n);await shareTest(f,n,relation,answersFor(relation,3));}
  for(let i=1;i<=5;i++)for(const n of[1,2])await f.answer(n,'서로 편하게 이야기하면서 천천히 알아가고 싶어요.',i,'am',`함께 나누는 질문 ${i}`);
  let row=await pick(f,1,2);assert.equal(row.answerCommon,5);assert.equal(row.scoreStatus,'provisional');
  assert.equal(Number((await f.evidence(1,2)).effective_common),1.25);
  for(let i=6;i<=20;i++)for(const n of[1,2])await f.answer(n,'서로 편하게 이야기하면서 천천히 알아가고 싶어요.',i,'am',`함께 나누는 질문 ${i}`);
  row=await pick(f,1,2);assert.equal(row.answerCommon,20);assert.equal(row.scoreStatus,'ready');
  assert.equal(Number((await f.evidence(1,2)).effective_common),5);
});

test('missing inputs use neutral ranking estimates and explicit unknown/provisional states',async t=>{
  const f=await fixture(t);await f.startSave(2,starterAnswers(1));
  let row=await pick(f,1,2);assert.equal(row.scoreStatus,'unknown');assert.equal(row.combinedScore,null);
  assert.equal(row.answerPercent,null);assert.equal(row.assessmentSimilarity,null);
  assert.deepEqual((await f.peer(1,2)).match,summary(row));
  await f.startSave(1,starterAnswers(1));row=await pick(f,1,2);assert.equal(row.combinedScore,63);
  await f.locate(1);await f.locate(2);row=await pick(f,1,2);assert.equal(row.combinedScore,78);
  await f.locate(2,0,100);assert.equal((await pick(f,1,2)).combinedScore,48,'known distant is lower than unknown');
  await f.preference(2,false);assert.equal((await pick(f,1,2)).combinedScore,63,'withheld is unknown, never distant');
  await f.preference(2,true);await f.locate(2,0,0,1);assert.equal((await pick(f,1,2)).combinedScore,63,'stale is unknown');
  for(const km of[0,1,2,46,90,200]){
    await f.locate(2,0,km);
    const factors=(await f.db.query('select * from pajang_assessment_internal.match_factors($1,$2)',[person(1),person(2)])).rows[0];
    const expected=km<=1?100:km>=90?0:100*(100-km*Math.PI*6371/180/100)/98;
    assert.ok(Math.abs(Number(factors.distance_score)-expected)<0.00001);
    assert.deepEqual((await f.peer(1,2)).match,summary(await pick(f,1,2)));
  }
  await f.locate(2,0,0);
  for(const[gap,expected]of[[0,100],[5,75],[10,50],[20,0],[25,0]]){
    await f.db.query(`update ojjuda_account_internal.member_identity set birth_date=
      ((now() at time zone 'Asia/Seoul')::date-make_interval(years=>$2::int))::date where user_id=$1`,[account(2),30+gap]);
    assert.equal(Number((await f.db.query('select age_score from pajang_assessment_internal.match_factors($1,$2)',[person(1),person(2)])).rows[0].age_score),expected);
  }
  noPrivateFactors(await f.matches(1));noPrivateFactors(await f.peer(1,2));
});

test('candidate, profile and signal visibility agree across withdrawal, expiry, hidden data and sensitive consent',async t=>{
  const f=await fixture(t);await f.locate(1);await f.locate(2);
  assert.equal((await f.matches(1)).total,0);assert.equal((await f.peer(1,2)).match,null);
  await assert.rejects(()=>f.signal(1,2),e=>e.code==='42501');
  const s=await f.startSave(2,starterAnswers(1));assert.equal((await f.matches(1)).total,1);
  assert.equal((await f.signal(1,2)).sent,true);assert.equal((await f.signal(1,2)).remaining,2);
  await f.startSave(2,starterAnswers(1),s.revision,false);assert.equal((await f.matches(1)).total,0);
  const hidden=await f.peer(1,2);assert.equal(hidden.match,null);assert.deepEqual(hidden.results,[]);assert.deepEqual(hidden.comparison,[]);
  await assert.rejects(()=>f.signal(1,2),e=>e.code==='42501');
  await shareTest(f,2,smcl,smAnswers(0,4));assert.equal((await f.matches(1)).total,0,'sensitive-only peer requires mutual consent evidence');
  assert.deepEqual((await f.peer(1,2)).results,[]);
  await shareTest(f,1,smcl,smAnswers(4,0));assert.equal((await f.matches(1)).total,1);
  await f.db.query("update pajang_private.assessment_results set shared_until=now()-interval '1 day',sharing_consent_at=now()-interval '366 days' where member=$1",[person(2)]);
  assert.equal((await f.matches(1)).total,0);
  const phq=clinical.find(d=>d.id==='phq9');
  for(const n of[1,2])await f.save(n,phq.id,answersFor(phq,0),true);
  assert.equal((await f.matches(1)).total,0,'clinical data never creates a candidate');
  await f.vote(2);assert.equal((await f.matches(1)).total,1,'public ordinary evidence permits a newcomer');
  await f.db.query('insert into ojjuda_admin_internal.pajang_balance_moderation values($1,(now() at time zone \'Asia/Seoul\')::date-1,\'am\')',[person(2)]);
  assert.equal((await f.matches(1)).total,0);
  await f.db.exec('delete from ojjuda_admin_internal.pajang_balance_moderation');
  await f.db.query('insert into pajang_private.blocks values($1,$2)',[person(2),person(1)]);
  assert.equal((await f.matches(1)).total,0);await assert.rejects(()=>f.peer(1,2),e=>e.code==='42501');
  await assert.rejects(()=>f.signal(1,2),e=>e.code==='42501');
});

test('exploration occupies every sixth position, with stable global pagination and no duplicate candidates',async t=>{
  const f=await fixture(t);await f.startSave(1,starterAnswers());
  for(let n=9;n<=34;n++){
    await f.db.query('insert into auth.users(id) values($1)',[account(n)]);
    await f.db.query('insert into public.user_private(user_id) values($1)',[account(n)]);
    await f.db.query("insert into ojjuda_account_internal.member_identity values($1,(current_date-interval '30 years')::date,'female')",[account(n)]);
    await f.db.query(`insert into pajang_private.people(id,owner_id,name,region,interest,avatar,gender_visibility_choice)
      values($1,$2,$3,'서울','book','{"id":31}',true)`,[person(n),account(n),`New ${n}`]);
    await f.startSave(n,starterAnswers(n%8+1,n%3));
  }
  const first=await f.matches(1);const second=await f.matches(1,'all',24);
  assert.equal(first.total,26);assert.equal(first.next,24);assert.equal(second.next,null);
  const ids=[...first.items,...second.items].map(r=>r.id);assert.equal(new Set(ids).size,26);
  assert.deepEqual((await f.matches(1)).items.map(r=>r.id),first.items.map(r=>r.id));
  const explorers=(await f.db.query(`select member from pajang_assessment_internal.match_rows($1)
    where summary->>'scoreStatus'<>'ready' order by md5($1::text||member::text||(now() at time zone 'Asia/Seoul')::date::text),member limit 4`,[person(1)])).rows.map(r=>r.member);
  assert.deepEqual([ids[5],ids[11],ids[17],ids[23]],explorers);
  const regular=[...first.items,...second.items].filter(r=>!explorers.includes(r.id));
  assert.deepEqual(regular.map(r=>r.combinedScore),regular.map(r=>r.combinedScore).sort((a,b)=>b-a));
  for(const row of[...first.items,...second.items])assert.deepEqual((await f.peer(1,Number(row.id.slice(-3)))).match,summary(row));
  assert.equal((await f.matches(1,'male')).total,0);
  await t.test('an empty discovery bucket leaves all positions filled in score order',async()=>{
    const emotion=personality.find(d=>d.id==='ipip_positive_expressivity');
    await f.locate(1);await shareTest(f,1,emotion,answersFor(emotion,3));
    for(let n=9;n<=34;n++){
      await f.startSave(n,starterAnswers(8,n%3),1,true);await f.locate(n);
      await shareTest(f,n,emotion,answersFor(emotion,3));
    }
    const rows=[...(await f.matches(1)).items,...(await f.matches(1,'all',24)).items];
    assert.equal(rows.length,26);assert.equal(new Set(rows.map(r=>r.id)).size,26);
    assert.ok(rows.every(r=>r.scoreStatus==='ready'));
    assert.deepEqual(rows.map(r=>r.combinedScore),rows.map(r=>r.combinedScore).sort((a,b)=>b-a));
  });
  await t.test('a small discovery bucket does not reserve empty positions',async()=>{
    await f.startSave(9,starterAnswers(1),2,true);
    const rows=[...(await f.matches(1)).items,...(await f.matches(1,'all',24)).items];
    assert.equal(rows.length,26);assert.equal(new Set(rows.map(r=>r.id)).size,26);
    assert.equal(rows[5].id,person(9));assert.equal(rows[5].scoreStatus,'provisional');
    assert.ok(rows.filter(r=>r.id!==person(9)).every(r=>r.scoreStatus==='ready'));
  });
});

test('source answers, results, consent helpers and signal quota remain intact on the final migration chain',async t=>{
  const f=await fixture(t,async legacy=>{
    await legacy.vote(1);await legacy.vote(2);
    await legacy.answer(1,'기존에 저장한 소중한 답변이에요.',2);await legacy.answer(2,'기존에 저장한 소중한 답변이에요.',2);
    await shareTest(legacy,1,smcl,smAnswers(4,0));await shareTest(legacy,2,smcl,smAnswers(0,4));
  });
  assert.deepEqual(f.after,f.before);
  for(const n of[3,4,5,6])await f.vote(n);
  assert.equal((await f.signal(1,2)).remaining,2);assert.equal((await f.signal(1,2)).remaining,2);
  await f.signal(1,3);await f.signal(1,4);await assert.rejects(()=>f.signal(1,5),e=>e.code==='42501');
  await f.db.query('insert into pajang_private.signal_balances values($1,1)',[account(1)]);
  assert.equal((await f.signal(1,5)).paidRemaining,0);assert.equal((await f.signal(1,5)).paidRemaining,0);
  await assert.rejects(()=>f.as(1,()=>f.call('select public.pajang_assessment_signal($1,$2,$3) as value',[person(2),person(6),''])),e=>e.code==='42501');
  await assert.rejects(()=>f.signal(1,6,'x'.repeat(121)),e=>e.code==='22023');
  await f.db.query('insert into pajang_private.signal_balances values($1,1) on conflict(user_id) do update set paid_remaining=1',[account(1)]);
  await f.signal(1,6,'금칙');
  assert.equal((await f.db.query('select note from pajang_private.signals where src=$1 and dst=$2',[person(1),person(6)])).rows[0].note,'❤️❤️');
});
