const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {fixture,account,person,answersFor,personality,clinical,smcl,typeTest,smAnswers,shareTest}=require('./fixtures/pajang-assessment-fixture.cjs');

const root=path.resolve(__dirname,'..');
const chart=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/type-compatibility.json'),'utf8'));
const migration=fs.readFileSync(path.join(root,'supabase/migrations/20261201165741_pajang_type_chart_compatibility.sql'),'utf8');
const {transformSync}=require('../features/pajang/node_modules/esbuild');
const compiled=transformSync(fs.readFileSync(path.join(root,'features/pajang/src/lib/assessments.ts'),'utf8'),{loader:'ts',format:'cjs'}).code;
const clientModule={exports:{}};
new Function('module','exports',compiled)(clientModule,clientModule.exports);
const {assessmentTypeSummary}=clientModule.exports;

const scoresFor=code=>typeTest.typeProfile.axes.map((axis,i)=>{
  const position=code[i]==='X'?50:code[i]===axis.high?75:25;
  return {id:axis.dimension,label:axis.dimension,position,raw:10+position*0.4,min:10,max:50};
});
const answersForType=code=>Object.fromEntries(typeTest.typeProfile.axes.flatMap((axis,i)=>{
  const value=code[i]==='X'?3:code[i]===axis.high?4:2;
  return typeTest.dimensions.find(d=>d.id===axis.dimension).items.map(item=>[item.id,item.reverse?6-value:value]);
}));
const possibleTypes=code=>chart.rowTypes.filter(type=>[...code].every((letter,i)=>letter==='X'||letter===type[i])).sort();
const expectedSimilarity=(mine,peer)=>{
  const values=possibleTypes(mine).flatMap(a=>possibleTypes(peer).map(b=>
    chart.serviceScoring.matrix[chart.rowTypes.indexOf(a)][chart.columnTypes.indexOf(b)]));
  return values.reduce((sum,value)=>sum+value,0)/values.length;
};
const install=async t=>{const f=await fixture(t);await f.db.exec(migration);return f;};
const typesFor=(f,definition,scores)=>f.call('select pajang_assessment_internal.type_chart_types($1,$2) as value',[definition,JSON.stringify(scores)]);
const similarity=(f,mine,peer,definition=typeTest)=>f.call(
  'select pajang_assessment_internal.type_chart_similarity($1,$2,$3)::float8 as value',[definition,mine,peer]);
const comparisonRows=f=>f.db.query('select * from pajang_assessment_internal.shared_comparisons($1,$2) order by test_id',[person(1),person(2)]).then(r=>r.rows);

test('all 256 directional cells match the user chart and all service pairs use its symmetric mean',async t=>{
  const f=await install(t);
  assert.equal(chart.testId,typeTest.id);assert.equal(chart.testVersion,typeTest.version);
  assert.deepEqual(chart.rowTypes,chart.columnTypes);
  const profiles=chart.rowTypes.map(code=>({code,scores:scoresFor(code)}));
  const rows=(await f.db.query(`with profiles as (select value p from jsonb_array_elements($1::jsonb))
    select a.p->>'code' as mine,b.p->>'code' as peer,
      pajang_assessment_internal.type_chart_cell(a.p->>'code',b.p->>'code')::float8 as source,
      pajang_assessment_internal.type_chart_similarity($2,a.p->'scores',b.p->'scores')::float8 as score
    from profiles a cross join profiles b`,[profiles,typeTest])).rows;
  assert.equal(rows.length,256);
  for(const row of rows){
    const i=chart.rowTypes.indexOf(row.mine),j=chart.columnTypes.indexOf(row.peer);
    assert.equal(row.source,chart.matrix[i][j],`${row.mine} -> ${row.peer} source`);
    assert.equal(row.score,chart.serviceScoring.matrix[i][j],`${row.mine} / ${row.peer} service`);
    assert.equal(row.score,(chart.matrix[i][j]+chart.matrix[j][i])/2);
  }
  assert.equal(rows.find(row=>row.mine==='INTP'&&row.peer==='ESTJ').source,100);
  assert.equal(rows.find(row=>row.mine==='ESTJ'&&row.peer==='INTP').source,50);
  assert.equal(await similarity(f,scoresFor('INTP'),scoresFor('ESTJ')),75);
  for(const type of [null,'XXXX','infp','UNKNOWN'])assert.equal(await f.call(
    'select pajang_assessment_internal.type_chart_cell($1,$2) as value',[type,'INFP']),null);
});

