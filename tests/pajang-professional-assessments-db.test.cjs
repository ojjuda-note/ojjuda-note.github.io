const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {fixture,person,answersFor,personality,shareTest}=require('./fixtures/pajang-fair-match-fixture.cjs');

const root=path.resolve(__dirname,'..');
const migration=fs.readFileSync(path.join(root,'supabase/migrations/20261209175440_pajang_professional_assessments.sql'),'utf8');
const catalogs=['catalog-distress.json','catalog-self-compassion.json','catalog-research-facets.json','catalog-adult-roles.json'];
const definitions=catalogs.flatMap(file=>JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments',file),'utf8')));
const newIds=definitions.map(definition=>definition.id);
const byId=Object.fromEntries(definitions.map(definition=>[definition.id,definition]));
const research=definitions.filter(definition=>!definition.clinical);
const updatedHelpers=['shared_comparisons','public_match_candidates','match_domain','peer_results'];
const roleIds=['dominant','submissive','sadist','masochist','caregiver','little','brat_tamer','brat','rigger','rope_bunny','owner','pet','switch','vanilla'];
const negativeScs=[1,2,4,6,8,11,13,16,18,20,21,24,25];

async function catalogRows(f){
  return (await f.db.query('select * from pajang_private.assessment_catalog order by test_id,version')).rows;
}
async function resultRows(f){
  return (await f.db.query('select * from pajang_private.assessment_results order by member,test_id,version')).rows;
}
async function unchangedFunctions(f){
  return (await f.db.query(`select n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) as args,
    md5(pg_get_functiondef(p.oid)) as hash from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where (n.nspname='pajang_assessment_internal' and not(p.proname=any($1::text[])))
      or (n.nspname='public' and p.proname like 'pajang_%')
    order by n.nspname,p.proname,args`,[updatedHelpers])).rows;
}
async function permissions(f){
  return (await f.db.query(`select jsonb_build_object(
    'functions',(select jsonb_agg(jsonb_build_object('schema',n.nspname,'name',p.proname,
      'args',pg_get_function_identity_arguments(p.oid),'definer',p.prosecdef,'config',p.proconfig,
      'acl',array(select a::text from unnest(coalesce(p.proacl,acldefault('f',p.proowner))) a order by a::text))
      order by n.nspname,p.proname,pg_get_function_identity_arguments(p.oid))
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='pajang_assessment_internal' or (n.nspname='public' and p.proname like 'pajang_%')),
    'tables',(select jsonb_agg(jsonb_build_object('name',c.relname,'rls',c.relrowsecurity,'force',c.relforcerowsecurity,
      'acl',array(select a::text from unnest(coalesce(c.relacl,acldefault('r',c.relowner))) a order by a::text))
      order by c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='pajang_private' and c.relkind in ('r','v')),
    'schema',(select array(select a::text from unnest(coalesce(n.nspacl,acldefault('n',n.nspowner))) a order by a::text)
      from pg_namespace n where n.nspname='pajang_assessment_internal')
    ) as snapshot`)).rows[0].snapshot;
}
async function prepared(t){
  const f=await fixture(t);
  await f.db.exec(migration);
  return f;
}
const raw=result=>Object.fromEntries(result.scores.map(score=>[score.id,score.raw]));
const scsAnswers=(positive,negative)=>Object.fromEntries(Array.from({length:26},(_,index)=>[
  `q${index+1}`,negativeScs.includes(index+1)?negative:positive]));

test('migration adds exactly five current catalogs and 98 required items without changing legacy data, scoring or ACLs',async t=>{
  const f=await fixture(t);
  await f.share(1,await f.save(1));
  await f.selectType(2,'INTJ');
  const beforeCatalog=await catalogRows(f);
  const beforeResults=await resultRows(f);
  const beforeFunctions=await unchangedFunctions(f);
  const beforePermissions=await permissions(f);
  assert.ok(beforeFunctions.some(row=>row.proname==='score'));
  await f.db.exec(migration);
  const afterCatalog=await catalogRows(f);
  assert.equal(afterCatalog.length-beforeCatalog.length,5);
  assert.deepEqual(afterCatalog.filter(row=>!newIds.includes(row.test_id)),beforeCatalog);
  assert.deepEqual(await resultRows(f),beforeResults);
  assert.deepEqual(await unchangedFunctions(f),beforeFunctions);
  assert.deepEqual(await permissions(f),beforePermissions);
  assert.equal(definitions.reduce((count,definition)=>count+definition.questions.filter(question=>question.required!==false).length,0),98);
  for(const definition of definitions){
    const rows=afterCatalog.filter(row=>row.test_id===definition.id);
    assert.equal(rows.length,1);
    assert.equal(rows[0].version,definition.version);
    assert.equal(rows[0].enabled,true);
    assert.deepEqual(rows[0].definition,definition);
    const domain=(await f.db.query('select pajang_assessment_internal.match_domain($1) as domain',[definition])).rows[0].domain;
    assert.equal(domain,null);
  }
  const catalog=(await f.as(1,()=>f.call('select public.pajang_assessments() as value'))).catalog;
  for(const definition of definitions)assert.deepEqual(catalog.find(entry=>entry.id===definition.id),{...definition,enabled:true});
});

test('real save RPC scores all five instruments at boundaries and mixed responses, including the equal-domain SCS mean',async t=>{
  const f=await prepared(t);
  const mixedScs=answersFor(byId.self_compassion_26,3);
  for(const number of [5,12,19,23,26])mixedScs[`q${number}`]=5;
  for(const number of [1,8,11,16,21])mixedScs[`q${number}`]=1;
  for(const number of [3,7,10,15,2,6,20,24])mixedScs[`q${number}`]=2;
  for(const number of [4,13,18,25])mixedScs[`q${number}`]=4;
  const scsMin={self_compassion:1,self_kindness:1,self_judgment:5,common_humanity:1,isolation:5,mindfulness:1,over_identification:5};
  const scsMax={self_compassion:5,self_kindness:5,self_judgment:1,common_humanity:5,isolation:1,mindfulness:5,over_identification:1};
  const scsMixed={self_compassion:3.5,self_kindness:5,self_judgment:1,common_humanity:2,isolation:4,mindfulness:3,over_identification:2};
  const vectors=[
    ['kessler_k10',answersFor(byId.kessler_k10,1),{distress:10},10,50],
    ['kessler_k10',answersFor(byId.kessler_k10,5),{distress:50},10,50],
    ['kessler_k10',Object.fromEntries(Array.from({length:10},(_,index)=>[`q${index+1}`,index%5+1])),{distress:30},10,50],
    ['self_compassion_26',scsAnswers(1,5),scsMin,1,5],
    ['self_compassion_26',scsAnswers(5,1),scsMax,1,5],
    ['self_compassion_26',mixedScs,scsMixed,1,5],
    ['pajang_sm_roles_42',answersFor(byId.pajang_sm_roles_42,0),Object.fromEntries(roleIds.map(id=>[id,0])),0,12],
    ['pajang_sm_roles_42',answersFor(byId.pajang_sm_roles_42,4),Object.fromEntries(roleIds.map(id=>[id,12])),0,12],
    ['pajang_sm_roles_42',Object.fromEntries(roleIds.flatMap(id=>[1,2,3].map(number=>[`${id}_0${number}`,id==='dominant'?4:id==='submissive'?0:2]))),
      Object.fromEntries(roleIds.map(id=>[id,id==='dominant'?12:id==='submissive'?0:6])),0,12],
  ];
  for(const [id,prefix,dimension] of [['ipip_neo_trust_10','trust','trust'],['ipip_neo_self_efficacy_10','self_efficacy','self_efficacy']]){
    for(const [values,expected] of [
      [[1,1,1,1,1,1,5,5,5,5],10],
      [[5,5,5,5,5,5,1,1,1,1],50],
      [[5,4,3,2,1,5,1,2,3,4],34],
    ])vectors.push([id,Object.fromEntries(values.map((value,index)=>[`${prefix}_${String(index+1).padStart(2,'0')}`,value])),{[dimension]:expected},10,50]);
  }
  for(const [id,answers,expected,min,max] of vectors){
    const definition=byId[id];
    const result=await f.save(1,id,answers,definition.sensitive||definition.clinical);
    assert.deepEqual(raw(result),expected,id);
    assert.ok(result.scores.every(score=>score.min===min&&score.max===max&&score.position>=0&&score.position<=100),id);
    assert.equal(result.shared,false);
    assert.equal(result.sharedUntil,null);
  }
  for(const definition of definitions){
    const incomplete=answersFor(definition,definition.scale.min);
    delete incomplete[definition.questions[0].id];
    await assert.rejects(()=>f.save(1,definition.id,incomplete,definition.sensitive||definition.clinical),error=>error.code==='22023');
  }
  // An item in a four-item SCS subscale contributes more to the equal-subscale
  // total than an item in a five-item subscale. Neither may use an unweighted 26-item mean.
  for(const [id,expected] of [['q5',3.0667],['q3',3.0833],['q1',2.9333],['q4',2.9167]]){
    const result=await f.save(1,'self_compassion_26',{...answersFor(byId.self_compassion_26,3),[id]:5});
    assert.equal(raw(result).self_compassion,expected,id);
  }
});

test('processing and sharing consents stay separate, all new results start private, and K10 never publishes',async t=>{
  const f=await prepared(t);
  for(const definition of definitions){
    const answers=answersFor(definition,definition.scale.min);
    if(definition.sensitive||definition.clinical){
      await assert.rejects(()=>f.save(1,definition.id,answers),error=>error.code==='42501');
    }
    const saved=await f.save(1,definition.id,answers,definition.sensitive||definition.clinical);
    assert.equal(saved.shared,false);
    assert.equal(saved.sharedUntil,null);
    const stored=(await f.db.query('select sensitive_consent_at,sharing_consent_at,shared_until from pajang_private.assessment_results where member=$1 and test_id=$2',[person(1),definition.id])).rows[0];
    assert.equal(stored.sharing_consent_at,null);
    assert.equal(stored.shared_until,null);
    if(definition.sensitive||definition.clinical)assert.ok(stored.sensitive_consent_at);
    if(definition.clinical){
      await assert.rejects(()=>f.share(1,saved,true,true),error=>error.code==='42501');
    }else if(definition.sensitive){
      await assert.rejects(()=>f.share(1,saved,true,false),error=>error.code==='42501');
      assert.equal((await f.share(1,saved,true,true)).shared,true);
    }
  }
  for(const n of [null,7,8]){
    await assert.rejects(()=>f.save(n,'kessler_k10',answersFor(byId.kessler_k10,1),true,1,n||1),error=>error.code==='42501');
    await assert.rejects(()=>f.save(n,'pajang_sm_roles_42',answersFor(byId.pajang_sm_roles_42,0),true,1,n||1),error=>error.code==='42501');
  }
  assert.equal((await f.matches(2)).total,0);
  assert.deepEqual((await f.peer(2,1)).results,[]);
});

test('explicitly shared new nonclinical results never create candidates or alter matching, but visible peers get attributed summaries only',async t=>{
  const f=await prepared(t);
  const shared=[];
  for(const n of [1,2]){
    for(const definition of research){
      const result=await shareTest(f,n,definition,answersFor(definition,n===1?definition.scale.min:definition.scale.max));
      assert.equal(result.shared,true);
      shared.push({n,definition,result});
    }
    await f.save(n,'kessler_k10',answersFor(byId.kessler_k10,n===1?1:5),true);
  }
  for(const n of [1,2]){
    assert.equal((await f.matches(n)).total,0);
    assert.deepEqual((await f.db.query('select * from pajang_assessment_internal.public_match_candidates($1)',[person(n)])).rows,[]);
  }
  assert.deepEqual((await f.db.query('select * from pajang_assessment_internal.shared_comparisons($1,$2)',[person(1),person(2)])).rows,[]);
  assert.deepEqual((await f.peer(1,2)).results,[]);
  for(const item of shared)item.result=await f.share(item.n,item.result,false);

  const eligible=personality.find(definition=>definition.id==='ipip_big_five_50');
  await shareTest(f,1,eligible,answersFor(eligible,3));
  await shareTest(f,2,eligible,answersFor(eligible,4));
  const before=await f.matches(1);
  const beforePeer=await f.peer(1,2);
  assert.deepEqual(before.items.map(item=>item.id),[person(2)]);
  assert.deepEqual(beforePeer.comparison.map(item=>item.testId),[eligible.id]);
  for(const item of shared)item.result=await f.share(item.n,item.result,true,item.definition.sensitive);
  await shareTest(f,3,byId.ipip_neo_trust_10,answersFor(byId.ipip_neo_trust_10,5));
  assert.deepEqual(await f.matches(1),before,'excluded scores cannot change order, evidence count, confidence, domains or rank');
  const peer=await f.peer(1,2);
  assert.deepEqual(peer.match,beforePeer.match);
  assert.deepEqual(peer.comparison,beforePeer.comparison);
  assert.equal(peer.results.length,research.length+1);
  assert.equal(peer.results.some(result=>result.testId==='kessler_k10'),false);
  for(const definition of research){
    const result=peer.results.find(item=>item.testId===definition.id);
    assert.ok(result,definition.id);
    assert.equal('answers' in result,false);
    assert.deepEqual(result.evidence,definition.evidence);
    assert.deepEqual(result.source,definition.source);
    assert.deepEqual(result.dimensions,definition.dimensions);
    assert.equal(result.recommendationEligible,false);
    assert.equal(result.adult,Boolean(definition.adult));
  }
  assert.equal(peer.results.some(result=>'answers' in result),false);
});

test('reapplying the migration preserves new and old records, disabled catalog entries, and existing role boundaries',async t=>{
  const f=await prepared(t);
  await f.share(1,await f.save(1));
  await shareTest(f,1,byId.ipip_neo_trust_10,answersFor(byId.ipip_neo_trust_10,4));
  await f.save(2,'kessler_k10',answersFor(byId.kessler_k10,2),true);
  await f.db.query('update pajang_private.assessment_catalog set enabled=false where test_id=$1',['self_compassion_26']);
  const before={catalog:await catalogRows(f),results:await resultRows(f),functions:await unchangedFunctions(f),permissions:await permissions(f)};
  await f.db.exec(migration);
  assert.deepEqual(await catalogRows(f),before.catalog);
  assert.deepEqual(await resultRows(f),before.results);
  assert.deepEqual(await unchangedFunctions(f),before.functions);
  assert.deepEqual(await permissions(f),before.permissions);
  await f.db.exec('set role authenticated');
  try{
    const mine=await f.as(1,()=>f.call('select public.pajang_assessments() as value'));
    assert.equal(mine.person,person(1));
    assert.equal(mine.catalog.some(definition=>definition.id==='self_compassion_26'),false);
    await assert.rejects(()=>f.db.query('select * from pajang_private.assessment_results'),error=>error.code==='42501');
    await assert.rejects(()=>f.db.query('select pajang_assessment_internal.score($1,$2)',[byId.kessler_k10,answersFor(byId.kessler_k10,1)]),error=>error.code==='42501');
    await assert.rejects(()=>f.db.query('select * from pajang_assessment_internal.shared_comparisons($1,$2)',[person(1),person(2)]),error=>error.code==='42501');
    await assert.rejects(()=>f.db.query('select * from pajang_assessment_internal.public_match_candidates($1)',[person(1)]),error=>error.code==='42501');
    await assert.rejects(()=>f.db.query('select pajang_assessment_internal.match_domain($1)',[byId.kessler_k10]),error=>error.code==='42501');
  }finally{await f.db.exec('reset role');}
  await f.db.exec('set role anon');
  try{
    await assert.rejects(()=>f.as(null,()=>f.call('select public.pajang_assessments() as value')),error=>error.code==='42501');
  }finally{await f.db.exec('reset role');}
});
