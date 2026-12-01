const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {fixture}=require('./fixtures/pajang-balance-moderation-fixture.cjs');
const directory=path.join(__dirname,'../supabase/migrations');
const migration=suffix=>fs.readFileSync(path.join(directory,
  fs.readdirSync(directory).find(name=>name.endsWith(suffix))),'utf8');
// Model a transaction clock separately from a wall clock, including midnight
// after a request has begun. The real function bodies otherwise stay intact.
const clock=sql=>sql.replaceAll('clock_timestamp()','public.pajang_moderation_test_now()')
  .replace(/\bnow\(\)/g,'public.pajang_deletion_transaction_now()');
const deletion=migration('_pajang_balance_question_deletion.sql');
const pageLoading=migration('_pajang_admin_catalog_page_loading.sql');

async function setup(t,{apply=true,optimize=true}={}) {
  const f=await fixture(t);
  const {db,as,rpc,admin,value}=f;
  await db.exec(`
    create function public.pajang_deletion_transaction_now() returns timestamptz language sql stable as $$
      select coalesce(nullif(current_setting('test.transaction_now',true),'')::timestamptz,
        public.pajang_moderation_test_now()) $$;
    create sequence pajang_private.admin_question_id start with 1000000;
    alter table pajang_private.question_edits alter column delivery_id
      set default nextval('pajang_private.admin_question_id');
  `);
  const old=migration('_pajang_admin_question_catalog.sql');
  await db.exec(clock(old.slice(old.indexOf('create function ojjuda_admin_internal.pajang_question_list'))));
  await db.exec(clock(migration('_pajang_admin_balance_catalog.sql')));
  await db.exec(clock(migration('_pajang_balance_moderation.sql')));
  if(apply){
    await db.exec(clock(deletion));
    if(optimize)await db.exec(clock(pageLoading));
  }
  const at=instant=>db.query("select set_config('test.now',$1,false)",[instant]);
  const list=(day='2026-12-01',kind='balance',search='')=>as(admin,
    ()=>rpc('public.admin_pajang_question_list_filtered',[search,0,day,kind]));
  const remove=(index,revision=0)=>as(admin,()=>rpc('public.admin_pajang_balance_question_delete',[index,revision]));
  const edit=(index,revision,prompt='미래 질문 수정')=>as(admin,
    ()=>rpc('public.admin_pajang_balance_question_write',[index,revision,prompt,['예시 하나','예시 둘','예시 셋']]));
  const mapped=day=>value('select pajang_private.pajang_balance_index($1) as value',[day]);
  const question=(day,slot)=>value('select pajang_private.question_for_window($1,$2) as value',[day,slot]);
  return {...f,at,list,remove,edit,mapped,question};
}

test('soft deletion preserves the unchanged rotation and restricts its new RPC to administrators',async t=>{
  const f=await setup(t,{apply:false});
  const indexes=()=>f.value(`select jsonb_agg(pajang_private.pajang_balance_index(date '2026-11-30'+n) order by n) as value
    from generate_series(0,730) n`);
  const original=await indexes();
  await f.db.exec(clock(deletion));
  await f.db.exec(clock(pageLoading));
  assert.deepEqual(await indexes(),original);
  assert.equal(await f.mapped(null),null);
  assert.equal(await f.value("select provolatile as value from pg_proc where oid='pajang_private.pajang_balance_index(date)'::regprocedure"),'s');
  const result=await f.list();
  assert.equal(result.total,365);
  assert.ok(result.items.every(i=>i.deleted===false && i.deletable===true && i.delete_block_reason===null));
  const current=result.calendar.find(w=>w.kind==='balance').item;
  assert.equal(current.editable,false); assert.equal(current.deletable,true);
  const ordinary=await f.list('2026-12-01','question');
  assert.equal(ordinary.total,14);
  assert.ok(ordinary.items.every(i=>i.deleted===false && i.deletable===true));
  for(const name of ['public.admin_pajang_balance_question_delete','ojjuda_admin_internal.pajang_balance_question_delete']) {
    await assert.rejects(f.as(f.adult,()=>f.rpc(name,[1,0])),{code:'42501'});
    await assert.rejects(f.as(null,()=>f.rpc(name,[1,0]),'anon'),{code:'42501'});
  }
  for(const args of [[0,0],[366,0],[null,0],[1,null],[1,-1]])
    await assert.rejects(f.as(f.admin,()=>f.rpc('public.admin_pajang_balance_question_delete',args)),{code:'22023'});
  await assert.rejects(f.remove(1,9),{code:'PT409'});
  assert.equal(await f.value('select count(*)::int as value from public.admin_log'),0);
  for(const role of ['anon','service_role'])assert.equal(await f.value(
    "select has_function_privilege($1,'public.admin_pajang_balance_question_delete(integer,integer)','execute') as value",[role]),false);
  assert.equal(await f.value("select has_function_privilege('authenticated','pajang_private.protect_balance_question_deletion()','execute') as value"),false);
});

