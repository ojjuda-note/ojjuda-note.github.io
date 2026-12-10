const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {fixture:accountFixture}=require('./fixtures/pajang-answer-likes-fixture.cjs');
const directory=path.join(__dirname,'../supabase/migrations');
const read=name=>fs.readFileSync(path.join(directory,name),'utf8');
const memberSource=fs.readFileSync(path.join(__dirname,'fixtures/pajang-member-before-entry-unification.sql'),'utf8');
const clock=sql=>sql.replaceAll('clock_timestamp()','public.answer_edit_test_now()')
  .replace(/\bnow\(\)/g,'public.answer_edit_test_now()');
const profile={name:'새로온회원',region:'서울특별시',interest:'book',consent:true};

function definition(sql,name) {
  const start=sql.search(new RegExp(`create(?: or replace)? function ${name.replaceAll('.','\\.')}\\(`,'i'));
  if(start<0)throw Error('Missing fixture function '+name);
  const tail=sql.slice(start),delimiter=tail.match(/\bas\s+(\$\w*\$)/i);
  const bodyStart=delimiter.index+delimiter[0].length;
  const end=tail.indexOf(delimiter[1]+';',bodyStart)+delimiter[1].length+1;
  return tail.slice(0,end).replace(/^create function/i,'create or replace function');
}

async function setup(t) {
  // Reuse actual member/account guards, tables, location/quota helpers and seed
  // actors from the existing RPC fixture. No live account or network is used.
  const f=await accountFixture(t,read('20261121154047_pajang_answer_likes.sql'));
  const {db,value,as}=f;
  await db.exec(`
    alter table pajang_private.people add column avatar jsonb default '{"id":31}'::jsonb,
      add column gender_visibility_choice boolean;
    insert into pajang_private.region_choices values('서울특별시');
  `);
  await db.exec(definition(read('20261125114508_pajang_member_gender_borders.sql'),'pajang_private.visible_member_gender'));
  await db.exec(definition(read('20261125134428_pajang_gender_bound_character_catalog.sql'),'pajang_private.public_portrait_id'));
  await db.exec(clock(read('20261122163836_pajang_age_groups.sql')));
  await db.exec(clock(definition(read('20261121165547_pajang_nearby_recent_answers.sql'),'pajang_private.nearby_people')));

  // Install the real catalogs and the current two-window resolver/INSERT guard,
  // rather than simulating kind='balance' in a mock response.
  await db.exec(read('20261117090000_pajang_question_catalog.sql'));
  for(const name of fs.readdirSync(directory).filter(n=>/^202611170901\d\d_pajang_/.test(n)).sort())await db.exec(read(name));
  const delivery=read('20261117090200_pajang_question_delivery.sql');
  await db.exec(delivery.slice(0,delivery.indexOf('create function pajang_private.question_for_window')));
  await db.exec(read('20261121152306_pajang_personality_questions.sql'));
  await db.exec(read('20261121191708_pajang_relationship_questions.sql'));
  await db.exec(read('20261129182133_pajang_admin_question_catalog.sql'));
  await db.exec(clock(read('20261130210000_pajang_balance_365.sql')));
  await db.exec(clock(read('20261201053000_pajang_two_windows.sql')));
  await db.exec(clock(read('20261201163000_pajang_window_content.sql')));
  await db.exec(`create trigger answers_question_guard before insert on pajang_private.answers
    for each row execute function pajang_private.validate_question_insert()`);
  await db.exec(clock(memberSource));

  const at=instant=>db.query("select set_config('pajang.test_now',$1,false)",[instant]);
  const member=(actor,action,data={},role='authenticated',claims={})=>as(actor,
    ()=>value('select public.pajang_member($1,$2) as value',[action,data]),role,claims);
  const counts=()=>value(`select jsonb_build_object(
    'people',(select count(*) from pajang_private.people),
    'answers',(select count(*) from pajang_private.answers),
    'votes',(select count(*) from pajang_private.balance_votes),
    'locations',(select count(*) from pajang_private.locations)) as value`);
  const person=actor=>value('select to_jsonb(p) as value from pajang_private.people p where owner_id=$1',[actor.id]);
  return {...f,at,member,counts,person};
}

