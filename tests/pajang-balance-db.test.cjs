const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {PGlite}=require('@electric-sql/pglite');

const root=path.resolve(__dirname,'..');
const migration=fs.readFileSync(path.join(root,'supabase/migrations/20261130210000_pajang_balance_365.sql'),'utf8');
const feedFix=fs.readFileSync(path.join(root,'supabase/migrations/20261130220000_fix_pajang_balance_feed_v.sql'),'utf8');

const adult='10000000-0000-4000-8000-000000000001';
const teen='10000000-0000-4000-8000-000000000002';
const guest='10000000-0000-4000-8000-000000000003';
const adult2='10000000-0000-4000-8000-000000000004';
const adult3='10000000-0000-4000-8000-000000000005';
const person=id=>'20000000-0000-4000-8000-'+String(id).padStart(12,'0');

// The schema the balance RPCs read, with the adult, block and member helpers
// the rest of Pajang already provides.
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
  await db.exec(migration);
  await db.exec(feedFix);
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
  return {
    db,as,call,
    today:(await db.query("select (now() at time zone 'Asia/Seoul')::date::text as d")).rows[0].d,
    day:(who,date)=>as(who,()=>call('select public.pajang_balance_day($1::date) as value',[date??null])),
    vote:(who,choice,skip=false,date,reason='')=>as(who,()=>call('select public.pajang_balance_vote($1::date,$2,$3,$4) as value',[date??null,choice,skip,reason])),
    signal:(who,peer,date)=>as(who,()=>call('select public.pajang_balance_signal($1,$2::date,$3) as value',[peer,date??null,''])),
    feed:(who,gender='all',side='all',order='latest',offset=0)=>as(who,()=>call(
      'select public.pajang_balance_feed($1,$2,$3,$4) as value',[gender,side,order,offset])),
  };
}

test('the balance catalogue rotates one question per Seoul day',async t=>{
  const f=await fixture(t);
  const index=async day=>f.call('select pajang_private.balance_question_index($1::date) as value',[day]);
  const diff=days=>new Date(Date.UTC(2026,0,1)+days*86400000).toISOString().slice(0,10);
  assert.equal(await index(diff(0)),1);
  assert.equal(await index(diff(1)),2);
  assert.equal(await index(diff(364)),365);
  assert.equal(await index(diff(365)),1,'the year wraps back to the first question');
  assert.equal(await index('2028-01-01'),1,'leap years never shift the sequence');
  const today=await f.day(adult);
  assert.ok(today.questionIndex>=1&&today.questionIndex<=365);
  assert.equal(today.day,f.today);
});

test('the RPCs refuse guests, teens and members who never joined Pajang',async t=>{
  const f=await fixture(t);
  await f.as(null,()=>assert.rejects(()=>f.call('select public.pajang_balance_day() as value'),
    error=>error.code==='42501'));
  await f.as(teen,()=>assert.rejects(()=>f.call('select public.pajang_balance_day() as value'),
    error=>error.code==='42501'&&/만 19세 이상/.test(error.message)));
  await f.as(teen,()=>assert.rejects(()=>f.call("select public.pajang_balance_vote(null,0,false,'') as value"),
    error=>error.code==='42501'));
  await f.db.query('delete from pajang_private.people where owner_id=$1',[adult]);
  await f.as(adult,()=>assert.rejects(()=>f.call('select public.pajang_balance_day() as value'),
    error=>error.code==='42501'&&/참여/.test(error.message)));
});

test('a member votes, sees the tally and meets the same and other side',async t=>{
  const f=await fixture(t);
  const empty=await f.day(adult);
  assert.deepEqual(empty.mine,{});
  assert.equal(empty.total,0);
  assert.deepEqual(empty.choices.map(row=>row.count),[0,0,0,0]);
  assert.deepEqual(empty.same,{count:0,items:[]});
  assert.deepEqual(empty.other,{count:0,items:[]});
  assert.equal(empty.remaining,3);

  const mine=await f.vote(adult,0);
  assert.equal(mine.mine.choice,0);
  assert.equal(mine.total,1);
  assert.equal(mine.choices.find(row=>row.index===0).count,1);

  await f.vote(guest,0);
  await f.vote(adult2,1);
  const seen=await f.day(adult);
  assert.equal(seen.total,3);
  assert.equal(seen.same.count,1);
  assert.equal(seen.other.count,1);
  const same=seen.same.items[0];
  assert.equal(same.name,'모래');
  assert.equal(same.region,'서울특별시');
  assert.equal(same.avatarId,31);
  assert.equal(same.gender,null,'an unverified gender stays hidden');
  assert.equal(same.sent,false);
  assert.equal(same.received,false);
  assert.equal(seen.other.items[0].name,'단비');
  assert.equal(seen.other.items[0].gender,'female');
});

