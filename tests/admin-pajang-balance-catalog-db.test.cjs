const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {fixture, adult, adult2, person} = require('./fixtures/pajang-two-windows-fixture.cjs');

const directory = path.join(__dirname,'../supabase/migrations');
const migration = suffix => fs.readFileSync(path.join(directory,
  fs.readdirSync(directory).find(name=>name.endsWith(suffix))),'utf8');
const catalogMigration = migration('_pajang_admin_balance_catalog.sql');
const oldCatalog = migration('_pajang_admin_question_catalog.sql');
// Only the clock changes: all resolver, balance and admin function bodies below
// are the real migrations, including both December window migrations.
const clock = sql => sql.replace(/\b(?:now|clock_timestamp)\(\)/g,'public.test_now()');
const choices = ['첫 번째 선택','두 번째 선택','세 번째 선택','네 번째 선택'];
const key = n => '40000000-0000-4000-8000-'+String(n).padStart(12,'0');

async function setup(t,{apply=true}={}) {
  const db = await fixture(t);
  await db.exec(`
    create function public.test_now() returns timestamptz language sql stable as $$
      select coalesce(nullif(current_setting('test.now',true),''),'2026-12-01T06:00:00Z')::timestamptz $$;
    create table public.app_admins(user_id uuid primary key);
    insert into public.app_admins values('${adult}');
    alter table public.app_admins enable row level security;
    grant select on public.app_admins to authenticated;
    create policy app_admins_self on public.app_admins for select to authenticated using(user_id=auth.uid());
    create function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$
      select exists(select from public.app_admins where user_id=auth.uid()) $$;
    grant usage on schema ojjuda_admin_internal to authenticated;
    create sequence pajang_private.admin_question_id start with 1000000;
    alter table pajang_private.question_edits alter column delivery_id
      set default nextval('pajang_private.admin_question_id');
  `);
  const functions = (await db.query(`select pg_get_functiondef(p.oid) as sql
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in ('public','pajang_private') and p.prokind='f'
      and (p.prosrc like '%now()%' or p.prosrc like '%clock_timestamp()%')`)).rows;
  for (const {sql} of functions) await db.exec(clock(sql));
  await db.exec(clock(oldCatalog.slice(oldCatalog.indexOf('create function ojjuda_admin_internal.pajang_question_list'))));
  if (apply) await db.exec(clock(catalogMigration));
  const query = async(sql,args=[]) => (await db.query(sql,args)).rows[0]?.value;
  const asUser = async(id=adult,role='authenticated') => {
    await db.exec('reset role');
    await db.query('select set_config($1,$2,false)',['request.jwt.claims',JSON.stringify(id ? {sub:id} : {})]);
    await db.exec(`set role ${role}`);
  };
  const at = instant => db.query('select set_config($1,$2,false)',['test.now',instant]);
  const list = (kind='all',search='',offset=0,day='2026-12-02') => query(
    'select public.admin_pajang_question_list_filtered($1,$2,$3,$4) as value',[search,offset,day,kind]);
  const edit = (index,revision,prompt,samples=choices) => query(
    'select public.admin_pajang_balance_question_write($1,$2,$3,$4) as value',[index,revision,prompt,samples]);
  const write = (action,id,revision,prompt,day,slot,creationKey=null) => query(
    'select public.admin_pajang_question_write($1,$2,$3,$4,$5,$6,$7,$8) as value',
    [action,id,revision,prompt,choices.slice(0,3),day,slot,creationKey]);
  const window = (day,slot) => query('select pajang_private.question_for_window($1,$2) as value',[day,slot]);
  return {db,query,asUser,at,list,edit,write,window};
}

