const assert=require('node:assert/strict');
const {test}=require('node:test');
const {fixture,starter,starterAnswers,account,person,personality,answersFor,shareTest}=require('./fixtures/pajang-fair-match-fixture.cjs');

async function addPeer(f,n,{gender='female',age=30}={}){
  await f.db.query('insert into auth.users(id) values($1)',[account(n)]);
  await f.db.query('insert into public.user_private(user_id) values($1)',[account(n)]);
  await f.db.query(`insert into ojjuda_account_internal.member_identity(user_id,birth_date,gender)
    values($1,((now() at time zone 'Asia/Seoul')::date-make_interval(years=>$2::int))::date,$3)`,[account(n),age,gender]);
  await f.db.query(`insert into pajang_private.people(id,owner_id,name,region,interest,avatar,gender_visibility_choice)
    values($1,$2,$3,'서울','book','{"id":31}',true)`,[person(n),account(n),`Order fixture ${n}`]);
}

async function allPages(f,gender='all'){
  const pages=[],items=[];let offset=0;
  do{
    const page=await f.matches(1,gender,offset);
    pages.push(page);items.push(...page.items);
    assert.ok(pages.length<10,'pagination must terminate');
    if(page.next!==null)assert.equal(page.next,offset+24,'next advances by the server page size');
    offset=page.next;
  }while(offset!==null);
  assert.ok(pages.every(page=>page.total===items.length),'total counts both scored and unknown candidates');
  assert.equal(new Set(items.map(row=>row.id)).size,items.length,'no candidate is repeated across pages');
  return {pages,items};
}

function assertUnknownTail(items,scoredCount){
  assert.ok(items.slice(0,scoredCount).every(row=>Number.isFinite(row.combinedScore)&&row.scoreStatus!=='unknown'),
    'every scored member precedes the first unknown member');
  assert.ok(items.slice(scoredCount).every(row=>row.scoreStatus==='unknown'&&row.combinedScore===null),
    'unknown members form one final contiguous group');
}

test('all 26 scored members precede 7 higher neutral estimates across page boundaries',async t=>{
  const f=await fixture(t);
  const emotion=personality.find(definition=>definition.id==='ipip_positive_expressivity');
  await f.startSave(1,starterAnswers());await f.locate(1);
  await shareTest(f,1,emotion,answersFor(emotion,3));
  for(let n=9;n<=34;n++){
    await addPeer(f,n,{age:50});
    await f.startSave(n,starterAnswers(n===9?1:8,1));
    await shareTest(f,n,emotion,answersFor(emotion,3));
    await f.locate(n,0,200);
  }
  for(let n=35;n<=41;n++){
    await addPeer(f,n,{gender:n%2?'female':'male'});
    await f.vote(n);await f.locate(n);
  }
  const estimates=(await f.db.query('select summary,sort_score::float8 as estimate from pajang_assessment_internal.match_rows($1)',[person(1)])).rows;
  assert.ok(Math.min(...estimates.filter(row=>row.summary.scoreStatus==='unknown').map(row=>row.estimate))
    >Math.max(...estimates.filter(row=>row.summary.scoreStatus!=='unknown').map(row=>row.estimate)),
    'the fixture reproduces unknown estimates outranking real low scores under the previous ordering');

  const {pages,items}=await allPages(f);
  assert.equal(items.length,33);assert.equal(pages.length,2);
  assert.equal(pages[0].items.length,24);assert.equal(pages[0].next,24);assert.equal(pages[1].next,null);
  assertUnknownTail(items,26);
  assert.equal(pages[1].items[0].scoreStatus,'ready');assert.equal(pages[1].items[1].scoreStatus,'ready');
  assert.equal(pages[1].items[2].scoreStatus,'unknown');
  assert.equal(items[5].id,person(9));assert.equal(items[5].scoreStatus,'provisional',
    'the sixth discovery position remains available to a member who has a provisional numeric score');
  for(const index of[5,11,17,23])assert.notEqual(items[index].scoreStatus,'unknown');
  assert.equal(new Set(items.filter(row=>row.scoreStatus==='ready').map(row=>row.combinedScore)).size,1,
    'the regular scored group exercises a real equal-score tie');
  assert.deepEqual((await allPages(f)).items.map(row=>row.id),items.map(row=>row.id),
    'ties and pagination have stable ordering within the same day');

  const female=await allPages(f,'female');assert.equal(female.items.length,30);assertUnknownTail(female.items,26);
  assert.ok(female.items.every(row=>row.gender==='female'));
  const male=await allPages(f,'male');assert.equal(male.items.length,3);assertUnknownTail(male.items,0);
  assert.ok(male.items.every(row=>row.gender==='male'));
});

test('many unknown members do not change the existing order or discovery quota of two scored members',async t=>{
  const f=await fixture(t);await f.startSave(1,starterAnswers(1));await f.locate(1);
  for(const[n,choice]of[[9,0],[10,1]]){
    await addPeer(f,n);await f.startSave(n,starterAnswers(1,choice));await f.locate(n);
  }
  const before=await allPages(f);assert.equal(before.items.length,2);
  assert.ok(before.items[0].combinedScore>before.items[1].combinedScore);
  for(let n=11;n<=36;n++){await addPeer(f,n);await f.vote(n);await f.locate(n);}
  const after=await allPages(f);assert.equal(after.items.length,28);assert.equal(after.pages.length,2);
  assertUnknownTail(after.items,2);
  assert.deepEqual(after.items.slice(0,2),before.items,
    'adding unknown candidates neither promotes them nor reshuffles the numeric-score group');
  assert.equal(after.pages[0].items.length,24);assert.equal(after.pages[1].items.length,4);
  assert.deepEqual((await allPages(f)).items.map(row=>row.id),after.items.map(row=>row.id));
});

test('an unknown-only list retains every eligible member, stable ties and correct filtered pagination',async t=>{
  const f=await fixture(t);
  const question=starter.questions.find(item=>item.id==='contact_frequency');
  for(let n=9;n<=35;n++){
    await addPeer(f,n,{gender:n%2?'female':'male'});
    await f.startSave(n,{[question.id]:question.options[0].id});
  }
  const first=await allPages(f);assert.equal(first.items.length,27);assert.equal(first.pages.length,2);
  assert.equal(first.pages[0].items.length,24);assert.equal(first.pages[1].items.length,3);
  assertUnknownTail(first.items,0);
  assert.deepEqual((await allPages(f)).items.map(row=>row.id),first.items.map(row=>row.id));
  const female=await allPages(f,'female'),male=await allPages(f,'male');
  assert.equal(female.items.length,14);assert.equal(male.items.length,13);
  assertUnknownTail(female.items,0);assertUnknownTail(male.items,0);
  assert.ok(female.items.every(row=>row.gender==='female'));assert.ok(male.items.every(row=>row.gender==='male'));
  assert.equal(new Set([...female.items,...male.items].map(row=>row.id)).size,27);
});