test('all 81 neutral-axis profiles follow client letter directions and average possible pairs without forced types',async t=>{
  const f=await install(t);
  const codes=typeTest.typeProfile.axes.reduce((prefixes,axis)=>prefixes.flatMap(prefix=>[axis.low,axis.high,'X'].map(letter=>prefix+letter)),['']);
  assert.equal(codes.length,81);
  const profiles=codes.map(code=>({code,scores:scoresFor(code)}));
  const rows=(await f.db.query(`select p->>'code' as code,
    pajang_assessment_internal.type_chart_types($2,p->'scores') as types,
    pajang_assessment_internal.type_chart_similarity($2,p->'scores',$3)::float8 as score
    from jsonb_array_elements($1::jsonb) p`,[profiles,typeTest,scoresFor('ENFJ')])).rows;
  for(const row of rows){
    assert.equal(assessmentTypeSummary(typeTest,{scores:scoresFor(row.code)}).code,row.code);
    assert.deepEqual(row.types,possibleTypes(row.code),row.code);
    assert.equal(row.score,expectedSimilarity(row.code,'ENFJ'),row.code);
  }
  for(const [mine,peer] of [['XXXX','XXXX'],['XNFP','ENXJ'],['INXP','EXTX'],['IXTX','ESXJ']]){
    const forward=await similarity(f,scoresFor(mine),scoresFor(peer));
    assert.equal(forward,expectedSimilarity(mine,peer));
    assert.equal(await similarity(f,scoresFor(peer),scoresFor(mine)),forward);
  }
  for(const position of [0,45,49.9999,50,50.0001,55,100]){
    const scores=scoresFor('INFP').map(score=>({...score,position,raw:10+position*0.4}));
    const summary=assessmentTypeSummary(typeTest,{scores});
    assert.deepEqual(await typesFor(f,typeTest,scores),possibleTypes(summary.code));
    assert.equal(summary.code,position===50?'XXXX':position<50?'ISTP':'ENFJ');
  }
});

test('existing saved types immediately rank compatible peers, preserve source data and share one feed/profile score',async t=>{
  const f=await fixture(t);
  for(const [n,code] of [[1,'INFP'],[2,'ENFJ'],[3,'INFP'],[4,'ISTJ']]){
    const result=await shareTest(f,n,typeTest,answersForType(code));
    assert.equal(assessmentTypeSummary(typeTest,result).code,code);
  }
  const oldFeed=await f.matches(1),oldAxes=(await f.peer(1,2)).comparison;
  assert.equal(oldFeed.items[0].id,person(3),'the old rule favored identical continuous scores');
  const snapshot=async()=>({
    catalog:(await f.db.query('select * from pajang_private.assessment_catalog order by test_id,version')).rows,
    results:(await f.db.query('select * from pajang_private.assessment_results order by member,test_id,version')).rows,
    functions:(await f.db.query(`select p.proname,md5(pg_get_functiondef(p.oid)) hash from pg_proc p
      join pg_namespace n on n.oid=p.pronamespace where n.nspname='pajang_assessment_internal'
      and p.proname in ('score','save_result','share_result','actor','peer_allowed','matches','peer_results',
        'combined_match_score','comparison_pairs','answer_comparisons','send_signal') order by p.proname`)).rows
  });
  const before=await snapshot();await f.db.exec(migration);
  assert.deepEqual(await snapshot(),before,'migration changes no stored result/catalog or other existing function');
  const feed=await f.matches(1);
  assert.deepEqual(feed.items.map(row=>[row.id,row.assessmentSimilarity,row.combinedScore]),[
    [person(2),100,40],[person(3),75,35],[person(4),0,20]]);
  assert.deepEqual((await f.peer(1,2)).comparison,oldAxes,'source-scale axis comparisons keep their API values');
  const keys=['combinedScore','answerPercent','answerCommon','answerSame','assessmentSimilarity','commonTests'];
  for(const row of feed.items){
    const peer=await f.peer(1,Number(row.id.slice(-1)));
    assert.deepEqual(peer.match,Object.fromEntries(keys.map(key=>[key,row[key]])));
    assert.equal('answers' in peer.results[0],false);
  }
  for(const n of [1,2,3,4]){await f.vote(n);await f.locate(n);}
  assert.deepEqual((await f.matches(1)).items.map(row=>[row.id,row.combinedScore]),[
    [person(2),100],[person(3),95],[person(4),80]],'answer30/type20/distance30/age20 are unchanged');
  for(const n of [1,2])await shareTest(f,n,smcl,smAnswers(4,0));
  const mixed=(await f.matches(1)).items.find(row=>row.id===person(2));
  assert.equal(mixed.commonTests,2);assert.equal(mixed.assessmentSimilarity,50);
  assert.equal(mixed.combinedScore,90,'tests keep equal weights: chart100 and reciprocal0 average to50');
  assert.equal((await f.peer(1,2)).match.combinedScore,90);
  assert.equal((await f.signal(1,2)).sent,true,'the existing connection path accepts chart-based candidates');
});

