const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {fixture:baseFixture,read,clock}=require('./fixtures/pajang-no-repeat-fixture.cjs');

const root=path.resolve(__dirname,'..');
const content=name=>JSON.parse(fs.readFileSync(path.join(root,'features/pajang/content',name),'utf8'));
const releases=[
  {name:'question quality',manifest:'question-retirements-20261210.json',
    migration:'20261210140000_pajang_question_quality_retirements.sql',previous:[]},
  {name:'readable question',manifest:'question-retirements-20261210-readable.json',
    migration:'20261210143000_pajang_readable_question_retirements.sql',
    previous:['20261210140000_pajang_question_quality_retirements.sql']},
];
const json=value=>JSON.stringify(value);

async function updateCatalogs(db){
  // Reuse the real scheduler and historical synthetic members, but update only
  // its old catalog fixture from already published editorial sources. The existing
  // fixture supplies synthetic members; no production member data is copied.
  const original=JSON.parse(read('_pajang_personality_questions.sql').split('$catalog$')[1]);
  // The immutable seed holds the reviewed pre-spacing wording; the editable
  // content files also include spelling fixes that are not live yet.
  const personality=new Map(original.map(row=>[row.id,row]));
  for(const {replaces,...row} of content('personality-revisions.json')){
    assert.ok(personality.has(replaces),'the replacement has a public predecessor');
    personality.set(row.id,{...personality.get(replaces),...row});
    personality.delete(replaces);
  }
  assert.equal(personality.size,936);
  await db.exec('delete from pajang_private.personality_question_catalog;');
  await db.query(`insert into pajang_private.personality_question_catalog(id,ordinal,category,prompt,occasion,edition,turn,samples)
    select id,ordinal,category,prompt,occasion,edition,turn,samples from jsonb_to_recordset($1)
      as q(id integer,ordinal integer,category text,prompt text,occasion text,edition smallint,turn smallint,samples text[])`,
  [json([...personality.values()])]);
  const legacy=JSON.parse(read('_pajang_natural_question_copy.sql').split('$copy_json$')[1]);
  await db.query(`update pajang_private.question_catalog c set prompt=r.prompt,samples=r.samples
    from jsonb_to_recordset($1) as r(id integer,prompt text,samples text[]) where c.id=r.id`,[json(legacy)]);
  await db.query(`update pajang_private.balance_catalog c set kind=r.kind,category=r.category,prompt=r.prompt,choices=r.choices
    from jsonb_to_recordset($1) as r("index" integer,kind text,category text,prompt text,choices text[]) where c.question_index=r."index"`,
  [json(content('balance-365.json'))]);
  // The live review predates the pending spelling-only migration. Its WHERE
  // clauses retain the original public wording; load that historical version
  // rather than silently testing the not-yet-applied source copy.
  const spelling=[...read('_pajang_copy_spacing_review.sql').matchAll(
    /update pajang_private\.(balance_catalog)\s+set (prompt|choices|samples) =[\s\S]*?\s+where (id|question_index) = (\d+) and \2 = ([\s\S]*?);/g)];
  assert.equal(spelling.length,4,'all pending balance spelling changes have a known original value');
  for(const [,table,column,idColumn,id,original] of spelling)
    await db.exec(`update pajang_private.${table} set ${column}=${original} where ${idColumn}=${id};`);
}

