const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {fixture}=require('./fixtures/pajang-balance-moderation-fixture.cjs');
const directory=path.join(__dirname,'../supabase/migrations');
const migration=fs.readFileSync(path.join(directory,fs.readdirSync(directory)
  .find(name=>name.endsWith('_pajang_balance_moderation.sql'))),'utf8');
const today='2026-12-01';
const past='2026-11-30';

test('choice answers join admin moderation without changing originals or leaking hidden reasons',async t=>{
  const {db,value,as,rpc,admin,adult,adult2,person,account}=await fixture(t);
  await db.exec(`
    alter table pajang_private.answers disable trigger answers_question_guard;
    insert into pajang_private.answers(person,day,slot,body,at,question_prompt,archived,publication_window_days)
      values('${person(2)}','${past}','am','공개 서술 답변',${Date.parse(past+'T01:00:00Z')},'옛날 서술 질문',true,365);
    alter table pajang_private.answers enable trigger answers_question_guard;
    update pajang_private.balance_votes set at='${past} 01:00:00+00';
  `);
  for(const [member,day,index,reason,skipped] of [
    [person(1),today,335,'나의 오늘 선택',false],
    [person(2),today,335,'가려질 오늘 선택 이유',false],
    [person(2),past,334,'가려질 과거 선택 이유',false],
    [person(4),today,335,'선택만 남긴 회원의 이유',false],
    [person(3),past,334,'',true]
  ])await db.query(`insert into pajang_private.balance_votes(day,slot,member,question_index,choice,reason,skipped,at)
    values($1,'am',$2,$3,$4,$5,$6,$7)`,[day,member,index,skipped?null:1,reason,skipped,day+'T01:00:00Z']);

  const signatures=[
    'pajang_private.balance_state(uuid,date)','pajang_private.balance_state(uuid,date,text)',
    'public.pajang_balance_feed(text,text,text,integer,text)','public.pajang_balance_signal(uuid,date,text,text)',
    'public.pajang_pick_days(integer)','public.pajang_pick_day(date,text,text,text,text,integer)',
    'pajang_private.balance_match_rows(uuid)','public.pajang_match_people(text,text,integer,integer)',
    'pajang_private.recent_member(uuid,integer)'];
  const unchanged=[
    'public.pajang_balance_vote(date,text,integer,boolean,text)',
    'public.pajang_past_questions(jsonb)','pajang_private.pajang_window_kinds(date,text)',
    'pajang_private.answer_is_visible(date,text,boolean,date,text,smallint,bigint)',
    'public.admin_pajang_answers(text,text,integer,integer)',
    'ojjuda_admin_internal.pajang_answers(text,text,integer,integer)'];
  const definition=signature=>value('select pg_get_functiondef($1::regprocedure) as value',[signature]);
  const before=new Map(await Promise.all(unchanged.map(async s=>[s,await definition(s)])));
  const attributes=async()=> (await db.query(`select p.oid::regprocedure::text as name,
    p.proacl,p.prosecdef,p.proowner,p.proconfig from pg_proc p where p.oid=any($1::regprocedure[]) order by name`,[signatures])).rows;
  const aclBefore=await attributes();
  const originals=()=>value(`select jsonb_build_object(
    'votes',(select jsonb_agg(to_jsonb(v) order by day,slot,member) from pajang_private.balance_votes v),
    'answers',(select jsonb_agg(to_jsonb(a) order by day,slot,person) from pajang_private.answers a)) as value`);
  const originalRows=await originals();
  await db.exec(migration);
  const list=(query='',status='all',limit=30,offset=0)=>as(admin,()=>rpc('public.admin_pajang_answers_with_choices',[query,status,limit,offset]));
  const moderate=(kind,action,member,day= today,reason='운영 검토 결과')=>as(admin,
    ()=>rpc('public.admin_pajang_moderate',[kind,action,member,day,'am',null,reason]));
  const member=(name,args=[],actor=adult)=>as(actor,()=>rpc(`public.${name}`,args));
  const feed=()=>member('pajang_balance_feed',['all','all','latest',0,'am']);
  const day=when=>member('pajang_pick_day',[when,'am','all','all','latest',0]);
  const state=()=>member('pajang_balance_day',[today,'am']);

  await t.test('lists both kinds with millisecond times, labels, search and stable mixed-key pagination',async()=>{
    const result=await list();
    assert.equal(result.total_count,6);
    assert.equal(result.items.filter(row=>row.content_kind==='question').length,1);
    assert.equal(result.items.filter(row=>row.content_kind==='balance').length,5);
    const row=result.items.find(row=>row.person===person(2)&&row.day===past&&row.content_kind==='balance');
    assert.equal(row.body,'가려질 과거 선택 이유');
    assert.equal(row.choice,1);
    assert.equal(row.at,Date.parse(past+'T01:00:00Z'));
    assert.equal(row.archived,true);
    assert.equal(row.publication_window_days,365);
    assert.equal(row.question_index,334);
    assert.equal(row.reason,'');
    assert.equal(row.choice_label,await value('select choices[2] as value from pajang_private.balance_catalog where question_index=334'));
    assert.equal((await list('가려질 과거')).total_count,1);
    assert.ok((await list(row.choice_label)).items.some(item=>item.content_kind==='balance'));
    const full=(await list(person(2))).items;
    const paged=[];
    for(let i=0;i<3;i++)paged.push((await list(person(2),'all',1,i)).items[0]);
    assert.deepEqual(paged,full);
    assert.deepEqual(full.filter(item=>item.day===past).map(item=>item.content_kind),['question','balance']);
    const normal=full.find(item=>item.content_kind==='question');
    assert.equal(normal.choice,null);
    assert.equal(normal.body,'공개 서술 답변');
    const ids=await value('select item_ids as value from ojjuda_trash_internal.access_log order by id limit 1');
    assert.ok(ids.includes(`pajang:balance:${person(2)}:${past}:am`));
    assert.ok(ids.includes(`pajang:answer:${person(2)}:${past}:am`));
    // A cached client sends kind='answer' for every legacy row. That endpoint
    // must never hand it a choice row, including a key shared by both kinds.
    const legacy=await as(admin,()=>rpc('public.admin_pajang_answers'));
    assert.equal(legacy.total_count,1);
    assert.equal(legacy.items[0].body,'공개 서술 답변');
    assert.equal(legacy.items[0].person,person(2));
    assert.equal(legacy.items[0].day,past);
    assert.equal(Object.hasOwn(legacy.items[0],'content_kind'),false);
  });

  await t.test('rechecks administrator access and denies all direct table/view access',async()=>{
    for(const name of ['public.admin_pajang_answers_with_choices','ojjuda_admin_internal.pajang_answers_with_choices',
      'public.admin_pajang_answers','ojjuda_admin_internal.pajang_answers'])
      await assert.rejects(as(adult,()=>rpc(name)),{code:'42501'});
    await assert.rejects(as(null,()=>rpc('public.admin_pajang_answers_with_choices'),'anon'),{code:'42501'});
    await assert.rejects(as(adult,()=>rpc('public.admin_pajang_moderate',
      ['balance','hide',person(2),today,'am',null,'검토 사유'])),{code:'42501'});
    await db.exec("select set_config('test.null_admin','true',false)");
    await assert.rejects(list(),{code:'42501'});
    await db.exec("select set_config('test.null_admin','false',false)");
    await db.query('delete from public.app_admins where user_id=$1',[admin]);
    await assert.rejects(list(),{code:'42501'});
    await db.query('insert into public.app_admins values($1)',[admin]);
    await assert.rejects(list('','invalid'),{code:'22023'});
    await assert.rejects(moderate('balance','hide',person(3),past),{code:'P0002'});
    assert.equal(await value(`select relrowsecurity as value from pg_class where oid='ojjuda_admin_internal.pajang_balance_moderation'::regclass`),true);
    const options=await value(`select reloptions as value from pg_class where oid='pajang_private.visible_balance_votes'::regclass`);
    assert.ok(options.includes('security_invoker=true'));
    assert.ok(options.includes('security_barrier=true'));
    for(const role of ['anon','authenticated','service_role'])for(const table of [
      'ojjuda_admin_internal.pajang_balance_moderation','pajang_private.visible_balance_votes'])
      assert.equal(await value('select has_table_privilege($1,$2,\'select\') as value',[role,table]),false);
    assert.equal(await value(`select prosecdef as value from pg_proc
      where oid='public.admin_pajang_answers_with_choices(text,text,integer,integer)'::regprocedure`),false);
  });

  await t.test('hides public reasons, counts, compatibility and signal targets while preserving own stored choices',async()=>{
    assert.equal((await feed()).total,2);
    assert.equal((await state()).total,3);
    assert.equal((await day(past)).items.length,3);
    assert.equal((await member('pajang_match_of',[person(2)])).common,2);
    await moderate('balance','hide',person(2),past);
    await moderate('balance','hide',person(2),today);
    await moderate('balance','hide',person(4),today);
    const hidden=await list('','hidden');
    assert.equal(hidden.total_count,3);
    assert.ok(hidden.items.every(row=>row.content_kind==='balance'&&row.reason==='운영 검토 결과'&&row.hidden_at));
    assert.equal((await feed()).total,0);
    const current=await state();
    assert.equal(current.total,1);
    assert.equal(current.same.count,0);
    assert.equal(current.choices.reduce((n,c)=>n+c.count,0),1);
    const legacy=await value('select pajang_private.balance_state($1,$2::date) as value',[person(1),today]);
    assert.equal(legacy.total,1);
    assert.equal(legacy.same.count,0);
    const old=await day(past);
    assert.equal(old.kind,'mixed');
    assert.equal(old.items.length,2);
    assert.equal(old.items.find(row=>row.id===person(2)).kind,'question');
    assert.equal((await day(today)).items.length,1);
    const deck=await member('pajang_pick_days',[365]);
    assert.equal(deck.items.find(row=>row.day===today).answers,0);
    assert.equal(deck.items.find(row=>row.day===past).answers,1);
    assert.deepEqual(await member('pajang_match_of',[person(2)]),{percent:null,common:0,agree:0});
    const active=await member('pajang_match_people',['all','latest',0,30]);
    assert.equal(active.items.find(row=>row.id===person(2)).activity.kind,'answer');
    assert.equal(active.items.some(row=>row.id===person(4)),false);
    assert.equal(await value('select pajang_private.recent_member($1,30) as value',[person(4)]),false);
    await assert.rejects(member('pajang_balance_signal',[person(2),today,'am','']),{code:'42501'});
    await assert.rejects(member('pajang_match_signal',[person(4),'',30]),{code:'42501'});
    const own=await member('pajang_balance_day',[today,'am'],adult2);
    assert.equal(own.mine.reason,'가려질 오늘 선택 이유');
    const ownPast=await member('pajang_past_questions',[null],adult2);
    const answered=ownPast.items.find(row=>row.day===past&&row.slot==='am');
    assert.equal(answered.answered,true);
    assert.equal(answered.myChoice,1);
    assert.deepEqual(await originals(),originalRows);
  });

  await t.test('keeps answer and balance moderation independent, idempotent and audited',async()=>{
    const beforeCount=await value('select count(*)::int as value from public.admin_log');
    await moderate('balance','hide',person(2),past,'다시 검토한 사유');
    assert.equal(await value('select count(*)::int as value from public.admin_log'),beforeCount);
    assert.equal((await list(person(2),'hidden')).items.find(row=>row.day===past).reason,'운영 검토 결과');
    await moderate('answer','hide',person(2),past);
    await moderate('balance','restore',person(2),past);
    assert.deepEqual((await list(person(2),'hidden')).items.map(row=>[row.day,row.content_kind]),
      [[today,'balance'],[past,'question']]);
    const old=await day(past);
    assert.equal(old.items.find(row=>row.id===person(2)).kind,'balance');
    await moderate('answer','restore',person(2),past);
    await moderate('balance','restore',person(2),today);
    await moderate('balance','restore',person(4),today);
    assert.equal((await list('','hidden')).total_count,0);
    assert.equal((await feed()).total,2);
    assert.equal((await day(past)).items.length,3);
    assert.deepEqual(await originals(),originalRows);
    const log=await value(`select jsonb_agg(jsonb_build_object('target',target,'detail',detail)) as value
      from public.admin_log where action='pajang_balance_restore'`);
    assert.ok(log.every(row=>row.target.startsWith('pajang:balance:')&&row.detail.kind==='balance'&&!row.detail.hidden));
    assert.ok(log.every(row=>!Object.hasOwn(row.detail,'body')));
  });

  await t.test('returns the live catalog labels in the feed and both date-window APIs',async()=>{
    const choices=['새 보기 하나','새 보기 둘','새 보기 셋','새 보기 넷'];
    // Fixture catalog data differs from the static bundle, to prove that these
    // member payloads read the database. Editing permissions are tested separately.
    await db.query('update pajang_private.balance_catalog set prompt=$1,choices=$2 where question_index=335',
      ['DB에서 읽은 오늘 선택 질문',choices]);
    const question=(await feed()).question;
    assert.equal(question.index,335);
    assert.equal(question.prompt,'DB에서 읽은 오늘 선택 질문');
    assert.deepEqual(question.choices,choices);
    assert.deepEqual(question,(await state()).question);
    const picked=await day(today);
    assert.deepEqual(picked.windows.find(row=>row.kind==='balance').choiceLabels,choices);
    assert.deepEqual(picked.questions,picked.windows);
    const deck=await member('pajang_pick_days',[365]);
    assert.deepEqual(deck.items.find(row=>row.day===today).windows.find(row=>row.kind==='balance').choiceLabels,choices);
    assert.equal((await list(person(2))).items.find(row=>row.day===today).choice_label,choices[1]);
  });

  await t.test('keeps masking and raw edits while a hidden vote stays out of public reads',async()=>{
    await moderate('balance','hide',person(2),today);
    const result=await member('pajang_balance_vote',[today,'am',2,false,' 금칙 이유 '],adult2);
    assert.equal(result.mine.reason,'❤️❤️ 이유');
    const stored=await value(`select reason as value from pajang_private.balance_votes
      where member=$1 and day=$2 and slot='am'`,[person(2),today]);
    assert.equal(stored,'❤️❤️ 이유');
    assert.equal((await feed()).items.some(row=>row.id===person(2)),false);
    const hidden=(await list(person(2),'hidden')).items[0];
    assert.equal(hidden.body,'❤️❤️ 이유');
    assert.equal(hidden.choice,2);
    await moderate('balance','restore',person(2),today);
    assert.equal((await feed()).items.find(row=>row.id===person(2)).reason,'❤️❤️ 이유');
  });

  await t.test('preserves existing guards and grants and changes only the audited public read sources',async()=>{
    assert.deepEqual(await attributes(),aclBefore);
    for(const signature of unchanged)assert.equal(await definition(signature),before.get(signature),signature);
    for(const [index,signature] of signatures.entries()){
      const source=await definition(signature);
      assert.match(source,/pajang_private\.visible_balance_votes/);
      const raw=[...source.matchAll(/\b(?:from|join)\s+pajang_private\.balance_votes\b/g)].length;
      assert.equal(raw,index<6?1:0,signature);
    }
    await assert.rejects(member('pajang_balance_day',['2025-12-01','am']),{code:'22023'});
    await assert.rejects(member('pajang_pick_day',['2025-12-01','am','all','all','latest',0]),{code:'22023'});
    await assert.rejects(member('pajang_balance_vote',[today,'am',4,false,'']),{code:'22023'});
    assert.equal(await value(`select pajang_private.answer_is_visible(date '2026-11-17','pm',true,
      date '2026-12-25','pm',30::smallint,${Date.parse('2026-11-17T01:00:00Z')}) as value`),false);
    assert.equal(await value(`select pajang_private.answer_is_visible(date '2026-11-17','pm',true,
      date '2026-12-25','pm',365::smallint,${Date.parse('2026-11-17T01:00:00Z')}) as value`),true);
  });
});
