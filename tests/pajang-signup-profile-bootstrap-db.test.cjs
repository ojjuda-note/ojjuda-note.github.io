const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {fixture:accountFixture}=require('./fixtures/pajang-answer-likes-fixture.cjs');
const directory=path.join(__dirname,'../supabase/migrations');
const read=name=>fs.readFileSync(path.join(directory,name),'utf8');
const captured=fs.readFileSync(path.join(__dirname,'fixtures/pajang-signup-account-functions.sql'),'utf8');
const member=fs.readFileSync(path.join(__dirname,'fixtures/pajang-member-before-entry-unification.sql'),'utf8');
const clock=sql=>sql.replaceAll('clock_timestamp()','public.answer_edit_test_now()')
  .replaceAll('statement_timestamp()','public.answer_edit_test_now()')
  .replace(/\bnow\(\)/g,'public.answer_edit_test_now()');
const consent={name:'파장새회원',region:'서울특별시',interest:'book',consent:true};

function definition(sql,name){
  const start=sql.search(new RegExp(`create(?: or replace)? function ${name.replaceAll('.','\\.')}\\(`,'i'));
  assert.ok(start>=0,'missing function '+name);
  const tail=sql.slice(start),delimiter=tail.match(/\bas\s+(\$\w*\$)/i);
  const bodyStart=delimiter.index+delimiter[0].length;
  const end=tail.indexOf(delimiter[1]+';',bodyStart)+delimiter[1].length+1;
  return tail.slice(0,end).replace(/^create function/i,'create or replace function');
}

async function setup(t){
  const f=await accountFixture(t,read('20261121154047_pajang_answer_likes.sql'));
  const {db,value,as}=f;
  await db.exec(`
    create role park_junior;
    create schema ojjuda_rewards_internal;
    alter table auth.users add column last_sign_in_at timestamptz;
    alter table public.profiles add constraint profiles_owner foreign key(id) references auth.users(id),
      add constraint profiles_nickname_key unique(nickname),
      add constraint profiles_nickname_check check(char_length(replace(nickname,'❤️❤️','♥')) between 1 and 12);
    alter table public.user_private add column banned_until timestamptz,
      add column owned jsonb not null default '{}',add column last_checkin date,
      add column last_seen_at timestamptz,add constraint wallet_owner foreign key(user_id) references auth.users(id);
    create table ojjuda_account_deletion.requests(user_id uuid primary key);
    create table ojjuda_rewards_internal.visit_gifts(user_id uuid primary key,first_visit_ju integer,
      launch_ju integer,offered_at timestamptz default statement_timestamp());
    create table public.app_config(key text primary key,value jsonb);
    insert into public.app_config values('first_visit_ju','100');
    alter table pajang_private.people add column avatar jsonb default '{"id":31}',
      add column gender_visibility_choice boolean;
    insert into pajang_private.region_choices values('서울특별시');
    select set_config('pajang.test_now','2026-12-02T04:00:00Z',false);
  `);
  await db.exec(definition(read('20261119051724_all_service_word_rules.sql'),'public.mask_banned'));
  await db.exec(clock(captured));
  await db.exec(`
    create trigger profile_mask before insert or update of nickname on public.profiles
      for each row execute function public.check_banned_cols('nickname');
    create trigger user_private_defaults before insert on public.user_private
      for each row execute function public.user_private_defaults();
    create trigger reserve_visit_gift after insert or update of last_seen_at on public.user_private
      for each row execute function ojjuda_rewards_internal.reserve_visit_gift();
    alter table public.profiles enable row level security;
    create policy profiles_select on public.profiles for select to authenticated using(true);
    create policy profiles_insert on public.profiles for insert to authenticated with check((select auth.uid())=id);
    create policy profiles_update on public.profiles for update to authenticated
      using(id=(select auth.uid()) and not public.is_banned((select auth.uid())))
      with check(id=(select auth.uid()) and not public.is_banned((select auth.uid())));
    alter table public.user_private enable row level security;
    create policy user_private_all on public.user_private to authenticated
      using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
    grant select,insert,update on public.profiles,public.user_private to authenticated;
    revoke all on auth.users,ojjuda_account_internal.member_identity,ojjuda_account_deletion.requests,
      ojjuda_rewards_internal.visit_gifts from public,anon,authenticated,park_junior;
    revoke all on schema ojjuda_restaurants_internal,ojjuda_account_deletion,
      ojjuda_account_internal,ojjuda_rewards_internal from public,anon,authenticated,park_junior;
  `);
  await db.exec(definition(read('20261125114508_pajang_member_gender_borders.sql'),'pajang_private.visible_member_gender'));
  await db.exec(definition(read('20261125134428_pajang_gender_bound_character_catalog.sql'),'pajang_private.public_portrait_id'));
  await db.exec(clock(definition(read('20261121165547_pajang_nearby_recent_answers.sql'),'pajang_private.nearby_people')));
  await db.exec(clock(member));

  const seed=async({profile=true,wallet=true,identity=true,birth='1990-01-01',anonymous=false,deleted=false,
    suspended=false,banned=false,pending=false}={})=>{
    const id=randomUUID(),actor={id,name:'회원'+id.slice(0,8)};
    await db.query(`insert into auth.users(id,is_anonymous,deleted_at,banned_until,last_sign_in_at)
      values($1,$2,case when $3 then public.answer_edit_test_now() end,
        case when $4 then public.answer_edit_test_now()+interval '1 year' end,public.answer_edit_test_now())`,
      [id,anonymous,deleted,suspended]);
    if(identity)await db.query('insert into ojjuda_account_internal.member_identity values($1,$2,null)',[id,birth]);
    if(profile)await db.query('insert into public.profiles values($1,$2)',[id,actor.name]);
    if(wallet){
      await db.query('insert into public.user_private(user_id) values($1)',[id]);
      await db.query(`update public.user_private set coins=765,owned='{"old":true}',
        banned_until=case when $2 then public.answer_edit_test_now()+interval '1 year' end where user_id=$1`,[id,banned]);
    }
    if(pending)await db.query('insert into ojjuda_account_deletion.requests values($1)',[id]);
    return actor;
  };
  const rpc=(actor,action,data={},role='authenticated',claims={})=>as(actor,
    ()=>value('select public.pajang_member($1,$2) as value',[action,data]),role,claims);
  const bootstrap=(actor,name=actor?.name,role='authenticated')=>as(actor,
    ()=>value('select public.ensure_member_for_note($1) as value',[name]),role);
  const age=(actor,claims={})=>as(actor,()=>value('select public.pajang_age_group() as value'),'authenticated',claims);
  const art=actor=>as(actor,()=>value('select public.pajang_art_allowed() as value'));
  const own=actor=>value(`select jsonb_build_object(
    'profile',(select to_jsonb(p) from public.profiles p where id=$1),
    'wallet',(select to_jsonb(w) from public.user_private w where user_id=$1),
    'gift',(select to_jsonb(g) from ojjuda_rewards_internal.visit_gifts g where user_id=$1),
    'person',(select to_jsonb(p) from pajang_private.people p where owner_id=$1)) as value`,[actor.id]);
  return {...f,seed,rpc,bootstrap,age,art,own};
}