test('used and current questions can be removed while their questions, votes and labels stay intact',async t=>{
  const f=await setup(t);
  const oldQuestion=await f.question('2026-11-30','am');
  const currentQuestion=await f.question('2026-12-01','am');
  const vote=await f.value('select to_jsonb(v) as value from pajang_private.balance_votes v limit 1');
  const row=await f.value('select to_jsonb(c) as value from pajang_private.balance_catalog c where question_index=334');
  assert.equal(await f.remove(334),900334);
  assert.equal(await f.remove(335),900335);
  assert.deepEqual(await f.question('2026-11-30','am'),oldQuestion);
  assert.deepEqual(await f.question('2026-12-01','am'),currentQuestion);
  assert.deepEqual(await f.value('select to_jsonb(v) as value from pajang_private.balance_votes v limit 1'),vote);
  const deleted=await f.value('select to_jsonb(c) as value from pajang_private.balance_catalog c where question_index=334');
  assert.deepEqual(deleted,{...row,revision:1,deleted_from:'2026-12-02'});
  const list=await f.list();
  assert.equal(list.total,363);
  const calendar=list.calendar.find(w=>w.kind==='balance');
  assert.equal(calendar.prompt,currentQuestion.q[0]);
  assert.equal(calendar.item.deleted,true); assert.equal(calendar.item.editable,false); assert.equal(calendar.item.deletable,false);
  assert.match(calendar.item.delete_block_reason,/이미 삭제/);
  assert.equal((await f.list('2026-12-01','balance',oldQuestion.q[0])).total,0);
  const day=await f.as(f.adult,()=>f.rpc('public.pajang_balance_day',['2026-11-30','am']));
  assert.equal(day.questionIndex,334); assert.deepEqual(day.question.choices,oldQuestion.answers);
  const moderated=await f.as(f.admin,()=>f.rpc('public.admin_pajang_answers_with_choices'));
  assert.equal(moderated.items[0].question_index,334);
  assert.equal(moderated.items[0].choice_label,oldQuestion.answers[vote.choice]);
  assert.equal(moderated.items[0].body,vote.reason);
  const logs=await f.value("select jsonb_agg(jsonb_build_object('action',action,'target',target,'detail',detail) order by id) as value from public.admin_log");
  assert.equal(logs.length,2);
  assert.equal(logs[0].action,'pajang_balance_question_delete');
  assert.equal(logs[0].target,'pajang:balance-question:334');
  assert.deepEqual(logs[0].detail,{service:'pajang',kind:'balance_question',index:334,deleted_from:'2026-12-02'});
  await assert.rejects(f.remove(334,0),{code:'PT409'});
  await assert.rejects(f.remove(334,1),{code:'PT409'});
  await assert.rejects(f.edit(334,1),e=>e.code==='PT409' && /삭제된/.test(e.message));
  await f.at('2026-12-10T04:00:00Z');
  await assert.rejects(f.db.exec('update pajang_private.balance_catalog set deleted_from=null where question_index=334'),{code:'22023'});
  await assert.rejects(f.db.exec("update pajang_private.balance_catalog set deleted_from='2026-12-11' where question_index=334"),{code:'22023'});
  assert.deepEqual(await f.question('2026-11-30','am'),oldQuestion);
  assert.equal(await f.value("select deleted_from::text as value from pajang_private.balance_catalog where question_index=334"),'2026-12-02');
  assert.equal(await f.value('select count(*)::int as value from pajang_private.balance_catalog'),365);
});

