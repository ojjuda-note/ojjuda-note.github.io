const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {fixture,account,person,answersFor,personality,clinical,smcl,typeTest,smAnswers,shareTest}=require('./fixtures/pajang-assessment-fixture.cjs');

const root=path.resolve(__dirname,'..');
const chart=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/type-compatibility.json'),'utf8'));
const chartMigration=fs.readFileSync(path.join(root,'supabase/migrations/20261201165741_pajang_type_chart_compatibility.sql'),'utf8');
const migration=fs.readFileSync(path.join(root,'supabase/migrations/20261201170732_pajang_self_selected_type.sql'),'utf8');
const scoresFor=code=>typeTest.typeProfile.axes.map((axis,i)=>{
  const position=code[i]==='X'?50:code[i]===axis.high?75:25;
  return {id:axis.dimension,label:axis.dimension,position,raw:10+position*0.4,min:10,max:50};
});
const answersForType=code=>Object.fromEntries(typeTest.typeProfile.axes.flatMap((axis,i)=>{
  const value=code[i]==='X'?3:code[i]===axis.high?4:2;
  return typeTest.dimensions.find(d=>d.id===axis.dimension).items.map(item=>[item.id,item.reverse?6-value:value]);
}));
const install=async t=>{const f=await fixture(t);await f.db.exec(chartMigration);await f.db.exec(migration);return f;};
const selectType=(f,n,type,revision=0,expected=n)=>f.as(n,()=>f.call(
  'select public.pajang_assessment_type_select($1,$2,$3) as value',[person(expected),type,revision]));
const readAll=(f,n)=>f.as(n,()=>f.call('select public.pajang_assessments() as value'));
const remove=(f,n,revision)=>f.as(n,()=>f.call(
  'select public.pajang_assessment_delete($1,$2,$3) as value',[person(n),typeTest.id,revision]));
const rowFor=(f,n)=>f.db.query('select * from pajang_private.assessment_results where member=$1 and test_id=$2',[person(n),typeTest.id]).then(r=>r.rows[0]);
const shareType=async(f,n,type)=>f.share(n,await selectType(f,n,type));
const similarity=(f,mineScores,peerScores,mineType,peerType,definition=typeTest)=>f.call(
  'select pajang_assessment_internal.type_chart_result_similarity($1,$2,$3,$4,$5)::float8 as value',
  [definition,mineScores,peerScores,mineType,peerType]);

test('migration leaves existing answers, source scores, catalog and questionnaire result JSON unchanged',async t=>{
  const f=await fixture(t);await f.db.exec(chartMigration);
  await shareTest(f,1,typeTest,answersForType('INFP'));
  await shareTest(f,2,personality[0],answersFor(personality[0],3));
  await f.save(3,clinical[0].id,answersFor(clinical[0],0),true);
  const snapshots=async()=>{
    const owners=[];
    for(const n of [1,2,3])owners.push(await readAll(f,n));
    return {
    results:(await f.db.query("select to_jsonb(r)-'self_reported_type' value from pajang_private.assessment_results r order by member,test_id")).rows,
    catalog:(await f.db.query('select * from pajang_private.assessment_catalog order by test_id,version')).rows,
    functions:(await f.db.query(`select p.proname,md5(pg_get_functiondef(p.oid)) hash from pg_proc p
      join pg_namespace n on n.oid=p.pronamespace where n.nspname='pajang_assessment_internal'
      and p.proname in ('score','share_result','delete_result','read_all','actor','write_actor','peer_allowed','matches',
        'peer_results','combined_match_score','comparison_pairs','answer_comparisons','send_signal','result_policy','immutable_catalog')
      order by p.proname`)).rows,
    owners
  };};
  const before=await snapshots();await f.db.exec(migration);
  assert.deepEqual(await snapshots(),before);
  assert.equal((await f.db.query('select count(*)::int amount from pajang_private.assessment_results where self_reported_type is not null')).rows[0].amount,0);
  for(const n of [1,2,3]){
    const result=(await readAll(f,n)).results[0];
    assert.equal('inputMethod' in result,false);assert.equal('typeCode' in result,false);
  }
});