test('a verified adult without the common profile reproduces 42501 and the existing owner RPC restores entry',async t=>{
  const f=await setup(t),actor=await f.seed({profile:false,wallet:false});
  assert.equal(await f.age(actor),'blocked');assert.equal(await f.art(actor),false);
  for(const action of ['entry','state','participate'])
    await assert.rejects(f.rpc(actor,action,consent),e=>e.code==='42501'&&e.message==='member_unavailable');
  assert.equal(await f.as(actor,()=>f.value('select current_user as value')),'authenticated');
  await assert.rejects(f.as(actor,()=>f.value('select ojjuda_restaurants_internal.member_allowed() as value')),{code:'42501'});
  await assert.rejects(f.as(actor,()=>f.value('select count(*) as value from ojjuda_account_internal.member_identity')),{code:'42501'});
  assert.equal(await f.bootstrap(actor),true);
  assert.equal(await f.age(actor),'adult');assert.equal(await f.art(actor),true);
  const entry=await f.rpc(actor,'entry');
  assert.equal(entry.joined,false);assert.equal(entry.nickname,actor.name);
  assert.equal((await f.own(actor)).wallet.coins,0);
  assert.equal((await f.own(actor)).gift.first_visit_ju,100);
  assert.equal((await f.own(actor)).gift.launch_ju,0);
  const created=await f.own(actor);
  assert.equal(await f.bootstrap(actor,'다른이름'),true);
  assert.deepEqual(await f.own(actor),created,'retry does not rename, reset a wallet or reserve a second gift');
  await assert.rejects(f.rpc(actor,'state'),e=>e.code==='42501'&&/먼저 파장/.test(e.message));
  await assert.rejects(f.rpc(actor,'participate',{...consent,consent:false}),/첫 참여 동의/);
  const joined=await f.rpc(actor,'participate',consent);
  assert.equal(joined.authenticated,true);assert.ok(joined.me.id);
  assert.equal((await f.rpc(actor,'state')).me.id,joined.me.id);
  assert.equal((await f.rpc(actor,'entry')).joined,true);
  assert.equal(await f.value('select count(*)::int as value from pajang_private.answers'),0);
  assert.equal(await f.value('select count(*)::int as value from pajang_private.locations'),0);
});

