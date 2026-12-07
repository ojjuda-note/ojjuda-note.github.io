const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {PGlite}=require('@electric-sql/pglite');

const root=path.resolve(__dirname,'..');
const migrations=path.join(root,'supabase/migrations');
const filename=fs.readdirSync(migrations).find(name=>name.endsWith('_pajang_assessments.sql'));
const migration=fs.readFileSync(path.join(migrations,filename),'utf8');
const revisionLifetimeMigration=fs.readFileSync(path.join(migrations,fs.readdirSync(migrations).find(name=>name.endsWith('_pajang_result_revision_lifetime.sql'))),'utf8');
const clinical=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/catalog-clinical.json'),'utf8'));
const personality=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/catalog-personality.json'),'utf8'));
const sourceVectors=JSON.parse(fs.readFileSync(path.join(root,'tests/fixtures/pajang-assessment-source-vectors.json'),'utf8'));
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
  await db.exec(migration);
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
  for(const definition of [...personality,...clinical])await insert(definition);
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
  await db.exec('begin;\n'+revisionLifetimeMigration+'\ncommit;');
  return {db,as,call,save,share,peer,matches,signal,insert};
}

test('assessment API protects membership, account ownership, database tables and public entrypoints',async t=>{
  const f=await fixture(t);
  for(const n of [null,7,8])await assert.rejects(()=>f.as(n,()=>f.call('select public.pajang_assessments() as value')),
    e=>e.code==='42501');
  await assert.rejects(()=>f.save(1,'fixture',undefined,false,1,2),e=>e.code==='42501'&&/계정/.test(e.message));
  await f.db.query("update auth.users set banned_until=now()+interval '1 day' where id=$1",[account(6)]);
  await assert.rejects(()=>f.save(6),e=>e.code==='42501');
  await f.db.exec('set role authenticated');
  const mine=await f.as(1,()=>f.call('select public.pajang_assessments() as value'));
  assert.equal(mine.person,person(1));assert.equal(mine.results.length,0);
  await assert.rejects(()=>f.db.query('select * from pajang_private.assessment_results'),e=>e.code==='42501');
  await assert.rejects(()=>f.db.query("select pajang_assessment_internal.score('{}','{}')"),e=>e.code==='42501');
  await f.db.exec('reset role;set role anon');
  await assert.rejects(()=>f.call('select public.pajang_assessments() as value'),e=>e.code==='42501');
  await f.db.exec('reset role');
  const funcs=await f.db.query(`select proname,prosecdef from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and proname like '%pajang_assessment%'`);
  assert.ok(funcs.rows.length>=11);assert.ok(funcs.rows.every(row=>row.prosecdef===false));
});

test('scores enforce the full source key, reverse coding, arithmetic and exact answer validation',async t=>{
  const f=await fixture(t);const saved=await f.save(1);
  assert.deepEqual(saved.scores,[
    {id:'first',label:'First',raw:5,min:1,max:5,position:100,items:2},
    {id:'second',label:'Second',raw:16,min:12,max:28,position:25,items:2}
  ]);
  assert.equal(saved.shared,false);assert.equal(saved.sharedUntil,null);assert.ok(Number.isInteger(saved.revision)&&saved.revision>0);
  for(const answer of [{q1:1},{q1:1,q2:1,q3:1,q4:1,unknown:1},{q1:'1',q2:1,q3:1,q4:1},
    {q1:1.5,q2:1,q3:1,q4:1},{q1:0,q2:1,q3:1,q4:1},{q1:6,q2:1,q3:1,q4:1},[],null])
    await assert.rejects(()=>f.save(1,'fixture',answer),e=>e.code==='22023');
  await assert.rejects(()=>f.save(1,'fixture',undefined,false,2),e=>e.code==='22023');
  const bigFive=personality.find(x=>x.id==='ipip_big_five_50');
  const neutral=await f.save(1,bigFive.id,answersFor(bigFive,3));
  assert.ok(neutral.scores.every(s=>s.raw===30&&s.min===10&&s.max===50&&s.position===50),
    'the source Big Five key sums ten items per dimension; it does not report a mean');
  assert.equal(neutral.scores.length,5);
  for(const vector of sourceVectors){
    const definition=[...personality,...clinical].find(item=>item.id===vector.test);
    const responses={...answersFor(definition,vector.fill),...vector.overrides};
    const result=await f.save(1,definition.id,responses,definition.sensitive||definition.clinical);
    assert.deepEqual(Object.fromEntries(result.scores.map(score=>[score.id,score.raw])),vector.expected,
      `${vector.test}, fill ${vector.fill}: Postgres scores must match the independently reviewed source vector`);
  }
  const before=await f.db.query('select definition from pajang_private.assessment_catalog where test_id=$1',[bigFive.id]);
  await assert.rejects(()=>f.db.query(`update pajang_private.assessment_catalog set definition=jsonb_set(definition,'{title}','"Changed"') where test_id=$1`,[bigFive.id]),
    e=>e.code==='22023');
  assert.deepEqual((await f.db.query('select definition from pajang_private.assessment_catalog where test_id=$1',[bigFive.id])).rows,before.rows);
});