for(const batch of releases){
const review=content(batch.manifest);
const retired=review.retirements;
const questionIds=retired.filter(row=>row.kind==='question').map(row=>row.id);
const balanceIds=retired.filter(row=>row.kind==='balance').map(row=>row.id);
const release=clock(fs.readFileSync(path.join(root,'supabase/migrations',batch.migration),'utf8'));

async function fixture(t){
  const f=await baseFixture(t,{apply:false}),{db,value}=f;
  await updateCatalogs(db);
  // Reproduce editorial revision counters without inventing member records or
  // replacing the independently loaded public prompt/answer text.
  for(const row of retired.filter(item=>item.revision>0)){
    if(row.kind==='balance')await db.query('update pajang_private.balance_catalog set revision=$2 where question_index=$1',[row.id,row.revision]);
    else await db.query(`insert into pajang_private.question_edits(id,prompt,samples,revision,delivery_id)
      select id,prompt,samples,$2,delivery_id from pajang_private.managed_questions where id=$1
      on conflict(id) do update set revision=excluded.revision`,[row.id,row.revision]);
  }
  // A reviewed ordinary question has already been shown and answered. Its
  // existing editor row also covers the upsert path instead of only inserts.
  const currentId=questionIds[0];
  await db.query(`insert into pajang_private.question_edits(id,prompt,samples,day,slot,deleted,revision)
    select id,prompt,samples,date '2026-12-10','am',false,revision
    from pajang_private.managed_questions where id=$1
    on conflict(id) do update set day=excluded.day,slot=excluded.slot`,[currentId]);
  await f.applyRelease();
  for(const migration of batch.previous)await db.exec(clock(fs.readFileSync(path.join(root,'supabase/migrations',migration),'utf8')));
  const current=await f.question('2026-12-10','am');
  assert.equal(current.catalogId,currentId);
  await db.query(`insert into pajang_private.answers(person,day,slot,body,at,question_prompt,archived,publication_window_days)
    values($1,'2026-12-10','am','정리 전 질문에 남긴 가상 회원의 답변',$2,$3,false,365)`,
  [f.person(1),Date.parse('2026-12-10T01:00:00Z'),current.q[0]]);
  // Reserve a reviewed balance for the next morning while that window is
  // still private, then move the clock so it is the already exposed preview.
  const previewId=await value(`select r.id as value from jsonb_to_recordset($1) as r(id integer)
    where not exists(select from pajang_private.question_assignments a where a.source_key='balance:'||r.id::text)
    order by r.id limit 1`,[json(balanceIds.map(id=>({id})))]);
  assert.ok(previewId,'there is an unused reviewed balance for the preview case');
  assert.equal(await value("select frozen as value from pajang_private.question_assignments where day='2026-12-11' and slot='am' and kind='balance'"),false);
  await db.query(`update pajang_private.question_assignments a set
    question=jsonb_build_object('id',900000+c.question_index,'balanceIndex',c.question_index,'kind','balance',
      'label',c.kind,'category',c.category,'q',jsonb_build_array(c.prompt),'answers',to_jsonb(c.choices)),
    source_key='balance:'||c.question_index::text,prompt_key=pajang_private.question_prompt_key(c.prompt)
    from pajang_private.balance_catalog c where c.question_index=$1
      and a.day='2026-12-11' and a.slot='am' and a.kind='balance'`,[previewId]);
  await f.at('2026-12-10T04:00:00Z');
  const preview=await f.question('2026-12-11','am');
  assert.equal(preview.balanceIndex,previewId);
  const frozenKeys=(await db.query('select day::text,slot,kind from pajang_private.question_assignments where frozen')).rows;
  const frozen=()=>value(`select jsonb_agg(to_jsonb(a) order by a.day,a.slot,a.kind) as value
    from pajang_private.question_assignments a join jsonb_to_recordset($1) as k(day date,slot text,kind text)
      on (a.day,a.slot,a.kind)=(k.day,k.slot,k.kind)`,[json(frozenKeys)]);
  const exposed=()=>value(`select jsonb_agg(to_jsonb(a)-'frozen'-'frozen_at' order by a.day,a.slot,a.kind) as value
    from pajang_private.question_assignments a cross join pajang_private.question_exposed_frontier(public.pajang_moderation_test_now()) f
    where (a.day,a.slot)<=(f.day,f.slot)`);
  const catalogs=()=>value(`select jsonb_build_object(
    'legacy',(select md5(jsonb_agg(to_jsonb(q) order by id)::text) from pajang_private.question_catalog q),
    'personality',(select md5(jsonb_agg(to_jsonb(q) order by id)::text) from pajang_private.personality_question_catalog q),
    'relationship',(select md5(jsonb_agg(to_jsonb(q) order by id)::text) from pajang_private.relationship_question_catalog q),
    'balances',(select md5(jsonb_agg(to_jsonb(q)-'revision'-'deleted_from' order by question_index)::text) from pajang_private.balance_catalog q)
  ) as value`);
  const all=()=>value(`select jsonb_build_object(
    'assignments',(select md5(coalesce(jsonb_agg(to_jsonb(a) order by day,slot,kind),'[]')::text) from pajang_private.question_assignments a),
    'used',(select md5(coalesce(jsonb_agg(to_jsonb(u) order by key_kind,key_value),'[]')::text) from pajang_private.question_used_keys u),
    'edits',(select md5(coalesce(jsonb_agg(to_jsonb(e) order by id),'[]')::text) from pajang_private.question_edits e),
    'balances',(select md5(jsonb_agg(to_jsonb(c) order by question_index)::text) from pajang_private.balance_catalog c),
    'history',(select md5(coalesce(jsonb_agg(to_jsonb(h) order by day,slot),'[]')::text) from pajang_private.question_window_history h),
    'answers',(select md5(coalesce(jsonb_agg(to_jsonb(a) order by person,day,slot),'[]')::text) from pajang_private.answers a),
    'votes',(select md5(coalesce(jsonb_agg(to_jsonb(v) order by member,day,slot),'[]')::text) from pajang_private.balance_votes v)
  ) as value`);
  return {...f,currentId,previewId,current,preview,frozen,exposed,catalogs,all,applyQuality:()=>db.exec(release)};
}

test(batch.name+' retirements preserve published content and replace only private future assignments',async t=>{
  const f=await fixture(t),{db,value}=f;
  assert.ok(questionIds.length>0&&balanceIds.length>0,'both reviewed pools are covered');
  const catalog=search=>f.as(f.admin,()=>f.rpc('public.admin_pajang_question_list_filtered',
    [search||'',0,'2026-12-10','all']));

  await t.test('retires the reviewed IDs, preserves answers/votes/current/preview, and leaves no schedule holes',async()=>{
    const before={members:await f.snapshot(),frozen:await f.frozen(),exposed:await f.exposed(),catalogs:await f.catalogs()};
    const catalogBefore=await catalog();
    const pending=await value(`select count(*)::int as value from pajang_private.question_assignments a
      join jsonb_to_recordset($1) as r(kind text,id integer) on a.source_key=r.kind||':'||r.id::text
      cross join pajang_private.question_exposed_frontier(public.pajang_moderation_test_now()) f
      where not a.frozen and (a.day,a.slot)>(f.day,f.slot)`,[json(retired)]);
    assert.ok(pending>0,'the fixture contains future assignments that really need replacement');
    await db.exec('begin');
    try{
      await f.applyQuality();
      assert.deepEqual(await f.snapshot(),before.members,'all original answers, votes and historical wording survive');
      assert.deepEqual(await f.frozen(),before.frozen,'existing frozen snapshots are byte-for-byte unchanged');
      assert.deepEqual(await f.exposed(),before.exposed,'the current and already advertised next window keep their content');
      assert.deepEqual(await f.catalogs(),before.catalogs,'original catalog IDs, prompts and samples are never rewritten');
      assert.deepEqual(await f.question('2026-12-10','am'),f.current);
      assert.deepEqual(await f.question('2026-12-11','am'),f.preview);
      const catalogAfter=await catalog();
      assert.equal(catalogAfter.total,catalogBefore.total-retired.length,'the actual admin list count drops immediately');
      if(batch.name==='readable question'){
        assert.ok(balanceIds.includes(364),'the user-reported vague question is explicitly retired');
        assert.equal((await catalog('상대가 나의 경계를 물어본다')).total,0,'the reported phrase is absent from the admin search');
      }
      assert.equal(await value(`select count(*)::int as value from pajang_private.managed_questions where id=any($1::int[])`,[questionIds]),0);
      assert.equal(await value(`select count(*)::int as value from pajang_private.question_edits where id=any($1::int[]) and deleted`,[questionIds]),questionIds.length);
      assert.equal(await value(`select count(*)::int as value from pajang_private.balance_catalog where question_index=any($1::int[]) and deleted_from is not null`,[balanceIds]),balanceIds.length);
      assert.equal(await value('select deleted_from::text as value from pajang_private.balance_catalog where question_index=$1',[f.previewId]),'2026-12-12',
        'a next-morning preview is retired only after its exposed day');
      assert.equal(await value(`select count(*)::int as value from pajang_private.question_assignments a
        join jsonb_to_recordset($1) as r(kind text,id integer) on a.source_key=r.kind||':'||r.id::text
        where not a.frozen`,[json(retired)]),0);
      assert.equal(await value(`select count(*)::int as value from pajang_private.answer_window(public.pajang_moderation_test_now()) w
        cross join pajang_private.question_assignment_policy p
        cross join lateral generate_series(w.day,w.day+p.horizon_days,interval '1 day') d
        cross join (values('am'::text),('pm'::text)) s(slot)
        where (d::date,s.slot)>=(w.day,w.slot) and not exists(select from pajang_private.question_assignments a
          where (a.day,a.slot,a.kind)=(d::date,s.slot,pajang_private.pajang_window_kind(d::date,s.slot)))`),0);
      const applied=await f.all();
      await f.applyQuality();
      assert.deepEqual(await f.all(),applied,'a retry does not bump revisions or rebuild reservations again');
    }finally{await db.exec('rollback');}
  });

  for(const kind of ['balance','question'])await t.test(kind+' concurrent edit aborts every retirement and reservation change',async()=>{
    const target=retired.filter(row=>row.kind===kind).at(-1);
    await db.exec('begin');
    try{
      if(kind==='balance')await db.query('update pajang_private.balance_catalog set revision=revision+1 where question_index=$1',[target.id]);
      else{
        assert.ok(['question_catalog','personality_question_catalog','relationship_question_catalog'].includes(target.source));
        await db.query(`update pajang_private.${target.source} set samples=array['다른 편집자가 남긴 첫 답변','새 두 번째 답변','새 세 번째 답변'] where id=$1`,[target.id]);
      }
      const before=await f.all(),catalogs=await f.catalogs();
      await db.exec('savepoint attempted_retirement');
      await assert.rejects(()=>f.applyQuality(),/Reviewed .* changed/i);
      await db.exec('rollback to savepoint attempted_retirement');
      assert.deepEqual(await f.all(),before,'earlier rows and schedule writes roll back with the conflict');
      assert.deepEqual(await f.catalogs(),catalogs,'the newer editorial version is preserved');
    }finally{await db.exec('rollback');}
  });

  for(const [label,start,end] of [
    ['noon','2026-12-10T02:59:50Z','2026-12-10T03:00:01Z'],
    ['midnight','2026-12-10T14:59:50Z','2026-12-10T15:00:01Z'],
  ])await t.test('crossing Seoul '+label+' rolls back edits, freezes and replenishment together',async()=>{
    await db.exec('begin');
    try{
      await f.at(start);
      const original=await value("select pg_get_functiondef('pajang_private.unused_question_for_window(date,text)'::regprocedure) as value");
      await db.exec(original.replace('FUNCTION pajang_private.unused_question_for_window(',
        'FUNCTION pajang_private.quality_test_unshifted_question_for_window('));
      await db.exec(`create or replace function pajang_private.unused_question_for_window(p_day date,p_slot text)
        returns jsonb language plpgsql volatile strict set search_path='' as $$ declare result jsonb; jump_to text;
        begin
          result:=pajang_private.quality_test_unshifted_question_for_window(p_day,p_slot);
          jump_to:=nullif(current_setting('test.quality_jump_to',true),'');
          if jump_to is not null then
            perform set_config('test.now',jump_to,false);perform set_config('test.quality_jump_to','',false);
          end if;
          return result;
        end $$;`);
      await db.query("select set_config('test.quality_jump_to',$1,false)",[end]);
      const before=await f.all(),catalogs=await f.catalogs();
      await db.exec('savepoint attempted_retirement');
      await assert.rejects(()=>f.applyQuality(),error=>error.code==='PT409');
      await db.exec('rollback to savepoint attempted_retirement');
      assert.deepEqual(await f.all(),before);
      assert.deepEqual(await f.catalogs(),catalogs);
    }finally{await db.exec('rollback');}
  });
});

}