test('catalog RPCs keep old clients working and expose all 365 choice questions with server permissions',async t=>{
  const f = await setup(t);
  await f.asUser();
  const all = await f.list();
  const legacy = await f.query("select public.admin_pajang_question_list('',0,'2026-12-02') as value");
  assert.equal(all.total,379); // 14 fixture questions + the real 365-row catalog.
  const balance = await f.list('balance');
  const ordinary = await f.list('question');
  assert.deepEqual(legacy,ordinary);
  assert.equal(balance.total,365); assert.equal(ordinary.total,14);
  assert.equal(balance.items.length,30);
  assert.ok(balance.items.every(i=>i.content_kind==='balance' && i.id===900000+i.balanceIndex));
  assert.ok(balance.items.every(i=>[3,4].includes(i.samples.length) && i.revision===0));
  assert.ok(balance.items.every(i=>['가치관','심리'].includes(i.kind)));
  assert.ok(ordinary.items.every(i=>i.content_kind==='question' && i.samples.length===3));
  const page2 = await f.list('balance','',30);
  assert.equal(page2.total,365);
  assert.equal(page2.items.length,30);
  assert.equal(new Set([...balance.items,...page2.items].map(i=>i.id)).size,60);
  const match = await f.list('balance',balance.items[0].prompt);
  assert.equal(match.total,1); assert.equal(match.items[0].id,balance.items[0].id);
  assert.deepEqual(balance.calendar.map(w=>w.kind),['question','balance']);
  assert.equal(balance.calendar[0].item.content_kind,'question');
  assert.equal(balance.calendar[1].item.balanceIndex,1);
  assert.equal(balance.calendar[1].item.editable,true);
  assert.equal(balance.calendar[1].item.edit_block_reason,null);
  // Calendar is complete even when the list is filtered to the other kind.
  assert.deepEqual(ordinary.calendar,balance.calendar);
  const today = await f.list('all','',0,'2026-12-01');
  assert.equal(today.calendar[0].kind,'balance');
  assert.equal(today.calendar[0].item.balanceIndex,335);
  assert.equal(today.calendar[0].item.editable,false);
  assert.match(today.calendar[0].item.edit_block_reason,/이미 공개/);
  await assert.rejects(f.list('bogus'),e=>e.code==='22023');
  await assert.rejects(f.list('all','',-1),e=>e.code==='22023');
  await assert.rejects(f.list('all','',0,'infinity'),e=>e.code==='22023');

  await f.asUser(adult2);
  for (const read of [()=>f.list(),()=>f.query("select public.admin_pajang_question_list('',0,null) as value")])
    await assert.rejects(read(),e=>e.code==='42501');
  await assert.rejects(f.edit(1,0,'일반 회원의 변경'),e=>e.code==='42501');
  await assert.rejects(f.write('add',null,null,'일반 회원의 예약','2026-12-02','am',key(1)),e=>e.code==='42501');
  await f.asUser(null,'anon');
  await assert.rejects(f.list(),e=>e.code==='42501');
  await assert.rejects(f.edit(1,0,'비로그인 변경'),e=>e.code==='42501');
  await f.db.exec('reset role');
  assert.equal(await f.query(`select count(*)::int as value from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='admin_pajang_question_list'`),1);
  for (const signature of ['public.admin_pajang_question_list_filtered(text,integer,date,text)',
    'public.admin_pajang_balance_question_write(integer,integer,text,text[])']) {
    assert.equal(await f.query("select has_function_privilege('authenticated',$1,'execute') as value",[signature]),true);
    assert.equal(await f.query("select has_function_privilege('anon',$1,'execute') as value",[signature]),false);
  }
  assert.equal(await f.query(`select has_function_privilege('authenticated',
    'pajang_private.balance_question_edit_block(integer,timestamptz)','execute') as value`),false);
});