test('common-profile repair preserves an existing wallet, nickname and other members and respects nickname constraints',async t=>{
  const f=await setup(t),actor=await f.seed({profile:false}),peer=await f.seed();
  const wallet=(await f.own(actor)).wallet,peerBefore=await f.own(peer);
  for(const name of [null,'',' ','가'.repeat(13)])await assert.rejects(f.bootstrap(actor,name),{code:'22023'});
  await assert.rejects(f.bootstrap(actor,peer.name),{code:'23505'});
  assert.equal((await f.own(actor)).profile,null);
  await f.bootstrap(actor,'검사용금칙어이름');
  assert.equal((await f.own(actor)).profile.nickname,'❤️❤️이름');
  assert.deepEqual((await f.own(actor)).wallet,wallet);
  assert.deepEqual(await f.own(peer),peerBefore);
  await f.bootstrap(peer,'기존이름덮지않기');
  assert.deepEqual(await f.own(peer),peerBefore);
  await assert.rejects(f.as(actor,()=>f.db.query('insert into public.profiles(id,nickname) values($1,$2)',
    [randomUUID(),'남의프로필'])),{code:'42501'});
  const otherWallet=await f.as(actor,()=>f.db.query('update public.user_private set coins=0 where user_id=$1 returning user_id',[peer.id]));
  assert.deepEqual(otherWallet.rows,[],'RLS does not expose another wallet to an UPDATE');
  assert.deepEqual(await f.own(peer),peerBefore);
});

test('bootstrap never removes actual age, anonymity, deleted, suspended or withdrawal restrictions',async t=>{
  const f=await setup(t);
  for(const options of [
    {birth:'2007-12-03'},{birth:null},{birth:'2090-01-01'},{identity:false},
    {anonymous:true},{deleted:true},{suspended:true},{banned:true},{pending:true}
  ]){
    const actor=await f.seed({...options,profile:false});
    const prior=await f.own(actor);
    await f.bootstrap(actor);
    assert.deepEqual((await f.own(actor)).wallet,prior.wallet);
    assert.notEqual(await f.age(actor),'adult');assert.equal(await f.art(actor),false);
    await assert.rejects(f.rpc(actor,'entry'),{code:'42501'});
    await assert.rejects(f.rpc(actor,'participate',{...consent,age:30},'authenticated',
      {birth_date:'1990-01-01',user_metadata:{birth_date:'1990-01-01',age:30}}),{code:'42501'});
    assert.equal((await f.own(actor)).person,null);
  }
  const birthday=await f.seed({birth:'2007-12-02',profile:false});
  await f.bootstrap(birthday);assert.equal(await f.age(birthday),'adult');
  assert.equal((await f.rpc(birthday,'entry')).age,19);
  await assert.rejects(f.rpc(birthday,'entry',{},'authenticated',{is_anonymous:true}),{code:'42501'});
  for(const role of ['anon','park_junior']){
    await assert.rejects(f.bootstrap(birthday,birthday.name,role),{code:'42501'});
    await assert.rejects(f.rpc(birthday,'entry',{},role),{code:'42501'});
  }
  await assert.rejects(f.bootstrap(null,'이름'),{code:'42501'});
  await assert.rejects(f.rpc(null,'entry'),{code:'42501'});
});

test('rollback verification leaves no repaired profile, wallet, gift or Pajang participation behind',async t=>{
  const f=await setup(t),actor=await f.seed({profile:false,wallet:false});
  const before=await f.own(actor);
  await f.db.exec('begin');
  try{await f.bootstrap(actor);assert.equal((await f.rpc(actor,'entry')).joined,false);}
  finally{await f.db.exec('rollback');}
  assert.deepEqual(await f.own(actor),before);
  await assert.rejects(f.rpc(actor,'entry'),e=>e.code==='42501'&&e.message==='member_unavailable');
});
