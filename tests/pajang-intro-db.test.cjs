const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {PGlite}=require('@electric-sql/pglite');

const root=path.resolve(__dirname,'..');
const migration=fs.readFileSync(path.join(root,'supabase/migrations/20261130230000_pajang_intros.sql'),'utf8');
const balanceMigration=fs.readFileSync(path.join(root,'supabase/migrations/20261130210000_pajang_balance_365.sql'),'utf8');

const adult='10000000-0000-4000-8000-000000000001';
const teen='10000000-0000-4000-8000-000000000002';
const guest='10000000-0000-4000-8000-000000000003';
const adult2='10000000-0000-4000-8000-000000000004';
const adult3='10000000-0000-4000-8000-000000000005';
const person=id=>'20000000-0000-4000-8000-'+String(id).padStart(12,'0');

// The schema the intro RPCs read, with the adult, block and member helpers the
// rest of Pajang already provides. The balance migration is installed next to it
// so both boards can share one member and one daily signal budget.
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
  const regions=['서울특별시','서울특별시','부산광역시','서울특별시','서울특별시'];
  for(const [index,[owner,name]] of names.entries())
    await db.query(`insert into pajang_private.people(id,owner_id,name,region,interest,gender_visibility_choice,avatar)
      values($1,$2,$3,$4,'book',true,'{"id":31}'::jsonb)`,[ids[index],owner,name,regions[index]]);
  const as=async (who,run)=>{
    await db.query('select set_config($1,$2,false)',['request.jwt.claims',JSON.stringify(who?{sub:who}:{})]);
    return run();
  };
  const call=async (sql,params=[])=> (await db.query(sql,params)).rows[0].value;
  return {
    db,as,call,
    today:(await db.query("select (now() at time zone 'Asia/Seoul')::date::text as d")).rows[0].d,
    list:(who,gender='all',order='latest',offset=0)=>as(who,()=>call(
      'select public.pajang_intros_list($1,$2,$3) as value',[gender,order,offset])),
    write:(who,body)=>as(who,()=>call('select public.pajang_intro_upsert($1) as value',[body])),
    remove:(who)=>as(who,()=>call('select public.pajang_intro_delete() as value')),
    signal:(who,peer,note='')=>as(who,()=>call('select public.pajang_intro_signal($1,$2) as value',[peer,note])),
  };
}

test('the intro board refuses guests, teens and members who never joined Pajang',async t=>{
  const f=await fixture(t);
  await f.as(null,()=>assert.rejects(()=>f.call('select public.pajang_intros_list() as value'),
    error=>error.code==='42501'));
  await f.as(teen,()=>assert.rejects(()=>f.call('select public.pajang_intros_list() as value'),
    error=>error.code==='42501'&&/만 19세 이상/.test(error.message)));
  await f.as(teen,()=>assert.rejects(()=>f.call("select public.pajang_intro_upsert('안녕하세요') as value"),
    error=>error.code==='42501'));
  await f.db.query('delete from pajang_private.people where owner_id=$1',[adult]);
  await f.as(adult,()=>assert.rejects(()=>f.call('select public.pajang_intros_list() as value'),
    error=>error.code==='42501'&&/참여/.test(error.message)));
});

test('a member writes one masked introduction and other members read it on the board',async t=>{
  const f=await fixture(t);
  const empty=await f.list(adult);
  assert.equal(empty.mine,null);
  assert.deepEqual(empty.items,[]);

  const written=await f.write(adult,'  주말엔 금칙 없이 걷고, 커피 마시는 걸 좋아해요.  ');
  assert.equal(written.body,'주말엔 ❤️❤️ 없이 걷고, 커피 마시는 걸 좋아해요.','the body is trimmed and masked');
  assert.ok(written.createdAt&&written.updatedAt);

  const mine=await f.list(adult);
  assert.equal(mine.mine.body,written.body);
  assert.equal(mine.items.length,0,'my own introduction stays out of my list');

  const seen=await f.list(adult2);
  assert.equal(seen.total,1);
  const card=seen.items[0];
  assert.equal(card.id,person(1));
  assert.equal(card.name,'보리');
  assert.equal(card.region,'서울특별시');
  assert.equal(card.interest,'book');
  assert.equal(card.gender,'male','the gender dot follows the shared visibility rule');
  assert.equal(card.avatarId,31);
  assert.equal(card.body,written.body);
  assert.equal(card.sent,false);
  assert.equal(card.received,false);
  assert.equal(seen.mine,null);
});

