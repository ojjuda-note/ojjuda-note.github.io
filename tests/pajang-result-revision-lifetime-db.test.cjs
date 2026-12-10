const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {fixture:currentFixture,person,typeTest,clinical,answersFor}=require('./fixtures/pajang-fair-match-fixture.cjs');
const fixture=t=>currentFixture(t,undefined,{revisionLifetime:false});

const migrations=path.resolve(__dirname,'../supabase/migrations');
const migration=fs.readFileSync(path.join(migrations,fs.readdirSync(migrations).find(name=>name.endsWith('_pajang_result_revision_lifetime.sql'))),'utf8');
const install=async f=>f.db.exec('begin;\n'+migration+'\ncommit;');
const remove=(f,n,result)=>f.as(n,()=>f.call('select public.pajang_assessment_delete($1,$2,$3) as value',
  [person(n),result.testId,result.revision]));
const share=(f,n,result,enabled=true,consent=false)=>f.as(n,()=>f.call(
  'select public.pajang_assessment_share($1,$2,$3,$4,$5,$6) as value',
  [person(n),result.testId,result.version,result.revision,enabled,consent]));
const saved=(f,n,id='fixture')=>f.db.query('select to_jsonb(r) as value from pajang_private.assessment_results r where member=$1 and test_id=$2',
  [person(n),id]).then(r=>r.rows[0]?.value);
const stale=e=>e.code==='40001';

test('migration preserves existing results, revisions, public APIs and private access boundaries',async t=>{
  const f=await fixture(t);await f.save(1);await f.save(2,'fixture',{q1:1,q2:5,q3:1,q4:1});
  await f.db.query('update pajang_private.assessment_results set revision=41 where member=$1',[person(2)]);
  const snapshot=async()=>({
    results:(await f.db.query('select to_jsonb(r) as value from pajang_private.assessment_results r order by member,test_id')).rows,
    functions:(await f.db.query(`select p.oid::regprocedure::text as signature,pg_get_functiondef(p.oid) as definition,p.proacl::text as acl
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='pajang_assessment_internal' and p.proname in
      ('actor','write_actor','save_result','share_result','delete_result','select_type','read_all','result_policy','shared_comparisons','matches')
      order by p.oid`)).rows
  });
  const before=await snapshot();await install(f);assert.deepEqual(await snapshot(),before);
  const newer=await f.save(1);assert.ok(newer.revision>=1000000000);assert.equal(newer.shared,false);
  const sequence=(await f.db.query(`select seqtypid::regtype::text as type,seqmin,seqmax,seqcycle
    from pg_sequence where seqrelid='pajang_private.assessment_result_revisions'::regclass`)).rows[0];
  assert.equal(sequence.type,'integer');assert.equal(Number(sequence.seqmin),1000000000);
  assert.equal(Number(sequence.seqmax),2147483647);assert.equal(sequence.seqcycle,false);
  const access=(await f.db.query(`select role,
    has_sequence_privilege(role,'pajang_private.assessment_result_revisions','usage,select,update') as sequence_access,
    has_function_privilege(role,'pajang_assessment_internal.assign_result_revision()','execute') as function_access,
    has_table_privilege(role,'pajang_private.assessment_results','select,insert,update,delete') as table_access
    from unnest(array['anon','authenticated','service_role']) as role`)).rows;
  for(const row of access)assert.deepEqual(row,{role:row.role,sequence_access:false,function_access:false,table_access:false});
});

for(const method of ['questionnaire','MBTI'])test(`legacy ${method} tokens deleted before migration cannot affect replacement results`,async t=>{
  const f=await fixture(t),manual=method==='MBTI',legacyLimit=manual?41:3;
  const create=()=>manual?f.selectType(1,'INFP'):f.save(1);
  const change=result=>manual?f.selectType(1,'ESTJ',result.revision):f.save(1);
  let legacy=await create();
  while(legacy.revision<legacyLimit)legacy=await change(legacy);
  assert.equal(legacy.revision,legacyLimit);
  await remove(f,1,legacy);
  assert.equal(await saved(f,1,legacy.testId),undefined);
  await f.share(2,await f.save(2));await f.save(3);
  assert.equal((await f.db.query('select max(revision) as value from pajang_private.assessment_results')).rows[0].value,2);
  await install(f);
  let replacement=await create();
  // An unreserved sequence starting at max(existing)+1 reaches these deleted
  // legacy tokens again; the reserved range must reject every old-tab action.
  while(replacement.revision<legacy.revision)replacement=await change(replacement);
  const before=await saved(f,1,legacy.testId);
  await assert.rejects(()=>share(f,1,legacy,true),stale);
  await assert.rejects(()=>share(f,1,legacy,false),stale);
  await assert.rejects(()=>remove(f,1,legacy),stale);
  if(manual)await assert.rejects(()=>f.selectType(1,'INTJ',legacy.revision),stale);
  assert.deepEqual(await saved(f,1,legacy.testId),before);
  assert.equal(replacement.shared,false);assert.ok(replacement.revision>=1000000000);
});