test('Big Five, relationship, emotion and reciprocal role comparisons are byte-for-byte unchanged; other versions keep their old rule',async t=>{
  const f=await fixture(t);
  for(const definition of personality){
    await shareTest(f,1,definition,answersFor(definition,4));
    await shareTest(f,2,definition,answersFor(definition,2));
  }
  await shareTest(f,1,smcl,smAnswers(4,0));await shareTest(f,2,smcl,smAnswers(0,4));
  const before=await comparisonRows(f),feed=await f.matches(1),peer=await f.peer(1,2);
  await f.db.exec(migration);
  assert.deepEqual(await comparisonRows(f),before);assert.deepEqual(await f.matches(1),feed);
  assert.deepEqual(await f.peer(1,2),peer);
  assert.ok(before.some(row=>row.test_id==='ipip_big_five_50'));
  assert.ok(before.some(row=>row.test_id==='smcl_48'&&Number(row.difference)===0));
  await shareTest(f,5,typeTest,answersForType('INFP'));
  await f.db.query('update pajang_private.assessment_catalog set enabled=false where test_id=$1',[typeTest.id]);
  const nextVersion={...typeTest,version:2};await f.insert(nextVersion);
  for(const n of [3,4])await shareTest(f,n,nextVersion,answersForType('INFP'));
  assert.equal((await f.matches(3)).items[0].assessmentSimilarity,100);
  assert.equal(await similarity(f,scoresFor('INFP'),scoresFor('INFP'),nextVersion),null);
  assert.equal((await f.matches(5)).total,0,'different versions cannot be compared');
});

test('malformed profiles return null and incomplete or corrupt stored axes remain excluded',async t=>{
  const f=await install(t),valid=scoresFor('ENFJ');
  const badProfiles=[null,{},[],{...typeTest,typeProfile:null},{...typeTest,typeProfile:{...typeTest.typeProfile,midpoint:0}},
    {...typeTest,typeProfile:{...typeTest.typeProfile,axes:typeTest.typeProfile.axes.slice(1)}},
    {...typeTest,typeProfile:{...typeTest.typeProfile,axes:typeTest.typeProfile.axes.map((axis,i)=>i?axis:{...axis,high:'I',low:'E'})}},
    {...typeTest,dimensions:[typeTest.dimensions[0],...typeTest.dimensions.slice(0,3)]},
    {...typeTest,id:'another_test'},{...typeTest,version:2}];
  for(const definition of badProfiles){
    assert.equal(await typesFor(f,definition,valid),null);
    assert.equal(await similarity(f,valid,valid,definition),null);
  }
  for(const scores of [null,{},'invalid',[],valid.slice(1),[valid[0],valid[0],valid[2],valid[3]]]){
    assert.equal(await typesFor(f,typeTest,scores),null);
  }
  await shareTest(f,1,typeTest,answersForType('INFP'));
  const peer=await shareTest(f,2,typeTest,answersForType('ENFJ'));
  const broken=[[],peer.scores.slice(1),[peer.scores[0],peer.scores[0],...peer.scores.slice(2)],
    ...[{id:'unknown'},{position:null},{position:'75'},{position:101},{raw:null},{raw:51},{min:50,max:50}]
      .map(change=>peer.scores.map((score,i)=>i?score:{...score,...change}))];
  for(const scores of broken){
    assert.equal(await typesFor(f,typeTest,scores),null);
    await f.db.query('update pajang_private.assessment_results set scores=$1 where member=$2',[scores,person(2)]);
    assert.equal((await f.matches(1)).total,0);
    assert.deepEqual((await f.peer(1,2)).comparison,[]);
  }
  await f.db.query('update pajang_private.assessment_results set scores=$1 where member=$2',[peer.scores,person(2)]);
  assert.equal((await f.matches(1)).items[0].assessmentSimilarity,100);
});