test('publication is explicit, reciprocal comparison excludes private and expired scores, and retests revoke sharing',async t=>{
  const f=await fixture(t);let first=await f.save(1);let second=await f.save(2);
  assert.deepEqual((await f.peer(1,2)).results,[]);assert.equal((await f.matches(1)).total,0);
  second=await f.share(2,second);
  const oneWay=await f.peer(1,2);assert.equal(oneWay.results.length,1);assert.equal(oneWay.comparison.length,0);
  assert.equal('answers' in oneWay.results[0],false);
  first=await f.share(1,first);
  assert.equal(new Date(first.sharedUntil)-new Date(first.updatedAt),365*24*60*60*1000);
  assert.equal((await f.peer(1,2)).comparison.length,1);
  const list=await f.matches(1);assert.equal(list.total,1);assert.equal(list.items[0].id,person(2));
  assert.equal(list.items[0].similarity,100);assert.equal(list.items[0].commonTests,1);
  assert.equal(list.items[0].reasons.length,2);assert.equal(list.items[0].match,null);
  assert.equal((await f.matches(1,'male')).total,0);assert.equal((await f.matches(1,'female')).total,1);
  await assert.rejects(()=>f.share(1,{...first,revision:first.revision-1}),e=>e.code==='40001');
  const retest=await f.save(1);assert.equal(retest.shared,false);assert.ok(retest.revision>first.revision);
  assert.equal((await f.matches(1)).total,0);assert.equal((await f.peer(2,1)).results.length,0);
  first=await f.share(1,retest);
  await f.db.query("update pajang_private.assessment_results set sharing_consent_at=now()-interval '366 days',shared_until=now()-interval '1 day' where member=$1",[person(2)]);
  assert.equal((await f.matches(1)).total,0);assert.equal((await f.peer(1,2)).results.length,0);
  await f.share(1,first,false);assert.equal((await f.peer(2,1)).results.length,0);
});

test('clinical and sensitive answers need consent; clinical scores can never be shared or matched',async t=>{
  const f=await fixture(t);const phq=clinical.find(x=>x.id==='phq9');const gad=clinical.find(x=>x.id==='gad7');
  const phqAnswers=answersFor(phq,3);
  await assert.rejects(()=>f.save(1,phq.id,phqAnswers),e=>e.code==='42501');
  let result=await f.save(1,phq.id,phqAnswers,true);
  assert.equal(result.scores[0].raw,27);assert.equal(result.scores[0].max,27);
  result=await f.save(1,phq.id,{...phqAnswers,difficulty:0},true);
  assert.equal(result.scores[0].raw,27,'optional difficulty never adds to source total');
  await assert.rejects(()=>f.save(1,phq.id,{...phqAnswers,difficulty:4},true),e=>e.code==='22023');
  await assert.rejects(()=>f.share(1,result,true,true),e=>e.code==='42501');
  await assert.rejects(()=>f.db.query("update pajang_private.assessment_results set sharing_consent_at=now(),shared_until=now()+interval '365 days' where member=$1 and test_id='phq9'",[person(1)]),
    e=>e.code==='42501');
  await f.save(2,phq.id,phqAnswers,true);assert.equal((await f.matches(1)).total,0);
  assert.equal((await f.peer(1,2)).results.length,0);
  const gadResult=await f.save(1,gad.id,answersFor(gad,0),true);assert.equal(gadResult.scores[0].raw,0);
  await assert.rejects(()=>f.save(1,'sensitive'),e=>e.code==='42501');
  let sensitive=await f.save(1,'sensitive',undefined,true);
  await assert.rejects(()=>f.share(1,sensitive),e=>e.code==='42501');
  sensitive=await f.share(1,sensitive,true,true);assert.equal(sensitive.shared,true);
  assert.equal((await f.peer(2,1)).results.length,1);
});