test('all 16 types save explicitly with no synthetic answers or axes and keep a single result per test',async t=>{
  const f=await install(t);let revision=0;
  for(const type of chart.rowTypes){
    const result=await selectType(f,1,type,revision);
    assert.equal(result.testId,typeTest.id);assert.equal(result.version,1);assert.ok(result.revision>revision);
    revision=result.revision;
    assert.equal(result.inputMethod,'self_selected');assert.equal(result.typeCode,type);
    assert.deepEqual(result.answers,{});assert.deepEqual(result.scores,[]);
    assert.equal(result.shared,false);assert.equal(result.visible,false);assert.equal(result.sharedUntil,null);
    const row=await rowFor(f,1);
    assert.equal(row.self_reported_type,type);assert.deepEqual(row.answers,{});assert.deepEqual(row.scores,[]);
    assert.equal(row.sensitive_consent_at,null);assert.equal(row.sharing_consent_at,null);assert.equal(row.shared_until,null);
    assert.equal((await readAll(f,1)).results.length,1);
  }
  const result=(await readAll(f,1)).results[0];await f.share(1,result);
  const peer=(await f.peer(2,1)).results[0];
  assert.equal(peer.typeCode,chart.rowTypes.at(-1));assert.equal(peer.inputMethod,'self_selected');
  assert.deepEqual(peer.scores,[]);assert.equal('answers' in peer,false);
  const implicit=await f.as(2,()=>f.call('select public.pajang_assessment_type_select($1,$2) as value',[person(2),'INFP']));
  assert.ok(Number.isInteger(implicit.revision)&&implicit.revision>0,'omitting revision creates a result with a server-issued revision');
});

test('invalid types/revisions and unauthorized owners cannot save; constraints reject forged type/questionnaire mixtures',async t=>{
  const f=await install(t);
  for(const type of [null,'','infp','XXXX','INTX',' INFP','INFP ','unknown'])
    await assert.rejects(()=>selectType(f,1,type),error=>error.code==='22023');
  for(const revision of [null,-1])await assert.rejects(()=>selectType(f,1,'INFP',revision),error=>error.code==='22023');
  assert.equal((await readAll(f,1)).results.length,0);
  for(const n of [0,7,8])await assert.rejects(()=>selectType(f,n,'INFP'),error=>error.code==='42501');
  await assert.rejects(()=>selectType(f,1,'INFP',0,2),error=>error.code==='42501');
  await selectType(f,1,'INFP');
  for(const [clause,args] of [
    ['self_reported_type=$1',['XXXX']],['answers=$1',[{EI_1:4}]],['scores=$1',[scoresFor('INFP')]],
    ["test_id='fixture'",[]],['version=2',[]]
  ])await assert.rejects(()=>f.db.query(`update pajang_private.assessment_results set ${clause}
    where member='${person(1)}' and test_id='${typeTest.id}'`,args),error=>error.code==='23514');
  const phq=clinical.find(item=>item.id==='phq9');await f.save(2,phq.id,answersFor(phq,0),true);
  await assert.rejects(()=>f.db.query(`update pajang_private.assessment_results set self_reported_type='INFP',answers='{}',scores='[]'
    where member=$1 and test_id=$2`,[person(2),phq.id]),error=>error.code==='23514');
  assert.equal((await rowFor(f,1)).self_reported_type,'INFP');
  await f.db.query("update auth.users set banned_until=now()+interval '1 day' where id=$1",[account(3)]);
  await assert.rejects(()=>selectType(f,3,'INFP'),error=>error.code==='42501');
  await f.db.query('update pajang_private.assessment_catalog set enabled=false where test_id=$1',[typeTest.id]);
  await assert.rejects(()=>selectType(f,4,'INFP'),error=>error.code==='22023');
  await f.insert({...typeTest,version:2});
  await assert.rejects(()=>selectType(f,4,'INFP'),error=>error.code==='22023','an enabled later version does not silently change the direct-selection contract');
});

