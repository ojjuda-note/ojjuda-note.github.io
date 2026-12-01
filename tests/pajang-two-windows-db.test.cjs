const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {PGlite}=require('@electric-sql/pglite');

const root=path.resolve(__dirname,'..');
const migration=fs.readFileSync(path.join(root,'supabase/migrations/20261201053000_pajang_two_windows.sql'),'utf8');
const contentMigration=fs.readFileSync(path.join(root,'supabase/migrations/20261201163000_pajang_window_content.sql'),'utf8');

const adult='10000000-0000-4000-8000-000000000001';
const adult2='10000000-0000-4000-8000-000000000002';
const person=id=>'20000000-0000-4000-8000-'+String(id).padStart(12,'0');

// The two-window migration reads the catalogs, the member entry, the answer
// window and the balance actor the rest of Pajang already provides. This fixture
// gives it that schema with the old (day-only) vote table and a real vote from
// 2026-11-30, so the migration is checked against data that already exists.
async function fixture(t){
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema ojjuda_restaurants_internal; create schema ojjuda_account_internal;
    create schema ojjuda_admin_internal; create schema pajang_private;
    create table auth.users(id uuid primary key,suspended boolean not null default false);
    create table ojjuda_account_internal.member_identity(user_id uuid primary key,birth_date date,gender text);
    create table pajang_private.people(
      id uuid primary key default gen_random_uuid(),owner_id uuid not null unique,
      name text not null,age int not null default 30,region text not null default '서울특별시',
      interest text not null default 'book',joined_at timestamptz not null default now(),
      avatar jsonb default '{"id":31}'::jsonb,gender_visibility_choice boolean);
    create table pajang_private.signals(src uuid,dst uuid,day date not null,note text not null default '',at bigint not null);
    create table pajang_private.blocks(src uuid,dst uuid,primary key(src,dst));
    create table pajang_private.personality_question_catalog(
      id integer primary key,ordinal integer unique,category text not null,prompt text not null unique,
      occasion text,edition smallint,turn smallint,samples text[] not null);
    create table pajang_private.relationship_question_catalog(
      id integer primary key,ordinal integer not null unique,category text not null,prompt text not null unique,
      samples text[] not null);
    create table pajang_private.question_catalog(
      id integer primary key,occasion text,edition smallint,turn smallint,category text,prompt text not null unique,
      samples text[] not null);
    create table pajang_private.question_edits(
      id integer primary key,prompt text not null,samples text[] not null,day date,slot text,
      deleted boolean not null default false,revision integer not null,creation_key uuid unique,
      delivery_id integer not null,unique(day,slot),check((day is null)=(slot is null)));
    create table pajang_private.question_window_history(day date not null,slot text not null,question jsonb not null,primary key(day,slot));
    create view pajang_private.managed_questions with (security_invoker=true) as
      with catalog as (
        select id,prompt,samples,'성향'::text as kind from pajang_private.personality_question_catalog
        union all select id,prompt,samples,'연애' from pajang_private.relationship_question_catalog
        union all select id,prompt,samples,'이전 질문' from pajang_private.question_catalog)
      select coalesce(e.id,c.id) as id,coalesce(e.prompt,c.prompt) as prompt,
        coalesce(e.samples,c.samples) as samples,coalesce(c.kind,'직접 추가') as kind,
        e.day,e.slot,coalesce(e.revision,0) as revision,coalesce(e.delivery_id,c.id) as delivery_id
      from catalog c full join pajang_private.question_edits e using(id)
      where not coalesce(e.deleted,false);
    create table pajang_private.answers(
      person uuid not null,day date not null,slot text not null,body text not null,at bigint not null,
      question_prompt text,archived boolean not null default false,publication_window_days smallint not null default 30,
      primary key(person,day,slot));
    create table ojjuda_admin_internal.pajang_answer_moderation(person uuid,day date,slot text);
    create view pajang_private.visible_answers with (security_invoker=true) as
      select a.* from pajang_private.answers a
      where not exists(select from ojjuda_admin_internal.pajang_answer_moderation h
        where (h.person,h.day,h.slot)=(a.person,a.day,a.slot));
    -- The day-only balance table the release before this migration created.
    create table pajang_private.balance_votes(
      day date not null,member uuid not null references pajang_private.people(id) on delete cascade,
      question_index integer not null check(question_index between 1 and 365),
      choice integer,skipped boolean not null default false,reason text not null default '',
      at timestamptz not null default now(),primary key(day,member),
      constraint balance_votes_answer check((skipped and choice is null) or (not skipped and choice between 0 and 3)),
      constraint balance_votes_reason check(char_length(reason)<=80));
    create index balance_votes_tally on pajang_private.balance_votes(day,choice) where not skipped;

    create function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$
      select (auth.jwt()->>'sub')::uuid $$;
    create function ojjuda_restaurants_internal.require_member() returns uuid language plpgsql stable as $$
    begin return auth.uid(); end; $$;
    create function public.mask_banned(t text) returns text language sql immutable as $$
      select replace(t,'금칙','❤️❤️') $$;
    create function pajang_private.clear_pair(a uuid,b uuid) returns boolean language sql stable as $$
      select a<>b and not exists(select from pajang_private.blocks where (src=a and dst=b) or (src=b and dst=a)) $$;
    create function pajang_private.visible_member_gender(p_person uuid) returns text language sql stable as $$
      select i.gender from pajang_private.people p
        join ojjuda_account_internal.member_identity i on i.user_id=p.owner_id
        where p.id=p_person and p.gender_visibility_choice is distinct from false $$;
    create function pajang_private.public_portrait_id(p_avatar jsonb,p_visible boolean) returns integer
      language sql immutable as $$ select case when p_visible is false then 201 else (p_avatar->>'id')::integer end $$;
    create function pajang_private.answer_window(instant timestamptz)
    returns table(day date,slot text,next_at timestamptz) language sql stable strict as $$
      select local_time::date,
             case when local_time::time < time '12:00' then 'am' else 'pm' end,
             (local_time::date + case when local_time::time < time '12:00'
               then interval '12 hours' else interval '1 day' end) at time zone 'Asia/Seoul'
      from (select instant at time zone 'Asia/Seoul' as local_time) as clock; $$;
    create function pajang_private.answer_is_visible(answer_day date,answer_slot text,shared_beyond_round boolean,
      current_day date,current_slot text,publication_window_days smallint,answer_at bigint)
    returns boolean language sql immutable as $$
      select answer_day<=current_day
        and publication_day between current_day-(case when publication_window_days=365 then 364 else 29 end) and current_day
        and ((answer_day=current_day and answer_slot=current_slot)
          or (shared_beyond_round and (answer_day<current_day or (answer_slot='am' and current_slot='pm'))))
      from (select case when publication_window_days=365 then greatest(answer_day,
          (to_timestamp(answer_at/1000.0) at time zone 'Asia/Seoul')::date)
        else answer_day end as publication_day) as publication; $$;
    create function pajang_private.question_occasion(on_day date) returns table(kind text,day_no integer)
      language sql stable as $$ select null::text,null::integer where false $$;
    create function pajang_private.balance_match_rows(p_actor uuid)
    returns table(member uuid,common integer,agree integer,percent integer)
    language sql stable as $$ select null::uuid,0,0,0 where false $$;
    create function pajang_private.balance_actor() returns uuid language plpgsql stable as $$
    declare actor uuid;
    begin
      select p.id into actor from pajang_private.people p where p.owner_id=auth.uid();
      if actor is null then raise exception '먼저 파장에 참여해 주세요.' using errcode='42501'; end if;
      return actor;
    end; $$;
    create function pajang_private.balance_question_index(p_day date) returns integer
      language sql immutable as $$ select (((p_day - date '2026-01-01') % 365) + 365) % 365 + 1 $$;
    create function pajang_private.legacy_prompt(p_day date,p_slot text) returns text
      language sql immutable as $$ select null::text $$;
    create function pajang_private.default_question_for_window(on_day date,in_slot text) returns jsonb
      language sql stable as $$
        select case when on_day<date '2026-11-18' then null else jsonb_build_object(
          'id',20001,'q',jsonb_build_array('예전 두 창 질문'),'answers',jsonb_build_array('예전 하나','예전 둘','예전 셋')) end $$;
    create function public.pajang_member(p_action text default 'state',p_data jsonb default '{}'::jsonb)
    returns jsonb language sql stable as $$
      select jsonb_build_object('day',(now() at time zone 'Asia/Seoul')::date,
        'slot',case when extract(hour from (now() at time zone 'Asia/Seoul'))<12 then 'am' else 'pm' end,
        'joined',true,'me','{"id":"20000000-0000-4000-8000-000000000001"}'::jsonb) $$;
  `);
  // Twelve ordinary questions and two relationship ones: enough for the first
  // two weeks of the rotation and for the eleventh-spot relationship split.
  const samples=n=>[`예시 하나 ${n}`,`예시 둘 ${n}`,`예시 셋 ${n}`];
  for(let n=1;n<=12;n++)
    await db.query(`insert into pajang_private.personality_question_catalog(id,ordinal,category,prompt,samples)
      values($1,$2,'communication',$3,$4)`,[30000+n,n,`성향 질문 ${n}번`,samples(n)]);
  for(let n=1;n<=2;n++)
    await db.query(`insert into pajang_private.relationship_question_catalog(id,ordinal,category,prompt,samples)
      values($1,$2,'attraction',$3,$4)`,[50000+n,n,`연애 질문 ${n}번`,samples(`연애 ${n}`)]);
  await db.exec(`insert into auth.users(id) values('${adult}'),('${adult2}')`);
  for(const id of [adult,adult2])
    await db.query(`insert into ojjuda_account_internal.member_identity(user_id,birth_date,gender)
      values($1,((now() at time zone 'Asia/Seoul')::date-make_interval(years=>30))::date,'female')`,[id]);
  await db.query(`insert into pajang_private.people(id,owner_id,name,region,interest,gender_visibility_choice)
    values($1,$2,'보리','서울특별시','book',true)`,['20000000-0000-4000-8000-000000000001',adult]);
  await db.query(`insert into pajang_private.people(id,owner_id,name,region,interest,gender_visibility_choice)
    values($1,$2,'단비','서울특별시','walk',true)`,['20000000-0000-4000-8000-000000000002',adult2]);
  // A vote from the one-question days, under the old table shape.
  await db.query(`insert into pajang_private.balance_votes(day,member,question_index,choice,reason)
    values(date '2026-11-30',$1,334,1,'그날의 선택')`,[person(1)]);
  await db.exec(migration);
  await db.exec(contentMigration);
  await db.exec(`
    create trigger answers_question_guard before insert on pajang_private.answers
      for each row execute function pajang_private.validate_question_insert();
  `);
  await db.query('select set_config($1,$2,false)',['request.jwt.claims',JSON.stringify({sub:adult})]);
  return db;
}

const as=async(db,who,run)=>{
  await db.query('select set_config($1,$2,false)',['request.jwt.claims',JSON.stringify(who?{sub:who}:{})]);
  return run();
};
const rpc=(db,sql,params=[])=>db.query(`select ${sql} as value`,params).then(r=>r.rows[0].value);

test('the two windows alternate one balance and one open question a day',async t=>{
  const db=await fixture(t);
  const rows=(await db.query(`
    select to_char(d::date,'YYYY-MM-DD') as day,w.slot,pajang_private.pajang_window_kind(d::date,w.slot) as kind
    from generate_series(date '2026-11-29',date '2026-12-06','1 day') d
    cross join (values ('am'),('pm')) w(slot) order by 1,2`)).rows;
  assert.deepEqual(rows.map(row=>`${row.day}/${row.slot}/${row.kind}`),[
    '2026-11-29/am/question','2026-11-29/pm/question',
    '2026-11-30/am/balance','2026-11-30/pm/balance',
    '2026-12-01/am/balance','2026-12-01/pm/question',
    '2026-12-02/am/question','2026-12-02/pm/balance',
    '2026-12-03/am/balance','2026-12-03/pm/question',
    '2026-12-04/am/question','2026-12-04/pm/balance',
    '2026-12-05/am/balance','2026-12-05/pm/question',
    '2026-12-06/am/question','2026-12-06/pm/balance']);
});

test('balance questions advance one a day and cover all 365 before repeating',async t=>{
  const db=await fixture(t);
  const rows=(await db.query(`
    select d::date as day,pajang_private.pajang_balance_index(d::date) as idx
    from generate_series(date '2026-11-30',date '2027-12-05','1 day') d order by 1`)).rows;
  assert.equal(rows[0].idx,334);
  assert.equal(rows[1].idx,335);
  assert.equal(rows[2].idx,1);
  assert.equal(rows[3].idx,2);
  const fresh=rows.slice(2,2+365).map(row=>row.idx);
  assert.equal(new Set(fresh).size,365,'a year of days uses every balance once');
  assert.equal(Math.min(...fresh),1);
  assert.equal(Math.max(...fresh),365);
  assert.equal(rows[2+365].idx,1,'the day after a full year starts again');
});

test('open questions advance one a day from 2026-12-01 afternoon',async t=>{
  const db=await fixture(t);
  const rows=(await db.query(`
    select d::date as day,pajang_private.pajang_legacy_index(d::date) as idx
    from generate_series(date '2026-12-01',date '2026-12-04','1 day') d order by 1`)).rows;
  assert.deepEqual(rows.map(row=>row.idx),[0,1,2,3]);
  const spots=(await db.query(`select n, pajang_private.pajang_legacy_rotation(n) as q
    from generate_series(0,803) n`)).rows;
  const labels=spots.map(row=>row.q?.label);
  assert.equal(labels[0],'연애','the rotation starts with a relationship question');
  assert.equal(labels.filter(label=>label==='연애').length,2,'two relationship questions in this fixture');
  assert.ok(spots.slice(1,12).every(row=>row.q?.label==='성향'||row.q?.label==='연애'));
});

test('a window returns its own question and the balance carries its choices',async t=>{
  const db=await fixture(t);
  const balance=await rpc(db,`pajang_private.question_for_window(date '2026-12-02','pm')`);
  assert.equal(balance.kind,'balance');
  assert.equal(balance.balanceIndex,1);
  assert.match(balance.q[0],/마음에 드는 사람/);
  assert.equal(balance.answers.length,4);
  assert.deepEqual(balance.answers.slice(0,3),['내가 먼저 고백한다','상대가 올 때까지 기다린다','티만 내고 상대 반응을 본다']);
  const open=await rpc(db,`pajang_private.question_for_window(date '2026-12-02','am')`);
  assert.equal(open.kind,'question');
  assert.deepEqual(open.answers,['예시 하나 3','예시 둘 3','예시 셋 3']);
  assert.equal((await rpc(db,`pajang_private.question_for_window(date '2026-11-30','am')`)).balanceIndex,334);
});

test('the migration keeps the votes the one-question days stored',async t=>{
  const db=await fixture(t);
  const row=(await db.query(`select to_char(day,'YYYY-MM-DD') as day,slot,question_index,choice,reason
    from pajang_private.balance_votes`)).rows[0];
  assert.equal(row.day,'2026-11-30');
  assert.equal(row.slot,'am');
  assert.equal(row.question_index,334);
  assert.equal(row.choice,1);
  assert.equal(row.reason,'그날의 선택');
  const state=await as(db,adult,()=>rpc(db,`public.pajang_balance_day(date '2026-11-30')`));
  assert.equal(state.questionIndex,334);
  assert.equal(state.mine.choice,1);
  assert.equal(state.slot,'am');
  const catalog=(await db.query(`select prompt from pajang_private.balance_catalog where question_index=334`)).rows[0];
  assert.equal(state.question.prompt,catalog.prompt);
});

test('a choice and a one-line reason are kept for the window, up to 200 characters',async t=>{
  const db=await fixture(t);
  const first=await as(db,adult,()=>rpc(db,`public.pajang_balance_vote(date '2026-12-01','am',2,false,'첫 줄\n둘째 줄')`));
  assert.equal(first.slot,'am');
  assert.equal(first.mine.choice,2);
  assert.equal(first.mine.reason,'첫 줄\n둘째 줄');
  const long='가'.repeat(200);
  const kept=await as(db,adult,()=>rpc(db,`public.pajang_balance_vote(date '2026-12-01','am',3,false,$1)`,[long]));
  assert.equal(kept.mine.reason.length,200);
  assert.equal((await db.query(`select char_length(reason)::int n from pajang_private.balance_votes
    where day=date '2026-12-01'`)).rows[0].n,200,'the table keeps a 200 character reason');
  await assert.rejects(as(db,adult,()=>rpc(db,
    `public.pajang_balance_vote(date '2026-12-01','am',3,false,$1)`,['가'.repeat(201)])),/200자/);
  await assert.rejects(as(db,adult,()=>rpc(db,`public.pajang_balance_vote(date '2026-12-01','pm',1,false,'')`)),
    /선택 질문이 없어요/);
  // A choice made in the afternoon window of a two-window day is stored apart.
  await db.query(`insert into pajang_private.balance_votes(day,slot,member,question_index,choice,reason,at)
    values(date '2026-12-02','pm',$1,1,0,'오후 선택',now())`,[person(2)]);
  const pm=await rpc(db,`pajang_private.balance_state('${person(2)}',date '2026-12-02','pm')`);
  assert.equal(pm.slot,'pm');
  assert.equal(pm.mine.choice,0);
  assert.equal(pm.mine.reason,'오후 선택');
});

test('a choice window takes no text answer',async t=>{
  const db=await fixture(t);
  await assert.rejects(as(db,adult,()=>rpc(db,
    `public.pajang_answer_past_question(date '2026-11-30','am','마음에 드는 사람이 생겼어요. 먼저 움직이는 쪽은?','본문','${person(1)}')`)),
    /보기에서 골라/);
  await assert.rejects(db.query(`insert into pajang_private.answers(person,day,slot,body,at,question_prompt,archived,publication_window_days)
    values($1,date '2026-12-02','pm','본문',1,'마음에 드는 사람이 생겼어요. 먼저 움직이는 쪽은?',true,365)`,[person(1)]),
    /보기에서 골라/);
});

test('past questions carry the samples of an open question and the choices of a balance',async t=>{
  const db=await fixture(t);
  await db.query(`insert into pajang_private.answers(person,day,slot,body,at,question_prompt,archived,publication_window_days)
    values($1,date '2026-11-30','am','그날 답변',floor(extract(epoch from now())*1000),$2,true,365)`,
    [person(2),'마음에 드는 사람이 생겼어요. 먼저 움직이는 쪽은?']).catch(()=>{});
  const data=await as(db,adult,()=>rpc(db,`public.pajang_past_questions()`));
  const byKey=new Map(data.items.map(item=>[item.day+'/'+item.slot,item]));
  assert.equal(byKey.has('2026-11-30/pm'),false,'the one-question day is listed once');
  const balance=byKey.get('2026-11-30/am');
  assert.equal(balance.kind,'balance');
  assert.equal(balance.questionIndex,334);
  assert.equal(balance.choices.length,3);
  assert.equal(balance.answered,true);
  assert.equal(balance.myChoice,1);
  const open=byKey.get('2026-11-29/am');
  assert.equal(open.kind,'question');
  assert.equal(open.question,'예전 두 창 질문');
  assert.deepEqual(open.samples,['예전 하나','예전 둘','예전 셋']);
  assert.equal(open.answered,false);
});

test('a day card and a day page carry the window and the kind of each answer',async t=>{
  const db=await fixture(t);
  await db.query(`insert into pajang_private.balance_votes(day,slot,member,question_index,choice,reason,at)
    values(date '2026-12-01','am',$1,335,0,'단비의 선택',now())`,[person(1)]);
  const days=await as(db,adult2,()=>rpc(db,`public.pajang_pick_days(6)`));
  const card=days.items.find(item=>item.day==='2026-12-01');
  assert.equal(card.kind,'balance');
  assert.deepEqual(card.windows.map(w=>w.slot+':'+w.kind),['am:balance']);
  assert.equal(card.answers,1);
  assert.equal(card.questionIndex,335);
  const previous=days.items.find(item=>item.day==='2026-11-30');
  assert.deepEqual(previous.windows.map(w=>w.slot+':'+w.kind),['am:balance'],'the one-question day is listed once');
  const page=await as(db,adult2,()=>rpc(db,`public.pajang_pick_day(date '2026-11-28')`));
  assert.equal(page.kind,'question');
  assert.deepEqual(page.windows.map(w=>w.slot+':'+w.kind),['am:question','pm:question']);
});

test('the feed and the day payload name the window and its question',async t=>{
  const db=await fixture(t);
  const feed=await as(db,adult,()=>rpc(db,`public.pajang_balance_feed()`));
  const window=await rpc(db,`pajang_private.answer_window(now())`);
  const expected=window.slot==='am'?'am':'am'; // 2026-12-01 holds its balance in the morning window
  assert.equal(feed.slot,expected);
  assert.equal(feed.questionIndex,335);
  assert.ok(feed.day);
});

// 2026-11-30 은 두 창 일정(오전 성향 질문 · 오후 연애 질문)과 새 선택 질문이 겹친
// 날이다. 오전에는 선택 기록과 성향 질문 답변이, 오후에는 연애 질문 답변이 저장돼
// 있다. 읽기는 그 창에 저장된 것을 모두 보여 줘야 한다.
const 발표질문='중요한 발표를 앞두고 긴장될 때 무엇을 하면 도움이 되나요?';
const 썸질문='썸 타는 사람에게 다른 사람이 “번호 좀 알려 주실래요?” 하고 물어요. 둘만 남으면 뭐라고 할 것 같아요?';
async function member(db,n,name){
  const id=`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
  await db.query(`insert into auth.users(id) values($1)`,[id]);
  await db.query(`insert into ojjuda_account_internal.member_identity(user_id,birth_date,gender)
    values($1,((now() at time zone 'Asia/Seoul')::date-make_interval(years=>30))::date,'female')`,[id]);
  await db.query(`insert into pajang_private.people(id,owner_id,name) values($1,$2,$3)`,[person(n),id,name]);
  return id;
}
async function overlapDay(db){
  await member(db,3,'누리');
  await member(db,4,'하람');
  const at=day=>Date.parse(`${day}T00:00:00+09:00`);
  const rows=[
    [person(1),'2026-11-30','am','발표 내용에만 집중해요',at('2026-11-30')+35*60000,발표질문],
    [person(3),'2026-11-30','am','속으로 내용을 읽어봐요',at('2026-11-30')+11*3600000,발표질문],
    [person(2),'2026-11-30','pm','아직 사귀는 사이도 아니라서 그날은',at('2026-11-30')+12*3600000+34*60000,썸질문],
    [person(3),'2026-11-30','pm','아직 사귀는 사이도 아니라서 그날은',at('2026-11-30')+13*3600000+48*60000,썸질문],
    [person(1),'2026-11-30','pm','아직 사귀는 사이도 아니라서 그날은',at('2026-11-30')+16*3600000+20*60000,썸질문],
    [person(4),'2026-11-30','pm','“솔직히 나 좀 질투 났어” 하고 제가',at('2026-11-30')+22*3600000+35*60000,썸질문]];
  await db.exec('alter table pajang_private.answers disable trigger answers_question_guard');
  for(const [who,day,slot,body,ms,prompt] of rows)
    await db.query(`insert into pajang_private.answers(person,day,slot,body,at,question_prompt,archived,publication_window_days)
      values($1,$2::date,$3,$4,$5,$6,true,365)`,[who,day,slot,body,ms,prompt]);
  await db.exec('alter table pajang_private.answers enable trigger answers_question_guard');
  // 같은 오전 창의 건너뛰기. 피드에는 나오지 않아야 한다.
  await db.query(`insert into pajang_private.balance_votes(day,slot,member,question_index,choice,skipped,reason,at)
    values(date '2026-11-30','am',$1,334,null,true,'',now())`,[person(3)]);
}