test('recommendations respect blocks, verified age, deleted/restricted accounts, catalog pause and same versions',async t=>{
  const f=await fixture(t);
  for(const n of [1,2,3,4,5,6])await f.share(n,await f.save(n));
  assert.equal((await f.matches(1)).total,5);
  await f.db.query('insert into pajang_private.blocks values($1,$2)',[person(2),person(1)]);
  await assert.rejects(()=>f.peer(1,2),e=>e.code==='42501');
  await f.db.query("update auth.users set banned_until=now()+interval '1 day' where id=$1",[account(3)]);
  await f.db.query('update ojjuda_account_internal.member_identity set birth_date=null where user_id=$1',[account(4)]);
  await f.db.query('update auth.users set deleted_at=now() where id=$1',[account(5)]);
  await f.db.query("update public.user_private set banned_until=now()+interval '1 day' where user_id=$1",[account(6)]);
  assert.equal((await f.matches(1)).total,0);
  await f.db.query('delete from pajang_private.blocks');
  await assert.rejects(()=>f.as(2,()=>f.call("select public.admin_pajang_assessment_set_enabled('fixture',1,false) as value")),e=>e.code==='42501');
  await f.as(1,()=>f.call("select public.admin_pajang_assessment_set_enabled('fixture',1,false) as value"));
  assert.equal((await f.matches(1)).total,0);
  await assert.rejects(()=>f.save(1),e=>e.code==='22023');
  const mine=await f.as(1,()=>f.call('select public.pajang_assessments() as value'));
  assert.equal(mine.results.length,1);assert.equal(mine.catalog.find(c=>c.id==='fixture').enabled,false);
  assert.equal(mine.results[0].shared,true,'pause preserves revocable user consent');
  assert.equal(mine.results[0].visible,false,'pause suppresses actual peer visibility');
  await f.share(1,mine.results[0],false);
  await f.insert({...fixtureTest,version:2});
  await f.share(1,await f.save(1,'fixture',undefined,false,2));
  assert.equal((await f.peer(1,2)).comparison.length,0,'same test id with different versions is never compared');
  const admin=await f.as(1,()=>f.call('select public.admin_pajang_assessments() as value'));
  assert.ok(admin.items.every(item=>!('answers' in item)&&!('scores' in item)));
  assert.equal(admin.items.find(item=>item.id==='fixture'&&item.version===1).resultCount,5);
});

test('signals use shared test eligibility, reciprocal chat state, free then paid quota and no duplicate charging',async t=>{
  const f=await fixture(t);
  for(const n of [1,2,3,4,5,6])await f.share(n,await f.save(n));
  await assert.rejects(()=>f.signal(1,7),e=>e.code==='42501');
  await assert.rejects(()=>f.signal(1,2,'가'.repeat(121)),e=>e.code==='22023');
  const first=await f.signal(1,2,'  금칙'+'가'.repeat(119)+'  ');assert.equal(first.remaining,2);assert.equal(first.match,false);
  assert.equal((await f.signal(1,2)).remaining,2,'duplicate sends never consume another signal');
  assert.equal((await f.db.query('select note from pajang_private.signals where src=$1 and dst=$2',[person(1),person(2)])).rows[0].note,'❤️❤️'+'가'.repeat(119));
  assert.equal((await f.signal(2,1)).match,true);
  await f.signal(1,3);await f.signal(1,4);
  await assert.rejects(()=>f.signal(1,5),e=>e.code==='42501');
  assert.equal((await f.db.query('select count(*)::int as n from pajang_private.signals where src=$1',[person(1)])).rows[0].n,3);
  await f.db.query('insert into pajang_private.signal_balances values($1,1)',[account(1)]);
  const paid=await f.signal(1,5);assert.equal(paid.remaining,0);assert.equal(paid.paidRemaining,0);
  assert.equal((await f.signal(1,5)).paidRemaining,0);
  await assert.rejects(()=>f.signal(1,6),e=>e.code==='42501');
  assert.equal((await f.db.query('select paid_remaining from pajang_private.signal_balances where user_id=$1',[account(1)])).rows[0].paid_remaining,0);
});

test('intro and result edits guard account switches and cascade with member erasure',async t=>{
  const f=await fixture(t);const saved=await f.save(1);
  const intro=await f.as(1,()=>f.call('select public.pajang_assessment_intro_save($1,$2) as value',[person(1),'  금칙 소개  ']));
  assert.equal(intro.body,'❤️❤️ 소개');assert.equal((await f.peer(2,1)).intro.body,intro.body);
  const boundary=await f.as(1,()=>f.call('select public.pajang_assessment_intro_save($1,$2) as value',[person(1),'금칙'+'가'.repeat(299)]));
  assert.equal(boundary.body,'❤️❤️'+'가'.repeat(299),'the saved mask occupies one of the300 allowed characters');
  await assert.rejects(()=>f.as(1,()=>f.call('select public.pajang_assessment_intro_save($1,$2) as value',[person(1),'가'.repeat(301)])),e=>e.code==='22023');
  await assert.rejects(()=>f.as(2,()=>f.call('select public.pajang_assessment_intro_delete($1) as value',[person(1)])),e=>e.code==='42501');
  await assert.rejects(()=>f.as(2,()=>f.call('select public.pajang_assessment_delete($1,$2,$3) as value',[person(1),'fixture',saved.revision])),e=>e.code==='42501');
  await assert.rejects(()=>f.as(1,()=>f.call('select public.pajang_assessment_delete($1,$2,$3) as value',[person(1),'fixture',saved.revision+1])),e=>e.code==='40001');
  const deleted=await f.as(1,()=>f.call('select public.pajang_assessment_delete($1,$2,$3) as value',[person(1),'fixture',saved.revision]));
  assert.equal(deleted.deleted,true);await f.save(1);
  await f.db.query('delete from pajang_private.people where id=$1',[person(1)]);
  assert.equal((await f.db.query('select count(*)::int as n from pajang_private.assessment_results where member=$1',[person(1)])).rows[0].n,0);
  assert.equal((await f.db.query('select count(*)::int as n from pajang_private.intros where member=$1',[person(1)])).rows[0].n,0);
});
