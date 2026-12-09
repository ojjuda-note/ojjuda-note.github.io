const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fixture}=require('./fixtures/pajang-no-repeat-fixture.cjs');

const expectedCode=code=>error=>error.code===code;
const dateOffset=(day,offset)=>new Date(Date.parse(day+'T00:00:00Z')+offset*86400000).toISOString().slice(0,10);

test('permanent publication history prevents repeated questions across the old and new schedules',async t=>{
  const f=await fixture(t),{db,value,as,rpc}=f;
  const ledger=()=>value(`select jsonb_agg(to_jsonb(a) order by day,slot,kind) as value
    from pajang_private.question_assignments a`);
  const uniqueNew=async()=>{
    const counts=await value(`select jsonb_build_object('rows',count(*),'sources',count(distinct source_key),
      'prompts',count(distinct prompt_key)) as value from pajang_private.question_assignments where not legacy`);
    assert.equal(counts.rows,counts.sources,'each new source is assigned only once');
    assert.equal(counts.rows,counts.prompts,'each normalized prompt is assigned only once');
    assert.equal(await value(`select count(*)::int as value from pajang_private.question_assignments a
      join pajang_private.question_used_keys u on
        (u.key_kind='source' and u.key_value=a.source_key) or (u.key_kind='prompt' and u.key_value=a.prompt_key)
      where not a.legacy and not a.frozen and (u.first_day,u.first_slot)<(a.day,a.slot)`),0,
      'a future allocation never reuses a permanently seen identity or wording');
  };

  await t.test('reproduces the November-to-December bug, freezes what was shown, and excludes it from every future allocation',async()=>{
    assert.equal(f.baseline.november.id,20428);
    assert.equal(f.baseline.current.id,20428,'the fixture reproduces the reported deployed repeat');
    assert.deepEqual(await f.question('2026-11-27','pm'),f.baseline.november);
    assert.deepEqual(await f.question('2026-12-10','am'),f.baseline.current);
    assert.deepEqual(await f.question('2026-12-10','pm'),f.baseline.preview);
    assert.equal(await value("select count(*)::int as value from pajang_private.answers where day='2026-11-27' and slot='pm'"),0,
      'publication remains history even when nobody answered');
    assert.equal(await value("select first_day::text as value from pajang_private.question_used_keys where key_kind='source' and key_value='question:20428'"),'2026-11-27');
    assert.equal(await value("select count(*)::int as value from pajang_private.question_assignments where not legacy and source_key='question:20428'"),0);
    assert.equal(await value("select count(*)::int as value from pajang_private.question_assignments where day='2026-12-10' and frozen"),2);
    await uniqueNew();
    const current=await as(null,()=>rpc('public.pajang_public_question'), 'anon');
    assert.equal(current.am.q[0],f.baseline.current.q[0]);
    const next=await as(f.adult,()=>rpc('public.pajang_next_question'));
    assert.equal(next.prompt,f.baseline.preview.q[0]);
    assert.deepEqual(Object.keys(next).sort(),['day','prompt','slot','startsAt']);
  });

  await t.test('keeps the November 30 mixed windows and every saved answer/vote unchanged',async()=>{
    assert.deepEqual(await f.snapshot(),f.baseline.snapshot);
    const am=await f.assigned('2026-11-30','am','question');
    const balance=await f.assigned('2026-11-30','am','balance');
    assert.equal(am.q[0],f.baseline.snapshot.answers.find(answer=>answer.slot==='am').question_prompt);
    assert.equal(balance.balanceIndex,334);
    const page=await as(f.adult,()=>rpc('public.pajang_pick_day',['2026-11-30',null,'all','all','latest',0]));
    assert.equal(page.kind,'mixed');
    assert.ok(page.windows.some(window=>window.slot==='am'&&window.kind==='balance'));
    assert.ok(page.windows.some(window=>window.slot==='am'&&window.kind==='question'));
    assert.ok(page.windows.some(window=>window.slot==='pm'&&window.kind==='question'));
    assert.ok(page.items.some(item=>item.body==='이전에 남긴 pm 답변'));
    const day=await as(f.adult,()=>rpc('public.pajang_balance_day',['2026-11-30','am']));
    assert.equal(day.questionIndex,334);assert.equal(day.mine.choice,1);assert.equal(day.mine.reason,'그날의 선택');
    assert.deepEqual(day.question.choices,balance.answers);
  });

  await t.test('keeps maintenance, snapshots, original wrappers and new history inaccessible to browser roles and reapplies safely',async()=>{
    const tables=['question_assignments','question_used_keys','question_assignment_policy'];
    const functions=['pajang_private.replenish_question_assignments(boolean)',
      'pajang_private.assigned_question(date,text,text)','pajang_private.remember_question(date,text,text,jsonb)',
      'pajang_private.source_question_for_window(date,text)','pajang_private.source_balance_index(date)',
      'ojjuda_admin_internal.source_pajang_question_write(text,integer,integer,text,text[],date,text,uuid)'];
    for(const role of ['anon','authenticated','service_role']){
      for(const table of tables)assert.equal(await value('select has_table_privilege($1,$2,\'select,insert,update,delete\') as value',
        [role,'pajang_private.'+table]),false,role+'/'+table);
      for(const name of functions)assert.equal(await value('select has_function_privilege($1,$2,\'execute\') as value',[role,name]),false,role+'/'+name);
    }
    for(const role of ['anon','authenticated','service_role'])await assert.rejects(
      ()=>as(role==='anon'?null:f.adult,()=>rpc('pajang_private.replenish_question_assignments',[false]),role),expectedCode('42501'));
    await assert.rejects(()=>as(f.adult,()=>rpc('public.admin_pajang_question_write',
      ['add',null,null,'권한 없이 등록할 수 없어요',['첫째','둘째','셋째'],null,null,'40000000-0000-4000-8000-000000000001'])),expectedCode('42501'));
    for(const table of tables)assert.equal(await value('select relrowsecurity as value from pg_class where oid=$1::regclass',['pajang_private.'+table]),true);
    const before=await ledger(),sourceBefore=await value("select pg_get_functiondef('pajang_private.source_question_for_window(date,text)'::regprocedure) as value");
    await f.applyRelease();
    assert.deepEqual(await ledger(),before);
    assert.equal(await value("select pg_get_functiondef('pajang_private.source_question_for_window(date,text)'::regprocedure) as value"),sourceBefore);
    assert.deepEqual(await f.snapshot(),f.baseline.snapshot);
    assert.equal(await value("select count(*)::int as value from cron.job where jobname='pajang-unseen-question-replenishment'"),1);
    assert.equal(await value("select schedule as value from cron.job where jobname='pajang-unseen-question-replenishment'"),'*/5 * * * *');
    assert.match(f.releaseSQL(),/pg_cron is required/, 'production deployment must require the maintenance extension');
    await assert.rejects(()=>db.exec("delete from pajang_private.question_assignments where day='2026-11-27' and slot='pm'"),expectedCode('22023'));
    await assert.rejects(()=>db.exec("delete from pajang_private.question_used_keys where key_kind='source' and key_value='question:20428'"),expectedCode('22023'));
  });

  await t.test('source identity and normalized text both stop duplicate reimports and administrator edits',async()=>{
    const original=f.baseline.current.q[0];
    const formatted='  '+original.replaceAll(' ','\n  ').replace('?',' ? !!  ');
    assert.equal(await value('select pajang_private.question_prompt_key($1) as value',[formatted]),
      await value('select pajang_private.question_prompt_key($1) as value',[original]));
    assert.equal(await value("select pajang_private.question_prompt_key('ＡＢＣ １２３ ?') as value"),'abc123');
    await assert.rejects(()=>f.write('add',null,null,formatted),expectedCode('PT409'));
    await assert.rejects(()=>f.write('edit',20428,0,'이미 공개한 원문의 다른 표현'),expectedCode('PT409'));
    await assert.rejects(()=>f.write('add',null,null,f.baseline.preview.q[0]),expectedCode('PT409'));
    // Simulate a content import changing both an ID and superficial punctuation.
    // Direct owner writes are fixture setup, never a browser-accessible path.
    await db.query(`insert into pajang_private.question_edits(id,prompt,samples,deleted,revision,delivery_id)
      values(880001,$1,array['하나','둘','셋'],false,1,1880001)`,[formatted]);
    await db.query('update pajang_private.personality_question_catalog set prompt=$1 where id=20428',[original+' 새로운 표현']);
    await f.replenish(true);
    assert.equal(await value(`select count(*)::int as value from pajang_private.question_assignments
      where not legacy and source_key in ('question:20428','question:880001')`),0);
    assert.deepEqual(await f.question('2026-12-10','am'),f.baseline.current,'source edits cannot rewrite a frozen question');
    await db.query('update pajang_private.personality_question_catalog set prompt=$1 where id=20428',[original]);
    await f.write('delete',880001,1,null);
    await uniqueNew();
  });

  await t.test('retires both historical seven-question examples, including their different evening wording',async()=>{
    const oldExamples=['계획이 갑자기 비어버린 저녁, 어디로 발길이 향하나요?',
      '뜻밖에 여유가 생긴 저녁, 어디로 발길이 향하나요?',
      '둘이서 보내는 느긋한 오후, 무엇을 하고 싶나요?'];
    for(const prompt of oldExamples){
      assert.equal(await value(`select exists(select from pajang_private.question_used_keys
        where key_kind='prompt' and key_value=pajang_private.question_prompt_key($1)) as value`,[prompt]),true);
      await assert.rejects(()=>f.write('add',null,null,prompt),expectedCode('PT409'));
      assert.equal(await value(`select count(*)::int as value from pajang_private.question_assignments
        where not legacy and prompt_key=pajang_private.question_prompt_key($1)`,[prompt]),0);
    }
  });

  await t.test('future reservations are single-use, idempotent, visible beyond the horizon and never silently applied to balance windows',async()=>{
    const slot=await value(`select jsonb_build_object('day',day,'slot',slot) as value
      from pajang_private.question_assignments where not frozen and kind='question' and day>='2026-12-20' order by day,slot limit 1`);
    const key='40000000-0000-4000-8000-000000000500';
    const id=await f.write('add',null,null,'새로운 약속을 정하기 전에 어떤 것을 먼저 확인하나요?',undefined,slot.day,slot.slot,key);
    assert.equal(await f.write('add',null,null,'재시도 본문',undefined,slot.day,slot.slot,key),id);
    const reserved=await f.question(slot.day,slot.slot);
    assert.equal(reserved.catalogId,id);assert.match(reserved.q[0],/새로운 약속/);
    assert.equal(await value('select count(*)::int as value from pajang_private.question_assignments where source_key=$1',['question:'+id]),1);
    const farDay='2027-05-01';
    const farSlot=await value("select case when pajang_private.pajang_window_kind($1,'am')='question' then 'am' else 'pm' end as value",[farDay]);
    const farId=await f.write('add',null,null,'처음 시도하는 취미의 계획을 어떤 식으로 나누고 싶나요?',undefined,farDay,farSlot);
    assert.equal((await f.question(farDay,farSlot)).catalogId,farId);
    assert.equal(await value('select count(*)::int as value from pajang_private.question_assignments where source_key=$1',['question:'+farId]),1);
    const opposite=farSlot==='am'?'pm':'am';
    await assert.rejects(()=>f.write('add',null,null,'선택 회차에 일반 질문을 잘못 예약하면 어떻게 되나요?',undefined,farDay,opposite),expectedCode('22023'));
    const calendar=await as(f.admin,()=>rpc('public.admin_pajang_question_list_filtered',['',0,farDay,'all']));
    assert.ok(calendar.calendar.some(row=>row.slot===farSlot&&row.prompt.includes('처음 시도하는 취미')));
    await uniqueNew();
  });

  await t.test('maintenance and every admin mutation roll back all staged changes when Seoul noon or midnight passes',async()=>{
    const original=await value("select pg_get_functiondef('pajang_private.unused_question_for_window(date,text)'::regprocedure) as value");
    await db.exec(original.replace('FUNCTION pajang_private.unused_question_for_window(',
      'FUNCTION pajang_private.test_unshifted_question_for_window('));
    await db.exec(`create or replace function pajang_private.unused_question_for_window(p_day date,p_slot text)
      returns jsonb language plpgsql volatile strict set search_path='' as $$ declare result jsonb; jump_to text;
      begin
        result:=pajang_private.test_unshifted_question_for_window(p_day,p_slot);
        jump_to:=nullif(current_setting('test.jump_to',true),'');
        if jump_to is not null then
          perform set_config('test.now',jump_to,false);perform set_config('test.jump_to','',false);
        end if;
        return result;
      end $$;`);
    const all=()=>value(`select jsonb_build_object(
      'assignments',(select jsonb_agg(to_jsonb(a) order by day,slot,kind) from pajang_private.question_assignments a),
      'used',(select jsonb_agg(to_jsonb(u) order by key_kind,key_value) from pajang_private.question_used_keys u),
      'edits',(select jsonb_agg(to_jsonb(e) order by id) from pajang_private.question_edits e),
      'balances',(select jsonb_agg(to_jsonb(c) order by question_index) from pajang_private.balance_catalog c),
      'history',(select jsonb_agg(to_jsonb(h) order by day,slot) from pajang_private.question_window_history h),
      'audit',(select jsonb_agg(to_jsonb(l) order by id) from public.admin_log l)
    ) as value`);
    const index=await value(`select (question->>'balanceIndex')::int as value from pajang_private.question_assignments
      where kind='balance' and not frozen and day>='2026-12-20' order by day,slot limit 1`);
    const cases=[
      ['maintenance','2026-12-10T02:59:50Z','2026-12-10T03:00:01Z',()=>f.replenish(true)],
      ['general add','2026-12-10T02:59:50Z','2026-12-10T03:00:01Z',()=>f.write('add',null,null,'정오를 지나며 저장하는 새 질문을 어떻게 확인하나요?')],
      ['balance edit','2026-12-10T14:59:50Z','2026-12-10T15:00:01Z',()=>as(f.admin,
        ()=>rpc('public.admin_pajang_balance_question_write',[index,0,'자정을 지나며 확인할 선택은 무엇인가요?',['하나의 답','둘째 답','셋째 답']]))],
      ['balance delete','2026-12-10T14:59:50Z','2026-12-10T15:00:01Z',()=>f.removeBalance(index)],
    ];
    try{
      for(const [label,start,end,run] of cases){
        await f.at(start);await db.query("select set_config('test.jump_to',$1,false)",[end]);
        const before=await all();
        await assert.rejects(run,expectedCode('PT409'),label);
        assert.deepEqual(await all(),before,label+' must roll back snapshots, retired keys, catalogs and audit logs');
      }
    }finally{
      await db.query("select set_config('test.jump_to','',false)");
      await db.exec(original);await db.exec('drop function pajang_private.test_unshifted_question_for_window(date,text)');
      await f.at('2026-12-10T01:00:00Z');
    }
  });

  await t.test('consecutive balance deletions assign different unused replacements while current and preview snapshots stay fixed',async()=>{
    const day='2026-12-12',slot=await value("select case when pajang_private.pajang_window_kind($1,'am')='balance' then 'am' else 'pm' end as value",[day]);
    const replacements=[];
    for(let attempt=0;attempt<3;attempt++){
      const before=await f.question(day,slot);assert.ok(before);
      replacements.push(before.balanceIndex);
      await f.removeBalance(before.balanceIndex);
      const after=await f.question(day,slot);
      assert.ok(after);assert.notEqual(after.balanceIndex,before.balanceIndex);
      await uniqueNew();
    }
    replacements.push((await f.question(day,slot)).balanceIndex);
    assert.equal(new Set(replacements).size,replacements.length);
    assert.deepEqual(await f.question('2026-12-10','am'),f.baseline.current);
    assert.deepEqual(await f.question('2026-12-10','pm'),f.baseline.preview);
    await f.at('2026-12-10T04:00:00Z');
    const next=await as(f.adult,()=>rpc('public.pajang_next_question'));
    const preview=await f.question(next.day,next.slot);assert.equal(next.slot,'am');assert.equal(preview.kind,'balance');
    await f.removeBalance(preview.balanceIndex);
    assert.equal(await value('select deleted_from::text as value from pajang_private.balance_catalog where question_index=$1',[preview.balanceIndex]),'2026-12-12');
    assert.deepEqual(await f.question(next.day,next.slot),preview);
    assert.equal((await as(f.adult,()=>rpc('public.pajang_next_question'))).prompt,next.prompt);
    await assert.rejects(()=>as(f.admin,()=>rpc('public.admin_pajang_balance_question_write',
      [preview.balanceIndex,1,'미리 보인 선택 질문을 바꾸면 안 돼요',['하나','둘','셋']])),expectedCode('PT409'));
    assert.deepEqual((await f.snapshot()).answers,f.baseline.snapshot.answers);
    assert.deepEqual((await f.snapshot()).votes,f.baseline.snapshot.votes);
  });

  await t.test('an exhausted 365/804 catalog never wraps after another cycle, and neither choice nor skip can create a vote',async()=>{
    // Model a complete finite publication history using only public repository
    // content. This is a local history fixture, not 804 repeated network calls.
    assert.ok(await value("select pajang_private.pajang_occasion_question('2029-12-24','am') as value"),
      'the fixture includes the real occasion selector and calendar content');
    await db.exec(`
      select pajang_private.remember_question_key('source','balance:'||question_index::text,
        date '2026-11-18'+question_index,'am') from pajang_private.balance_catalog;
      select pajang_private.remember_question_key('prompt',pajang_private.question_prompt_key(prompt),
        date '2026-11-18'+question_index,'am') from pajang_private.balance_catalog;
      select pajang_private.remember_question_key('source','question:'||id::text,
        date '2026-11-18'+coalesce(ordinal,1),'am') from pajang_private.personality_question_catalog;
      select pajang_private.remember_question_key('prompt',pajang_private.question_prompt_key(prompt),
        date '2026-11-18'+coalesce(ordinal,1),'am') from pajang_private.personality_question_catalog;
      select pajang_private.remember_question_key('source','question:'||id::text,date '2027-01-01','am')
        from pajang_private.question_catalog;
      select pajang_private.remember_question_key('prompt',pajang_private.question_prompt_key(prompt),date '2027-01-01','am')
        from pajang_private.question_catalog;
      select pajang_private.remember_question_key('source','question:'||id::text,
        date '2026-11-18'+ordinal,'am') from pajang_private.relationship_question_catalog;
      select pajang_private.remember_question_key('prompt',pajang_private.question_prompt_key(prompt),
        date '2026-11-18'+ordinal,'am') from pajang_private.relationship_question_catalog;
      select pajang_private.remember_question_key('source','question:'||id::text,date '2027-01-01','am')
        from pajang_private.question_edits where not deleted;
      select pajang_private.remember_question_key('prompt',pajang_private.question_prompt_key(prompt),date '2027-01-01','am')
        from pajang_private.question_edits where not deleted;
    `);
    assert.equal(await value("select count(*)::int as value from pajang_private.question_used_keys where key_kind='source' and key_value like 'balance:%'"),365);
    assert.equal(await value(`select count(*)::int as value from (
      select id from pajang_private.personality_question_catalog where occasion is null
      union all select id from pajang_private.relationship_question_catalog) q
      join pajang_private.question_used_keys u on u.key_kind='source' and u.key_value='question:'||q.id::text`),804);
    const future=dateOffset('2026-12-01',805);
    await f.at(future+'T04:00:00Z');
    const result=await f.replenish(true);assert.ok(result.unavailable>0);assert.equal(result.assigned,0);
    assert.equal(await f.question(future,'am'),null);assert.equal(await f.question(future,'pm'),null);
    assert.equal(await value('select pajang_private.pajang_balance_index($1) as value',[future]),null);
    const balanceSlot=await value("select case when pajang_private.pajang_window_kind($1,'am')='balance' then 'am' else 'pm' end as value",[future]);
    const day=await as(f.adult,()=>rpc('public.pajang_balance_day',[future,balanceSlot]));
    assert.equal(day.question,null);assert.equal(day.questionIndex,null);assert.deepEqual(day.choices,[]);
    const count=await value('select count(*)::int as value from pajang_private.balance_votes');
    for(const skip of [false,true])await assert.rejects(()=>as(f.adult,
      ()=>rpc('public.pajang_balance_vote',[future,balanceSlot,skip?null:0,skip,''])),expectedCode('PT503'));
    assert.equal(await value('select count(*)::int as value from pajang_private.balance_votes'),count);
    await assert.rejects(()=>as(f.adult,()=>rpc('public.pajang_next_question')),expectedCode('PT503'));
    const empty=await as(null,()=>rpc('public.pajang_public_question'),'anon');
    assert.equal(empty.am?.q??null,null);assert.equal(empty.pm?.q??null,null);
    assert.deepEqual((await f.snapshot()).answers,f.baseline.snapshot.answers);
    assert.deepEqual((await f.snapshot()).votes,f.baseline.snapshot.votes);
    assert.equal(await value("select first_day::text as value from pajang_private.question_used_keys where key_kind='source' and key_value='question:20428'"),'2026-11-27');
  });

  await t.test('vote and score reads take wording and identity from the same frozen snapshot after the vote lock',async()=>{
    const vote=await value("select pg_get_functiondef('public.pajang_balance_vote(date,text,integer,boolean,text)'::regprocedure) as value");
    const lock=vote.indexOf('lock table pajang_private.balance_votes'),snapshot=vote.indexOf('pajang_private.assigned_question(');
    assert.ok(lock>=0&&snapshot>lock,'a vote must finish waiting for edits before reading its assigned snapshot');
    assert.match(vote,/selected_index\s*:=\s*\(question->>'balanceIndex'\)::integer/i);
    const state=await value("select pg_get_functiondef('pajang_private.balance_state(uuid,date,text)'::regprocedure) as value");
    assert.match(state,/idx\s*:=\s*\(question->>'balanceIndex'\)::integer/i);
  });
});