test('the body is capped at 300 characters and an empty line is refused',async t=>{
  const f=await fixture(t);
  await assert.rejects(()=>f.write(adult,'   '),error=>error.code==='22023'&&/입력/.test(error.message));
  await assert.rejects(()=>f.write(adult,'가'.repeat(301)),
    error=>error.code==='22023'&&/300자/.test(error.message));
  const exact=await f.write(adult,'가'.repeat(300));
  assert.equal([...exact.body].length,300);
  const masked=await f.write(adult,'금칙'+'나'.repeat(296));
  assert.equal([...masked.body].length,300,'a masked span counts as its longer replacement');
  await assert.rejects(()=>f.write(adult,'금칙'+'나'.repeat(298)),
    error=>error.code==='22023'&&/300자/.test(error.message),'the server measures the masked body');
});

test('writing again replaces the active introduction and moves it to the top',async t=>{
  const f=await fixture(t);
  await f.write(adult,'처음 쓴 소개예요.');
  await f.write(adult2,'다른 사람의 소개예요.');
  const before=await f.list(guest);
  assert.equal(before.items[0].name,'단비','newest first');
  await f.db.query("update pajang_private.intros set updated_at=updated_at-interval '1 hour' where member=$1",[person(4)]);
  const reordered=await f.list(guest);
  assert.equal(reordered.items[0].name,'보리');
  const born=await f.db.query('select created_at from pajang_private.intros where member=$1',[person(1)]);

  const edited=await f.write(adult,'고쳐 쓴 소개예요.');
  assert.equal(edited.body,'고쳐 쓴 소개예요.');
  const kept=await f.db.query('select created_at,updated_at from pajang_private.intros where member=$1',[person(1)]);
  assert.equal(kept.rows[0].created_at.toISOString(),born.rows[0].created_at.toISOString(),
    'an edit keeps the first created date');
  assert.ok(kept.rows[0].updated_at>kept.rows[0].created_at,'an edit moves the updated date');
  const rows=await f.db.query('select count(*)::int as n from pajang_private.intros where member=$1',[person(1)]);
  assert.equal(rows.rows[0].n,1,'one active introduction per member');
  const after=await f.list(guest);
  assert.equal(after.items[0].name,'보리','an edit bumps the card back to the top');
  assert.equal(after.items[0].body,'고쳐 쓴 소개예요.');
  assert.equal(after.total,2);
});

test('deleting my introduction removes the card and the signal target',async t=>{
  const f=await fixture(t);
  assert.deepEqual(await f.remove(adult),{deleted:true});
  await f.write(adult,'지금 소개예요.');
  await f.write(adult2,'보는 사람이에요.');
  const removed=await f.remove(adult);
  assert.deepEqual(removed,{deleted:true});
  const seen=await f.list(adult2);
  assert.equal(seen.total,0);
  await assert.rejects(()=>f.signal(adult2,person(1)),
    error=>error.code==='42501'&&/자기소개를 남긴/.test(error.message));
  assert.equal((await f.list(adult)).mine,null);
});

test('the gender dots and the same-region order narrow the board',async t=>{
  const f=await fixture(t);
  await f.write(adult,'서울 사람이에요.');
  await f.write(adult2,'같은 서울 사람이에요.');
  await f.write(guest,'부산 사람이에요.');
  const women=await f.list(adult3,'female');
  assert.deepEqual(women.items.map(row=>row.name),['단비']);
  assert.equal(women.total,1);
  const locals=await f.list(adult2,'all','local');
  assert.deepEqual(locals.items.map(row=>row.name),['보리','모래'],'same region first, then the rest');
  const menu=await f.list(adult2,'all','latest');
  assert.deepEqual(menu.items.map(row=>row.name).sort(),['모래','보리'].sort());
  await assert.rejects(()=>f.list(adult,'여성'),error=>error.code==='22023');
  await assert.rejects(()=>f.list(adult,'all','오래된순'),error=>error.code==='22023');
  await assert.rejects(()=>f.list(adult,'all','latest',-1),error=>error.code==='22023');
});