test('stale questionnaire share, hide and delete cannot affect a replacement private result',async t=>{
  const f=await fixture(t);const original=await f.save(1);await install(f);
  assert.deepEqual(await remove(f,1,original),{deleted:true});assert.equal(await saved(f,1),undefined);
  const replacement=await f.save(1,'fixture',{q1:1,q2:5,q3:1,q4:1});
  assert.ok(replacement.revision>original.revision);assert.equal(replacement.shared,false);
  const privateBefore=await saved(f,1);
  await assert.rejects(()=>share(f,1,original,true),stale);
  await assert.rejects(()=>share(f,1,original,false),stale);
  await assert.rejects(()=>remove(f,1,original),stale);
  assert.deepEqual(await saved(f,1),privateBefore);
  const published=await share(f,1,replacement,true);assert.equal(published.shared,true);
  await assert.rejects(()=>share(f,1,replacement,false),stale);
  const hidden=await share(f,1,published,false);assert.equal(hidden.shared,false);
  const retaken=await f.save(1);assert.ok(retaken.revision>hidden.revision);
  assert.equal(retaken.shared,false);assert.equal(retaken.sharedUntil,null);
  await assert.rejects(()=>share(f,1,hidden,true),stale);
});

test('MBTI creation, changes and deletion cannot reuse a stale type or sharing request',async t=>{
  const f=await fixture(t);const original=await f.selectType(1,'INFP');await install(f);
  await remove(f,1,original);
  const replacement=await f.selectType(1,'ESTJ');assert.ok(replacement.revision>original.revision);
  const before=await saved(f,1,typeTest.id);
  await assert.rejects(()=>f.selectType(1,'INTJ',original.revision),stale);
  await assert.rejects(()=>share(f,1,original,true),stale);
  await assert.rejects(()=>share(f,1,original,false),stale);
  await assert.rejects(()=>remove(f,1,original),stale);
  await assert.rejects(()=>f.selectType(1,'INTJ',0),stale);
  assert.deepEqual(await saved(f,1,typeTest.id),before);
  const results=await Promise.allSettled([
    f.selectType(1,'ENFP',replacement.revision),f.selectType(1,'ISTJ',replacement.revision)
  ]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.filter(r=>r.status==='rejected'&&stale(r.reason)).length,1);
  const winner=results.find(r=>r.status==='fulfilled').value;
  assert.ok(winner.revision>replacement.revision);assert.equal(winner.shared,false);
  await remove(f,1,winner);
  const again=await f.selectType(1,'ENFJ');assert.ok(again.revision>winner.revision);
  await assert.rejects(()=>f.selectType(1,'INTP',winner.revision),stale);
});

test('upserts and rolled-back writes advance opaque revisions without restoring old consent',async t=>{
  const f=await fixture(t);await install(f);
  let current=await f.save(1);const first=current;
  current=await share(f,1,current,true);assert.ok(current.revision>first.revision);
  const beforeRollback=await saved(f,1);
  await f.db.exec('begin');const rolledBack=await f.save(1,'fixture',{q1:1,q2:5,q3:1,q4:1});await f.db.exec('rollback');
  assert.deepEqual(await saved(f,1),beforeRollback);
  const after=await f.save(1);assert.ok(after.revision>rolledBack.revision);
  assert.equal(after.shared,false);assert.equal(after.sharedUntil,null);
  await assert.rejects(()=>share(f,1,rolledBack,true),stale);
  const other=await f.save(2);assert.ok(other.revision>after.revision);
  const next=await f.save(1);assert.ok(next.revision>other.revision);
  await assert.rejects(()=>f.as(2,()=>f.call('select public.pajang_assessment_delete($1,$2,$3) as value',
    [person(1),next.testId,next.revision])),e=>e.code==='42501');
  const mental=await f.save(1,clinical[0].id,answersFor(clinical[0],0),true);
  assert.ok(mental.revision>next.revision);assert.equal(mental.shared,false);
  await assert.rejects(()=>share(f,1,mental,true,true),e=>e.code==='42501');
  await f.as(0,async()=>{await f.db.exec('set role anon');try{
    await assert.rejects(()=>f.call('select public.pajang_assessments() as value'),e=>e.code==='42501');
  }finally{await f.db.exec('reset role');}});
});
