const assert=require('node:assert/strict');
const {test}=require('node:test');
const {fixture,account,person,smcl,smAnswers,shareTest}=require('./fixtures/pajang-assessment-fixture.cjs');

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

test('final score weights the 60/40 component, linear distance and age at 50/30/20 in both readers',async t=>{
  const f=await fixture(t);
  for(const n of [1,2])await f.vote(n);
  await shareTest(f,1,smcl,smAnswers(4,0));
  await shareTest(f,2,smcl,smAnswers(2,2));
  await f.db.query(`update ojjuda_account_internal.member_identity
    set birth_date=((now() at time zone 'Asia/Seoul')::date-interval '35 years')::date where user_id=$1`,[account(2)]);
  let row=(await f.matches(1)).items[0];
  assert.equal(row.answerPercent,100);assert.equal(row.assessmentSimilarity,50);
  assert.equal(row.combinedScore,55,'0.5*(60+20) + unavailable distance + 0.2*75');
  await f.locate(1,0,0);await f.locate(2,0,0);
  row=(await f.matches(1)).items[0];
  assert.equal(row.combinedScore,85,'0.5*(60+20) + 0.3*100 + 0.2*75');
  assert.deepEqual((await f.peer(1,2)).match,profileSummary(row));
  assertNoPrivateFactors(await f.matches(1));assertNoPrivateFactors(await f.peer(1,2));
  await f.db.query(`update ojjuda_account_internal.member_identity
    set birth_date=(select birth_date from ojjuda_account_internal.member_identity where user_id=$1)
    where user_id=$2`,[account(1),account(2)]);
  await shareTest(f,2,smcl,smAnswers(0,4));
  assert.equal((await f.matches(1)).items[0].combinedScore,100,'all three complete components have a 100 ceiling');
});

test('linear distance and age ranges respect endpoints, midpoints and clamping',async t=>{
  const f=await fixture(t);
  for(const n of [1,2,3,4])await f.vote(n);
  await f.locate(1,0,0);await f.locate(2,0,0);await f.locate(3,0,100);await f.locate(4,0,0);
  await f.db.query(`update ojjuda_account_internal.member_identity
    set birth_date=((now() at time zone 'Asia/Seoul')::date-interval '40 years')::date where user_id=$1`,[account(4)]);
  const rows=(await f.matches(1)).items;
  assert.deepEqual(rows.map(row=>row.id),[person(2),person(4),person(3)]);
  assert.equal(rows[0].combinedScore,80,'0.5*60 + 0.3*100 + 0.2*100; missing tests do not change weights');
  assert.equal(rows[1].combinedScore,70,'0.5*60 + 0.3*100 + 0.2*50 for a ten-year gap');
  assert.equal(rows[2].combinedScore,50,'beyond 100 km, distance contributes zero');
  assert.equal(rows[0].assessmentSimilarity,null);
  assert.equal((await f.peer(2,1)).match.combinedScore,rows[0].combinedScore,'distance/age comparison is symmetric');
  assert.deepEqual((await f.matches(1,'all',1)).items.map(row=>row.id),[person(4),person(3)]);

  // Real integer cells cross the 2 km/100 km boundaries on each side. Values
  // below are independent equatorial-arc reference results, rounded to four decimals.
  for(const [cell,expected] of [[1,80],[2,79.9315],[46,64.9542],[89,50.3173],[90,50],[200,50]]){
    await f.locate(2,0,cell);
    const row=(await f.matches(1)).items.find(item=>item.id===person(2));
    assert.equal(row.combinedScore,expected,`longitude cell ${cell}`);
    assert.equal((await f.peer(1,2)).match.combinedScore,expected);
  }
  await f.locate(2,0,0);
  for(const [gap,expected] of [[0,80],[5,75],[10,70],[20,60],[25,60]]){
    await f.db.query(`update ojjuda_account_internal.member_identity set birth_date=
      ((now() at time zone 'Asia/Seoul')::date-make_interval(years=>$2::integer))::date where user_id=$1`,[account(2),30+gap]);
    assert.equal((await f.peer(1,2)).match.combinedScore,expected,`age gap ${gap}`);
  }

  // Integer location cells cannot encode every exact kilometre. Exercise the
  // actual installed helper's final SQL expression with exact factor vectors,
  // without copying its formula or adding a production scoring endpoint.
  const body=(await f.db.query(`select prosrc from pg_proc where oid=
    'pajang_assessment_internal.combined_match_score(uuid,uuid,numeric,numeric)'::regprocedure`)).rows[0].prosrc;
  const calculation=body.match(/select round\([\s\S]*?from factors;/)?.[0];
  assert.ok(calculation);
  const exact=`with factors as (select $1::double precision as distance_km,
    30::integer as mine_age,$2::integer as peer_age,0::numeric as p_answer_percent,
    0::numeric as p_assessment_similarity) ${calculation}`;
  for(const [km,peerAge,expected] of [
    [null,null,0],[0,null,30],[2,null,30],[51,null,15],[100,null,0],[101,null,0],
    [null,30,20],[null,40,10],[null,50,0],[null,55,0]
  ])assert.equal(Number((await f.db.query(exact,[km,peerAge])).rows[0].round),expected,
    `exact factor vector: ${km} km, peer age ${peerAge}`);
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
    assert.equal(list.items[0].combinedScore,50,`${label}: missing distance contributes zero without reweighting`);
    assert.equal((await f.peer(1,2)).match.combinedScore,50,label);
  }
  await f.db.exec('update pajang_private.people set location_enabled=true;delete from ojjuda_account_internal.location_preferences');
  await f.locate(1,0,0,0,false);await f.locate(2,0,0,0,false);
  assert.equal((await f.matches(1)).items[0].combinedScore,80,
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
  assert.deepEqual(rows.map(row=>[row.id,row.combinedScore]),[[person(2),49],[person(3),45]]);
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
  assert.equal((await f.matches(1)).items[0].combinedScore,50);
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