test('skipping withholds the member lists and a later vote replaces the skip',async t=>{
  const f=await fixture(t);
  await f.vote(guest,0);
  const skipped=await f.vote(adult,null,true);
  assert.equal(skipped.mine.skipped,true);
  assert.equal(skipped.mine.choice,null);
  assert.equal(skipped.total,1,'a skip is not a vote');
  assert.deepEqual(skipped.same.items,[]);
  assert.deepEqual(skipped.other.items,[]);
  const voted=await f.vote(adult,0,false,null,'같은 금칙 선택이에요');
  assert.equal(voted.mine.reason,'같은 ❤️❤️ 선택이에요','a stored reason goes through the service mask');
  assert.equal(voted.mine.skipped,false);
  assert.equal(voted.mine.choice,0);
  assert.equal(voted.same.items.length,1);
  assert.equal(voted.same.count,1);
});

test('blocked pairs never see each other and the payload hides the rest',async t=>{
  const f=await fixture(t);
  await f.vote(adult,0);
  await f.vote(guest,1);
  await f.db.query('insert into pajang_private.blocks(src,dst) values($1,$2)',[person(1),person(3)]);
  const seen=await f.day(adult);
  assert.equal(seen.total,2);
  assert.deepEqual(seen.same.items,[]);
  assert.deepEqual(seen.other.items,[]);
});

test('a balance signal counts against the three free signals and opens a chat when mutual',async t=>{
  const f=await fixture(t);
  await f.vote(adult,0);
  await f.vote(guest,0);
  await assert.rejects(()=>f.signal(adult,person(2)),error=>error.code==='42501'&&/참여한 회원/.test(error.message));
  await assert.rejects(()=>f.signal(adult,person(1)),error=>error.code==='42501');
  const first=await f.signal(adult,person(3));
  assert.deepEqual(first,{sent:true,match:false,remaining:2});
  const again=await f.signal(adult,person(3));
  assert.equal(again.remaining,2,'an existing signal is not charged twice');
  const back=await f.signal(guest,person(1));
  assert.equal(back.match,true);
  const mine=await f.day(adult);
  assert.equal(mine.remaining,2);
  const theirs=await f.day(guest);
  assert.equal(theirs.same.items[0].sent,true);
  assert.equal(theirs.same.items[0].received,true);
  const signals=await f.db.query('select count(*)::int as n from pajang_private.signals');
  assert.equal(signals.rows[0].n,2,'one signal per direction');
});

test('the third signal of the day is the last one and past days are capped at a year',async t=>{
  const f=await fixture(t);
  await f.vote(adult,0);
  await f.vote(guest,0);
  await f.vote(adult2,0);
  await f.vote(adult3,0);
  await f.signal(adult,person(3));
  await f.signal(adult,person(4));
  await f.db.query(`insert into pajang_private.signals(src,dst,day,note,at)
    values($1,$2,(now() at time zone 'Asia/Seoul')::date,'',1)`,[person(1),person(2)]);
  await assert.rejects(()=>f.signal(adult,person(5)),error=>error.code==='42501'&&/모두 사용/.test(error.message));
  const old=new Date(Date.parse(f.today+'T00:00:00Z')-365*86400000).toISOString().slice(0,10);
  await assert.rejects(()=>f.day(adult,old),error=>error.code==='22023');
  await assert.rejects(()=>f.vote(adult,0,false,old),error=>error.code==='22023');
  const past=await f.day(adult,new Date(Date.parse(f.today+'T00:00:00Z')-10*86400000).toISOString().slice(0,10));
  assert.equal(past.total,0);
  assert.ok(past.questionIndex>=1&&past.questionIndex<=365);
});