test('a migration that crosses a publication boundary rolls back its bootstrap and all new schema',async t=>{
  const f=await fixture(t,{apply:false}),{db,value}=f;
  const before=await f.snapshot();
  const original=await value("select pg_get_functiondef('pajang_private.question_for_window(date,text)'::regprocedure) as value");
  await db.exec(`create or replace function public.pajang_moderation_test_now() returns timestamptz language plpgsql volatile as $$
    declare reads integer:=coalesce(nullif(current_setting('test.clock_reads',true),''),'0')::integer;
    begin
      perform set_config('test.clock_reads',(reads+1)::text,false);
      return case when reads<2 then '2026-12-10T02:59:50Z'::timestamptz else '2026-12-10T03:00:01Z'::timestamptz end;
    end $$;`);
  await assert.rejects(()=>f.applyRelease(),expectedCode('PT409'));
  await db.exec('rollback');
  assert.equal(await value("select to_regclass('pajang_private.question_assignments')::text as value"),null);
  assert.equal(await value("select to_regclass('pajang_private.question_used_keys')::text as value"),null);
  assert.equal(await value("select pg_get_functiondef('pajang_private.question_for_window(date,text)'::regprocedure) as value"),original);
  assert.deepEqual(await f.snapshot(),before);
  assert.equal(await value('select count(*)::int as value from cron.job'),0);
});
