const assert=require('node:assert/strict');
const {test}=require('node:test');
const {fixture,account,person,smcl,smAnswers,shareTest}=require('./fixtures/pajang-assessment-fixture.cjs');

const rounded=value=>Number(value.toFixed(4));
const profileSummary=row=>Object.fromEntries([
  'combinedScore','answerPercent','answerCommon','answerSame','assessmentSimilarity','commonTests'
].map(key=>[key,row[key]]));
function assertNoPrivateFactors(value){
  const forbidden=new Set(['age','birth_date','birthDate','ageGap','ageScore','distanceScore','distanceKm',
    'distance_km','lat','lon','latCell','lonCell','latitude','longitude','coordinates']);
  function visit(node){
    if(!node||typeof node!=='object')return;
    for(const [key,child] of Object.entries(node)){assert.equal(forbidden.has(key),false,`private field ${key}`);visit(child);}
  }
  visit(value);
}

test('final score uses the entire 60/40, distance and age sum divided by three in both readers',async t=>{
  const f=await fixture(t);
  for(const n of [1,2])await f.vote(n);
  await shareTest(f,1,smcl,smAnswers(4,0));
  await shareTest(f,2,smcl,smAnswers(2,2));
  await f.db.query(`update ojjuda_account_internal.member_identity
    set birth_date=((now() at time zone 'Asia/Seoul')::date-interval '35 years')::date where user_id=$1`,[account(2)]);
  let row=(await f.matches(1)).items[0];
  assert.equal(row.answerPercent,100);assert.equal(row.assessmentSimilarity,50);
  assert.equal(row.combinedScore,43.3333,'(60 + 20 + unavailable distance + 50 age) / 3');
  await f.locate(1,0,0);await f.locate(2,0,0);
  row=(await f.matches(1)).items[0];
  assert.equal(row.combinedScore,76.6667,'(60 + 20 + 100 + 50) / 3');
  assert.deepEqual((await f.peer(1,2)).match,profileSummary(row));
  assertNoPrivateFactors(await f.matches(1));assertNoPrivateFactors(await f.peer(1,2));
  await f.db.query(`update ojjuda_account_internal.member_identity
    set birth_date=(select birth_date from ojjuda_account_internal.member_identity where user_id=$1)
    where user_id=$2`,[account(1),account(2)]);
  await shareTest(f,2,smcl,smAnswers(0,4));
  assert.equal((await f.matches(1)).items[0].combinedScore,100,'all three complete components have a 100 ceiling');
});

test('nearer cells and smaller whole-year age gaps rank higher, including distances beyond the radar range',async t=>{
  const f=await fixture(t);
  for(const n of [1,2,3,4])await f.vote(n);
  await f.locate(1,0,0);await f.locate(2,0,0);await f.locate(3,0,100);await f.locate(4,0,0);
  await f.db.query(`update ojjuda_account_internal.member_identity
    set birth_date=((now() at time zone 'Asia/Seoul')::date-interval '40 years')::date where user_id=$1`,[account(4)]);
  const rows=(await f.matches(1)).items;
  assert.deepEqual(rows.map(row=>row.id),[person(2),person(4),person(3)]);
  assert.equal(rows[0].combinedScore,86.6667,'no public test means zero contribution, not a changed denominator');
  assert.equal(rows[1].combinedScore,64.4444,'a ten-year gap contributes 100/3 inside the final /3');
  const equatorialDegreeKm=6371*Math.PI/180;
  assert.equal(rows[2].combinedScore,rounded((60+100/(1+equatorialDegreeKm/10)+100)/3));
  assert.ok(rows[2].combinedScore>53.3333,'a valid far-away cell is scored even beyond 15 km');
  assert.equal(rows[0].assessmentSimilarity,null);
  assert.equal((await f.peer(2,1)).match.combinedScore,rows[0].combinedScore,'distance/age comparison is symmetric');
  assert.deepEqual((await f.matches(1,'all',1)).items.map(row=>row.id),[person(4),person(3)]);
});

test('either local or shared location opt-out wins; only two current Seoul-day cells contribute',async t=>{
  const f=await fixture(t);for(const n of [1,2])await f.vote(n);
  const cases=[
    ['viewer shared off',()=>f.preference(1,false)],
    ['peer shared off',()=>f.preference(2,false)],
    ['viewer local off despite shared on',async()=>{await f.preference(1,true);await f.db.query('update pajang_private.people set location_enabled=false where id=$1',[person(1)]);}],
    ['peer local off despite shared on',async()=>{await f.preference(2,true);await f.db.query('update pajang_private.people set location_enabled=false where id=$1',[person(2)]);}],
    ['viewer yesterday',()=>f.locate(1,0,0,1)],
    ['peer yesterday',()=>f.locate(2,0,0,1)],
    ['viewer tomorrow',()=>f.locate(1,0,0,-1)],
    ['peer tomorrow',()=>f.locate(2,0,0,-1)],
    ['viewer missing',()=>f.db.query('delete from pajang_private.locations where person=$1',[person(1)])],
    ['peer missing',()=>f.db.query('delete from pajang_private.locations where person=$1',[person(2)])]
  ];
  for(const [label,change] of cases){
    await f.db.exec('update pajang_private.people set location_enabled=true;delete from ojjuda_account_internal.location_preferences');
    await f.locate(1,0,0);await f.locate(2,0,0);await change();
    const list=await f.matches(1);assert.equal(list.total,1,`${label}: evidence still qualifies the candidate`);
    assert.equal(list.items[0].combinedScore,53.3333,`${label}: distance contributes zero, denominator stays three`);
    assert.equal((await f.peer(1,2)).match.combinedScore,53.3333,label);
  }
  await f.db.exec('update pajang_private.people set location_enabled=true;delete from ojjuda_account_internal.location_preferences');
  await f.locate(1,0,0,0,false);await f.locate(2,0,0,0,false);
  assert.equal((await f.matches(1)).items[0].combinedScore,86.6667,
    'valid zero cells plus local true allow the legacy fallback; direction sharing is unrelated');
});