test('profile and consent join adults in both question kinds without creating any answer or vote',async t=>{
  const f=await setup(t);
  for(const scenario of [
    {at:'2026-12-01T01:00:00Z',day:'2026-12-01',slot:'am',kind:'balance'},
    {at:'2026-12-01T04:00:00Z',day:'2026-12-01',slot:'pm',kind:'question'},
    {at:'2026-12-02T01:00:00Z',day:'2026-12-02',slot:'am',kind:'question'},
    {at:'2026-12-02T04:00:00Z',day:'2026-12-02',slot:'pm',kind:'balance'}
  ]) {
    await f.at(scenario.at);
    const actor=await f.seed({unjoined:true});
    const entry=await f.member(actor,'entry');
    assert.equal(entry.joined,false); assert.equal(entry.question.kind,scenario.kind);
    await assert.rejects(f.member(actor,'state'),e=>e.code==='42501'&&/먼저 파장/.test(e.message));
    const before=await f.counts();
    // No body, date, slot or questionId is sent by the unified entry form.
    const joined=await f.member(actor,'participate',profile);
    assert.equal(joined.authenticated,true); assert.ok(joined.me.id);
    assert.equal(joined.me.name,profile.name); assert.equal(joined.me.region,profile.region);
    assert.equal(joined.me.interest,profile.interest); assert.equal(joined.me.age,36);
    assert.equal(joined.day,scenario.day); assert.equal(joined.slot,scenario.slot);
    assert.equal(joined.question.kind,scenario.kind); assert.equal(Object.hasOwn(joined.me,'body'),false);
    assert.equal((await f.member(actor,'entry')).joined,true);
    assert.deepEqual(await f.counts(),{...before,people:before.people+1});
    assert.equal((await f.counts()).answers,0); assert.equal((await f.counts()).votes,0);
    assert.equal((await f.counts()).locations,0);
    const stored=await f.person(actor);
    assert.equal(stored.owner_id,actor.id);
    // A retried participation request neither republishes a response nor edits
    // the profile after it has already been created.
    const retry=await f.member(actor,'participate',{...profile,name:'재시도이름',body:'답변으로 저장하지 않음'});
    assert.equal(retry.me.id,joined.me.id); assert.deepEqual(await f.person(actor),stored);
    assert.deepEqual(await f.counts(),{...before,people:before.people+1});
  }
  // A question change while the profile form is open no longer blocks joining.
  await f.at('2026-12-02T02:59:59Z');
  const boundaryActor=await f.seed({unjoined:true});
  assert.equal((await f.member(boundaryActor,'entry')).question.kind,'question');
  await f.at('2026-12-02T03:00:01Z');
  assert.equal((await f.member(boundaryActor,'participate',profile)).question.kind,'balance');
  assert.equal((await f.counts()).answers,0); assert.equal((await f.counts()).votes,0);
});

test('the previous answer-bearing join really fails at the balance INSERT trigger and rolls back the profile',async t=>{
  const f=await setup(t);
  await f.at('2026-12-02T01:00:00Z');
  const regular=await f.seed({unjoined:true});
  const ordinaryEntry=await f.member(regular,'entry');
  const ordinary=await f.member(regular,'join',{...profile,day:ordinaryEntry.day,slot:ordinaryEntry.slot,
    questionId:String(ordinaryEntry.question.id),body:'일반 질문에 쓰는 답변'});
  assert.equal(ordinary.me.body,'일반 질문에 쓰는 답변');
  assert.equal((await f.counts()).answers,1);

  await f.at('2026-12-02T04:00:00Z');
  const balanceActor=await f.seed({unjoined:true});
  const balanceEntry=await f.member(balanceActor,'entry');
  assert.equal(balanceEntry.question.kind,'balance');
  const before=await f.counts();
  await assert.rejects(f.member(balanceActor,'join',{...profile,day:balanceEntry.day,slot:balanceEntry.slot,
    questionId:String(balanceEntry.question.id),body:'선택 질문에 글로 답한 옛 가입 폼'}),
    e=>e.code==='PT409'&&/보기에서 골라 답해요/.test(e.message));
  assert.equal(await f.person(balanceActor),undefined);
  assert.deepEqual(await f.counts(),before);
  const joined=await f.member(balanceActor,'participate',profile);
  assert.equal(joined.question.kind,'balance'); assert.ok(joined.me.id);
  assert.deepEqual(await f.counts(),{...before,people:before.people+1});
});

test('first participation still requires explicit consent and a valid adult account and never writes another member',async t=>{
  const f=await setup(t);
  await f.at('2026-12-02T04:00:00Z');
  const actor=await f.seed({unjoined:true});
  for(const consent of [undefined,false,null,'true']) {
    const data={...profile};
    if(consent===undefined)delete data.consent;else data.consent=consent;
    const before=await f.counts();
    await assert.rejects(f.member(actor,'participate',data),
      e=>e.code==='P0001'&&/첫 참여 동의가 필요/.test(e.message));
    assert.equal(await f.person(actor),undefined); assert.deepEqual(await f.counts(),before);
  }
  for(const run of [
    ()=>f.member(null,'participate',profile),
    ()=>f.member(actor,'participate',profile,'anon'),
    ()=>f.member(actor,'participate',profile,'authenticated',{is_anonymous:true})
  ])await assert.rejects(run(),{code:'42501'});
  for(const options of [{anonymous:true},{minor:true},{deleted:true},{banned:true},{pending:true},{suspended:true},{noProfile:true}]) {
    const blocked=await f.seed({...options,unjoined:true});
    const before=await f.counts();
    await assert.rejects(f.member(blocked,'participate',profile),{code:'42501'});
    assert.equal(await f.person(blocked),undefined); assert.deepEqual(await f.counts(),before);
  }
  const unknownAge=await f.seed({unjoined:true});
  await f.db.query('update ojjuda_account_internal.member_identity set birth_date=null where user_id=$1',[unknownAge.id]);
  await assert.rejects(f.member(unknownAge,'participate',{...profile,age:25}),{code:'42501'});

  const other=await f.seed();
  const original=await f.person(other);
  const joined=await f.member(actor,'participate',{...profile,
    owner_id:other.id,user_id:other.id,accountId:other.id,id:other.person,person:other.person,expectedPerson:other.person});
  assert.notEqual(joined.me.id,other.person);
  assert.equal((await f.person(actor)).owner_id,actor.id);
  assert.deepEqual(await f.person(other),original);
  assert.equal((await f.counts()).answers,0); assert.equal((await f.counts()).votes,0);
  assert.equal((await f.counts()).locations,0);
});
