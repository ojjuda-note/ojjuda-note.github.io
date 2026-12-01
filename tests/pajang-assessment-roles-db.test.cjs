const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {PGlite}=require('@electric-sql/pglite');

const root=path.resolve(__dirname,'..');
const migrations=path.join(root,'supabase/migrations');
const filename=fs.readdirSync(migrations).find(name=>name.endsWith('_pajang_assessments.sql'));
const migration=fs.readFileSync(path.join(migrations,filename),'utf8');
const clinical=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/catalog-clinical.json'),'utf8'));
const personality=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/catalog-personality.json'),'utf8'));
const rolesFilename=fs.readdirSync(migrations).find(name=>name.endsWith('_pajang_assessment_roles.sql'));
const rolesMigration=fs.readFileSync(path.join(migrations,rolesFilename),'utf8');
const types=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/catalog-types.json'),'utf8'));
const adultTests=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/catalog-adult.json'),'utf8'));
const smcl=adultTests.find(item=>item.id==='smcl_48');
const typeTest=types.find(item=>item.id==='ipip_type_40');
const account=n=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const person=n=>`20000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const answersFor=(test,value)=>Object.fromEntries(test.questions.filter(q=>q.required!==false).map(q=>[q.id,value]));
const fixtureTest={
  id:'fixture',version:1,title:'SQL fixture',category:'fixture',sensitive:false,clinical:false,
  source:{name:'Synthetic test only',url:'https://example.test',license:'Test fixture'},
  scale:{min:1,max:5,labels:['1','2','3','4','5']},
  questions:[{id:'q1',text:'Q1'},{id:'q2',text:'Q2'},{id:'q3',text:'Q3'},{id:'q4',text:'Q4'}],
  dimensions:[
    {id:'first',label:'First',method:'mean',items:[{id:'q1'},{id:'q2',reverse:true}]},
    {id:'second',label:'Second',method:'sum',offset:20,multiplier:2,items:[{id:'q3'},{id:'q4',weight:-1}]}
  ]
};

// Match the existing visibility boundaries and stored answer identities. The
// migration under test calls these same deployed helpers instead of reimplementing
// free-answer consent or replacing the moderation views.
const answerSchema=`
  create schema ojjuda_admin_internal;
  create table pajang_private.balance_votes(
    member uuid,day date,slot text,question_index integer,choice integer,
    skipped boolean not null default false,at timestamptz not null default now(),primary key(day,slot,member));
  create table pajang_private.answers(
    person uuid,day date,slot text,question_prompt text,body text,at bigint,
    archived boolean not null default false,publication_window_days smallint not null default 365,
    primary key(person,day,slot));
  create table ojjuda_admin_internal.pajang_balance_moderation(person uuid,day date,slot text,primary key(person,day,slot));
  create table ojjuda_admin_internal.pajang_answer_moderation(person uuid,day date,slot text,primary key(person,day,slot));
  create view pajang_private.visible_balance_votes with (security_invoker=true,security_barrier=true) as
    select v.* from pajang_private.balance_votes v where not exists(
      select from ojjuda_admin_internal.pajang_balance_moderation h
      where (h.person,h.day,h.slot)=(v.member,v.day,v.slot));
  create view pajang_private.visible_answers with (security_invoker=true,security_barrier=true) as
    select a.* from pajang_private.answers a where not exists(
      select from ojjuda_admin_internal.pajang_answer_moderation h
      where (h.person,h.day,h.slot)=(a.person,a.day,a.slot));
  create function pajang_private.answer_window(instant timestamptz)
  returns table(day date,slot text,next_at timestamptz) language sql stable strict set search_path='' as $$
    select local_time::date,case when local_time::time<time '12:00' then 'am' else 'pm' end,
      (local_time::date+case when local_time::time<time '12:00' then interval '12 hours' else interval '1 day' end)
        at time zone 'Asia/Seoul'
    from (select instant at time zone 'Asia/Seoul' as local_time) clock; $$;
  create function pajang_private.answer_is_visible(answer_day date,answer_slot text,shared_beyond_round boolean,
    current_day date,current_slot text,publication_window_days smallint,answer_at bigint)
  returns boolean language sql immutable set search_path='' as $$
    select answer_day between current_day-(case when publication_window_days=365 then 364 else 29 end) and current_day
      and ((answer_day=current_day and answer_slot=current_slot)
        or (shared_beyond_round and (answer_day<current_day or (answer_slot='am' and current_slot='pm')))); $$;
  revoke all on all tables in schema pajang_private,ojjuda_admin_internal from public,anon,authenticated,service_role;