test('age uses Seoul birthdays instead of legacy people.age and does not change exchange visibility',async t=>{
  const f=await fixture(t);for(const n of [1,2,3,4,5,6])await f.vote(n);
  await f.db.exec("set time zone 'Pacific/Honolulu'");
  await f.db.query(`update ojjuda_account_internal.member_identity set birth_date=
    ((now() at time zone 'Asia/Seoul')::date-interval '30 years'+case when user_id=$1 then interval '1 day' else interval '0 day' end)::date
    where user_id in($1,$2)`,[account(2),account(1)]);
  await f.db.query(`update ojjuda_account_internal.member_identity
    set birth_date=((now() at time zone 'Asia/Seoul')::date-interval '35 years')::date where user_id=$1`,[account(3)]);
  await f.db.query('update ojjuda_account_internal.member_identity set birth_date=null where user_id=$1',[account(4)]);
  await f.db.query("update ojjuda_account_internal.member_identity set birth_date=(now() at time zone 'Asia/Seoul')::date+1 where user_id=$1",[account(5)]);
  await f.db.query("update ojjuda_account_internal.member_identity set birth_date=((now() at time zone 'Asia/Seoul')::date-interval '16 years')::date where user_id=$1",[account(6)]);
  await f.db.exec(`update pajang_private.people set age=99;
    create table pajang_private.exchange_profiles(person uuid primary key,show_age boolean);
    insert into pajang_private.exchange_profiles select id,false from pajang_private.people;`);
  const rows=(await f.matches(1)).items;
  assert.deepEqual(rows.map(row=>[row.id,row.combinedScore]),[[person(2),47.7778],[person(3),36.6667]]);
  assertNoPrivateFactors(rows);assertNoPrivateFactors(await f.peer(1,2));
  assert.equal((await f.db.query('select count(*)::int as n from pajang_private.exchange_profiles where show_age')).rows[0].n,0);
  for(const n of [4,5,6])await assert.rejects(()=>f.peer(1,n),error=>error.code==='42501');
});

test('location and age alone create no candidates or signal permission, and prior guards stay intact',async t=>{
  const f=await fixture(t);await f.locate(1);await f.locate(2);
  assert.equal((await f.matches(1)).total,0);assert.equal((await f.peer(1,2)).match,null);
  await assert.rejects(()=>f.signal(1,2),error=>error.code==='42501');
  await f.vote(1);await f.vote(2);
  assert.equal((await f.matches(1)).total,1);assert.equal((await f.signal(1,2)).remaining,2);
  assert.equal((await f.signal(1,2)).remaining,2);
  await f.db.query('insert into pajang_private.blocks values($1,$2)',[person(2),person(1)]);
  assert.equal((await f.matches(1)).total,0);
  await assert.rejects(()=>f.peer(1,2),error=>error.code==='42501');
  await assert.rejects(()=>f.signal(1,2),error=>error.code==='42501');
  assert.deepEqual(f.afterDistance,f.beforeDistance,'signal, source comparison, consent and eligibility function definitions are unchanged');
});

test('only authenticated readers can use the result; the new factor helper stays private',async t=>{
  const f=await fixture(t);await f.vote(1);await f.vote(2);
  await f.db.exec('set role authenticated');
  assert.equal((await f.matches(1)).items[0].combinedScore,53.3333);
  await assert.rejects(()=>f.db.query('select pajang_assessment_internal.combined_match_score($1,$2,100,100)',
    [person(1),person(2)]),error=>error.code==='42501');
  await assert.rejects(()=>f.db.query('select * from pajang_private.locations'),error=>error.code==='42501');
  await f.db.exec('reset role;set role anon');
  await assert.rejects(()=>f.matches(1),error=>error.code==='42501');
  await f.db.exec('reset role');
  for(const role of ['anon','authenticated','service_role']){
    const allowed=(await f.db.query(`select has_function_privilege($1,
      'pajang_assessment_internal.combined_match_score(uuid,uuid,numeric,numeric)','EXECUTE') as allowed`,[role])).rows[0].allowed;
    assert.equal(allowed,false,role);
  }
});