test('chart comparisons retain publication, expiry, sensitive/clinical, owner, adult, block and suspension boundaries',async t=>{
  const f=await install(t);
  await shareTest(f,1,typeTest,answersForType('INFP'));
  let peer=await f.save(2,typeTest.id,answersForType('ENFJ'));
  assert.equal((await f.matches(1)).total,0,'saved results are private until explicitly shared');
  peer=await f.share(2,peer);assert.equal((await f.matches(1)).items[0].assessmentSimilarity,100);
  peer=await f.share(2,peer,false);assert.equal((await f.matches(1)).total,0);
  peer=await f.share(2,peer);
  await f.db.query(`update pajang_private.assessment_results set sharing_consent_at=now()-interval '366 days',
    shared_until=now()-interval '1 day' where member=$1`,[person(2)]);
  assert.equal((await f.matches(1)).total,0);assert.deepEqual((await f.peer(1,2)).comparison,[]);
  peer=(await f.as(2,()=>f.call('select public.pajang_assessments() as value'))).results.find(result=>result.testId===typeTest.id);
  peer=await f.share(2,peer);
  for(const n of [1,2]){
    for(const definition of clinical){
      const r=await f.save(n,definition.id,answersFor(definition,0),true);
      await assert.rejects(()=>f.share(n,r,true,true),error=>error.code==='42501');
    }
  }
  assert.equal((await f.matches(1)).items[0].commonTests,1);
  assert.deepEqual((await f.peer(1,2)).comparison.map(row=>row.testId),[typeTest.id]);
  await assert.rejects(()=>f.save(1,smcl.id,smAnswers(4,0)),error=>error.code==='42501');
  const sensitive=await f.save(1,smcl.id,smAnswers(4,0),true);
  await assert.rejects(()=>f.share(1,sensitive),error=>error.code==='42501');
  for(const n of [0,7,8])await assert.rejects(()=>f.matches(n),error=>error.code==='42501');
  await assert.rejects(()=>f.save(2,typeTest.id,answersForType('INFP'),false,1,1),error=>error.code==='42501');
  await f.db.query('insert into pajang_private.blocks values($1,$2)',[person(2),person(1)]);
  assert.equal((await f.matches(1)).total,0);await assert.rejects(()=>f.peer(1,2),error=>error.code==='42501');
  await f.db.exec('delete from pajang_private.blocks');
  await f.db.query("update auth.users set banned_until=now()+interval '1 day' where id=$1",[account(2)]);
  assert.equal((await f.matches(1)).total,0);
});

test('new functions remain private invokers with an empty search path and immutable catalog protection stays active',async t=>{
  const f=await install(t);
  const functions=(await f.db.query(`select p.oid::regprocedure::text name,p.prosecdef,p.provolatile,p.proconfig,
    has_function_privilege('anon',p.oid,'execute') anon,
    has_function_privilege('authenticated',p.oid,'execute') authenticated,
    has_function_privilege('service_role',p.oid,'execute') service_role
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='pajang_assessment_internal' and p.proname like 'type_chart_%'`)).rows;
  assert.equal(functions.length,3);
  for(const fn of functions){
    assert.equal(fn.prosecdef,false);assert.equal(fn.provolatile,'i');
    assert.deepEqual(fn.proconfig,['search_path=""']);
    assert.equal(fn.anon,false);assert.equal(fn.authenticated,false);assert.equal(fn.service_role,false);
  }
  await assert.rejects(()=>f.db.query(`update pajang_private.assessment_catalog
    set definition=jsonb_set(definition,'{typeProfile,midpoint}','0') where test_id=$1`,[typeTest.id]),error=>error.code==='22023');
  for(const role of ['authenticated','anon','service_role']){
    await f.db.exec(`set role ${role}`);
    await assert.rejects(()=>f.db.query("select pajang_assessment_internal.type_chart_cell('INFP','ENFJ')"),error=>error.code==='42501');
    await f.db.exec('reset role');
  }
  await f.db.exec('set role authenticated');
  assert.equal((await f.matches(1)).total,0,'authenticated RPC access still works');
  await f.db.exec('reset role;set role anon');
  await assert.rejects(()=>f.matches(1),error=>error.code==='42501');
  await f.db.exec('reset role');
});