test('compare-and-set revisions reject parallel creates/replacements, stale share/delete and writes after deletion',async t=>{
  const f=await install(t);
  const created=await Promise.allSettled([selectType(f,1,'INFP'),selectType(f,1,'ENFJ')]);
  assert.equal(created.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(created.find(r=>r.status==='rejected').reason.code,'40001');
  const original=created.find(r=>r.status==='fulfilled').value;
  await assert.rejects(()=>selectType(f,1,'INTP',99),error=>error.code==='40001');
  const replaced=await Promise.allSettled([
    selectType(f,1,'INTP',original.revision),selectType(f,1,'ESTJ',original.revision)
  ]);
  assert.equal(replaced.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(replaced.find(r=>r.status==='rejected').reason.code,'40001');
  const winner=replaced.find(r=>r.status==='fulfilled').value;
  assert.ok(winner.revision>original.revision);
  assert.equal((await rowFor(f,1)).self_reported_type,winner.typeCode);
  await assert.rejects(()=>f.share(1,original),error=>error.code==='40001');
  await assert.rejects(()=>remove(f,1,original.revision),error=>error.code==='40001');
  assert.deepEqual(await remove(f,1,winner.revision),{deleted:true});
  await assert.rejects(()=>selectType(f,1,'ENFP',winner.revision),error=>error.code==='40001');
  assert.equal(await rowFor(f,1),undefined);assert.deepEqual((await readAll(f,1)).results,[]);
  assert.deepEqual((await f.peer(2,1)).results,[]);
  assert.ok((await selectType(f,1,'ENFP',0)).revision>winner.revision,
    'a new explicit choice may create after a deletion without reusing the deleted revision');
});

test('questionnaire/manual transitions revoke publication, preserve real scores only and never duplicate the test',async t=>{
  const f=await install(t);
  let mine=await shareTest(f,1,typeTest,answersForType('INFP'));await shareType(f,2,'ENFJ');
  assert.equal((await f.matches(1)).items[0].assessmentSimilarity,100);
  assert.deepEqual((await f.peer(1,2)).comparison[0].scores,[]);
  mine=await selectType(f,1,'INFP',mine.revision);
  assert.equal(mine.shared,false);assert.equal((await f.matches(1)).total,0);
  assert.deepEqual(mine.scores,[]);assert.deepEqual(mine.answers,{});
  mine=await f.share(1,mine);
  assert.equal((await f.matches(1)).items[0].commonTests,1);
  assert.deepEqual((await f.peer(1,2)).comparison[0].scores,[]);
  mine=await f.save(1,typeTest.id,answersForType('INFP'));
  assert.equal('inputMethod' in mine,false);assert.equal('typeCode' in mine,false);
  assert.equal((await rowFor(f,1)).self_reported_type,null);assert.equal(mine.scores.length,4);
  assert.deepEqual(mine.answers,answersForType('INFP'));assert.equal(mine.shared,false);
  assert.equal((await f.matches(1)).total,0);
  await f.share(1,mine);
  await shareTest(f,2,typeTest,answersForType('ENFJ'));
  const feed=await f.matches(1);assert.equal(feed.items[0].commonTests,1);assert.equal(feed.items[0].assessmentSimilarity,100);
  assert.equal((await f.peer(1,2)).comparison[0].scores.length,4,'real axis comparisons return when both complete the questionnaire');
  assert.equal((await readAll(f,1)).results.length,1);assert.equal((await readAll(f,2)).results.length,1);
  const validPeerScores=(await rowFor(f,2)).scores;
  for(const method of ['questionnaire','self_selected']){
    if(method==='self_selected')await f.share(1,await selectType(f,1,'INFP',(await rowFor(f,1)).revision));
    await f.db.query('update pajang_private.assessment_results set scores=$1 where member=$2',[[],person(2)]);
    assert.equal((await f.matches(1)).total,0,`${method}: incomplete questionnaire axes never contribute`);
    assert.deepEqual((await f.peer(1,2)).comparison,[]);
    await f.db.query('update pajang_private.assessment_results set scores=$1 where member=$2',[validPeerScores,person(2)]);
    assert.equal((await f.matches(1)).items[0].assessmentSimilarity,100);
  }
});

test('all 256 pairs agree for manual/manual, manual/questionnaire, questionnaire/manual and questionnaire/questionnaire, including neutral axes',async t=>{
  const f=await install(t),profiles=chart.rowTypes.map(code=>({code,scores:scoresFor(code)}));
  const rows=(await f.db.query(`with profiles as (select value p from jsonb_array_elements($1::jsonb))
    select a.p->>'code' mine,b.p->>'code' peer,
      pajang_assessment_internal.type_chart_result_similarity($2,'[]','[]',a.p->>'code',b.p->>'code')::float8 mm,
      pajang_assessment_internal.type_chart_result_similarity($2,'[]',b.p->'scores',a.p->>'code',null)::float8 mq,
      pajang_assessment_internal.type_chart_result_similarity($2,a.p->'scores','[]',null,b.p->>'code')::float8 qm,
      pajang_assessment_internal.type_chart_result_similarity($2,a.p->'scores',b.p->'scores',null,null)::float8 qq
    from profiles a cross join profiles b`,[profiles,typeTest])).rows;
  assert.equal(rows.length,256);
  for(const row of rows){
    const expected=chart.serviceScoring.matrix[chart.rowTypes.indexOf(row.mine)][chart.columnTypes.indexOf(row.peer)];
    for(const key of ['mm','mq','qm','qq'])assert.equal(row[key],expected,`${row.mine}/${row.peer}/${key}`);
  }
  for(const [i,type] of chart.rowTypes.entries()){
    const expected=chart.serviceScoring.matrix[i].reduce((sum,value)=>sum+value,0)/16;
    assert.equal(await similarity(f,[],scoresFor('XXXX'),type,null),expected);
    assert.equal(await similarity(f,scoresFor('XXXX'),[],null,type),expected);
  }
  assert.equal(await similarity(f,[],scoresFor('XNFP'),'ENFJ',null),87.5);
  assert.equal(await similarity(f,scoresFor('XNFP'),[],null,'ENFJ'),87.5);
  for(const values of [
    [[],[],'XXXX','INFP'],[scoresFor('INFP'),[],'INFP','ENFJ'],[[],[],'INFP',null],
    [[],scoresFor('INFP').slice(1),'ENFJ',null],
    [[],scoresFor('INFP').map((score,i)=>i?score:{...score,position:null}),'ENFJ',null]
  ])assert.equal(await similarity(f,...values),null);
  assert.equal(await similarity(f,[],[],'INFP','ENFJ',{...typeTest,version:2}),null);
});

test('mixed recommendations use the same chart, one test contribution and fixed final weights in feed/profile/connection paths',async t=>{
  const f=await install(t);
  await shareType(f,1,'INFP');await shareType(f,2,'ENFJ');
  await shareTest(f,3,typeTest,answersForType('INFP'));await shareTest(f,4,typeTest,answersForType('ISTJ'));
  let feed=await f.matches(1);
  assert.deepEqual(feed.items.map(row=>[row.id,row.assessmentSimilarity,row.combinedScore,row.commonTests]),[
    [person(2),100,40,1],[person(3),75,35,1],[person(4),0,20,1]]);
  assert.ok(feed.items.every(row=>row.reasons.length===0),'no imaginary axis reasons are returned for manual comparisons');
  for(const n of [1,2,3,4]){await f.vote(n);await f.locate(n);}
  await f.locate(6);
  feed=await f.matches(1);
  assert.deepEqual(feed.items.map(row=>[row.id,row.combinedScore]),[
    [person(2),100],[person(3),95],[person(4),80]],'answer30/assessment20/distance30/age20');
  for(const row of feed.items){
    const match=(await f.peer(1,Number(row.id.slice(-1)))).match;
    for(const key of ['combinedScore','answerPercent','answerCommon','answerSame','assessmentSimilarity','commonTests'])
      assert.equal(match[key],row[key]);
  }
  assert.equal((await f.matches(2)).items.find(row=>row.id===person(1)).assessmentSimilarity,100);
  for(const n of [1,2])await shareTest(f,n,smcl,smAnswers(4,0));
  const mixed=(await f.matches(1)).items.find(row=>row.id===person(2));
  assert.equal(mixed.commonTests,2);assert.equal(mixed.assessmentSimilarity,50);assert.equal(mixed.combinedScore,90);
  assert.equal((await f.peer(1,2)).comparison.find(row=>row.testId===smcl.id).scores.length,2);
  assert.equal((await f.signal(1,2)).sent,true);assert.equal((await f.signal(2,1)).match,true);
});

test('manual results still need explicit publication and obey expiry, clinical exclusion, blocks and catalog pause',async t=>{
  const f=await install(t);
  let mine=await selectType(f,1,'INFP'),peer=await selectType(f,2,'ENFJ');
  assert.equal((await f.matches(1)).total,0);assert.deepEqual((await f.peer(1,2)).results,[]);
  mine=await f.share(1,mine);assert.equal((await f.matches(1)).total,0);
  peer=await f.share(2,peer);assert.equal((await f.matches(1)).items[0].assessmentSimilarity,100);
  const row=await rowFor(f,2);
  assert.equal(new Date(row.shared_until)-new Date(row.sharing_consent_at),365*86400000);
  await assert.rejects(()=>f.db.query('update pajang_private.assessment_results set sharing_consent_at=null where member=$1',[person(2)]),error=>error.code==='23514');
  peer=await f.share(2,peer,false);assert.equal((await f.matches(1)).total,0);
  peer=await f.share(2,peer);
  await f.db.query(`update pajang_private.assessment_results set sharing_consent_at=now()-interval '366 days',
    shared_until=now()-interval '1 day' where member=$1`,[person(2)]);
  assert.equal((await f.matches(1)).total,0);assert.deepEqual((await f.peer(1,2)).results,[]);
  peer=(await readAll(f,2)).results.find(result=>result.testId===typeTest.id);
  peer=await f.share(2,peer);
  for(const n of [1,2])for(const definition of clinical){
    const result=await f.save(n,definition.id,answersFor(definition,0),true);
    await assert.rejects(()=>f.share(n,result,true,true),error=>error.code==='42501');
  }
  assert.equal((await f.matches(1)).items[0].commonTests,1);
  assert.deepEqual((await f.peer(1,2)).results.map(result=>result.testId),[typeTest.id]);
  await f.db.query('insert into pajang_private.blocks values($1,$2)',[person(2),person(1)]);
  assert.equal((await f.matches(1)).total,0);await assert.rejects(()=>f.peer(1,2),error=>error.code==='42501');
  await f.db.exec('delete from pajang_private.blocks');
  await f.db.query('update pajang_private.assessment_catalog set enabled=false where test_id=$1',[typeTest.id]);
  assert.equal((await f.matches(1)).total,0);await assert.rejects(()=>f.share(1,mine),error=>error.code==='22023');
  assert.deepEqual(await remove(f,1,mine.revision),{deleted:true},'paused tests may still be deleted');
});

test('new RPC remains authenticated-only; pure helper/table access and immutable catalog stay protected',async t=>{
  const f=await install(t);
  const helpers=(await f.db.query(`select n.nspname,p.proname,p.prosecdef,p.provolatile,p.proconfig,
    has_function_privilege('anon',p.oid,'execute') anon,
    has_function_privilege('authenticated',p.oid,'execute') authenticated,
    has_function_privilege('service_role',p.oid,'execute') service_role
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where (n.nspname='pajang_assessment_internal' and p.proname in ('select_type','type_chart_result_similarity'))
      or (n.nspname='public' and p.proname='pajang_assessment_type_select')`)).rows;
  assert.equal(helpers.length,3);
  for(const helper of helpers){
    assert.deepEqual(helper.proconfig,['search_path=""']);
    assert.equal(helper.anon,false);assert.equal(helper.service_role,false);
    assert.equal(helper.authenticated,helper.proname!=='type_chart_result_similarity');
    assert.equal(helper.prosecdef,helper.proname==='select_type');
  }
  assert.equal(helpers.find(helper=>helper.proname==='type_chart_result_similarity').provolatile,'i');
  assert.equal((await f.db.query("select relrowsecurity from pg_class where oid='pajang_private.assessment_results'::regclass")).rows[0].relrowsecurity,true);
  await assert.rejects(()=>f.db.query(`update pajang_private.assessment_catalog
    set definition=jsonb_set(definition,'{version}','2') where test_id=$1`,[typeTest.id]),error=>error.code==='22023');
  await f.db.exec('set role authenticated');
  assert.equal((await selectType(f,1,'INFP')).typeCode,'INFP');
  await assert.rejects(()=>f.db.query('select * from pajang_private.assessment_results'),error=>error.code==='42501');
  await assert.rejects(()=>f.db.query("select pajang_assessment_internal.type_chart_result_similarity($1,'[]','[]','INFP','ENFJ')",[typeTest]),error=>error.code==='42501');
  await assert.rejects(()=>selectType(f,1,'ENFJ',0,2),error=>error.code==='42501');
  await f.db.exec('reset role');
  for(const role of ['anon','service_role']){
    await f.db.exec(`set role ${role}`);
    await assert.rejects(()=>selectType(f,1,'ENFJ'),error=>error.code==='42501');
    await f.db.exec('reset role');
  }
});