test('a member reads the balance feed for everybody, my side and another side',async t=>{
  const f=await fixture(t);
  await f.vote(adult,0,false,null,'나는 A');
  await f.vote(adult2,0,false,null,'같은 편이에요');
  await f.vote(adult3,2,false,null,'다른 편이에요');
  const all=await f.feed(adult);
  assert.equal(all.day,f.today);
  assert.ok(all.questionIndex>=1&&all.questionIndex<=365);
  assert.deepEqual(all.mine,{choice:0});
  assert.equal(all.total,2,'my own row is not in the feed');
  assert.deepEqual(all.items.map(row=>row.name).sort(),['단비','하람']);
  const danbi=all.items.find(row=>row.name==='단비');
  const haram=all.items.find(row=>row.name==='하람');
  assert.equal(danbi.choice,0);
  assert.equal(danbi.reason,'같은 편이에요');
  assert.equal(danbi.gender,'female');
  assert.equal(danbi.avatarId,31);
  assert.equal(danbi.sent,false);
  assert.equal(danbi.received,false);
  assert.equal(haram.choice,2);
  assert.equal(haram.gender,'male');
  assert.equal(all.next,null);

  const same=await f.feed(adult,'all','same');
  assert.equal(same.total,1);
  assert.deepEqual(same.items.map(row=>row.name),['단비']);
  assert.ok(same.items.every(row=>row.choice===0));

  const other=await f.feed(adult,'all','other');
  assert.equal(other.total,1);
  assert.deepEqual(other.items.map(row=>row.name),['하람']);
  assert.ok(other.items.every(row=>row.choice!==0));

  const female=await f.feed(adult,'female');
  assert.deepEqual(female.items.map(row=>row.name),['단비']);
  const male=await f.feed(adult,'male');
  assert.deepEqual(male.items.map(row=>row.name),['하람']);
});

test('the feed keeps the same-region order and hides skips, blocked pairs and my own row',async t=>{
  const f=await fixture(t);
  await f.vote(adult,0);
  await f.db.query("update pajang_private.people set region='부산광역시' where id=$1",[person(4)]);
  await f.vote(adult2,1,false,null,'부산에서');
  await f.vote(adult3,1,false,null,'서울에서');
  await f.vote(guest,null,true);

  const latest=await f.feed(adult,'all','all','latest');
  assert.deepEqual(latest.items.map(row=>row.name).sort(),['단비','하람'],'a skip is not listed');
  assert.equal(latest.total,2);

  const local=await f.feed(adult,'all','all','local');
  assert.equal(local.items[0].name,'하람','same-region voters come first in local order');
  assert.equal(local.items[0].region,'서울특별시','the row carries the voter region the order used');
  assert.deepEqual(local.items.map(row=>row.name),['하람','단비']);

  await f.db.query('insert into pajang_private.blocks(src,dst) values($1,$2)',[person(1),person(4)]);
  const blocked=await f.feed(adult,'all','all','latest');
  assert.deepEqual(blocked.items.map(row=>row.name),['하람'],'a blocked pair never sees each other');
  assert.equal(blocked.total,1);
});

test('the feed comes 24 to a page and reports the next offset',async t=>{
  const f=await fixture(t);
  await f.vote(adult,0);
  for(let index=0;index<26;index++){
    const owner='30000000-0000-4000-8000-'+String(index+1).padStart(12,'0');
    const id='40000000-0000-4000-8000-'+String(index+1).padStart(12,'0');
    await f.db.query(`insert into pajang_private.people(id,owner_id,name,region,interest)
      values($1,$2,$3,'서울특별시','book')`,[id,owner,'이웃'+(index+1)]);
    await f.db.query(`insert into pajang_private.balance_votes(day,member,question_index,choice,at)
      values((now() at time zone 'Asia/Seoul')::date,$1,1,$2,now())`,[id,index%2]);
  }
  const first=await f.feed(adult);
  assert.equal(first.total,26);
  assert.equal(first.items.length,24);
  assert.equal(first.next,24);
  const second=await f.feed(adult,'all','all','latest',24);
  assert.equal(second.items.length,2);
  assert.equal(second.next,null);
  const seen=new Set([...first.items,...second.items].map(row=>row.id));
  assert.equal(seen.size,26,'no voter is listed twice');
});

test('the feed asks for today\'s choice before a side filter and checks its filters',async t=>{
  const f=await fixture(t);
  await f.vote(adult2,0);
  await assert.rejects(()=>f.feed(adult,'all','same'),
    error=>error.code==='42501'&&/먼저 오늘의 선택/.test(error.message));
  await assert.rejects(()=>f.feed(adult,'all','other'),error=>error.code==='42501');
  await f.vote(adult,1);
  for(const args of [['monster'],['all','monster'],['all','all','monster'],['all','all','latest',10001],['all','all','latest',-1]])
    await assert.rejects(()=>f.feed(adult,...args),error=>error.code==='22023');
  await assert.rejects(()=>f.feed(teen),error=>error.code==='42501'&&/만 19세 이상/.test(error.message));
  await assert.rejects(()=>f.feed(null),error=>error.code==='42501');
});
