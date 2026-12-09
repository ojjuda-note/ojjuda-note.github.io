const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fixture}=require('./fixtures/pajang-current-question-replacement-fixture.cjs');
const expectedCode=code=>error=>error.code===code;
const day='2026-12-10',slot='am';

test('an explicitly replaced current question preserves its old answer without assigning it to the new question',async t=>{
  const f=await fixture(t),{db,value,as,rpc}=f;
  const old=f.baseline.current;
  const answer=()=>value(`select to_jsonb(a) as value from pajang_private.answers a
    where person=$1 and day=$2 and slot=$3`,[f.person(1),day,slot]);
  const archives=()=>value(`select coalesce(jsonb_agg(to_jsonb(a) order by replacement_id,person),'[]') as value
    from pajang_private.superseded_answers a`);
  const replacements=()=>value(`select coalesce(jsonb_agg(to_jsonb(r) order by id),'[]') as value
    from pajang_private.question_replacements r`);
  const currentRows=rows=>rows.filter(row=>row.day===day&&row.slot===slot);
  const activeWrite=(question,body)=>f.member(f.adult,'answer',{
    day,slot,questionId:question.id,body,archive:true,publicationPolicy:'year-v1'});
  const edit=(expectedQuestion,body,previousBody)=>f.member(f.adult,'edit-history-answer',{
    day,slot,expectedPerson:f.person(1),previousBody,body,...(expectedQuestion===undefined?{}:{expectedQuestion})});
  const like=(expectedQuestion,liked=true)=>as(f.adult2,()=>rpc('public.pajang_answer_like',[
    f.person(1),day,slot,liked,f.person(2),expectedQuestion]));
  const initial=await f.snapshot();
  const functionsBefore=await value(`select jsonb_object_agg(proname,pg_get_functiondef(oid)) as value
    from pg_proc where oid in ('public.pajang_member(text,jsonb)'::regprocedure,
      'public.pajang_my_answers()'::regprocedure,'public.pajang_answer_like(uuid,date,text,boolean,uuid)'::regprocedure)`);

  await t.test('unexpected likes, moderation or votes abort the whole migration without changing the published question',async()=>{
    const guards=[
      ['like',()=>db.query(`insert into pajang_private.answer_likes(person,day,slot,liker)
        values($1,$2,$3,$4)`,[f.person(1),day,slot,f.person(2)]),
        ()=>db.exec('delete from pajang_private.answer_likes')],
      ['moderation',()=>db.query(`insert into ojjuda_admin_internal.pajang_answer_moderation(person,day,slot,hidden_by,reason)
        values($1,$2,$3,$4,'합성 숨김 사유')`,[f.person(1),day,slot,f.admin]),
        ()=>db.exec('delete from ojjuda_admin_internal.pajang_answer_moderation')],
      ['vote',()=>db.query(`insert into pajang_private.balance_votes(member,day,slot,question_index,choice,reason)
        values($1,$2,$3,1,0,'늦게 도착한 합성 선택')`,[f.person(1),day,slot]),
        ()=>db.query('delete from pajang_private.balance_votes where day=$1 and slot=$2',[day,slot])]
    ];
    for(const [label,prepare,clean] of guards){
      await prepare();const before=await f.snapshot();
      await assert.rejects(()=>f.applyReplacement(),expectedCode('PT409'),label);
      assert.deepEqual(await f.snapshot(),before,label+' rejection is atomic');
      assert.equal(await value("select to_regclass('pajang_private.question_replacements')::text as value"),null);
      assert.equal(await value("select to_regclass('pajang_private.superseded_answers')::text as value"),null);
      assert.deepEqual(await value(`select jsonb_object_agg(proname,pg_get_functiondef(oid)) as value
        from pg_proc where oid in ('public.pajang_member(text,jsonb)'::regprocedure,
          'public.pajang_my_answers()'::regprocedure,'public.pajang_answer_like(uuid,date,text,boolean,uuid)'::regprocedure)`),functionsBefore);
      assert.deepEqual(await f.question(day,slot),old);
      await clean();
    }
    assert.deepEqual(await f.snapshot(),initial);
  });

  await t.test('an already used replacement candidate is rejected without retiring or exposing another question',async()=>{
    const before=await f.snapshot();
    const candidate=await value("select pajang_private.unused_question_for_window('2026-12-10','am') as value");
    assert.equal(candidate.id,40012);
    // Keep this extra synthetic historical publication in an outer transaction
    // so the expected migration rollback also removes the scenario setup.
    // The production selector and immutable-used-key trigger stay enabled.
    await db.exec('begin');
    try{
      await db.query("select pajang_private.remember_question('2026-12-09','am','question',$1)",[candidate]);
      await assert.rejects(()=>f.applyReplacement(),expectedCode('PT409'));
      assert.deepEqual(await f.snapshot(),before);
      assert.equal(await value("select to_regclass('pajang_private.question_replacements')::text as value"),null);
      assert.deepEqual(await f.question(day,slot),old);
    }finally{await db.exec('rollback');}
  });

  let changed;
  await t.test('replaces only the authorized current publication and archives the exact former record',async()=>{
    assert.equal(old.id,20428);
    await f.applyReplacement();
    changed=await f.question(day,slot);
    assert.equal(changed.id,40012);
    assert.notEqual(changed.q[0],old.q[0]);
    assert.equal(await answer(),undefined,'a new answer has not been invented');
    const archive=await archives();assert.equal(archive.length,1);
    for(const [key,item] of Object.entries(f.originalAnswer))assert.deepEqual(archive[0][key],item,'original '+key);
    assert.deepEqual(archive[0].original_question,old);
    const registry=await replacements();assert.equal(registry.length,1);
    assert.equal(registry[0].request_key,'2026-12-10-am-repeat-20428');
    assert.equal(archive[0].replacement_id,registry[0].id);
    assert.deepEqual(registry[0].previous_question,old);
    assert.deepEqual(registry[0].question,changed);
    const current=await f.member(f.adult);
    assert.equal(current.question.id,40012);assert.equal(current.me.body,undefined);
    assert.equal((await f.member(f.adult,'entry')).body,null);
    const publicQuestion=await as(null,()=>rpc('public.pajang_public_question'),'anon');
    assert.equal(publicQuestion.am.q[0],changed.q[0]);
    assert.deepEqual(await f.question('2026-11-27','pm'),f.baseline.november);
    assert.deepEqual(await f.question(day,'pm'),f.baseline.preview);
    assert.deepEqual(await f.question('2026-12-11','am'),f.baseline.nextDay);
    const after=await f.snapshot();
    for(const field of ['assignments','history','votes','likes','moderation','signals','messages'])
      assert.deepEqual(after[field],initial[field],field+' remains unchanged');
    assert.deepEqual(after.answers,initial.answers.filter(row=>row.day!==day||row.slot!==slot));
    for(const item of initial.used)assert.ok(after.used.some(row=>JSON.stringify(row)===JSON.stringify(item)),
      'the former publication remains permanently retired');
    const newKeys=after.used.filter(row=>!initial.used.some(before=>before.key_kind===row.key_kind&&before.key_value===row.key_value));
    assert.equal(newKeys.length,2);
    assert.ok(newKeys.some(row=>row.key_kind==='source'&&row.key_value==='question:40012'));
    const normalized=await value('select pajang_private.question_prompt_key($1) as value',[changed.q[0]]);
    assert.ok(newKeys.some(row=>row.key_kind==='prompt'&&row.key_value===normalized));
    assert.ok(newKeys.every(row=>row.first_day===day&&row.first_slot===slot));
  });

  await t.test('only the owner reads the preserved original, with the original samples and a read-only replacement identity',async()=>{
    const mine=currentRows(await f.mine(f.adult));assert.equal(mine.length,1);
    assert.equal(mine[0].superseded,true);
    assert.equal(mine[0].question,old.q[0]);assert.equal(mine[0].body,f.originalAnswer.body);
    assert.deepEqual(mine[0].samples,old.answers);
    assert.equal(mine[0].replacementId,(await replacements())[0].id);
    assert.equal(currentRows(await f.mine(f.adult2)).length,0);
    const outsider=await f.member(f.adult2);
    assert.ok(outsider.people.every(person=>person.body!==f.originalAnswer.body));
    const tableNames=['question_replacements','superseded_answers'];
    for(const table of tableNames){
      assert.equal(await value('select relrowsecurity as value from pg_class where oid=$1::regclass',['pajang_private.'+table]),true);
      for(const role of ['anon','authenticated','service_role']){
        assert.equal(await value("select has_table_privilege($1,$2,'select,insert,update,delete') as value",[role,'pajang_private.'+table]),false);
        await assert.rejects(()=>as(role==='anon'?null:f.adult,()=>value(`select count(*) as value from pajang_private.${table}`),role),expectedCode('42501'));
      }
    }
    await assert.rejects(()=>as(null,()=>rpc('public.pajang_my_answers'),'anon'),expectedCode('42501'));
  });

  await t.test('stale current submissions are rejected and the same member can answer the new prompt once',async()=>{
    const archiveBefore=await archives();
    await assert.rejects(()=>activeWrite(old,'옛 질문으로 제출한 답변'),expectedCode('PT409'));
    assert.equal(await answer(),undefined);
    await f.at('2026-12-10T01:02:03.456Z');
    // Intentionally reuse the old body. Prompt identity must still separate the
    // two answers; optimistic body comparison alone cannot detect this change.
    const saved=await activeWrite(changed,f.originalAnswer.body);
    assert.equal(saved.me.body,f.originalAnswer.body);
    const row=await answer();assert.equal(row.question_prompt,changed.q[0]);
    assert.equal(row.at,Date.parse('2026-12-10T01:02:03.456Z'));
    assert.equal(row.archived,true);assert.equal(row.publication_window_days,365);
    await activeWrite(changed,f.originalAnswer.body);assert.deepEqual(await answer(),row);
    assert.deepEqual(await archives(),archiveBefore);
    const history=currentRows(await f.mine(f.adult));assert.equal(history.length,2);
    assert.equal(history.filter(item=>item.superseded===true).length,1);
    assert.equal(history.find(item=>item.superseded!==true).question,changed.q[0]);
    await assert.rejects(()=>activeWrite(old,'구문항 재전송'),expectedCode('PT409'));
  });

  await t.test('history edits and likes require the current prompt on the replaced round even when old and new bodies match',async()=>{
    const before=await answer();
    for(const token of [undefined,old.q[0]])await assert.rejects(
      ()=>edit(token,'오래 열린 창의 수정',before.body),expectedCode('PT409'));
    assert.deepEqual(await answer(),before);
    await edit(changed.q[0],'새 질문에 맞춰 수정',before.body);
    assert.equal((await answer()).body,'새 질문에 맞춰 수정');
    for(const token of [null,old.q[0]])await assert.rejects(()=>like(token),expectedCode('PT409'));
    assert.equal(await value('select count(*)::int as value from pajang_private.answer_likes'),0);
    const liked=await like(changed.q[0]);assert.equal(liked.liked,true);assert.equal(liked.likeCount,1);
    await assert.rejects(()=>like(old.q[0],false),expectedCode('PT409'));
    assert.equal((await like(changed.q[0],false)).likeCount,0);
    assert.equal(await value(`select count(*)::int as value from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname='pajang_answer_like'`),1,'PostgREST resolves one public signature');
    assert.equal(await value("select pronargs as value from pg_proc where oid='public.pajang_answer_like(uuid,date,text,boolean,uuid,text)'::regprocedure"),6);
    // Unchanged historical rounds retain the old optional-token behavior.
    const previous=await value(`select to_jsonb(a) as value from pajang_private.answers a
      where person=$1 and day='2026-11-30' and slot='am'`,[f.person(1)]);
    await f.member(f.adult,'edit-history-answer',{day:previous.day,slot:previous.slot,expectedPerson:f.person(1),
      previousBody:previous.body,body:'기존 회차 수정'});
    const historyLike=await as(f.adult2,()=>rpc('public.pajang_answer_like',[
      f.person(1),previous.day,previous.slot,true,f.person(2)]));
    assert.equal(historyLike.likeCount,1);
  });

  await t.test('reapplication is a no-op for publications, preserved answers and new active responses',async()=>{
    const before={snapshot:await f.snapshot(),archives:await archives(),registry:await replacements()};
    await f.applyReplacement();
    assert.deepEqual({snapshot:await f.snapshot(),archives:await archives(),registry:await replacements()},before);
    assert.deepEqual(await f.question(day,slot),changed);
    await assert.rejects(()=>db.exec("update pajang_private.question_replacements set reason='이력 변경 시도'"),expectedCode('PT409'));
    await assert.rejects(()=>db.exec('delete from pajang_private.question_replacements'),expectedCode('PT409'));
    for(const role of ['anon','authenticated','service_role']){
      for(const signature of ['pajang_private.replace_current_question_once()',
        'pajang_private.member_before_current_replacement(text,jsonb)',
        'pajang_private.my_answers_before_current_replacement()',
        'pajang_private.answer_like_before_current_replacement(uuid,date,text,boolean,uuid)'])
        assert.equal(await value("select has_function_privilege($1,$2,'execute') as value",[role,signature]),false);
      await assert.rejects(()=>as(role==='anon'?null:f.adult,()=>rpc('pajang_private.replace_current_question_once'),role),expectedCode('42501'));
    }
  });

  await t.test('withdrawal cascades the preserved personal answer without deleting the publication replacement record',async()=>{
    await db.query('delete from auth.users where id=$1',[f.adult]);
    assert.equal((await archives()).length,0);
    assert.equal(await answer(),undefined);
    assert.equal(await value('select count(*)::int as value from pajang_private.answer_likes where person=$1',[f.person(1)]),0);
    assert.equal((await replacements()).length,1);
    assert.deepEqual(await f.question(day,slot),changed);
    await f.applyReplacement();
    assert.equal((await archives()).length,0,'reapplication cannot recreate a withdrawn member archive');
    assert.equal((await replacements()).length,1);
  });
});