test('replacement questions reach member APIs and later deletion never remaps an answered replacement',async t=>{
  const f=await setup(t);
  const second=await f.value('select to_jsonb(c) as value from pajang_private.balance_catalog c where question_index=2');
  await f.remove(1);
  assert.equal(await f.mapped('2026-12-02'),2);
  const tomorrow=(await f.list('2026-12-02')).calendar.find(w=>w.kind==='balance');
  assert.equal(tomorrow.item.balanceIndex,2); assert.equal(tomorrow.prompt,second.prompt);
  await f.at('2026-12-02T04:00:00Z');
  const vote=await f.as(f.adult,()=>f.rpc('public.pajang_balance_vote',['2026-12-02','pm',1,false,'대체 질문에 남긴 이유']));
  assert.equal(vote.questionIndex,2); assert.equal(vote.question.prompt,second.prompt);
  assert.deepEqual(vote.question.choices,second.choices);
  const feed=await f.as(f.adult,()=>f.rpc('public.pajang_balance_feed',['all','all','latest',0,'pm']));
  assert.equal(feed.questionIndex,2); assert.deepEqual(feed.question.choices,second.choices);
  const page=await f.as(f.adult,()=>f.rpc('public.pajang_pick_day',['2026-12-02','pm','all','all','latest',0]));
  assert.equal(page.windows.find(w=>w.kind==='balance').questionIndex,2);
  assert.deepEqual(page.windows.find(w=>w.kind==='balance').choiceLabels,second.choices);
  await f.remove(2);
  assert.equal(await f.mapped('2026-12-02'),2);
  assert.equal(await f.mapped('2026-12-03'),3);
  // A future untouched replacement remains editable until the day it is exposed.
  await f.edit(3,0,'다음 대체 질문');
  assert.equal((await f.question('2026-12-03','am')).q[0],'다음 대체 질문');
  await f.at('2026-12-03T04:00:00Z');
  const past=await f.as(f.adult,()=>f.rpc('public.pajang_balance_day',['2026-12-02','pm']));
  assert.equal(past.questionIndex,2); assert.deepEqual(past.question.choices,second.choices);
  assert.equal(past.mine.choice,1); assert.equal(past.mine.reason,'대체 질문에 남긴 이유');
  assert.equal(await f.value("select question_index as value from pajang_private.balance_votes where day='2026-12-02'"),2);
  const oldCalendar=(await f.list('2026-12-02')).calendar.find(w=>w.kind==='balance').item;
  assert.equal(oldCalendar.balanceIndex,2); assert.equal(oldCalendar.deleted,true);
  const current=await f.as(f.adult,()=>f.rpc('public.pajang_balance_day',['2026-12-03','am']));
  assert.equal(current.questionIndex,3); assert.equal(current.question.prompt,'다음 대체 질문');
});

