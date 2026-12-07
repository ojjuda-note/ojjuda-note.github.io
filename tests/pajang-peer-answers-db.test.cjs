const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const {PGlite}=require('@electric-sql/pglite');

const directory=path.join(__dirname,'../supabase/migrations');
const migrationName=fs.readdirSync(directory).find(name=>name.endsWith('_pajang_peer_answers.sql'));
const migration=()=>fs.readFileSync(path.join(directory,migrationName),'utf8');

const account=n=>`00000000-0000-4000-8000-${n.toString(16).padStart(12,'0')}`;
const person=n=>`10000000-0000-4000-8000-${n.toString(16).padStart(12,'0')}`;
const today='2026-12-08';

// The function is executed against the same private shapes the deployed schema
// has (answers keep milliseconds, choices keep a timestamp), so a wrong column
// or a union of mismatched types fails here instead of in production.
const schema=`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;
  create schema pajang_private;
  create table pajang_private.people(id uuid primary key,owner_id uuid,name text,region text,interest text);
  create table pajang_private.answers(person uuid,day date,slot text,question_prompt text,body text,
    at bigint not null,archived boolean not null default false,publication_window_days smallint not null default 365);
  create view pajang_private.visible_answers with (security_invoker=true) as select * from pajang_private.answers;
  create table pajang_private.signals(src uuid,dst uuid);
  create table pajang_private.blocks(src uuid,dst uuid);
  create table pajang_private.balance_votes(day date,slot text,member uuid,question_index integer,
    choice integer,skipped boolean not null default false,reason text not null default '',at timestamptz not null default now());
  create table pajang_private.balance_catalog(question_index integer primary key,prompt text,choices text[]);
  create function pajang_private.clear_pair(a uuid,b uuid) returns boolean language sql stable as $$
    select a<>b and not exists(select from pajang_private.blocks where (src=a and dst=b) or (src=b and dst=a));
  $$;
  create function pajang_private.balance_actor() returns uuid language sql stable as $$select '${person(1)}'::uuid$$;
  create function pajang_private.answer_window(t timestamptz) returns table(day date,slot text,next_at timestamptz)
    language sql stable as $$select date '${today}','pm'::text,timestamptz '${today} 12:00:00+00'$$;
  create function pajang_private.answer_is_visible(answer_day date,answer_slot text,shared_beyond_round boolean,
    current_day date,current_slot text,publication_window_days smallint,answer_at bigint)
    returns boolean language sql immutable as $$
    select answer_day between current_day-364 and current_day
      and ((answer_day=current_day and answer_slot=current_slot)
        or (shared_beyond_round and (answer_day<current_day or (answer_slot='am' and current_slot='pm'))));
  $$;
  insert into pajang_private.people values
    ('${person(1)}','${account(1)}','보리','대전광역시','book'),
    ('${person(2)}','${account(2)}','은하','서울특별시','coffee'),
    ('${person(3)}','${account(3)}','단비','부산광역시','walk'),
    ('${person(4)}','${account(4)}','하람','대전광역시','vinyl');
  insert into pajang_private.answers values
    ('${person(2)}',date '${today}','pm','오늘의 질문','마음이 정리된 뒤에 이야기해요.',1765150000000,true,365),
    ('${person(2)}',date '2026-12-07','am','지난 질문','하루 더 생각했어요.',1765050000000,false,30),
    ('${person(2)}',date '2025-12-01','pm','너무 오래된 질문','지난해 답변',1764000000000,true,365),
    ('${person(3)}',date '${today}','pm','다른 사람 질문','다른 답변',1765150600000,true,365),
    ('${person(4)}',date '2026-12-05','pm','지난 회차 질문','그날만 공개된 답변',1764800000000,false,30);
  insert into pajang_private.balance_catalog values
    (1,'마음에 드는 사람이 생겼어요. 먼저 움직이는 쪽은?',array['내가 먼저','기다린다','티만 낸다']);
  insert into pajang_private.balance_votes(day,slot,member,question_index,choice,skipped,reason,at) values
    (date '${today}','am','${person(2)}',1,1,false,'기다리다 놓친 적이 있어요.','${today} 03:00:00+00'),
    (date '${today}','pm','${person(2)}',1,null,true,'건너뜀','${today} 06:00:00+00'),
    (date '2026-12-09','am','${person(2)}',1,0,false,'아직 열리지 않은 창','2026-12-09 03:00:00+00');
  insert into pajang_private.signals values('${person(1)}','${person(2)}');
`;

test('the peer answer read returns every visible answer once, newest first, and nothing else',async t=>{
  assert.ok(migrationName,'the migration exists');
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(schema);
  await db.exec(migration());

  const call=(peer,limit=24,offset=0)=>db.query(
    'select public.pajang_peer_answers($1,$2,$3) as value',[peer,limit,offset])
    .then(result=>result.rows[0].value);

  const page=await call(person(2));
  assert.equal(page.total,2,'today\'s open answer and today\'s choice');
  assert.deepEqual(page.items.map(item=>item.day+item.slot+item.kind),
    [today+'pmquestion',today+'ambalance'],
    'newest window first; an answer that is not shared beyond its round, a skipped choice, an unopened window and a year-old answer are not listed');
  const question=page.items[0];
  assert.equal(question.question,'오늘의 질문');
  assert.equal(question.body,'마음이 정리된 뒤에 이야기해요.');
  assert.equal(question.at,1765150000000,'an answer keeps its own milliseconds');
  const choice=page.items[1];
  assert.equal(choice.choice,1);
  assert.deepEqual(choice.choices,['내가 먼저','기다린다','티만 낸다']);
  assert.equal(choice.reason,'기다리다 놓친 적이 있어요.');
  assert.equal(choice.at,Date.parse(today+'T03:00:00Z'),'a choice is read as the same milliseconds');
  assert.equal(page.next,null);

  const first=await call(person(2),1,0);
  assert.equal(first.items.length,1);assert.equal(first.total,2);assert.equal(first.next,1);
  const last=await call(person(2),1,1);
  assert.equal(last.items[0].kind,'balance');assert.equal(last.next,null,'the last page carries no next offset');

  assert.equal((await call(person(2),2,0)).items.length,2);
  await assert.rejects(call(person(2),0,0),/목록 범위/);
  await assert.rejects(call(person(2),24,9999),/목록 범위/);
  await assert.rejects(call(null),/프로필을 확인해 주세요/);
});

test('a block, a stranger and an unshared peer stay closed',async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(schema);
  await db.exec(migration());
  const call=peer=>db.query('select public.pajang_peer_answers($1,24,0) as value',[peer])
    .then(result=>result.rows[0].value);

  await db.exec(`insert into pajang_private.blocks values('${person(2)}','${person(1)}')`);
  await assert.rejects(call(person(2)),/더 이상 볼 수 없어요/,'a block closes the profile both ways');

  await db.exec(`delete from pajang_private.blocks where src='${person(2)}'`);
  await db.exec(`delete from pajang_private.signals`);
  assert.equal((await call(person(2))).total,2,'a peer whose answer is open to read needs no signal');
  await assert.rejects(call(person(4)),/더 이상 볼 수 없어요/,
    'a peer with no answer visible to me and no signal is not opened by this read');

  await db.exec(`insert into pajang_private.signals values('${person(1)}','${person(4)}')`);
  const signalled=await call(person(4));
  assert.equal(signalled.total,0,'a signal opens the profile, but their unshared answer stays theirs');
  assert.deepEqual(signalled.items,[]);

  const own=await call(person(1));
  assert.deepEqual(own.items,[],'my own profile has nothing new to hide or show');
});