test('the real alternating schedule reproduces an ignored reservation and the new guard prevents it',async t=>{
  const f = await setup(t,{apply:false});
  await f.asUser();
  await f.db.exec('begin');
  const ignored = await f.write('add',null,null,'수정 전 조용히 무시되는 예약','2026-12-02','pm',key(10));
  const before = await f.query("select public.admin_pajang_question_list('',0,'2026-12-02') as value");
  assert.equal(before.items.find(i=>i.id===ignored).prompt,'수정 전 조용히 무시되는 예약');
  assert.notEqual(before.calendar[1].prompt,'수정 전 조용히 무시되는 예약');
  assert.equal(before.calendar[1].item,null);
  await f.db.exec('rollback');
  await f.db.exec('reset role');
  await f.db.exec(clock(catalogMigration));
  await f.asUser();
  await assert.rejects(f.write('add',null,null,'무시되지 않고 거절할 예약','2026-12-02','pm',key(11)),
    e=>e.code==='22023' && /선택 질문 시간/.test(e.message));
  assert.equal((await f.list('question','무시되지 않고')).total,0);

  const id = await f.write('add',null,null,'정상 일반 질문 예약','2026-12-02','am',key(12));
  assert.equal(await f.write('add',null,null,'정상 일반 질문 예약','2026-12-02','am',key(12)),id);
  let calendar = (await f.list()).calendar;
  assert.equal(calendar[0].item.id,id); assert.equal(calendar[0].prompt,'정상 일반 질문 예약');
  await assert.rejects(f.write('edit',id,1,'선택 시간으로 이동','2026-12-02','pm'),e=>e.code==='22023');
  await assert.rejects(f.write('edit',id,0,'오래된 편집','2026-12-03','pm'),e=>e.code==='PT409');
  await f.write('edit',id,1,'다음 일반 질문으로 이동','2026-12-03','pm');
  calendar = (await f.list('all','',0,'2026-12-03')).calendar;
  assert.equal(calendar[1].item.id,id); assert.equal(calendar[1].item.revision,2);
  assert.equal(calendar[1].prompt,'다음 일반 질문으로 이동');
  await assert.rejects(f.write('delete',id,1,null,null,null),e=>e.code==='PT409');
  await f.write('delete',id,2,null,null,null);
  assert.equal((await f.list('question','다음 일반 질문으로 이동')).total,0);
  assert.equal((await f.list('question')).total,14);
});

test('future catalog edits reach the actual question resolver and balance day; stale editors lose safely',async t=>{
  const f = await setup(t);
  await f.asUser();
  const samples = ['편집한 선택 하나','편집한 선택 둘','편집한 선택 셋','편집한 선택 넷'];
  assert.equal(await f.edit(1,0,'미래에 출제할 선택 질문',samples),900001);
  const item = (await f.list('balance','미래에 출제할 선택 질문')).items[0];
  assert.equal(item.revision,1); assert.deepEqual(item.samples,samples); assert.equal(item.editable,true);
  await assert.rejects(f.edit(1,0,'다른 편집자의 오래된 저장',samples),e=>e.code==='PT409');
  const calendar = (await f.list()).calendar[1];
  assert.equal(calendar.prompt,item.prompt); assert.deepEqual(calendar.item.samples,samples);
  await f.db.exec('reset role');
  const future = await f.window('2026-12-02','pm');
  assert.equal(future.q[0],item.prompt); assert.deepEqual(future.answers,samples);
  assert.equal(future.balanceIndex,1); assert.equal(future.kind,'balance');
  await f.at('2026-12-02T06:00:00Z');
  await f.asUser();
  const day = await f.query("select public.pajang_balance_day('2026-12-02','pm') as value");
  assert.equal(day.question.prompt,item.prompt); assert.deepEqual(day.question.choices,samples);
  assert.equal(day.questionIndex,1);
  const published = (await f.list('balance',item.prompt)).items[0];
  assert.equal(published.editable,false); assert.match(published.edit_block_reason,/이미 공개/);
  await assert.rejects(f.edit(1,1,'공개 후 변경',samples),e=>e.code==='PT409');
  await f.at('2026-12-03T06:00:00Z');
  const historical = await f.query("select public.pajang_balance_day('2026-12-02','pm') as value");
  assert.deepEqual(historical.question,day.question);
});

