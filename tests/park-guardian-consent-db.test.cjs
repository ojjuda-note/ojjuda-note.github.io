const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {PGlite} = require('@electric-sql/pglite');
const {pgcrypto} = require('@electric-sql/pglite/contrib/pgcrypto');
const migration = name => fs.readFileSync(path.join(__dirname,'../supabase/migrations',name),'utf8');

async function createGuardianDb(t) {
  const db=new PGlite({extensions:{pgcrypto}});
  t.after(()=>db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role; create role authenticator;
    create schema auth; create schema ojjuda_note; create schema ojjuda_note_internal; create schema extensions;
    create extension pgcrypto with schema extensions;
    create schema cron;
    create function cron.schedule(text,text,text) returns bigint language sql as $$ select 1::bigint $$;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    create table auth.users(id uuid primary key, email text unique, encrypted_password text,
      raw_user_meta_data jsonb, raw_app_meta_data jsonb, role text not null default 'authenticated',
      created_at timestamptz not null default now(), banned_until timestamptz, is_anonymous boolean default false);
    create table public.app_admins(user_id uuid primary key);
    create function public.is_admin() returns boolean language sql security definer as $$
      select exists(select from public.app_admins where user_id=auth.uid())
    $$;
    create table public.profiles(id uuid primary key,nickname text not null);
    create table public.user_private(user_id uuid primary key, coins bigint not null default 0, banned_until timestamptz);
    alter table public.profiles enable row level security;
    alter table public.user_private enable row level security;
    create function auth.role() returns text language sql stable as $$
      select nullif(current_setting('request.jwt.claim.role',true),'')
    $$;
    create function auth.jwt() returns jsonb language sql stable as $$
      select jsonb_build_object('sub',auth.uid(),'role',auth.role())
    $$;
    create table ojjuda_note_internal.card_locations(card_id uuid primary key,author_id uuid not null,exact_lat double precision,exact_lon double precision);
  `);
  for(const name of ['20260928151422_member_identity_and_card_gender.sql','20260929145656_signup_age_14_plus.sql',
    '20261106222158_admin_permanent_ban_and_signup_validation.sql','20261106223617_signup_reserve_domains.sql']){
    await db.exec(migration(name));
  }
  await db.exec(`create table ojjuda_account_internal.location_preferences(user_id uuid primary key,enabled boolean not null,version bigint not null)`);
  await db.exec(migration('20261125042000_park_guardian_consent.sql'));
  return db;
}

test('Park requires an operator-verified single-use signup grant and a separate guardian location decision',async t=>{
  const db=await createGuardianDb(t);
  const admin=randomUUID(), member=randomUUID();
  const v=async(sql,args=[]) => (await db.query(sql,args)).rows[0]?.value;
  const actor=id=>db.query('select set_config($1,$2,false)',['request.jwt.claim.sub',id]);
  const dob=(years,days=0)=>v("select ((now() at time zone 'Asia/Seoul')::date-make_interval(years=>$1::int)+$2::int*interval '1 day')::date::text as value",[years,days]);
  const email='park-child-fixture@ojjuda.kr', guardian='park-guardian-fixture@ojjuda.kr';
  const twelve=await dob(12), thirteen=await dob(13), underTwelve=await dob(12,1), fourteen=await dob(14);
  let evidence=0;
  const record=(birth,allowed=false)=>v('select public.park_guardian_record_reply($1,$2,$3,$4,$5) as value',
    [email,birth,guardian,'test-reply-'+(++evidence),allowed]);
  const valid=code=>v('select public.park_guardian_code_valid($1) as value',[code]);
  const choice=d=>db.query('select public.park_guardian_change_choice($1,$2,$3,$4)',
    [email,guardian,'test-change-'+(++evidence),d]);
  let phone=12345680;
  const signup=(id,address,birth,extra={})=>db.query(`insert into auth.users(id,email,encrypted_password,raw_user_meta_data)
     values($1,$2,'fixture',$3)`,[id,address,{birth_yymmdd:birth.slice(2).replaceAll('-',''),gender_code:'3',
       phone_number:'010'+(++phone),terms_version:'park-guardian-v1',park_signup:true,...extra}]);
  const locate=()=>db.query('insert into ojjuda_note_internal.card_locations values($1,$2,37.0,127.0)',[randomUUID(),member]);
  await db.query('insert into public.app_admins values($1)',[admin]); await actor(admin);
  assert.equal(await v('select public.park_guardian_signup_open() as value'),false);
  await assert.rejects(()=>record(twelve),/park_signup_not_open/);
  await db.exec(`update ojjuda_account_internal.park_guardian_release set enabled=true`);
  await db.exec(`update ojjuda_account_internal.park_guardian_release set opens_at=now()+interval '1 day'`);
  assert.equal(await v('select public.park_guardian_signup_open() as value'),false);
  await db.exec(`update ojjuda_account_internal.park_guardian_release set opens_at=now()-interval '1 day'`);
  await actor(member);
  await assert.rejects(()=>record(twelve),/not_admin/);
  await actor(admin);
  await assert.rejects(()=>record(underTwelve),/invalid_guardian_reply/);
  await assert.rejects(()=>record(fourteen),/invalid_guardian_reply/);
  const first=await record(thirteen), code=await record(twelve);
  assert.equal(await valid(first),false);
  assert.equal(await valid(code),true);
  await assert.rejects(()=>signup(member,email,underTwelve,{park_guardian_code:code}),/signup_age_12/);
  await assert.rejects(()=>signup(member,email,twelve,{age_14_or_older:true}),/park_guardian_consent_required/);
  await assert.rejects(()=>signup(member,'other@example.kr',twelve,{park_guardian_code:code}),/park_guardian_consent_required/);
  await assert.rejects(()=>signup(member,email,thirteen,{park_guardian_code:code}),/park_guardian_consent_required/);
  assert.equal(await valid(code),true);
  await signup(member,email,twelve,{park_guardian_code:code});
  assert.equal(await valid(code),false);
  const account=(await db.query('select role,raw_user_meta_data,raw_app_meta_data from auth.users where id=$1',[member])).rows[0];
  assert.equal(account.role,'park_junior');
  assert.equal(account.raw_app_meta_data.park_guardian_account,true);
  assert.equal('park_guardian_code' in account.raw_user_meta_data,false);
  assert.equal(await v('select age_at_signup as value from ojjuda_account_internal.member_identity where user_id=$1',[member]),12);
  await assert.rejects(()=>signup(randomUUID(),'sibling@example.kr',twelve,{park_guardian_code:code}),/park_guardian_consent_required/);
  await assert.rejects(locate,/park_guardian_location_required/);
  await choice('allow_location'); await locate();
  await choice('withdraw_location');
  assert.equal(await v('select count(*)::int as value from ojjuda_note_internal.card_locations where author_id=$1',[member]),0);
  await assert.rejects(locate,/park_guardian_location_required/);
  await choice('withdraw_signup');
  assert.equal(await v('select banned_until=\'infinity\'::timestamptz as value from auth.users where id=$1',[member]),true);
  const ordinary=randomUUID();
  await signup(ordinary,'ordinary@example.kr',fourteen,{age_14_or_older:true,terms_version:'2026-11-20',park_signup:false});
  assert.equal(await v('select role as value from auth.users where id=$1',[ordinary]),'authenticated');
});

test('restricted Park sessions get their own profile, feed and drafts, and need separate consent for proximity and publishing',async t=>{
  const db=await createGuardianDb(t);
  const admin=randomUUID(), child=randomUUID(), adult=randomUUID(), existingCard=randomUUID();
  const email='park-access-fixture@example.kr', guardian='guardian@example.kr';
  const scalar=async(sql,args=[]) => (await db.query(sql,args)).rows[0]?.value;
  const claims=(id,role)=>db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role',$2,false)",[id||'',role||'']);
  const hook=()=>db.query('select public.check_park_junior_session()');
  const choice=async(decision)=>{
    await db.exec('reset role'); await claims(admin,'authenticated');
    await db.query('select public.park_guardian_change_choice($1,$2,$3,$4)',[email,guardian,'scope-'+decision,decision]);
    await claims(child,'park_junior'); await db.exec('set role park_junior');
  };
  // Keep the same public invoker/private definer boundaries and mandatory coordinates as the live Park RPCs.
  await db.exec(`
    create table ojjuda_note.cards(id uuid primary key default gen_random_uuid(),author_id uuid not null,body text not null);
    create view ojjuda_note_internal.visible_cards_feed with (security_barrier=true,security_invoker=false)
      as select id,body from ojjuda_note.cards;
    create view ojjuda_note.public_cards with (security_invoker=true) as select * from ojjuda_note_internal.visible_cards_feed;
    create function ojjuda_note.get_card(p_id uuid,p_lat double precision,p_lon double precision) returns text language plpgsql security definer as $$
BEGIN
      return (select body from ojjuda_note.public_cards where id=p_id);
    END; $$;
    create function ojjuda_note.list_cards(p_sort text,p_lat double precision,p_lon double precision,p_radius integer,p_limit integer,p_cursor jsonb)
      returns bigint language plpgsql security definer as $$
BEGIN
      return (select count(*) from ojjuda_note.public_cards);
    END; $$;
    create table ojjuda_note_internal.drafts(id uuid primary key,body jsonb);
    create function ojjuda_note_internal.save_draft(bigint,jsonb) returns void language sql security definer as $$
      insert into ojjuda_note_internal.drafts values(auth.uid(),$2) on conflict(id) do update set body=excluded.body
    $$;
    create function ojjuda_note_internal.read_draft() returns jsonb language sql security definer as $$
      select body from ojjuda_note_internal.drafts where id=auth.uid()
    $$;
    create function ojjuda_note_internal.discard_draft(bigint) returns void language sql security definer as $$
      delete from ojjuda_note_internal.drafts where id=auth.uid()
    $$;
    create function ojjuda_note.save_draft(bigint,jsonb) returns void language sql as $$select ojjuda_note_internal.save_draft($1,$2)$$;
    create function ojjuda_note.read_draft() returns jsonb language sql as $$select ojjuda_note_internal.read_draft()$$;
    create function ojjuda_note.discard_draft(bigint) returns void language sql as $$select ojjuda_note_internal.discard_draft($1)$$;
    create function ojjuda_note.publish_card(p_body text,p_lat double precision,p_lon double precision) returns uuid language plpgsql security definer as $$
    declare card uuid;
    begin
      if p_lat is null or p_lon is null then raise exception 'Invalid card input'; end if;
      if not exists(select from public.profiles p join public.user_private u on u.user_id=p.id where p.id=auth.uid()) then
        raise exception 'Card publishing unavailable'; end if;
      insert into ojjuda_note.cards(author_id,body) values(auth.uid(),p_body) returning id into card;
      insert into ojjuda_note_internal.card_locations values(card,auth.uid(),p_lat,p_lon);
      return card;
    end; $$;
    create function public.ojjuda_location_preference(boolean,bigint,uuid,boolean) returns jsonb language sql as $$ select '{}'::jsonb $$;
    revoke execute on all functions in schema ojjuda_note,ojjuda_note_internal from public;
    create schema unrelated_service;
    create function unrelated_service.enter() returns boolean language sql as $$select true$$;
    grant usage on schema unrelated_service to authenticated;
    revoke all on function unrelated_service.enter() from public;
    grant execute on function unrelated_service.enter() to authenticated;
  `);
  await db.exec(migration('20261125042200_park_junior_scope.sql'));
  assert.equal(await scalar("select pg_has_role('authenticator','park_junior','MEMBER') as value"),true);
  assert.equal(await scalar("select pg_has_role('park_junior','authenticated','MEMBER') as value"),false);
  assert.equal(await scalar("select 'pgrst.db_pre_request=public.check_park_junior_session'=any(rolconfig) as value from pg_roles where rolname='authenticator'"),true);
  await db.query('insert into public.app_admins values($1)',[admin]);
  await claims(admin,'authenticated'); await db.exec("update ojjuda_account_internal.park_guardian_release set enabled=true,opens_at=now()-interval '1 day'");
  const birth=await scalar("select ((now() at time zone 'Asia/Seoul')::date-interval '13 years')::date::text as value");
  const code=await scalar('select public.park_guardian_record_reply($1,$2,$3,$4,false) as value',[email,birth,guardian,'scope-proof']);
  const metadata={nickname:'공원친구',birth_yymmdd:birth.slice(2).replaceAll('-',''),gender_code:'3',phone_number:'01012345876',terms_version:'park-guardian-v1',park_signup:true,park_guardian_code:code};
  await db.query("insert into auth.users(id,email,encrypted_password,raw_user_meta_data) values($1,$2,'fixture',$3)",[child,email,metadata]);
  await db.query("update auth.users set role='authenticated',raw_app_meta_data='{}' where id=$1",[child]);
  assert.equal(await scalar("select role='park_junior' and raw_app_meta_data->>'park_guardian_account'='true' as value from auth.users where id=$1",[child]),true);
  const adultBirth=await scalar("select to_char((now() at time zone 'Asia/Seoul')::date-interval '20 years','YYMMDD') as value");
  await db.query("insert into auth.users(id,email,encrypted_password,raw_user_meta_data) values($1,$2,'fixture',$3)",
    [adult,'ordinary-access-fixture@example.kr',{birth_yymmdd:adultBirth,gender_code:'3',phone_number:'01012345877',terms_version:'2026-11-20',age_14_or_older:true}]);
  await db.query('insert into public.profiles values($1,$2)',[adult,'other']);
  await db.query('insert into public.user_private(user_id) values($1)',[adult]);
  await db.query('insert into ojjuda_note.cards values($1,$2,$3)',[existingCard,adult,'existing']);
  await claims(child,'park_junior'); await db.exec('set role park_junior'); await hook();
  assert.deepEqual((await db.query('select id,nickname from public.profiles')).rows,[{id:child,nickname:'공원친구'}]);
  assert.deepEqual((await db.query('select user_id from public.user_private')).rows,[{user_id:child}]);
  await assert.rejects(()=>db.query('select banned_until from public.user_private'),/permission denied/);
  await assert.rejects(()=>db.query('select * from ojjuda_account_internal.park_guardian_consents'),/permission denied/);
  await assert.rejects(()=>db.query('select unrelated_service.enter()'),/permission denied/);
  await assert.rejects(()=>db.query('select * from ojjuda_note.cards'),/permission denied/);
  assert.equal(await scalar('select body as value from ojjuda_note.public_cards'),'existing');
  const detail=(lat,lon)=>scalar('select ojjuda_note.get_card($1,$2,$3) as value',[existingCard,lat,lon]);
  const feed=(lat,lon)=>scalar("select ojjuda_note.list_cards('recent',$1,$2,1,10,null) as value",[lat,lon]);
  const publish=(lat,lon)=>scalar("select ojjuda_note.publish_card('new',$1,$2) as value",[lat,lon]);
  assert.equal(await detail(null,null),'existing');
  assert.equal(Number(await feed(null,null)),1);
  await db.query('select ojjuda_note.save_draft(0,$1)',[{body:'draft'}]);
  assert.deepEqual(await scalar('select ojjuda_note.read_draft() as value'),{body:'draft'});
  await db.query('select ojjuda_note.discard_draft(1)');
  assert.equal(await scalar('select ojjuda_note.read_draft() as value'),null);
  assert.equal(await scalar('select public.park_guardian_location_allowed() as value'),false);
  for(const op of [()=>detail(37,127),()=>feed(37,127),()=>publish(37,127)]) await assert.rejects(op,/park_guardian_location_required/);
  await assert.rejects(()=>publish(null,null),/Invalid card input/);
  assert.equal(Number(await feed(null,null)),1);
  await choice('allow_location'); await hook();
  assert.equal(await scalar('select public.park_guardian_location_allowed() as value'),true);
  assert.equal(await detail(37,127),'existing');
  assert.ok(await publish(37,127));
  assert.equal(Number(await feed(37,127)),2);
  await choice('withdraw_location'); await hook();
  await assert.rejects(()=>publish(37,127),/park_guardian_location_required/);
  assert.equal(Number(await feed(null,null)),2);
  await claims(child,'authenticated'); await db.exec('reset role;set role authenticated');
  await assert.rejects(hook,/park_membership_unavailable/);
  await claims(child,''); await assert.rejects(hook,/park_membership_unavailable/);
  await claims(null,'park_junior'); await assert.rejects(hook,/park_membership_unavailable/);
  await claims(adult,'park_junior'); await assert.rejects(hook,/park_membership_unavailable/);
  await claims(adult,'authenticated'); await hook();
  await claims(null,'anon'); await hook();
  await choice('withdraw_signup'); await assert.rejects(hook,/park_membership_unavailable/);
  await db.exec('reset role');
  assert.equal(Number(await scalar('select count(*) as value from ojjuda_note_internal.card_locations where author_id=$1',[child])),0);
  await db.query('delete from ojjuda_account_internal.park_guardian_consents where child_user_id=$1',[child]);
  await claims(child,'authenticated'); await db.exec('set role authenticated');
  await assert.rejects(hook,/park_membership_unavailable/);
});

test('Agit grants a scoped 12–13 membership, protects existing apps and revokes or upgrades only the right account',async t=>{
  const db=await createGuardianDb(t);
  const scalar=async(sql,args=[]) => (await db.query(sql,args)).rows[0]?.value;
  const claims=(id,role,route='')=>db.query(`select set_config('request.jwt.claim.sub',$1,false),
    set_config('request.jwt.claim.role',$2,false),set_config('request.path',$3,false)`,[id,role,route]);
  await db.exec(`
    create role park_junior; create schema ojjuda_groups_internal; create schema ojjuda_account_deletion;
    create table ojjuda_groups_internal.rooms(id uuid primary key,name text not null,description text not null,
      age_policy text not null,deleting boolean default false);
    alter table auth.users add column email_confirmed_at timestamptz, add column deleted_at timestamptz;
    create table auth.sessions(id uuid primary key,user_id uuid references auth.users on delete cascade);
    create function public.is_banned(uuid) returns boolean language sql as $$select false$$;
    create function public.has_banned(text) returns boolean language sql as $$select $1 like '%fixture-banned%'$$;
    create function public.check_park_junior_session() returns void language plpgsql as $$begin return; end $$;
    create function public.park_require_shared_relay_actor(p_actor uuid) returns uuid language plpgsql as $$begin return p_actor; end $$;
    create function ojjuda_account_deletion.prepare(uuid) returns void language plpgsql as $$begin if $1<>auth.uid() then raise exception 'account_changed'; end if; end$$;
    create function ojjuda_account_deletion.finish(uuid) returns void language plpgsql as $$begin delete from auth.users where id=$1 and id=auth.uid(); end$$;
  `);
  await db.exec(migration('20261204155549_agit_guardian_membership.sql'));
  // Run both guardian branches on the nullable-identity schema, not only the old trigger.
  await db.exec(`create table ojjuda_note_internal.member_gender(user_id uuid primary key,gender text,updated_at timestamptz);
    create schema ojjuda_restaurants_internal;
    create function ojjuda_restaurants_internal.member_allowed() returns boolean language sql as $$select true$$;
    create function public.admin_note(text,uuid,text,jsonb) returns void language plpgsql as $$begin end$$;`);
  for (const name of ['20260928154555_member_phone_edit.sql','20260928154916_member_admin_identity_edit.sql',
    '20260928155858_retain_withdrawn_member_accounts_one_month.sql','20260929025624_unique_phone_and_verified_recovery.sql',
    '20260929032535_direct_member_password_recovery.sql','20261122163836_pajang_age_groups.sql']) await db.exec(migration(name));
  const legacyId=randomUUID();
  await db.query(`insert into auth.users(id,email,encrypted_password,raw_user_meta_data) values($1,'legacy-member@ojjuda.kr','fixture',$2)`,[legacyId,{birth_yymmdd:'900101',gender_code:'1',phone_number:'01024681357',age_14_or_older:true,terms_version:'ordinary'}]);
  const oldIdentity=await scalar('select to_jsonb(i) as value from ojjuda_account_internal.member_identity i where user_id=$1',[legacyId]);
  await db.exec(migration('20261220143000_optional_signup_identity.sql'));
  assert.deepEqual(await scalar('select to_jsonb(i) as value from ojjuda_account_internal.member_identity i where user_id=$1',[legacyId]),oldIdentity,'existing identity is byte-for-byte unchanged');
  const minimal=(id,email,metadata={})=>db.query(`insert into auth.users(id,email,encrypted_password,raw_user_meta_data) values($1,$2,'fixture',$3)`,[id,email,{age_14_or_older:true,terms_version:'ordinary',...metadata}]);
  const first=randomUUID(),second=randomUUID();
  await minimal(first,'minimal-one@ojjuda.kr'); await minimal(second,'minimal-two@ojjuda.kr');
  for(const name of ['birth_date','gender','phone_number','age_at_signup'])assert.equal(await scalar('select '+name+' as value from ojjuda_account_internal.member_identity where user_id=$1',[first]),null);
  await assert.rejects(()=>minimal(randomUUID(),'bad-consent@ojjuda.kr',{age_14_or_older:false}),/signup_consent_required/);
  await assert.rejects(()=>minimal(randomUUID(),'bad-digits@ojjuda.kr',{birth_yymmdd:'000101'}),/invalid_birth_or_gender_code/);
  await assert.rejects(()=>minimal(randomUUID(),'bad-phone@ojjuda.kr',{phone_number:'01011111111'}),/invalid_signup_phone/);
  await claims(first,'authenticated'); await db.exec('set role authenticated');
  const complete=(birth,gender,phone,consent=true)=>scalar('select public.complete_my_member_identity($1,$2,$3,$4) as value',[birth,gender,phone,consent]);
  assert.equal(await scalar('select public.pajang_age_group() as value'),'blocked');
  await assert.rejects(()=>complete('1990-01-01','male',null,false),/identity_consent_required/);
  const dob='1990-01-01';
  assert.equal((await complete(dob,null,null)).phone_number,null);
  assert.equal(await scalar('select public.pajang_age_group() as value'),'blocked','DOB alone does not complete Pajang gender');
  assert.equal((await complete(null,'male',null)).gender,'male');
  assert.equal(await scalar('select public.pajang_age_group() as value'),'adult');
  await assert.rejects(()=>complete('1991-01-01',null,null),/member_identity_locked/);
  await assert.rejects(()=>complete(null,'female',null),/member_identity_locked/);
  await assert.rejects(()=>complete(null,null,'01024681357'),/phone_already_registered/);
  assert.equal((await complete(null,null,'01035682479')).phone_number,'01035682479');
  await assert.rejects(()=>db.query('select * from ojjuda_account_internal.member_identity'),/permission denied/);
  await db.exec('reset role');
  await db.query('delete from auth.users where id=$1',[first]);
  await assert.rejects(()=>minimal(randomUUID(),'minimal-one@ojjuda.kr'),/rejoin_wait_3_days/);
  await claims(second,'authenticated'); await db.exec('set role authenticated');
  await assert.rejects(()=>complete(null,null,'01035682479'),/rejoin_wait_3_days/);
  await db.exec('reset role');

  assert.equal(await scalar("select public.agit_guardian_signup_open()=(now()>=timestamptz '2027-01-05 00:00:00+09') as value"),true);
  const admin=randomUUID(),child=randomUUID(),guardian='guardian-fixture@ojjuda.kr';
  const twelve=await scalar("select ((now() at time zone 'Asia/Seoul')::date-interval '12 years')::date::text as value");
  const thirteen=await scalar("select ((now() at time zone 'Asia/Seoul')::date-interval '13 years')::date::text as value");
  const eleven=await scalar("select ((now() at time zone 'Asia/Seoul')::date-interval '12 years'+interval '1 day')::date::text as value");
  const adultDOB=await scalar("select ((now() at time zone 'Asia/Seoul')::date-interval '15 years')::date::text as value");
  const record=(email,birth=twelve)=>scalar('select public.agit_guardian_record_reply($1,$2,$3,$4) as value',[email,birth,guardian,randomUUID()]);
  let phone=24512144;
  const signup=(id,email,birth,fields)=>db.query(`insert into auth.users(id,email,encrypted_password,raw_user_meta_data)
    values($1,$2,'fixture',$3)`,[id,email,{birth_yymmdd:birth.slice(2).replaceAll('-',''),gender_code:'3',
      phone_number:'010'+(++phone),nickname:'테스트',...fields}]);
  const metadata=code=>({terms_version:'agit-guardian-v1',agit_signup:true,agit_guardian_code:code});
  const email='agit-child-fixture@ojjuda.kr';
  const directory=()=>scalar('select public.agit_junior_group_directory() as value');
  const hook=()=>db.query('select public.check_agit_and_park_session()');
  await db.query('insert into public.app_admins values($1)',[admin]);
  await claims(admin,'authenticated');
  await db.exec('create or replace function public.agit_guardian_signup_open() returns boolean language sql as $$select false$$');
  await assert.rejects(()=>record(email),/agit_signup_not_open/);
  await db.exec('create or replace function public.agit_guardian_signup_open() returns boolean language sql as $$select true$$');
  await assert.rejects(()=>record(email,eleven),/invalid_guardian_reply/);
  await assert.rejects(()=>record(email,adultDOB),/invalid_guardian_reply/);
  await assert.rejects(()=>record(guardian),/invalid_guardian_reply/);
  await claims(child,'authenticated'); await assert.rejects(()=>record(email),/not_admin/);
  await claims(admin,'authenticated');
  const expired=await record(email);
  await db.query("update ojjuda_account_internal.agit_guardian_consents set expires_at=now() where token_digest=sha256(convert_to($1,'UTF8'))",[expired]);
  assert.equal(await scalar('select public.agit_guardian_code_valid($1) as value',[expired]),false);
  await assert.rejects(()=>signup(child,email,twelve,metadata(expired)),/agit_guardian_consent_required/);
  const old=await record(email), code=await record(email);
  assert.equal(await scalar('select public.agit_guardian_code_valid($1) as value',[old]),false);
  assert.equal(await scalar('select public.agit_guardian_code_valid($1) as value',[code]),true);
  assert.equal(await scalar('select public.park_guardian_code_valid($1) as value',[code]),false);
  await assert.rejects(()=>signup(child,email,twelve,{age_14_or_older:true,terms_version:'ordinary'}),/signup_age_14_or_older_required/);
  await assert.rejects(()=>minimal(child,email),/guardian_consent_required/);
  await assert.rejects(()=>signup(child,email,eleven,metadata(code)),/signup_age_12/);
  await assert.rejects(()=>signup(child,email,thirteen,metadata(code)),/agit_guardian_consent_required/);
  await assert.rejects(()=>signup(child,'different@ojjuda.kr',twelve,metadata(code)),/agit_guardian_consent_required/);
  await assert.rejects(()=>signup(child,email,twelve,{...metadata(code),park_signup:true}),/agit_guardian_consent_required/);
  await signup(child,email,twelve,{...metadata(code),referrer_code:randomUUID(),campaign_visit_token:randomUUID()});
  assert.equal(await scalar('select count(*)::int as value from public.profiles where id=$1',[child]),0);
  assert.equal(await scalar('select count(*)::int as value from public.user_private where user_id=$1',[child]),0);
  assert.equal(await scalar("select not(raw_user_meta_data ?| array['referrer_code','campaign_visit_token']) as value from auth.users where id=$1",[child]),true);
  assert.equal(await scalar('select public.agit_guardian_code_valid($1) as value',[code]),false);
  assert.equal(await scalar("select role='agit_junior' and raw_app_meta_data->>'agit_guardian_account'='true' and not(raw_user_meta_data ? 'agit_guardian_code') as value from auth.users where id=$1",[child]),true);
  await db.query("update auth.users set role='authenticated',raw_app_meta_data='{}' where id=$1",[child]);
  assert.equal(await scalar('select role as value from auth.users where id=$1',[child]),'agit_junior');
  await assert.rejects(()=>db.query('select public.park_require_shared_relay_actor($1)',[child]),/agit_junior_service_only/);
  await claims(child,'authenticated','/rpc/group_board'); await assert.rejects(hook,/agit_membership_unavailable/);
  await claims(child,'agit_junior','/rpc/agit_junior_group_directory'); await assert.rejects(hook,/agit_membership_unavailable/);
  await db.query('update auth.users set email_confirmed_at=now() where id=$1',[child]);
  const visible=randomUUID(),adultRoom=randomUUID();
  await db.query(`insert into ojjuda_groups_internal.rooms values($1,'모임','공개 설명','all',false),
    ($2,'성인 모임','','adults',false),($3,'fixture-banned','','all',false),($4,'연락처','010-2345-1234','all',false)`,[visible,adultRoom,randomUUID(),randomUUID()]);
  await db.exec('set role agit_junior'); await hook();
  assert.deepEqual(await directory(),[{id:visible,name:'모임',description:'공개 설명'}]);
  await claims(child,'agit_junior','/rpc/park_guardian_location_allowed'); await assert.rejects(hook,/agit_junior_service_only/);
  await assert.rejects(()=>db.query('select * from ojjuda_groups_internal.rooms'),/permission denied/);
  await assert.rejects(()=>db.query('select public.agit_guardian_record_reply(null,null,null,null)'),/permission denied/);
  await assert.rejects(()=>db.query('select public.agit_junior_report_group($1,$2)',[adultRoom,'unsafe']),/group_unavailable/);
  await assert.rejects(()=>db.query('select public.agit_junior_upgrade($1)',['2026-11-20']),/signup_age_14/);
  await assert.rejects(()=>db.query('select public.agit_junior_delete_account($1)',[admin]),/account_changed/);
  await db.query('select public.agit_junior_report_group($1,$2)',[visible,'unsafe']);
  await db.query('select public.agit_junior_report_group($1,$2)',[visible,'unsafe']);
  assert.deepEqual(await directory(),[]);
  await db.exec('reset role'); await claims(admin,'authenticated');
  const reports=await scalar('select public.agit_junior_group_reports() as value');
  assert.equal(reports.length,1); assert.equal(reports[0].reason,'unsafe');
  await db.query('select public.agit_junior_resolve_group_report($1)',[reports[0].id]);
  assert.deepEqual(await scalar('select public.agit_junior_group_reports() as value'),[]);
  await db.query('insert into auth.sessions values($1,$2)',[randomUUID(),child]);
  await db.query('select public.agit_guardian_withdraw($1,$2,$3)',[email,guardian,'withdrawn-reply']);
  await db.query('select public.agit_guardian_withdraw($1,$2,$3)',[email,guardian,'withdrawn-reply']);
  assert.equal(await scalar('select count(*)::int as value from auth.sessions where user_id=$1',[child]),0);
  await claims(child,'agit_junior','/rpc/agit_junior_group_directory'); await assert.rejects(hook,/agit_membership_unavailable/);
  const older=randomUUID(), olderEmail='agit-older@ojjuda.kr';
  await claims(admin,'authenticated'); await signup(older,olderEmail,thirteen,metadata(await record(olderEmail,thirteen)));
  await db.query('update auth.users set email_confirmed_at=now() where id=$1',[older]);
  await db.query('update ojjuda_account_internal.agit_guardian_consents set birth_date=$1 where child_user_id=$2',[adultDOB,older]);
  await claims(older,'agit_junior','/rpc/agit_junior_upgrade'); await db.exec('set role agit_junior');
  await db.query('select public.agit_junior_upgrade($1)',['2026-11-20']); await assert.rejects(hook,/agit_membership_unavailable/);
  await db.exec('reset role'); assert.equal(await scalar('select role as value from auth.users where id=$1',[older]),'authenticated');
  await claims(older,'authenticated','/rpc/group_board'); await hook();
  const deleting=randomUUID(), deletingEmail='agit-delete@ojjuda.kr';
  await claims(admin,'authenticated'); await signup(deleting,deletingEmail,twelve,metadata(await record(deletingEmail)));
  await db.query('update auth.users set email_confirmed_at=now() where id=$1',[deleting]);
  await claims(deleting,'agit_junior','/rpc/agit_junior_delete_account'); await db.exec('set role agit_junior');
  await db.query('select public.agit_junior_delete_account($1)',[deleting]); await assert.rejects(hook,/agit_membership_unavailable/);
  await db.exec('reset role');
  assert.equal(await scalar('select count(*)::int as value from auth.users where id=$1',[deleting]),0);
  // The legacy Park branch still consumes its own receipt after its independent launch.
  await claims(admin,'authenticated');
  await db.exec("update ojjuda_account_internal.park_guardian_release set enabled=true,opens_at=now()-interval '1 hour'");
  const parkChild=randomUUID(), parkEmail='park-separate@ojjuda.kr';
  const parkCode=await scalar('select public.park_guardian_record_reply($1,$2,$3,$4,false) as value',[parkEmail,twelve,guardian,randomUUID()]);
  await assert.rejects(()=>signup(parkChild,parkEmail,twelve,metadata(parkCode)),/agit_guardian_consent_required/);
  await signup(parkChild,parkEmail,twelve,{park_signup:true,park_guardian_code:parkCode,terms_version:'park-guardian-v1'});
  assert.equal(await scalar('select role as value from auth.users where id=$1',[parkChild]),'park_junior');
  const fourteen=await scalar("select ((now() at time zone 'Asia/Seoul')::date-interval '14 years')::date::text as value");
  const ordinary=randomUUID(); await signup(ordinary,'agit-ordinary@ojjuda.kr',fourteen,{age_14_or_older:true,terms_version:'2026-11-20'});
  assert.equal(await scalar('select role as value from auth.users where id=$1',[ordinary]),'authenticated');
});