test('an early replacement stays locked on the following morning before its original first publication',async t=>{
  const f=await setup(t);
  for(const index of [2,3,4])await f.remove(index);
  await f.at('2026-12-03T01:00:00Z'); // Seoul 10:00: index 5 already replaces index 2.
  assert.equal(await f.mapped('2026-12-03'),5);
  const published=await f.question('2026-12-03','am');
  assert.equal(await f.value('select count(*)::int as value from pajang_private.balance_votes where question_index=5'),0);
  await assert.rejects(f.edit(5,0),{code:'PT409'});
  await f.at('2026-12-04T01:00:00Z'); // Its next balance slot is PM, but yesterday is already history.
  assert.equal(await f.mapped('2026-12-04'),5);
  await assert.rejects(f.edit(5,0),{code:'PT409'});
  assert.deepEqual(await f.question('2026-12-03','am'),published);
  const future=(await f.list('2026-12-04')).calendar.find(w=>w.kind==='balance').item;
  assert.equal(future.balanceIndex,5); assert.equal(future.editable,false); assert.equal(future.deletable,true);
});

test('deleted indices wrap within 1..365 and competing final deletions leave one valid question',async t=>{
  const f=await setup(t);
  await f.remove(365);
  assert.equal(await f.mapped('2027-12-01'),1);
  await f.remove(1);
  assert.equal(await f.mapped('2027-12-01'),2);
  assert.equal((await f.question('2027-12-01','pm')).balanceIndex,2);
  // Seed a local near-empty catalog to exercise the last-question guard without
  // calling hundreds of deletion RPCs. No production data is involved.
  await f.db.exec("update pajang_private.balance_catalog set deleted_from='2026-12-02' where question_index not in (2,3) and deleted_from is null");
  await f.db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:f.admin})]);
  await f.db.exec('set role authenticated');
  let results;
  try {
    results=await Promise.allSettled([
      f.rpc('public.admin_pajang_balance_question_delete',[2,0]),
      f.rpc('public.admin_pajang_balance_question_delete',[3,0])
    ]);
  } finally {await f.db.exec('reset role');}
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  const rejected=results.find(r=>r.status==='rejected');
  assert.equal(rejected.reason.code,'22023'); assert.match(rejected.reason.message,/하나 이상/);
  const remaining=await f.value('select question_index as value from pajang_private.balance_catalog where deleted_from is null');
  assert.ok([2,3].includes(remaining));
  assert.equal(await f.value('select count(*)::int as value from pajang_private.balance_catalog where deleted_from is null'),1);
  const only=await f.list();
  assert.equal(only.total,1); assert.equal(only.items[0].deletable,false);
  assert.match(only.items[0].delete_block_reason,/하나 이상/);
  assert.equal(await f.mapped('2026-12-02'),remaining);
  assert.equal(await f.mapped('2027-12-01'),remaining);
  assert.equal(await f.mapped('2028-12-01'),remaining);
  assert.equal(await f.value('select count(*)::int as value from pajang_private.balance_catalog'),365);
});

test('effective deletion uses the post-wait Seoul wall clock rather than the transaction start',async t=>{
  const f=await setup(t);
  await f.db.exec('begin');
  await f.db.exec("set local test.transaction_now='2026-12-01T14:59:58Z'; set local test.now='2026-12-01T15:00:01Z'");
  // A transaction began before midnight and resumed on 12/02 in Seoul.
  await f.remove(1);
  assert.equal(await f.value("select deleted_from::text as value from pajang_private.balance_catalog where question_index=1"),'2026-12-03');
  assert.equal(await f.mapped('2026-12-02'),1);
  assert.equal(await f.mapped('2026-12-03'),2);
  await f.db.exec('rollback');
  assert.equal(await f.value('select deleted_from as value from pajang_private.balance_catalog where question_index=1'),null);
  assert.equal(await f.value('select count(*)::int as value from public.admin_log'),0);
});

