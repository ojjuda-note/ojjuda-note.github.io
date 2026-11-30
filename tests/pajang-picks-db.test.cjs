const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {PGlite}=require('@electric-sql/pglite');

const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,'supabase/migrations',file),'utf8');
const balance=read('20261130210000_pajang_balance_365.sql');
const feedFix=read('20261130220000_fix_pajang_balance_feed_v.sql');
const picks=read('20261130233000_pajang_pick_days.sql');
const picksYear=read('20261201010000_pajang_pick_days_year.sql');

const adult='10000000-0000-4000-8000-000000000001';
const teen='10000000-0000-4000-8000-000000000002';
const adult2='10000000-0000-4000-8000-000000000004';
const adult3='10000000-0000-4000-8000-000000000005';
const person=id=>'20000000-0000-4000-8000-'+String(id).padStart(12,'0');
const iso=date=>date.toISOString().slice(0,10);
const shift=(day,days)=>iso(new Date(Date.parse(day+'T00:00:00Z')+days*86400000));

// The Pajang schema the deck reads: the daily answers with their publication
// window, the balance votes, and the adult/member/block helpers around them.
async function fixture(t){
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema ojjuda_restaurants_internal; create schema ojjuda_account_internal;
    create schema pajang_private;
    create table auth.users(id uuid primary key,suspended boolean not null default false);
    create table ojjuda_account_internal.member_identity(user_id uuid primary key,birth_date date,gender text);
    create table pajang_private.people(
      id uuid primary key default gen_random_uuid(),owner_id uuid not null unique,
      name text not null,age int not null default 30,region text not null default '서울특별시',
      interest text not null default 'book',joined_at timestamptz not null default now(),
      avatar jsonb default '{"id":31}'::jsonb,gender_visibility_choice boolean);
    create table pajang_private.signals(src uuid,dst uuid,day date not null,note text not null default '',at bigint not null);
    create table pajang_private.blocks(src uuid,dst uuid,primary key(src,dst));
    create table pajang_private.answers(
      person uuid references pajang_private.people on delete cascade,
      day date not null,slot text not null check(slot in ('am','pm')),body text not null,
      at bigint not null,question_prompt text,archived boolean not null default false,
      publication_window_days smallint not null default 30,primary key(person,day,slot));
    create view pajang_private.visible_answers as select a.* from pajang_private.answers a;
    create function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$
      select (auth.jwt()->>'sub')::uuid $$;
    create function ojjuda_restaurants_internal.member_allowed() returns boolean language sql stable as $$
      select exists(select from auth.users u where u.id=auth.uid() and not u.suspended) $$;
    create function ojjuda_restaurants_internal.require_member() returns uuid language plpgsql stable as $$
    begin
      if not ojjuda_restaurants_internal.member_allowed() then
        raise exception '회원 확인 필요' using errcode='42501';
      end if;
      return auth.uid();
    end; $$;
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
      returns table(day date,slot text,next_at timestamptz) language sql stable set search_path='' as $$
      select local_time::date,
        case when local_time::time < time '12:00' then 'am' else 'pm' end,
        (local_time::date + case when local_time::time < time '12:00'
          then interval '12 hours' else interval '1 day' end) at time zone 'Asia/Seoul'
      from (select instant at time zone 'Asia/Seoul' as local_time) as clock $$;
    create function pajang_private.answer_is_visible(
      answer_day date,answer_slot text,shared_beyond_round boolean,current_day date,
      current_slot text,publication_window_days smallint,answer_at bigint)
    returns boolean language sql immutable set search_path='' as $$
      select answer_day<=current_day
        and publication_day between current_day-(case when publication_window_days=365 then 364 else 29 end) and current_day
        and ((answer_day=current_day and answer_slot=current_slot)
          or (shared_beyond_round and (answer_day<current_day or (answer_slot='am' and current_slot='pm'))))
      from (select case when publication_window_days=365 then greatest(answer_day,
          (to_timestamp(answer_at/1000.0) at time zone 'Asia/Seoul')::date)
        else answer_day end as publication_day) as publication $$;
  `);
  await db.exec(balance);
  await db.exec(feedFix);
  await db.exec(picks);
  await db.exec(picksYear);

  for(const id of [adult,teen,adult2,adult3])await db.query('insert into auth.users(id) values($1)',[id]);
  const identity=(id,years,gender)=>db.query(
    'insert into ojjuda_account_internal.member_identity(user_id,birth_date,gender) values($1,((now() at time zone \'Asia/Seoul\')::date-make_interval(years=>$2::int))::date,$3)',
    [id,years,gender]);
  await identity(adult,25,'male');
  await identity(teen,16,'female');
  await identity(adult2,41,'female');
  await identity(adult3,33,'male');
  const names=[[adult,'보리'],[teen,'라온'],[adult2,'단비'],[adult3,'하람']];
  const ids=[person(1),person(2),person(4),person(5)];
  for(const [index,[owner,name]] of names.entries())
    await db.query(`insert into pajang_private.people(id,owner_id,name,region,interest,gender_visibility_choice,avatar)
      values($1,$2,$3,'서울특별시','book',true,'{"id":31}'::jsonb)`,[ids[index],owner,name]);

  const as=async (who,run)=>{
    await db.query('select set_config($1,$2,false)',['request.jwt.claims',JSON.stringify(who?{sub:who}:{})]);
    return run();
  };
  const call=async (sql,params=[])=>(await db.query(sql,params)).rows[0].value;
  const today=(await db.query("select (now() at time zone 'Asia/Seoul')::date::text as d")).rows[0].d;
  const first=(await db.query('select pajang_private.balance_first_day()::text as d')).rows[0].d;
  const days=(who,count)=>as(who,()=>call('select public.pajang_pick_days($1) as value',[count??6]));
  const pick=(who,day,gender='all',side='all',order='latest',offset=0)=>as(who,()=>call(
    'select public.pajang_pick_day($1::date,$2,$3,$4,$5) as value',[day??null,gender,side,order,offset]));
  const vote=(who,choice,date,skip=false)=>{
    const args=date===undefined?[null,choice,skip,'']:[date,choice,skip,''];
    return as(who,()=>call('select public.pajang_balance_vote($1::date,$2,$3,$4) as value',args));
  };
  const answer=(who,day,slot,body,{question='오늘의 질문',archived=true,windowDays=365,at}={})=>
    db.query(`insert into pajang_private.answers(person,day,slot,body,at,question_prompt,archived,publication_window_days)
      values($1,$2,$3,$4,$5,$6,$7,$8)`,[who,day,slot,body,
      at??Date.parse(day+'T10:00:00+09:00'),question,archived,windowDays]);
  return {db,as,call,today,first,days,pick,vote,answer,person,ids,adult,teen,adult2,adult3};
}

test('the deck opens on today when it has a vote and lists the past days that still have answers',async t=>{
  const f=await fixture(t);
  const legacy=shift(f.first,-1);
  await f.vote(adult,0);
  await f.vote(adult2,1);
  await f.answer(f.ids[2],legacy,'pm','어제 남긴 답변이에요');
  const deck=await f.days(adult);
  assert.equal(deck.today,f.today);
  assert.equal(deck.firstDay,f.first);
  assert.deepEqual(deck.items.map(row=>row.day),[f.today,legacy]);
  const [top,past]=deck.items;
  assert.equal(top.kind,'balance');
  assert.equal(top.answers,1,'the other member who voted today is counted');
  assert.equal(top.mine.choice,0);
  assert.ok(top.questionIndex>=1&&top.questionIndex<=365);
  assert.equal(top.choices.reduce((sum,row)=>sum+row.count,0),2);
  assert.equal(past.kind,'question');
  assert.equal(past.answers,1);
  assert.deepEqual(past.questions,[{slot:'pm',question:'오늘의 질문'}]);
  assert.equal(past.older,0);
});

test('a quiet today starts the deck on the most recent past question',async t=>{
  const f=await fixture(t);
  const legacy=shift(f.first,-2);
  await f.answer(f.ids[2],legacy,'pm','이틀 전 답변');
  const deck=await f.days(adult);
  assert.deepEqual(deck.items.map(row=>row.day),[legacy],'today has nothing to read yet');
  assert.equal(deck.items[0].kind,'question');
});

test('my own answer keeps a day in the deck and marks the day as mine',async t=>{
  const f=await fixture(t);
  const legacy=shift(f.first,-3);
  await f.answer(f.ids[0],legacy,'am','내가 남긴 답변');
  const deck=await f.days(adult);
  assert.deepEqual(deck.items.map(row=>row.day),[legacy]);
  assert.equal(deck.items[0].answers,0,'nobody else answered that day');
  assert.equal(deck.items[0].older,1);
  assert.deepEqual(deck.items[0].mine,{answered:true});
  const page=await f.pick(adult,legacy);
  assert.equal(page.total,1);
  assert.equal(page.items[0].own,true);
  assert.equal(page.items[0].body,'내가 남긴 답변');
  assert.equal(page.items[0].slot,'am');
});

test('an older question day keeps both half-days and my row comes first',async t=>{
  const f=await fixture(t);
  const legacy=shift(f.first,-1);
  await f.answer(f.ids[2],legacy,'am','오전 답변',{question:'오전 질문'});
  await f.answer(f.ids[3],legacy,'pm','오후 답변',{question:'오후 질문'});
  await f.answer(f.ids[0],legacy,'pm','내 오후 답변',{question:'오후 질문'});
  const page=await f.pick(adult,legacy);
  assert.equal(page.kind,'question');
  assert.equal(page.total,3);
  assert.deepEqual(page.items.map(row=>row.own),[true,false,false]);
  assert.deepEqual(page.questions.map(row=>row.slot),['pm','am']);
  assert.ok(page.items.every(row=>row.question),'every card carries its question');
  const bodies=page.items.map(row=>row.body);
  assert.ok(bodies.includes('오전 답변')&&bodies.includes('오후 답변')&&bodies.includes('내 오후 답변'));
});

test('the deck and a page refuse guests, teens, non-members and days outside the year',async t=>{
  const f=await fixture(t);
  await f.as(null,()=>assert.rejects(()=>f.call('select public.pajang_pick_days() as value'),
    error=>error.code==='42501'));
  await f.as(f.teen,()=>assert.rejects(()=>f.call('select public.pajang_pick_days() as value'),
    error=>error.code==='42501'&&/만 19세 이상/.test(error.message)));
  await f.db.query('delete from pajang_private.people where owner_id=$1',[f.adult]);
  await f.as(f.adult,()=>assert.rejects(()=>f.call('select public.pajang_pick_days() as value'),
    error=>error.code==='42501'&&/참여/.test(error.message)));
  await f.db.query(`insert into pajang_private.people(id,owner_id,name) values($1,$2,'보리')`,[f.person(1),f.adult]);
  await assert.rejects(()=>f.pick(f.adult,shift(f.today,1)),error=>error.code==='22023');
  await assert.rejects(()=>f.pick(f.adult,shift(f.today,-365)),error=>error.code==='22023');
  await assert.rejects(()=>f.days(f.adult,0),error=>error.code==='22023');
  await assert.rejects(()=>f.days(f.adult,366),error=>error.code==='22023');
  for(const args of [['monster'],['all','monster'],['all','all','monster'],['all','all','latest',-1]])
    await assert.rejects(()=>f.pick(f.adult,f.today,...args),error=>error.code==='22023');
});

test('a balance page lists the choice and the one-line heart, my row first',async t=>{
  const f=await fixture(t);
  await f.vote(adult,0);
  await f.vote(adult2,0);
  await f.vote(adult3,2);
  const page=await f.pick(adult);
  assert.equal(page.kind,'balance');
  assert.equal(page.total,3);
  assert.deepEqual(page.items.map(row=>row.own),[true,false,false]);
  const danbi=page.items.find(row=>row.name==='단비');
  const haram=page.items.find(row=>row.name==='하람');
  assert.equal(danbi.choice,0);
  assert.equal(danbi.gender,'female');
  assert.equal(danbi.avatarId,31);
  assert.equal(danbi.sent,false);
  assert.equal(haram.choice,2);
  assert.equal(page.next,null);
  const same=await f.pick(adult,null,'all','same');
  assert.deepEqual(same.items.map(row=>row.name),['보리','단비']);
  assert.equal(same.total,2);
  const other=await f.pick(adult,null,'all','other');
  assert.deepEqual(other.items.map(row=>row.name),['하람']);
  const female=await f.pick(adult,null,'female');
  assert.deepEqual(female.items.map(row=>row.name),['보리','단비']);
});

test('a side filter needs my choice on that day and blocked pairs stay apart',async t=>{
  const f=await fixture(t);
  await f.vote(adult2,0);
  const legacy=shift(f.first,-1);
  await f.answer(f.ids[2],legacy,'pm','어제 답변');
  await assert.rejects(()=>f.pick(adult,null,'all','same'),
    error=>error.code==='42501'&&/그날의 선택/.test(error.message));
  await f.db.query('insert into pajang_private.blocks(src,dst) values($1,$2)',[f.person(1),f.person(4)]);
  const blocked=await f.pick(adult,legacy);
  assert.equal(blocked.total,0,'a blocked pair never sees the answer');
  await f.vote(adult,0);
  const settled=await f.pick(adult);
  assert.equal(settled.total,1,'the blocked voter is gone from the tally list too');
});

test('an answer that is not shared beyond its round never reaches the deck',async t=>{
  const f=await fixture(t);
  const legacy=shift(f.first,-1);
  await f.answer(f.ids[2],legacy,'pm','30일 창 답변',{windowDays:30});
  await f.answer(f.ids[3],legacy,'am','그날만 보이는 답변',{windowDays:365,archived:false});
  const deck=await f.days(adult);
  assert.deepEqual(deck.items.map(row=>row.day),[legacy]);
  assert.equal(deck.items[0].answers,1,'the round-only answer is not counted');
  const page=await f.pick(adult,legacy);
  assert.equal(page.total,1);
  assert.deepEqual(page.items.map(row=>row.body),['30일 창 답변']);
  const today=await f.pick(adult,f.today);
  assert.equal(today.total,0,'a day without a shared answer stays empty');
});

test('a day comes 24 answers to a page and reports the next offset',async t=>{
  const f=await fixture(t);
  const legacy=shift(f.first,-1);
  for(let index=0;index<26;index++){
    const owner='30000000-0000-4000-8000-'+String(index+1).padStart(12,'0');
    const id='40000000-0000-4000-8000-'+String(index+1).padStart(12,'0');
    await f.db.query(`insert into pajang_private.people(id,owner_id,name) values($1,$2,$3)`,[id,owner,'이웃'+(index+1)]);
    await f.answer(id,legacy,'pm','답변 '+(index+1));
  }
  const first=await f.pick(adult,legacy);
  assert.equal(first.total,26);
  assert.equal(first.items.length,24);
  assert.equal(first.next,24);
  const second=await f.pick(adult,legacy,'all','all','latest',24);
  assert.equal(second.items.length,2);
  assert.equal(second.next,null);
  const seen=new Set([...first.items,...second.items].map(row=>row.id));
  assert.equal(seen.size,26);
});

test('the deck stops at the requested number of days and at the start of Pajang',async t=>{
  const f=await fixture(t);
  for(let index=1;index<=4;index++){
    const day=shift(f.first,-index);
    await f.answer(f.ids[2],day,'pm','답변 '+index);
  }
  const three=await f.days(adult,3);
  assert.equal(three.items.length,3);
  assert.deepEqual(three.items.map(row=>row.day),[1,2,3].map(n=>shift(f.first,-n)));
  const many=await f.days(adult,14);
  assert.equal(many.items.length,4,'only the days with answers are listed');
  assert.ok(many.items.every(row=>row.day>='2026-11-17'));
});

test('a member may page back to the start of the published year, and no further',async t=>{
  const f=await fixture(t);
  // One answer a day for every older day Pajang still publishes.
  const floor='2026-11-17';
  let written=0;
  for(let index=1;shift(f.first,-index)>=floor;index++){
    await f.answer(f.ids[2],shift(f.first,-index),'pm','답변 '+index);
    written++;
  }
  assert.ok(written>=10,'the fixture keeps a stretch of past days');
  const week=await f.days(adult,8);
  assert.equal(week.items.length,8,'the first page stays a handful of days');
  const month=await f.days(adult,28);
  assert.equal(month.items.length,written,'the deck reaches further on request');
  assert.equal(month.items.at(-1).day,floor,'it stops at the start of Pajang');
  const year=await f.days(adult,365);
  assert.equal(year.items.length,written,'a year may be asked for at once');
  await assert.rejects(()=>f.days(adult,366),/볼 날짜 수를 확인해 주세요/);
  await assert.rejects(()=>f.days(adult,0),/볼 날짜 수를 확인해 주세요/);
});
