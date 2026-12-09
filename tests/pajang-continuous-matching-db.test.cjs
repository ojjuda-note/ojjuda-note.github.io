const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {fixture,person,personality,smcl,typeTest,smAnswers,shareTest,answersFor,starterAnswers}
  =require('./fixtures/pajang-fair-match-fixture.cjs');

const root=path.resolve(__dirname,'..');
const migrations=path.join(root,'supabase/migrations');
const read=suffix=>fs.readFileSync(path.join(migrations,
  fs.readdirSync(migrations).find(name=>name.endsWith(suffix))),'utf8');
const professional=read('_pajang_professional_assessments.sql');
const migration=process.env.PAJANG_CONTINUOUS_SQL
  ?fs.readFileSync(process.env.PAJANG_CONTINUOUS_SQL,'utf8'):read('_pajang_continuous_matching.sql');
const scoreVersion='2026-12-10-continuous-v1';
const changedFunctions=['shared_comparisons','match_calculation','match_rows','continuous_role_match'];
const newDefinitions=['catalog-distress.json','catalog-self-compassion.json',
  'catalog-research-facets.json','catalog-adult-roles.json'].flatMap(file=>
  JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments',file),'utf8')));

async function setup(t,{apply=true}={}){
  const f=await fixture(t);
  await f.db.exec(professional);
  if(apply)await f.db.exec(migration);
  return f;
}
const comparisons=(f,a=1,b=2)=>f.db.query(
  'select * from pajang_assessment_internal.shared_comparisons($1,$2) order by test_id',
  [person(a),person(b)]).then(result=>result.rows);
const roleComparison=async(f,a=1,b=2)=>(await comparisons(f,a,b)).find(row=>row.test_id===smcl.id);
const match=async(f,a=1,b=2)=>(await f.matches(a)).items.find(row=>row.id===person(b));
const roles=async(f,a,b)=>{
  await shareTest(f,1,smcl,smAnswers(...a));
  await shareTest(f,2,smcl,smAnswers(...b));
};
const near=(actual,expected,message)=>assert.ok(Math.abs(Number(actual)-expected)<0.00011,
  `${message||'value'}: ${actual} versus ${expected}`);
const comparisonSummary=rows=>rows.map(row=>({id:row.test_id,version:row.version,difference:Number(row.difference)}));
const positionedAnswers=(definition,value)=>{
  const result=answersFor(definition,value);
  for(const dimension of definition.dimensions)for(const item of dimension.items)
    result[item.id]=item.reverse?definition.scale.min+definition.scale.max-value:value;
  return result;
};

async function records(f){
  return (await f.db.query(`select jsonb_build_object(
    'catalog',(select jsonb_agg(to_jsonb(c) order by test_id,version) from pajang_private.assessment_catalog c),
    'results',(select jsonb_agg(to_jsonb(r) order by member,test_id,version) from pajang_private.assessment_results r),
    'answers',(select jsonb_agg(to_jsonb(a) order by person,day,slot) from pajang_private.answers a),
    'votes',(select jsonb_agg(to_jsonb(v) order by member,day,slot) from pajang_private.balance_votes v),
    'starters',(select jsonb_agg(to_jsonb(s) order by member) from pajang_private.match_starter_responses s)
    ) as value`)).rows[0].value;
}
async function preservedFunctions(f){
  return (await f.db.query(`select n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) as args,
    md5(pg_get_functiondef(p.oid)) as hash from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where (n.nspname='pajang_assessment_internal' and not(p.proname=any($1::text[])))
      or (n.nspname='public' and p.proname like 'pajang_%')
    order by n.nspname,p.proname,args`,[changedFunctions])).rows;
}
async function permissions(f){
  return (await f.db.query(`select n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) as args,
    p.prosecdef,p.proconfig,array(select a::text from unnest(coalesce(p.proacl,acldefault('f',p.proowner))) a
      order by a::text) as acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where (n.nspname='pajang_assessment_internal' or (n.nspname='public' and p.proname like 'pajang_%'))
      and p.proname<>'continuous_role_match' order by n.nspname,p.proname,args`)).rows;
}

test('relative role fit obeys equal-strength, unequal-strength and asymmetric direction anchors through the real save RPC',async t=>{
  const f=await setup(t);
  const cases=[
    {a:[4,0],b:[0,4],mine:100,peer:100,total:100},
    {a:[2,0],b:[0,2],mine:100,peer:100,total:100},
    {a:[1,0],b:[0,1],mine:100,peer:100,total:100},
    {a:[2,0],b:[0,4],mine:50,peer:50,total:50},
    {a:[4,0],b:[4,4],mine:100,peer:50,total:65},
    {a:[4,4],b:[4,0],mine:50,peer:100,total:65},
    {a:[4,4],b:[4,4],mine:100,peer:100,total:100},
    {a:[2,2],b:[2,2],mine:100,peer:100,total:100},
    {a:[4,0],b:[4,0],mine:0,peer:0,total:0},
    {a:[4,2],b:[1,3],mine:66.6667,peer:68.75,total:67.2917},
  ];
  for(const vector of cases){
    await roles(f,vector.a,vector.b);
    const forward=await roleComparison(f),reverse=await roleComparison(f,2,1);
    assert.ok(forward);assert.ok(reverse);
    near(100-Number(forward.difference),vector.total,JSON.stringify(vector));
    assert.equal(forward.difference,reverse.difference,'the final low70/high30 score is symmetric');
    for(const item of forward.dimensions){
      assert.equal(item.comparisonMethod,'reciprocal-intensity-v1');
      assert.equal(item.mode,'reciprocal');assert.notEqual(item.id,item.peerId);
      near(item.directionalScores.mine,vector.mine,'my directional fit');
      near(item.directionalScores.peer,vector.peer,'peer directional fit');
      near(item.comparisonSimilarity,vector.total,'combined fit metadata');
    }
    near(reverse.dimensions[0].directionalScores.mine,vector.peer);
    near(reverse.dimensions[0].directionalScores.peer,vector.mine);
    const publicPeer=await f.peer(1,2);
    assert.ok(publicPeer.results.every(result=>!('answers' in result)));
    assert.deepEqual(publicPeer.comparison.find(item=>item.testId===smcl.id).scores,forward.dimensions);
  }
  const tiny=(await f.db.query('select * from pajang_assessment_internal.continuous_role_match(0.001,0,0,0.001)')).rows[0];
  assert.equal(Number(tiny.combined_fit),100,'no absolute-strength cutoff or penalty');
  const invalid=[[0,0,0,0],[0,0,0,10],[10,0,0,0],[-1,0,0,10],[101,0,0,100],[null,0,0,10]];
  for(const input of invalid)assert.equal((await f.db.query(
    'select * from pajang_assessment_internal.continuous_role_match($1,$2,$3,$4)',input)).rows.length,0);
  const nearby=await f.db.query(`select * from pajang_assessment_internal.continuous_role_match(50,0,0,50.0001)`);
  near(nearby.rows[0].combined_fit,99.9998,'the strength comparison changes continuously');
});

test('zero-interest, missing axes, expired or withdrawn sharing and missing sensitive consent never become perfect or confident matches',async t=>{
  const f=await setup(t);
  for(const [a,b] of [[[0,0],[0,0]],[[0,0],[0,4]],[[4,0],[0,0]]]){
    await roles(f,a,b);
    assert.equal(await roleComparison(f),undefined);
    assert.equal(await roleComparison(f,2,1),undefined);
    assert.equal((await f.matches(1)).total,0,'sensitive-only evidence without mutual role information is ineligible');
  }
  await f.startSave(2,starterAnswers(1));
  const unknown=await match(f);
  assert.equal(unknown.scoreStatus,'unknown');assert.equal(unknown.combinedScore,null);
  assert.equal(unknown.commonTests,0);assert.equal(unknown.assessmentSimilarity,null);
  assert.deepEqual((await f.peer(1,2)).comparison,[]);

  await roles(f,[2,0],[0,2]);
  const exact=await roleComparison(f);
  assert.equal(Number(exact.difference),0);
  assert.equal(exact.dimensions.find(item=>item.minePosition===0).pairSimilarity,null,
    'unused zero/zero axis contributes no perfect-match evidence');
  const reasons=(await match(f)).reasons.filter(reason=>reason.testId===smcl.id);
  assert.equal(reasons.length,1);assert.equal(reasons[0].pairSimilarity,100);

  const original=(await f.db.query(`select scores,sensitive_consent_at,sharing_consent_at,shared_until
    from pajang_private.assessment_results where member=$1 and test_id=$2`,[person(2),smcl.id])).rows[0];
  await f.db.query(`update pajang_private.assessment_results
    set sharing_consent_at=now()-interval '366 days',shared_until=now()-interval '1 day'
    where member=$1 and test_id=$2`,[person(2),smcl.id]);
  assert.equal(await roleComparison(f),undefined);
  assert.equal((await f.peer(1,2)).results.some(result=>result.testId===smcl.id),false);
  const privateResult=await f.save(2,smcl.id,smAnswers(0,2),true);
  await f.share(2,privateResult,false,false);
  assert.equal(await roleComparison(f),undefined);
  assert.equal((await f.peer(1,2)).results.some(result=>result.testId===smcl.id),false);
  await assert.rejects(()=>f.db.query(`update pajang_private.assessment_results set sensitive_consent_at=null
    where member=$1 and test_id=$2`,[person(2),smcl.id]),error=>error.code==='42501');
  await shareTest(f,2,smcl,smAnswers(0,2));
  await f.db.query(`update pajang_private.assessment_results set scores=$3
    where member=$1 and test_id=$2`,[person(2),smcl.id,JSON.stringify([original.scores[0]])]);
  assert.equal(await roleComparison(f),undefined,'a missing axis is not silently filled with zero');
  await f.db.query(`update pajang_private.assessment_results set scores=$3
    where member=$1 and test_id=$2`,[person(2),smcl.id,JSON.stringify(original.scores)]);
  assert.ok(await roleComparison(f));
  await f.db.query('insert into pajang_private.blocks values($1,$2)',[person(2),person(1)]);
  assert.equal((await f.matches(1)).total,0);
  await assert.rejects(()=>f.peer(1,2),error=>error.code==='42501');
});

test('six ordinary scales retain their continuous-position comparison and both measured and self-selected MBTI retain the chart',async t=>{
  const f=await setup(t,{apply:false});
  for(const definition of personality){
    await shareTest(f,1,definition,positionedAnswers(definition,1));
    await shareTest(f,2,definition,positionedAnswers(definition,3));
  }
  await f.share(1,await f.selectType(1,'INTJ'));await f.share(2,await f.selectType(2,'ENFP'));
  for(const n of [3,4])await shareTest(f,n,typeTest,positionedAnswers(typeTest,n===3?2:4));
  const before=comparisonSummary(await comparisons(f));
  const beforeMeasured=comparisonSummary(await comparisons(f,3,4));
  assert.equal(before.length,7);assert.equal(beforeMeasured.length,1);
  await f.db.exec(migration);
  assert.deepEqual(comparisonSummary(await comparisons(f)),before);
  assert.deepEqual(comparisonSummary(await comparisons(f,3,4)),beforeMeasured);
  const bigFive=personality.find(definition=>definition.id==='ipip_big_five_50');
  await shareTest(f,2,bigFive,positionedAnswers(bigFive,1));
  const bothLow=(await comparisons(f)).find(row=>row.test_id===bigFive.id);
  assert.equal(Number(bothLow.difference),0,'equal low endpoints are meaningful measured personality positions');
  assert.ok(bothLow.dimensions.every(item=>item.minePosition===0&&item.peerPosition===0));
  assert.ok(bothLow.dimensions.every(item=>item.comparisonMethod==='continuous-distance-v1'));
});

test('clinical and opted-out instruments remain excluded while the public total keeps domain weights and 30/20/30/20',async t=>{
  const f=await setup(t);
  await roles(f,[4,0],[4,4]);
  for(const n of [1,2]){await f.startSave(n,starterAnswers());await f.locate(n);}
  const baseline=await match(f),reverse=await match(f,2,1);
  near(baseline.assessmentSimilarity,51.5,'adult domain contributes 2 of the 20 assessment weight');
  near(baseline.answerPercent,83.3333,'existing evidence smoothing remains unchanged');
  near(baseline.combinedScore,85.3,'30 answer + 20 assessment + 30 distance + 20 age');
  assert.equal(baseline.combinedScore,reverse.combinedScore);
  assert.equal(baseline.commonTests,1);assert.equal(baseline.scoreStatus,'provisional');
  assert.equal(baseline.scoreVersion,scoreVersion);
  const weights=(await f.db.query('select * from pajang_assessment_internal.match_domain_weights() order by domain')).rows;
  assert.deepEqual(weights.map(row=>[row.domain,Number(row.weight)]),
    [['adult',2],['emotion',5],['personality',4],['relationship',7],['type',2]]);
  for(const definition of newDefinitions){
    for(const n of [1,2]){
      const result=await f.save(n,definition.id,answersFor(definition,definition.scale.min),!!definition.sensitive);
      if(definition.clinical)await assert.rejects(()=>f.share(n,result,true,true),error=>error.code==='42501');
      else await f.share(n,result,true,!!definition.sensitive);
    }
  }
  for(const id of ['phq9','gad7']){
    const definition=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/catalog-clinical.json'),'utf8')).find(row=>row.id===id);
    for(const n of [1,2]){
      const result=await f.save(n,id,answersFor(definition,0),true);
      await assert.rejects(()=>f.share(n,result,true,true),error=>error.code==='42501');
    }
  }
  // The unchanged table guard also rejects direct owner imports that would
  // publish a clinical result, in addition to the public sharing RPC denial.
  await assert.rejects(()=>f.db.exec(`update pajang_private.assessment_results
    set shared_until=now()+interval '1 day',sharing_consent_at=now()
    where test_id in ('phq9','gad7','kessler_k10')`),error=>error.code==='42501');
  const after=await match(f);
  for(const key of ['combinedScore','assessmentSimilarity','commonTests','scoreStatus','sharedTests'])
    assert.deepEqual(after[key],baseline[key],key);
  const peer=await f.peer(1,2);
  assert.deepEqual(peer.comparison.map(item=>item.testId),[smcl.id]);
  assert.ok(peer.results.every(result=>!['phq9','gad7','kessler_k10'].includes(result.testId)&&!('answers' in result)));
  assert.ok(newDefinitions.filter(definition=>!definition.clinical).every(definition=>
    peer.results.some(result=>result.testId===definition.id)),'explicitly shared excluded nonclinical summaries remain readable');
  await roles(f,[1,0],[0,2]);
  const relativeReason=(await match(f)).reasons.find(reason=>reason.testId===smcl.id);
  assert.equal(relativeReason.pairSimilarity,50);assert.equal(relativeReason.difference,50,
    'reason uses ratio gap, not the old 25-point position gap');
});

test('the migration is idempotent, preserves records and all source/eligibility/public functions, and introduces no browser execution grant',async t=>{
  const f=await setup(t,{apply:false});
  await roles(f,[2,0],[0,4]);await f.startSave(1,starterAnswers(2));
  const beforeRecords=await records(f),beforeFunctions=await preservedFunctions(f),beforePermissions=await permissions(f);
  assert.ok(beforeFunctions.some(row=>row.proname==='score'));
  assert.ok(beforeFunctions.some(row=>row.proname==='public_match_candidates'));
  await f.db.exec(migration);
  assert.deepEqual(await records(f),beforeRecords);
  assert.deepEqual(await preservedFunctions(f),beforeFunctions);
  assert.deepEqual(await permissions(f),beforePermissions);
  const once=await roleComparison(f);
  await f.db.exec(migration);
  assert.deepEqual(await roleComparison(f),once);
  assert.deepEqual(await records(f),beforeRecords);
  const signature='pajang_assessment_internal.continuous_role_match(numeric,numeric,numeric,numeric)';
  for(const role of ['anon','authenticated','service_role']){
    assert.equal((await f.db.query('select has_function_privilege($1,$2,\'execute\') as allowed',[role,signature])).rows[0].allowed,false);
    await f.db.exec('set role '+role);
    try{await assert.rejects(()=>f.db.query('select * from pajang_assessment_internal.continuous_role_match(50,0,0,50)'),
      error=>error.code==='42501');}finally{await f.db.exec('reset role');}
  }
});