`;

async function fixture(t){
  const db=new PGlite();t.after(()=>db.close());
  await db.exec(`
    create role anon;create role authenticated;create role service_role;
    create schema auth;grant usage on schema auth to anon,authenticated;
    create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
    create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
    create table auth.users(id uuid primary key,banned_until timestamptz,deleted_at timestamptz,is_anonymous boolean default false);
    create table public.user_private(user_id uuid primary key,banned_until timestamptz);
    create schema ojjuda_account_internal;
    create table ojjuda_account_internal.member_identity(user_id uuid primary key,birth_date date,gender text);
    create schema ojjuda_restaurants_internal;
    create function ojjuda_restaurants_internal.member_allowed() returns boolean language sql stable security definer set search_path='' as $$
      select exists(select from auth.users where id=auth.uid() and deleted_at is null and not is_anonymous
        and (banned_until is null or banned_until<=now()))
        and not exists(select from public.user_private where user_id=auth.uid() and banned_until>now())$$;
    create function ojjuda_restaurants_internal.require_member() returns uuid language plpgsql security definer set search_path='' as $$
    begin
      if auth.uid() is null or not ojjuda_restaurants_internal.member_allowed() then
        raise exception 'member_required' using errcode='42501';
      end if;
      return auth.uid();
    end;$$;
    create function ojjuda_restaurants_internal.author_visible(p_owner uuid) returns boolean language sql stable security definer set search_path='' as $$
      select exists(select from auth.users where id=p_owner and deleted_at is null and not is_anonymous)$$;
    create function public.pajang_age_group() returns text language sql stable security definer set search_path='' as $$
      select coalesce((select case when extract(year from age((now() at time zone 'Asia/Seoul')::date,birth_date))>=19 then 'adult' else 'blocked' end
        from ojjuda_account_internal.member_identity where user_id=auth.uid()),'blocked')$$;
    create function public.is_admin() returns boolean language sql stable as $$select auth.uid()='${account(1)}'::uuid$$;
    create function public.mask_banned(p_text text) returns text language sql immutable as $$select replace(p_text,'금칙','❤️❤️')$$;
    create schema pajang_private;
    revoke all on schema pajang_private from public,anon,authenticated;
    create table pajang_private.people(id uuid primary key,owner_id uuid not null unique references auth.users(id) on delete cascade,
      name text,region text,interest text,avatar jsonb,gender_visibility_choice boolean);
    create table pajang_private.blocks(src uuid,dst uuid,primary key(src,dst));
    create table pajang_private.signals(src uuid,dst uuid,day date,note text,at bigint,primary key(src,dst));
    create table pajang_private.intros(member uuid primary key references pajang_private.people(id) on delete cascade,
      body text,created_at timestamptz default now(),updated_at timestamptz default now());
    create table pajang_private.signal_balances(user_id uuid primary key,paid_remaining integer check(paid_remaining>=0));
    create function pajang_private.clear_pair(a uuid,b uuid) returns boolean language sql stable as $$
      select a<>b and not exists(select from pajang_private.blocks where (src=a and dst=b) or (src=b and dst=a))$$;
    create function pajang_private.visible_member_gender(p_person uuid) returns text language sql stable as $$
      select i.gender from pajang_private.people p join ojjuda_account_internal.member_identity i on i.user_id=p.owner_id
      where p.id=p_person and p.gender_visibility_choice is distinct from false$$;
    create function pajang_private.public_portrait_id(p_avatar jsonb,p_visible boolean) returns integer language sql immutable as $$
      select case when p_visible is false then 201 else (p_avatar->>'id')::integer end$$;
    create function pajang_private.signal_quota(p_user uuid,p_day date) returns jsonb language sql stable as $$
      select jsonb_build_object('freeRemaining',greatest(0,3-(select count(*)::int from pajang_private.signals s
        join pajang_private.people p on p.id=s.src where p.owner_id=p_user and s.day=p_day)),
        'paidRemaining',coalesce((select paid_remaining from pajang_private.signal_balances where user_id=p_user),0),
        'remaining',greatest(0,3-(select count(*)::int from pajang_private.signals s join pajang_private.people p on p.id=s.src
        where p.owner_id=p_user and s.day=p_day))+coalesce((select paid_remaining from pajang_private.signal_balances where user_id=p_user),0),
        'purchasingEnabled',true)$$;
    create function public.pajang_intro_upsert(p_body text) returns jsonb language plpgsql security definer set search_path='' as $$
    declare actor uuid;keeps text:=public.mask_banned(btrim(p_body));
    begin
      select id into actor from pajang_private.people where owner_id=auth.uid();
      if char_length(keeps) not between 1 and 300 then raise invalid_parameter_value;end if;
      insert into pajang_private.intros(member,body) values(actor,keeps) on conflict(member) do update set body=excluded.body,updated_at=now();
      return jsonb_build_object('body',keeps);
    end;$$;
    create function public.pajang_intro_delete() returns jsonb language plpgsql security definer set search_path='' as $$
    begin
      delete from pajang_private.intros where member in(select id from pajang_private.people where owner_id=auth.uid());
      return jsonb_build_object('deleted',true);
    end;$$;
  `);
  await db.exec(answerSchema);
  await db.exec(migration);
  await db.exec(rolesMigration);
  for(let n=1;n<=8;n++){
    await db.query('insert into auth.users(id) values($1)',[account(n)]);
    await db.query('insert into public.user_private(user_id) values($1)',[account(n)]);
    await db.query(`insert into ojjuda_account_internal.member_identity(user_id,birth_date,gender)
      values($1,case when $2::int=8 then null else (current_date-make_interval(years=>case when $2::int=7 then 16 else 30 end))::date end,$3)`,
      [account(n),n,n%2?'male':'female']);
    await db.query(`insert into pajang_private.people(id,owner_id,name,region,interest,avatar,gender_visibility_choice)
      values($1,$2,$3,'서울','book','{"id":31}',true)`,[person(n),account(n),`Member ${n}`]);
  }
  const insert=async definition=>db.query(`insert into pajang_private.assessment_catalog(test_id,version,enabled,definition)
    values($1,$2,true,$3)`,[definition.id,definition.version,definition]);
  await insert(fixtureTest);
  await insert({...fixtureTest,id:'sensitive',sensitive:true});
  for(const definition of [...personality,...clinical,...types,...adultTests])await insert(definition);
  const as=async (n,action)=>{
    await db.query('select set_config($1,$2,false)',['request.jwt.claims',JSON.stringify(n?{sub:account(n)}:{})]);
    return action();
  };
  const call=async (sql,args=[])=> (await db.query(sql,args)).rows[0].value;
  const save=(n,id='fixture',answers={q1:5,q2:1,q3:3,q4:5},consent=false,version=1,expected=n)=>as(n,()=>call(
    'select public.pajang_assessment_save($1,$2,$3,$4,$5) as value',[person(expected),id,version,answers,consent]));
  const share=(n,result,enabled=true,consent=false)=>as(n,()=>call(
    'select public.pajang_assessment_share($1,$2,$3,$4,$5,$6) as value',
    [person(n),result.testId,result.version,result.revision,enabled,consent]));
  const peer=(n,target)=>as(n,()=>call('select public.pajang_assessment_peer($1) as value',[person(target)]));
  const matches=(n,gender='all',offset=0)=>as(n,()=>call('select public.pajang_assessment_matches($1,$2) as value',[gender,offset]));
  const signal=(n,target,note='')=>as(n,()=>call('select public.pajang_assessment_signal($1,$2,$3) as value',[person(n),person(target),note]));
  const vote=(n,days=1,slot='am',question=1,choice=0,skipped=false)=>db.query(`
    insert into pajang_private.balance_votes(member,day,slot,question_index,choice,skipped)
    values($1,(now() at time zone 'Asia/Seoul')::date-$2::int,$3,$4,$5,$6)`,
    [person(n),days,slot,question,choice,skipped]);
  const answer=(n,body,days=1,slot='am',prompt='A stored official question',archived=true,period=365)=>db.query(`
    insert into pajang_private.answers(person,day,slot,question_prompt,body,archived,publication_window_days,at)
    values($1,(now() at time zone 'Asia/Seoul')::date-$2::int,$3,$4,$5,$6,$7,
      floor(extract(epoch from now())*1000))`,[person(n),days,slot,prompt,body,archived,period]);
  return {db,as,call,save,share,peer,matches,signal,insert,vote,answer};
}

const smAnswers=(dominance,submission)=>Object.fromEntries(smcl.questions.map(q=>[
  q.id,q.id.startsWith('dominance_')?dominance:submission]));
const shareTest=async(f,n,definition,answers)=>{
  const sensitive=definition.sensitive||definition.clinical;
  return f.share(n,await f.save(n,definition.id,answers,sensitive,definition.version),true,sensitive);
};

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
    [person(2),100,40],[person(3),0,0]]);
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

test('combined recommendations use exactly 60/40, preserve unavailable components and deterministic ordering',async t=>{
  const f=await fixture(t);
  await shareTest(f,1,smcl,smAnswers(4,0));
  await shareTest(f,2,smcl,smAnswers(2,2)); // role similarity 50
  await shareTest(f,4,smcl,smAnswers(0,4)); // role similarity 100, no common answers
  for(const n of [1,2,3])await f.vote(n,1,'am',10,0);
  await f.vote(1,2,'pm',11,1);await f.vote(2,2,'pm',11,1);
  const rows=(await f.matches(1)).items;
  assert.deepEqual(rows.map(p=>[p.id,p.combinedScore,p.answerPercent,p.answerCommon,p.answerSame,
    p.assessmentSimilarity,p.commonTests]),[
    [person(2),80,100,2,2,50,1],
    [person(3),60,100,1,1,null,0],
    [person(4),40,null,0,0,100,1]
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
    [person(2),4,2,50,30]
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
