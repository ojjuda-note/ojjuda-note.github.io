const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {PGlite}=require('@electric-sql/pglite');

const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,'supabase/migrations',name),'utf8');
const balanceMigration=read('20261130210000_pajang_balance_365.sql');
const feedFix=read('20261130220000_fix_pajang_balance_feed_v.sql');
const introMigration=read('20261130230000_pajang_intros.sql');
const matchMigration=read('20261130234000_pajang_match_percent.sql');

const adult='10000000-0000-4000-8000-000000000001';
const teen='10000000-0000-4000-8000-000000000002';
const guest='10000000-0000-4000-8000-000000000003';
const adult2='10000000-0000-4000-8000-000000000004';
const adult3='10000000-0000-4000-8000-000000000005';
const person=id=>'20000000-0000-4000-8000-'+String(id).padStart(12,'0');
const dayOffset=days=>new Date(Date.now()+9*3600000-days*86400000).toISOString().slice(0,10);

// The schema the balance, introduction and compatibility RPCs read, with the
// adult, block and member helpers the rest of Pajang already provides.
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
    create schema ojjuda_admin_internal;
    create table pajang_private.answers(person uuid,day date not null,slot text not null default 'pm',
      body text not null,at bigint not null,archived boolean not null default false,
      publication_window_days smallint not null default 365,primary key(person,day,slot));
    create table ojjuda_admin_internal.pajang_answer_moderation(person uuid,day date,slot text);
    create view pajang_private.visible_answers as select a.* from pajang_private.answers a
      where not exists (select from ojjuda_admin_internal.pajang_answer_moderation h
        where (h.person,h.day,h.slot)=(a.person,a.day,a.slot));
    create function pajang_private.answer_window(instant timestamptz)
      returns table(day date,slot text,next_at timestamptz) language sql stable set search_path='' as $$
      select local_time::date,
        case when local_time::time<time '12:00' then 'am' else 'pm' end,
        (local_time::date+case when local_time::time<time '12:00'
          then interval '12 hours' else interval '1 day' end) at time zone 'Asia/Seoul'
      from (select instant at time zone 'Asia/Seoul' as local_time) clock;
    $$;
    create function pajang_private.answer_is_visible(answer_day date,answer_slot text,
      shared_beyond_round boolean,current_day date,current_slot text,
      publication_window_days smallint,answer_at bigint)
      returns boolean language sql immutable set search_path='' as $$
      select answer_day<=current_day
        and publication_day between current_day-(case when publication_window_days=365 then 364 else 29 end) and current_day
        and ((answer_day=current_day and answer_slot=current_slot)
          or (shared_beyond_round and (answer_day<current_day or (answer_slot='am' and current_slot='pm'))))
      from (select case when publication_window_days=365 then greatest(answer_day,
          (to_timestamp(answer_at/1000.0) at time zone 'Asia/Seoul')::date)
        else answer_day end as publication_day) publication;
    $$;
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
  `);
  await db.exec(balanceMigration);
  await db.exec(feedFix);
  await db.exec(introMigration);
  await db.exec(matchMigration);
  for(const id of [adult,teen,guest,adult2,adult3])await db.query('insert into auth.users(id) values($1)',[id]);
  const identity=async (id,years,gender)=>db.query(
    'insert into ojjuda_account_internal.member_identity(user_id,birth_date,gender) values($1,((now() at time zone \'Asia/Seoul\')::date-make_interval(years=>$2::int))::date,$3)',
    [id,years,gender]);
  await identity(adult,25,'male');
  await identity(teen,16,'female');
  await identity(guest,30,null);
  await identity(adult2,41,'female');
  await identity(adult3,33,'male');
  const names=[[adult,'보리'],[teen,'라온'],[guest,'모래'],[adult2,'단비'],[adult3,'하람']];
  const ids=[person(1),person(2),person(3),person(4),person(5)];
  for(const [index,[owner,name]] of names.entries())
    await db.query(`insert into pajang_private.people(id,owner_id,name,region,interest,gender_visibility_choice,avatar)
      values($1,$2,$3,'서울특별시','book',true,'{"id":31}'::jsonb)`,[ids[index],owner,name]);
  const as=async (who,run)=>{
    await db.query('select set_config($1,$2,false)',['request.jwt.claims',JSON.stringify(who?{sub:who}:{})]);
    return run();
  };
  const call=async (sql,params=[])=> (await db.query(sql,params)).rows[0].value;
  const vote=async (who,choice,skip=false,date)=>{
    await as(who,()=>call('select public.pajang_balance_vote($1::date,$2,$3,$4) as value',[date??null,choice,skip,'']));
  };
  return {
    db,as,call,vote,
    today:(await db.query("select (now() at time zone 'Asia/Seoul')::date::text as d")).rows[0].d,
    feed:(who,gender='all',side='all',order='latest',offset=0)=>as(who,()=>call(
      'select public.pajang_balance_feed($1,$2,$3,$4) as value',[gender,side,order,offset])),
    intros:(who,gender='all',order='latest',offset=0)=>as(who,()=>call(
      'select public.pajang_intros_list($1,$2,$3) as value',[gender,order,offset])),
    people:(who,gender='all',order='match',offset=0,days=30)=>as(who,()=>call(
      'select public.pajang_match_people($1,$2,$3,$4) as value',[gender,order,offset,days])),
    matchOf:(who,peer)=>as(who,()=>call('select public.pajang_match_of($1) as value',[peer])),
    answer:(peer,day,body,at,{slot='pm',archived=true,window=365}={})=>db.query(
      'insert into pajang_private.answers(person,day,slot,body,at,archived,publication_window_days) values($1,$2::date,$3,$4,$5,$6,$7)',
      [peer,day,slot,body,at,archived,window]),
  };
}

test('no common answer means no percentage until both answered the same day',async t=>{
  const f=await fixture(t);
  await f.vote(adult,0);
  const nothing=await f.matchOf(adult,person(3));
  assert.deepEqual(nothing,{percent:null,common:0,agree:0});

  await f.vote(guest,1);
  const one=await f.matchOf(adult,person(3));
  assert.deepEqual(one,{percent:0,common:1,agree:0});

  await f.vote(adult,1);
  const same=await f.matchOf(adult,person(3));
  assert.deepEqual(same,{percent:100,common:1,agree:1});
});

test('three of four common answers make 75 percent and a skip is never compared',async t=>{
  const f=await fixture(t);
  for(const offset of [0,1,2,3,4,5])await f.vote(guest,offset%2===0?0:1,false,dayOffset(offset));
  await f.vote(adult,0,false,dayOffset(0));
  await f.vote(adult,1,false,dayOffset(1));
  await f.vote(adult,1,false,dayOffset(2));
  await f.vote(adult,1,false,dayOffset(3));
  await f.vote(adult,null,true,dayOffset(4));
  const matched=await f.matchOf(adult,person(3));
  assert.deepEqual(matched,{percent:75,common:4,agree:3},
    'the skipped day and the day only one side answered stay out of the count');

  await f.vote(guest,0,false,dayOffset(4));
  const afterSkip=await f.matchOf(adult,person(3));
  assert.equal(afterSkip.common,4,'my own skip is still a skip');
});

test('a peer who skipped a day loses that common question',async t=>{
  const f=await fixture(t);
  await f.vote(adult,0,false,dayOffset(0));
  await f.vote(adult,0,false,dayOffset(1));
  await f.vote(guest,0,false,dayOffset(0));
  await f.vote(guest,null,true,dayOffset(1));
  const matched=await f.matchOf(adult,person(3));
  assert.deepEqual(matched,{percent:100,common:1,agree:1});
});

test('the feed carries the match and orders by compatibility first',async t=>{
  const f=await fixture(t);
  await f.vote(adult,0,false,dayOffset(0));
  await f.vote(adult,1,false,dayOffset(1));
  // 단비 agrees on both days, 하람 on today only, 모래 on neither.
  await f.vote(adult2,0,false,dayOffset(0));
  await f.vote(adult2,1,false,dayOffset(1));
  await f.vote(adult3,0,false,dayOffset(0));
  await f.vote(adult3,0,false,dayOffset(1));
  await f.vote(guest,1,false,dayOffset(0));

  const latest=await f.feed(adult,'all','all','latest');
  assert.equal(latest.total,3);
  const byName=Object.fromEntries(latest.items.map(row=>[row.name,row]));
  assert.equal(byName['단비'].match,100);
  assert.equal(byName['단비'].matchCommon,2);
  assert.equal(byName['하람'].match,50);
  assert.equal(byName['하람'].matchCommon,2);
  assert.equal(byName['모래'].match,0);
  assert.equal(byName['모래'].matchCommon,1);

  const ranked=await f.feed(adult,'all','all','match');
  assert.deepEqual(ranked.items.map(row=>row.name),['단비','하람','모래']);
  assert.deepEqual(ranked.items.map(row=>row.match),[100,50,0]);
  assert.deepEqual(ranked.items.map(row=>row.choice),[0,0,1]);
});

test('members without a common question come last in compatibility order',async t=>{
  const f=await fixture(t);
  // Yesterday only: 모래 answered, I did not.
  await f.vote(guest,0,false,dayOffset(1));
  // Today: I answer, 단비 answers, 하람 answers a different side.
  await f.vote(adult,0);
  await f.vote(adult2,0);
  await f.vote(adult3,1);
  const ranked=await f.feed(adult,'all','all','match');
  assert.deepEqual(ranked.items.map(row=>row.name),['단비','하람'],
    '모래 has no common question with me and is not in today\'s feed');
  assert.equal(ranked.items[0].match,100);
  assert.equal(ranked.items[1].match,0);

  const people=await f.people(adult,'all','match');
  assert.deepEqual(people.items.map(row=>row.name),['단비','하람','모래'],
    'the active-member card keeps peers without a common question at the end');
  assert.deepEqual(people.items.map(row=>row.match),[100,0,null]);
});

test('the compatibility board lists only recently active members, newest activity first for ties',async t=>{
  const f=await fixture(t);
  await f.vote(adult,0);
  await f.vote(guest,0);
  await f.vote(adult2,null,true);
  await f.db.query("insert into pajang_private.intros(member,body,created_at,updated_at) values($1,'주말엔 걷고 커피 마셔요',now(),now())",[person(3)]);
  await f.answer(person(4),dayOffset(2),'지난 질문에 남긴 답변',Date.now()-2*86400000);
  await f.vote(adult3,0,false,dayOffset(60));

  const board=await f.people(adult);
  assert.equal(board.windowDays,30);
  const names=board.items.map(row=>row.name);
  assert.deepEqual(names,['모래','단비']);
  const morae=board.items[0];
  assert.equal(morae.match,100);
  assert.equal(morae.activity.kind,'intro');
  assert.equal(morae.activity.text,'주말엔 걷고 커피 마셔요');
  const danbi=board.items[1];
  assert.equal(danbi.match,null);
  assert.equal(danbi.activity.kind,'answer');
  assert.equal(danbi.activity.text,'지난 질문에 남긴 답변');
  assert.equal(board.total,2,'the vote from 60 days ago is outside the window');

  const wide=await f.people(adult,'all','match',0,90);
  assert.deepEqual(wide.items.map(row=>row.name),['모래','하람','단비']);
  assert.equal(wide.windowDays,90);
});

test('the compatibility board hides my row, blocked pairs and the other gender',async t=>{
  const f=await fixture(t);
  await f.vote(adult,0);
  await f.vote(adult2,0);
  await f.vote(adult3,0);
  await f.db.query('insert into pajang_private.blocks(src,dst) values($1,$2)',[person(1),person(4)]);
  const board=await f.people(adult);
  assert.deepEqual(board.items.map(row=>row.name),['하람'],'보리 is me and 단비 is blocked');
  const females=await f.people(adult,'female');
  assert.deepEqual(females.items,[]);
  const males=await f.people(adult,'male');
  assert.deepEqual(males.items.map(row=>row.name),['하람']);
});

test('the compatibility board pages 24 at a time and reports the next offset',async t=>{
  const f=await fixture(t);
  await f.vote(adult,0);
  for(let index=0;index<26;index++){
    const owner='30000000-0000-4000-8000-'+String(index+1).padStart(12,'0');
    const id='40000000-0000-4000-8000-'+String(index+1).padStart(12,'0');
    await f.db.query(`insert into pajang_private.people(id,owner_id,name,region,interest)
      values($1,$2,$3,'서울특별시','book')`,[id,owner,'이웃'+(index+1)]);
    await f.db.query(`insert into pajang_private.balance_votes(day,member,question_index,choice,at)
      values((now() at time zone 'Asia/Seoul')::date,$1,pajang_private.balance_question_index((now() at time zone 'Asia/Seoul')::date),$2,now() - ($3 || ' minutes')::interval)`,
      [id,index%2,index]);
  }
  const first=await f.people(adult);
  assert.equal(first.total,26);
  assert.equal(first.items.length,24);
  assert.equal(first.next,24);
  const second=await f.people(adult,'all','match',24);
  assert.equal(second.items.length,2);
  assert.equal(second.next,null);
  const seen=new Set([...first.items,...second.items].map(row=>row.id));
  assert.equal(seen.size,26);
});

test('the introduction board orders by compatibility too',async t=>{
  const f=await fixture(t);
  await f.vote(adult,0);
  await f.vote(adult2,0);
  await f.vote(adult3,1);
  for(const [peer,body] of [[person(4),'단비의 소개'],[person(5),'하람의 소개']])
    await f.db.query('insert into pajang_private.intros(member,body,created_at,updated_at) values($1,$2,now(),now())',[peer,body]);
  const latest=await f.intros(adult);
  assert.deepEqual(latest.items.map(row=>row.body),['하람의 소개','단비의 소개']);
  const ranked=await f.intros(adult,'all','match');
  assert.deepEqual(ranked.items.map(row=>row.body),['단비의 소개','하람의 소개']);
  assert.deepEqual(ranked.items.map(row=>row.match),[100,0]);
  assert.equal(ranked.items[0].matchCommon,1);
});

test('the compatibility RPCs refuse guests, teens, strangers and blocked pairs',async t=>{
  const f=await fixture(t);
  await f.as(null,()=>assert.rejects(()=>f.call('select public.pajang_match_people() as value'),
    error=>error.code==='42501'));
  await f.as(teen,()=>assert.rejects(()=>f.call('select public.pajang_match_people() as value'),
    error=>error.code==='42501'&&/만 19세 이상/.test(error.message)));
  await f.as(teen,()=>assert.rejects(()=>f.call('select public.pajang_match_of($1) as value',[person(1)]),
    error=>error.code==='42501'));
  await f.as(adult,()=>assert.rejects(()=>f.call('select public.pajang_match_of($1) as value',[person(1)]),
    error=>error.code==='42501'&&/이용할 수 없어요/.test(error.message)));
  await f.db.query('insert into pajang_private.blocks(src,dst) values($1,$2)',[person(1),person(3)]);
  await f.as(adult,()=>assert.rejects(()=>f.call('select public.pajang_match_of($1) as value',[person(3)]),
    error=>error.code==='42501'));
  for(const args of [['monster'],['all','monster'],['all','match',10001],['all','match',-1]])
    await assert.rejects(()=>f.people(adult,...args),error=>error.code==='22023');
  await assert.rejects(()=>f.feed(adult,'all','all','monster'),error=>error.code==='22023');
  await assert.rejects(()=>f.intros(adult,'all','monster'),error=>error.code==='22023');
});

test('my own new vote changes the percentage right away',async t=>{
  const f=await fixture(t);
  for(const offset of [0,1])await f.vote(guest,0,false,dayOffset(offset));
  await f.vote(adult,1,false,dayOffset(1));
  assert.deepEqual(await f.matchOf(adult,person(3)),{percent:0,common:1,agree:0});
  await f.vote(adult,0,false,dayOffset(0));
  assert.deepEqual(await f.matchOf(adult,person(3)),{percent:50,common:2,agree:1},
    'the answer I just changed is in the next read');
});

test('a signal from the activity board works without today\'s answer and shares the three free signals',async t=>{
  const f=await fixture(t);
  await f.vote(adult,0);
  await f.vote(guest,0,false,dayOffset(1));
  await f.db.query("insert into pajang_private.intros(member,body,created_at,updated_at) values($1,'소개',now(),now())",[person(4)]);
  await f.vote(adult3,0,false,dayOffset(90));
  const send=(who,peer,note='')=>f.as(who,()=>f.call('select public.pajang_match_signal($1,$2) as value',[peer,note]));
  await assert.rejects(()=>send(adult,person(1)),error=>error.code==='42501'&&/이용할 수 없어요/.test(error.message));
  await assert.rejects(()=>send(adult,person(5)),
    error=>error.code==='42501'&&/최근에 활동한/.test(error.message));
  const first=await send(adult,person(3));
  assert.deepEqual(first,{sent:true,match:false,remaining:2});
  const again=await send(adult,person(3));
  assert.equal(again.remaining,2,'an existing signal is not charged twice');
  const back=await send(guest,person(1));
  assert.equal(back.match,true,'the peer\'s signal opens the chat');
  const third=await send(adult,person(4));
  assert.equal(third.remaining,1);
  const fourth=await f.db.query("insert into pajang_private.people(id,owner_id,name) values($1,$2,'들풀')",
    [person(6),'50000000-0000-4000-8000-000000000006']);
  assert.ok(fourth);
  await f.db.query("insert into pajang_private.intros(member,body,created_at,updated_at) values($1,'소개2',now(),now())",[person(6)]);
  await f.db.query("insert into pajang_private.signals(src,dst,day,note,at) values($1,$2,(now() at time zone 'Asia/Seoul')::date,'',1)",[person(1),person(2)]);
  await assert.rejects(()=>send(adult,person(6)),error=>error.code==='42501'&&/모두 사용/.test(error.message));
});

test('a hidden or expired answer is neither activity nor a snippet on the board',async t=>{
  const f=await fixture(t);
  await f.vote(adult,0);
  // 하람 answered yesterday but the answer was hidden by moderation.
  await f.answer(person(5),dayOffset(1),'숨겨진 답변',Date.now()-86400000);
  await f.db.query("insert into ojjuda_admin_internal.pajang_answer_moderation(person,day,slot) values($1,$2::date,'pm')",
    [person(5),dayOffset(1)]);
  // 단비 answered for that round only, so an older round no longer shows it.
  await f.answer(person(4),dayOffset(2),'그 차례에만 공개한 답변',Date.now()-86400000,{archived:false,window:30});
  const board=await f.people(adult);
  assert.deepEqual(board.items,[],
    'a moderated answer and a round-only answer give no activity row');
  const send=(peer)=>f.as(adult,()=>f.call('select public.pajang_match_signal($1,$2) as value',[peer,'']));
  await assert.rejects(()=>send(person(5)),error=>error.code==='42501'&&/최근에 활동한/.test(error.message));
  await assert.rejects(()=>send(person(4)),error=>error.code==='42501'&&/최근에 활동한/.test(error.message));

  // The same answer shared beyond its round stays visible and does count.
  await f.answer(person(3),dayOffset(1),'공개 중인 답변',Date.now()-86400000);
  const visible=await f.people(adult);
  assert.deepEqual(visible.items.map(row=>row.name),['모래']);
  assert.equal(visible.items[0].activity.kind,'answer');
  assert.equal(visible.items[0].activity.text,'공개 중인 답변');
});