test('a day that holds a balance and open-question answers reads both kinds',async t=>{
  const db=await fixture(t);
  await overlapDay(db);
  const page=await as(db,adult2,()=>rpc(db,`public.pajang_pick_day(date '2026-11-30')`));
  assert.equal(page.kind,'mixed');
  assert.equal(page.questionIndex,334);
  assert.deepEqual(page.windows.map(w=>w.slot+':'+w.kind),['am:balance','am:question','pm:question']);
  assert.equal(page.windows[1].question,발표질문);
  assert.equal(page.windows[2].question,썸질문);
  assert.ok(page.windows[0].question.length>0,'the balance keeps its own prompt');
  assert.equal(page.total,7,'선택 1 + 오전 답변 2 + 오후 답변 4');
  const questions=page.items.filter(row=>row.kind==='question');
  assert.equal(questions.length,6);
  assert.equal(questions.filter(row=>row.slot==='am').length,2);
  assert.equal(questions.filter(row=>row.slot==='pm').length,4);
  assert.deepEqual(questions.filter(row=>row.slot==='pm').map(row=>row.body).sort(),
    ['“솔직히 나 좀 질투 났어” 하고 제가','아직 사귀는 사이도 아니라서 그날은','아직 사귀는 사이도 아니라서 그날은','아직 사귀는 사이도 아니라서 그날은'].sort());
  const choices=page.items.filter(row=>row.kind==='balance');
  assert.equal(choices.length,1,'the skip stays out of the feed');
  assert.equal(choices[0].slot,'am');
  assert.equal(choices[0].choice,1);
  assert.deepEqual(page.choices.map(row=>row.count),[0,1,0,0]);
  // 오후만 읽으면 오후 질문 답변 4건
  const pm=await as(db,adult2,()=>rpc(db,`public.pajang_pick_day(date '2026-11-30','pm')`));
  assert.deepEqual(pm.windows.map(w=>w.slot+':'+w.kind),['pm:question']);
  assert.equal(pm.total,4);
  assert.ok(pm.items.every(row=>row.kind==='question'&&row.slot==='pm'));
});