test('published, voted and skipped question meanings stay fixed and malformed edits have no effect',async t=>{
  const f = await setup(t);
  const oldVote = await f.query("select to_jsonb(v) as value from pajang_private.balance_votes v where question_index=334");
  const current = await f.window('2026-12-01','am');
  await f.asUser();
  await assert.rejects(f.edit(334,0,'지난 투표 질문 변경'),e=>e.code==='PT409');
  // Index 335 has no vote: publication alone is enough to protect open screens.
  await assert.rejects(f.edit(335,0,'응답 없는 현재 질문 변경'),e=>e.code==='PT409');
  await f.db.exec('reset role');
  assert.deepEqual(await f.window('2026-12-01','am'),current);
  assert.deepEqual(await f.query("select to_jsonb(v) as value from pajang_private.balance_votes v where question_index=334"),oldVote);
  // Artificial future rows test the independent history guard, including skips.
  await f.db.query(`insert into pajang_private.balance_votes(day,slot,member,question_index,choice,skipped,reason)
    values('2026-12-10','pm',$1,9,1,false,'의미를 지킬 선택'),('2026-12-11','am',$1,10,null,true,'')`,[person(1)]);
  await f.asUser();
  for (const index of [9,10]) await assert.rejects(f.edit(index,0,'기록이 있는 미래 질문 '+index),
    e=>e.code==='PT409' && /기록/.test(e.message));
  const invalid = [[],['둘뿐','보기'],['중복','중복','다른 값'],['a','b',null],['a','b',' '],
    ['a','b','c','d','e'],['a','b','x'.repeat(221)]];
  for (const samples of invalid) await assert.rejects(f.edit(2,0,'유효성 검증',samples),e=>e.code==='22023');
  await assert.rejects(f.edit(2,0,' '.repeat(2)),e=>e.code==='22023');
  await assert.rejects(f.edit(2,0,'x'.repeat(221)),e=>e.code==='22023');
  await assert.rejects(f.edit(0,0,'범위 밖 질문'),e=>e.code==='22023');
  await assert.rejects(f.edit(2,null,'버전 없는 질문'),e=>e.code==='22023');
  // Three-choice rows remain valid and the response contract preserves the count.
  assert.equal(await f.edit(2,0,'세 가지로 답하는 미래 질문',[' 첫째 ','둘째','셋째']),900002);
  const edited = (await f.list('balance','세 가지로 답하는 미래 질문')).items[0];
  assert.deepEqual(edited.samples,['첫째','둘째','셋째']); assert.equal(edited.revision,1);
  await assert.rejects(f.edit(3,0,edited.prompt),e=>e.code==='22023');
  await f.db.exec('reset role');
  assert.equal(await f.query('select revision as value from pajang_private.balance_catalog where question_index=3'),0);
  assert.equal(await f.query('select count(*)::int as value from pajang_private.balance_votes'),3);
});

test('member voting validates edited three- and four-choice catalogs and keeps masking and skips',async t=>{
  const f = await setup(t);
  await f.asUser();
  await f.edit(1,0,'보기 셋인 내일 질문',choices.slice(0,3));
  await f.edit(2,0,'보기 넷인 다음 질문',choices);
  await f.at('2026-12-02T06:00:00Z');
  const vote = (day,slot,choice,skip=false,reason='') => f.query(
    'select public.pajang_balance_vote($1,$2,$3,$4,$5) as value',[day,slot,choice,skip,reason]);
  await assert.rejects(vote('2026-12-02','pm',3),e=>e.code==='22023');
  await assert.rejects(vote('2026-12-02','pm',-1),e=>e.code==='22023');
  await assert.rejects(vote('2026-12-02','pm',null),e=>e.code==='22023');
  assert.deepEqual((await f.query("select public.pajang_balance_day('2026-12-02','pm') as value")).mine,{});
  const chosen = await vote('2026-12-02','pm',2,false,'  금칙 표현  ');
  assert.equal(chosen.mine.choice,2); assert.equal(chosen.mine.reason,'❤️❤️ 표현');
  assert.equal(chosen.question.choices.length,3);
  const skipped = await vote('2026-12-02','pm',null,true,'남기지 않는 이유');
  assert.equal(skipped.mine.skipped,true); assert.equal(skipped.mine.choice,null); assert.equal(skipped.mine.reason,'');
  await f.at('2026-12-03T06:00:00Z');
  const fourth = await vote('2026-12-03','am',3);
  assert.equal(fourth.mine.choice,3); assert.equal(fourth.question.choices.length,4);
  await assert.rejects(vote('2026-12-03','am',4),e=>e.code==='22023');
});