test('blocked pairs never see each other and the page has a next offset',async t=>{
  const f=await fixture(t);
  await f.write(guest,'차단될 소개예요.');
  await f.db.query('insert into pajang_private.blocks(src,dst) values($1,$2)',[person(1),person(3)]);
  const seen=await f.list(adult);
  assert.deepEqual(seen.items,[]);
  assert.equal(seen.total,0);
  const ids=[];
  for(let index=6;index<=31;index++){
    const owner='30000000-0000-4000-8000-'+String(index).padStart(12,'0');
    await f.db.query('insert into auth.users(id) values($1)',[owner]);
    const member='40000000-0000-4000-8000-'+String(index).padStart(12,'0');
    await f.db.query(`insert into pajang_private.people(id,owner_id,name) values($1,$2,$3)`,
      [member,owner,'소개'+index]);
    await f.db.query('insert into pajang_private.intros(member,body) values($1,$2)',[member,'소개 본문 '+index]);
    ids.push(member);
  }
  const first=await f.list(adult2);
  assert.equal(first.items.length,24);
  assert.equal(first.total,27);
  assert.equal(first.next,24);
  const second=await f.list(adult2,'all','latest',24);
  assert.equal(second.items.length,3);
  assert.equal(second.next,null);
});

test('a signal from an introduction costs one of the three free signals and opens a chat when mutual',async t=>{
  const f=await fixture(t);
  await f.write(adult,'신호를 받을 소개예요.');
  await f.write(guest,'신호를 보낼 소개예요.');
  await f.write(adult2,'두 번째 소개예요.');
  await f.write(adult3,'세 번째 소개예요.');
  await assert.rejects(()=>f.signal(adult2,person(1),'가'.repeat(121)),
    error=>error.code==='22023'&&/120자/.test(error.message));
  await assert.rejects(()=>f.signal(adult2,person(2)),error=>error.code==='42501',
    'my own introduction is not a target');
  const first=await f.signal(adult2,person(1),'금칙 소개 잘 봤어요');
  assert.deepEqual(first,{sent:true,match:false,remaining:2});
  const again=await f.signal(adult2,person(1));
  assert.equal(again.remaining,2,'an existing signal is not charged twice');
  const stored=await f.db.query('select note from pajang_private.signals where src=$1 and dst=$2',[person(4),person(1)]);
  assert.equal(stored.rows[0].note,'❤️❤️ 소개 잘 봤어요','the note passes the shared mask');
  await f.signal(adult2,person(3));
  const third=await f.signal(adult2,person(5));
  assert.equal(third.remaining,0,'the third signal of the day is the last one');
  await f.db.query('insert into auth.users(id) values($1)',['30000000-0000-4000-8000-000000000009']);
  await f.db.query('insert into pajang_private.people(id,owner_id,name) values($1,$2,$3)',
    ['40000000-0000-4000-8000-000000000009','30000000-0000-4000-8000-000000000009','새소개']);
  await f.db.query("insert into pajang_private.intros(member,body) values($1,'새로 쓴 소개예요.')",
    ['40000000-0000-4000-8000-000000000009']);
  await assert.rejects(()=>f.signal(adult2,'40000000-0000-4000-8000-000000000009'),
    error=>error.code==='42501'&&/모두 사용/.test(error.message));
  const back=await f.signal(adult,person(4));
  assert.deepEqual(back,{sent:true,match:true,remaining:2});
  const seen=await f.list(adult);
  assert.equal(seen.items.find(row=>row.id===person(4)).sent,true,'my signal shows on their card');
  assert.equal(seen.items.find(row=>row.id===person(4)).received,true,'their signal shows back');
});

test('introductions and the daily balance share the same three free signals',async t=>{
  const f=await fixture(t);
  await f.db.exec(balanceMigration);
  await f.write(adult,'같이 쓰는 신호예요.');
  await f.write(guest,'같이 쓰는 신호 두 번째예요.');
  const vote=async (who,choice)=>f.as(who,()=>f.call('select public.pajang_balance_vote(null,$1,false,\'\') as value',[choice]));
  await vote(adult,0);
  await vote(guest,0);
  await vote(adult2,0);
  await vote(adult3,0);
  await f.signal(adult,person(3));
  const balance=f.as(adult,()=>f.call('select public.pajang_balance_signal($1,null,\'\') as value',[person(4)]));
  assert.equal((await balance).remaining,1,'one budget across both boards');
});