test('the day deck counts every kind a day stores',async t=>{
  const db=await fixture(t);
  await overlapDay(db);
  const days=await as(db,adult2,()=>rpc(db,`public.pajang_pick_days(6)`));
  const card=days.items.find(item=>item.day==='2026-11-30');
  assert.equal(card.kind,'mixed');
  assert.equal(card.questionIndex,334);
  assert.deepEqual(card.windows.map(w=>w.slot+':'+w.kind),['am:balance','am:question','pm:question']);
  assert.equal(card.answers,6,'the others: 선택 1 + 오전 2 + 오후 3(내 답변은 빼고)');
  assert.equal(card.mine.choice,null);
  const mine=await as(db,adult,()=>rpc(db,`public.pajang_pick_days(6)`));
  const mycard=mine.items.find(item=>item.day==='2026-11-30');
  assert.equal(mycard.kind,'mixed');
  assert.equal(mycard.mine.choice,1,'my own choice stays on the card');
  assert.equal(mycard.mine.skipped,false);
  assert.equal(mycard.answers,4,'the other members: 오전 1 + 오후 3');
});

test('reading the stored answers does not reopen a balance window for voting',async t=>{
  const db=await fixture(t);
  await overlapDay(db);
  assert.equal(await rpc(db,`pajang_private.pajang_window_kind(date '2026-11-30','pm')`),'balance',
    'the schedule itself is unchanged');
  await assert.rejects(as(db,adult,()=>rpc(db,`public.pajang_balance_day(date '2026-11-30','pm')`)),
    /선택 질문이 없어요/);
  await assert.rejects(as(db,adult,()=>rpc(db,`public.pajang_balance_vote(date '2026-11-30','pm',1,false,'')`)),
    /선택 질문이 없어요/);
  // 오늘 이후의 두 창 흐름은 그대로다.
  const today=await as(db,adult,()=>rpc(db,`public.pajang_pick_day(date '2026-12-01')`));
  assert.deepEqual(today.windows.map(w=>w.slot+':'+w.kind),['am:balance','pm:question']);
  const balance=await as(db,adult,()=>rpc(db,`public.pajang_balance_day(date '2026-12-01')`));
  assert.equal(balance.slot,'am');
  assert.equal(balance.questionIndex,335);
});