test('catalog pages preserve every response while evaluating guards only for visible items',async t=>{
  const f=await setup(t,{optimize:false});
  // Match the current production scale: 1,944 general + 365 choice questions.
  await f.db.exec(`insert into pajang_private.personality_question_catalog(id,ordinal,category,prompt,samples)
    select 600000+n,10000+n,'communication','페이지 성능 확인 일반 질문 '||n,array['첫째','둘째','셋째']
    from generate_series(1,1930) n`);
  const request=args=>f.as(f.admin,()=>f.rpc('public.admin_pajang_question_list_filtered',args));
  const cases=[
    ['',0,'2026-12-01','balance'],['',360,'2026-12-01','balance'],
    ['',0,'2026-12-01','question'],['',0,'2026-12-01','all'],
    ['페이지 성능 확인 일반 질문 19',0,'2026-12-02','question'],
    ['없는 검색 문구',0,'2026-12-01','all'],['',9999,'2026-12-01','balance'],
    ['',0,'2026-11-17','all']
  ];
  const original=[];
  const beforeStart=performance.now();
  original.push(await request(cases[0]));
  const beforeMs=performance.now()-beforeStart;
  for(const args of cases.slice(1))original.push(await request(args));
  assert.equal(original[3].total,2309);
  assert.ok(original[7].calendar.every(w=>w.item===null));
  const oldList=await f.value("select pg_get_functiondef('ojjuda_admin_internal.pajang_question_list_filtered(text,integer,date,text)'::regprocedure) as value");
  const helper=await f.value("select pg_get_functiondef('pajang_private.balance_question_edit_block(integer,timestamptz)'::regprocedure) as value");
  await f.db.exec(helper.replace('pajang_private.balance_question_edit_block(',
    'pajang_private.uncounted_balance_question_edit_block('));
  await f.db.exec(`create or replace function pajang_private.balance_question_edit_block(p_index integer,p_now timestamptz)
    returns text language plpgsql stable strict set search_path='' as $$
    begin
      perform set_config('test.catalog_guard_calls',(coalesce(nullif(current_setting('test.catalog_guard_calls',true),''),'0')::integer+1)::text,false);
      return pajang_private.uncounted_balance_question_edit_block(p_index,p_now);
    end; $$`);
  const measured=async args=>{
    await f.db.exec("select set_config('test.catalog_guard_calls','0',false)");
    const result=await request(args);
    const calls=await f.value("select current_setting('test.catalog_guard_calls')::integer as value");
    return {result,calls};
  };
  const previous=await measured(cases[0]);
  assert.ok(previous.calls>=365);
  await f.db.exec(clock(pageLoading));
  let firstCalls;
  for(let n=0;n<cases.length;n++){
    const next=await measured(cases[n]);
    assert.deepEqual(next.result,original[n],JSON.stringify(cases[n]));
    assert.ok(next.calls<=32,`guard calls ${next.calls} for ${JSON.stringify(cases[n])}`);
    if(n===0){firstCalls=next.calls;assert.equal(next.calls,31);}
    if(n===2)assert.equal(next.calls,1);
  }
  await f.db.exec(helper);
  const afterStart=performance.now();
  assert.deepEqual(await request(cases[0]),original[0]);
  const afterMs=performance.now()-afterStart;
  // Deleted history remains present in calendar.item while list totals exclude it.
  await f.remove(335);await f.remove(1);
  await f.db.exec(oldList);
  const historical=await request(['',0,'2026-12-01','balance']);
  const replacement=await request(['',0,'2026-12-02','balance']);
  await f.db.exec(clock(pageLoading));
  assert.deepEqual(await request(['',0,'2026-12-01','balance']),historical);
  assert.deepEqual(await request(['',0,'2026-12-02','balance']),replacement);
  assert.equal(historical.calendar[0].item.deleted,true);
  assert.equal(replacement.calendar[1].item.balanceIndex,2);
  assert.equal(historical.total,363);
  await assert.rejects(f.as(f.adult,()=>f.rpc('public.admin_pajang_question_list_filtered',cases[0])),{code:'42501'});
  await assert.rejects(f.as(null,()=>f.rpc('public.admin_pajang_question_list_filtered',cases[0]),'anon'),{code:'42501'});
  t.diagnostic(`1,944+365 rows: guard calls ${previous.calls} -> ${firstCalls}; local first-page wall time ${beforeMs.toFixed(1)}ms -> ${afterMs.toFixed(1)}ms`);
});
