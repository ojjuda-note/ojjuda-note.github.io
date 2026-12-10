const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const {PGlite} = require('@electric-sql/pglite');

const directory = path.join(__dirname, '../supabase/migrations');
const read = name => fs.readFileSync(path.join(directory, name), 'utf8');
const migrationName = fs.readdirSync(directory).find(name => name.endsWith('_pajang_public_profile_preferences.sql'));
const account = n => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const person = n => `10000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const today = '2026-11-19';
const selection = () => ({
  relationship_intents:['dating', 'friendship'],
  meeting_styles:['deep_talk', 'cafe_talk'], relationship_values:['trust', 'honesty'],
  affection_styles:['make_time'], life_priorities:['family'],
  custom:{meeting_styles:['새벽시장 구경'], relationship_values:[], affection_styles:[], life_priorities:[]},
});

test('public Pajang preferences save atomically and relationship discovery preserves existing access rules', async t => {
  assert.ok(migrationName, 'the migration is created with supabase migration new');
  const migration = read(migrationName);
  const catalog = await import('../features/pajang/src/lib/profile-preferences.mjs');
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; grant usage on schema auth to anon, authenticated, service_role;
    create table auth.users(id uuid primary key, suspended boolean not null default false);
    create function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb;
    $$;
    create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
    create table public.profiles(id uuid primary key,nickname text);
    create schema ojjuda_account_internal;
    create table ojjuda_account_internal.member_identity(user_id uuid primary key,birth_date date,gender text);
    create schema ojjuda_restaurants_internal;
    create function ojjuda_restaurants_internal.require_member() returns uuid
      language plpgsql security definer set search_path='' as $$
      declare actor uuid:=auth.uid();
      begin
        if actor is null or not exists(select from auth.users where id=actor and not suspended) then
          raise exception 'member_required' using errcode='42501';
        end if;
        return actor;
      end;
    $$;
    create function public.ojjuda_location_preference(
      p_enabled boolean default null,p_expected_version bigint default null,p_account_id uuid default null
    ) returns jsonb language sql as $$select '{"enabled":false,"version":0}'::jsonb$$;
  `);
  const members = read('20261117060900_pajang_members.sql');
  await db.exec(members.slice(0, members.indexOf('insert into storage.buckets')));
  await db.exec(`
    alter table pajang_private.people alter column age drop not null;
    alter table pajang_private.people add column location_enabled boolean not null default false,
      add column location_version bigint not null default 0;
    alter table pajang_private.answers add column slot text not null default 'am',
      drop constraint answers_pkey, add primary key(person,day,slot);
    create table pajang_private.region_choices(region text primary key);
    insert into pajang_private.region_choices values ('서울특별시'),('서울특별시 종로구'),('경기도');
    create table pajang_private.discovery_gender_opt_ins(person uuid primary key);
    create function pajang_private.answer_window(timestamptz) returns table(day date,slot text,next_at timestamptz)
      language sql as $$select date '${today}','pm'::text,timestamptz '${today} 21:00:00+00'$$;
    create function pajang_private.question_for_window(date,text) returns jsonb
      language sql as $$select '{"id":"synthetic-question","q":["검사용 질문"]}'::jsonb$$;
    create function pajang_private.signal_quota(uuid,date) returns jsonb
      language sql as $$select '{"remaining":13,"paidRemaining":10,"signalPrice":10}'::jsonb$$;
  `);
  const answerFeed = read('20261117180000_pajang_answer_feed.sql');
  await db.exec(answerFeed.slice(0, answerFeed.indexOf('create or replace function public.pajang_member')));
  await db.exec(read('20261118093216_pajang_answer_history_one_year.sql'));
  // Model deployed publication and purchase changes absent from the old member snapshot.
  await db.exec(`
    alter table pajang_private.answers add column publication_window_days smallint not null default 30;
    create function pajang_private.answer_is_visible(date,text,boolean,date,text,smallint)
      returns boolean language sql immutable as $$
      select $1 between $4-(case when $6=365 then 365 else 30 end-1) and $4
        and (($1=$4 and $2=$5) or ($3 and ($1<$4 or ($2='am' and $5='pm'))));
    $$;
  `);
  const addPublication = sql => sql
    .replaceAll('a.archived,today,current_slot)', 'a.archived,today,current_slot,a.publication_window_days)')
    .replaceAll('a.archived,today,active_window.slot)', 'a.archived,today,active_window.slot,a.publication_window_days)');
  const memberSource = read('20261118084120_shared_park_pajang_location.sql');
  const memberFunction = memberSource.slice(memberSource.indexOf('CREATE OR REPLACE FUNCTION public.pajang_member'),
    memberSource.indexOf('-- An older Park tab'));
  await db.exec(addPublication(memberFunction).replace('return result;', 'return result||pajang_private.signal_quota(u,today);'));
  await db.exec(addPublication(read('20261118012000_pajang_owner_answer_history.sql')));
  await db.exec(`
    create function public.pajang_discovery_feed(p_cursor jsonb default null,p_interest text default 'all',p_order text default 'latest')
      returns jsonb language sql security invoker set search_path='' as $$
      select public.pajang_discovery_feed(p_cursor,p_interest,p_order,'all');
    $$;
    revoke all on function public.pajang_discovery_feed(jsonb,text,text,text),public.pajang_discovery_feed(jsonb,text,text)
      from public,anon,authenticated,service_role;
    grant execute on function public.pajang_discovery_feed(jsonb,text,text,text),public.pajang_discovery_feed(jsonb,text,text)
      to authenticated;
  `);
  await db.exec(read('20261117200000_pajang_exchange.sql'));
  // Use the actual moderation views and guarded read patch without the unrelated admin UI RPCs.
  const moderation = read('20261119002758_pajang_admin_moderation.sql');
  await db.exec(moderation.slice(0, moderation.indexOf('-- Reuse the existing private, expiring audit log')));
  await db.exec(moderation.slice(moderation.indexOf('create view pajang_private.visible_answers'),
    moderation.indexOf('create function ojjuda_admin_internal.pajang_require_admin')));
  for (let n=1;n<=9;n++) {
    await db.query('insert into auth.users values($1,$2)',[account(n),n===8]);
    await db.query('insert into public.profiles values($1,$2)',[account(n),`회원${n}`]);
    await db.query('insert into ojjuda_account_internal.member_identity values($1,$2,$3)',
      [account(n),n===7?'2010-01-01':'1990-01-01',n%2?'female':'male']);
    if (n<9) await db.query('insert into pajang_private.people(id,owner_id,name,region,interest) values($1,$2,$3,$4,$5)',
      [person(n),account(n),`회원${n}`,n===3?'경기도':'서울특별시',n===3?'walk':'coffee']);
  }
  await db.exec(`
    insert into pajang_private.answers(person,day,slot,body,at,question_prompt,archived,publication_window_days) values
      ('${person(2)}','${today}','pm','현재 공개 답변',600,'검사용 질문',false,30),
      ('${person(3)}',date '${today}'-40,'am','1년 공개 답변',500,'지난 질문',true,365),
      ('${person(4)}','${today}','pm','관리자가 숨긴 답변',400,'검사용 질문',false,30),
      ('${person(5)}',date '${today}'-40,'pm','공개 기한 만료',300,'지난 질문',true,30),
      ('${person(6)}',date '${today}'-1,'pm','해당 회차만 공개',200,'지난 질문',false,30);
    insert into ojjuda_admin_internal.pajang_answer_moderation(person,day,slot,reason)
      values('${person(4)}','${today}','pm','검토 숨김');
    insert into pajang_private.exchange_profiles(person,fields) values
      ('${person(2)}','{"religion":"교환할 때만 공개","job":"비공개 직업"}');
  `);
  const definitions = async () => (await db.query(`
    select p.oid::regprocedure::text as name,pg_get_functiondef(p.oid) as definition,p.proacl,p.prosecdef,p.proconfig
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in ('public','pajang_private') order by p.oid::regprocedure::text
  `)).rows;
  const before = await definitions();
  // A permissive installation default must not expose new objects accidentally.
  await db.exec('alter default privileges grant execute on functions to anon,authenticated,service_role; alter default privileges grant all on tables to anon,authenticated,service_role;');
  await db.exec(migration);
  const after = await definitions();
  const value = async (sql,args=[]) => (await db.query(sql,args)).rows[0]?.value;
  const rpc = (name,args=[]) => value(`select public.${name}(${args.map((_,i)=>`$${i+1}`).join(',')}) as value`,args);
  const as = async (actor,fn,role='authenticated',extra={}) => {
    await db.exec('savepoint profile_request');
    try {
      await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:actor,...extra})]);
      await db.exec(`set local role ${role}`);
      const result=await fn();
      await db.exec('reset role; release savepoint profile_request');
      return result;
    } catch(error) {
      await db.exec('rollback to savepoint profile_request; reset role; release savepoint profile_request');
      throw error;
    }
  };
  const save = (data,actor=account(1),setup=false) => as(actor,()=>rpc('pajang_profile_save',[data,setup]));
  const profile = (peer=null,actor=account(1)) => as(actor,()=>rpc('pajang_profile_preferences',[peer]));
  const feed = (intent='all',cursor=null,order='latest',gender='all',actor=account(1)) =>
    as(actor,()=>rpc('pajang_discovery_feed',[cursor,intent,order,gender]));
  const store = (n,preferences) => db.query(`insert into pajang_private.public_profile_preferences(person,preferences,version)
    values($1,pajang_private.normalize_public_profile_preferences($2),1)
    on conflict(person) do update set preferences=excluded.preferences`,[person(n),preferences]);
  // Install the existing protected profile RPC and the new unified editor
  // migration on the same fixture used for public preferences and exchange.
  await db.exec(`create or replace function public.mask_banned(t text) returns text
    language sql immutable set search_path='' as $mask$ select t $mask$;`);
  // Reproduce the already-installed original RPC without replaying its one-time
  // dynamic public-save text migration, which this older PGlite fixture does not need.
  const detailsSource=read('20261119062521_pajang_profile_details_editor.sql');
  await db.exec(detailsSource.slice(detailsSource.indexOf('create function pajang_private.profile_details('),
    detailsSource.indexOf('create function public.pajang_profile_details(')));
  await db.exec(`create function public.pajang_profile_details(p_action text default 'mine',
    p_data jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path=''
    as $rpc$ select pajang_private.profile_details(p_action,p_data) $rpc$;
    revoke all on function pajang_private.profile_details(text,jsonb),public.pajang_profile_details(text,jsonb)
      from public,anon,authenticated,service_role;
    grant execute on function pajang_private.profile_details(text,jsonb),public.pajang_profile_details(text,jsonb)
      to authenticated;`);
  await db.exec(read('20261122150000_pajang_unified_profile_editor.sql'));
  await db.exec(read('20261125025306_pajang_profile_character_selection.sql'));
  await db.exec(read('20261125031145_pajang_male_profile_characters.sql'));

  await db.exec(read('20261125044350_pajang_five_tastes_per_list.sql'));

  t.beforeEach(()=>db.exec('begin'));
  t.afterEach(()=>db.exec('rollback'));

  const installPortraits = async () => {
    const radar = read('20261121165547_pajang_nearby_recent_answers.sql');
    await db.exec(radar.slice(radar.indexOf('create function pajang_private.nearby_people'),radar.indexOf('revoke all on function')));
    await db.exec(read('20261125041640_pajang_connected_chat_avatar_ids.sql'));
    await db.exec(read('20261125043708_pajang_public_portraits.sql'));
  };
  const prepareRadar = async () => {
    const past = read('20261121154322_pajang_past_questions.sql');
    await db.exec(past.slice(past.indexOf('create or replace function pajang_private.answer_is_visible('),
      past.indexOf('-- Patch the deployed callers')));
    await db.exec(`
      alter table auth.users add column is_anonymous boolean default false,add column deleted_at timestamptz,add column banned_until timestamptz;
      create table public.user_private(user_id uuid primary key,banned_until timestamptz);
      create schema ojjuda_account_deletion;
      create table ojjuda_account_deletion.requests(user_id uuid primary key);
      create table ojjuda_account_internal.location_preferences(user_id uuid primary key,enabled boolean);
      create table pajang_private.answer_likes(person uuid,day date,slot text,liker uuid);
      update pajang_private.people set location_enabled=true;
    `);
    for (const n of [1,2]) {
      await db.query('insert into pajang_private.locations(person,day,lat,lon,direction) values($1,$2,3750,12700,true)',
        [person(n),today]);
    }
  };
  await t.test('profile portraits identify visible members and omit blocked, invisible and private details',async()=>{
    await installPortraits();
    const state = (n, input={}) => as(account(n),()=>rpc('pajang_member',['state',input]));
    const peer = (s,n) => s.people.find(p=>p.id===person(n));
    for (const [n,id] of [[1,200],[2,101],[3,131],[4,153]]) {
      await db.query('update pajang_private.people set avatar=$1::jsonb where id=$2',
        [{id,form:'mini',bg:8},person(n)]);
    }
    for (const [a,b] of [[1,2],[2,1],[1,3],[4,1]]) {
      await db.query('insert into pajang_private.signals(src,dst,day,note,at) values($1,$2,$3,$4,1000)',
        [person(a),person(b),today,'']);
    }
    const mine=await state(1);
    assert.equal(mine.me.avatarId,200);
    assert.equal(peer(mine,2).avatarId,101);
    assert.equal(peer(await state(2),1).avatarId,200);
    assert.equal((await state(5)).me.avatarId,1);
    assert.equal(peer(mine,3).avatarId,131,'outgoing-only signal');
    assert.equal(peer(mine,4).avatarId,153,'incoming-only signal');
    assert.equal(peer(await state(5),2).avatarId,101,'public answer author without signals');
    assert.equal(peer(await state(5,{peer:person(1)}),4),undefined,'an unrelated viewer cannot retrieve a hidden author');
    const publicProfile=await profile(person(2));
    assert.equal(publicProfile.avatarId,101);
    assert.ok(!Object.hasOwn(publicProfile,'avatar') && !Object.hasOwn(publicProfile,'bg'));
    assert.ok(!JSON.stringify(publicProfile).includes('비공개 직업'));
    await db.query("insert into pajang_private.answers(person,day,slot,body,at,question_prompt) values($1,$2,'pm','내 답변',700,'검사용 질문')",
      [person(1),today]);
    const cards=(await feed()).items;
    assert.equal(cards.find(row=>row.own && row.peer===person(1)).avatarId,200);
    assert.equal(cards.find(row=>row.peer===person(2)).avatarId,101);
    assert.ok(!cards.some(row=>row.peer===person(4)),'a moderated answer must stay absent from the feed');
    assert.ok(!Object.hasOwn(mine.me,'avatar') && !Object.hasOwn(peer(mine,2),'avatar'));
    assert.ok(!JSON.stringify(peer(mine,2)).includes('비공개 직업'));
    for (const [a,b] of [[1,2],[2,1]]) {
      await db.query('insert into pajang_private.blocks values($1,$2)',[person(a),person(b)]);
      assert.equal(peer(await state(1),2),undefined);
      assert.equal(peer(await state(2),1),undefined);
      assert.ok(!(await feed()).items.some(p=>p.peer===person(2)));
      await assert.rejects(()=>profile(person(2)),{code:'42501'});
      await db.query('delete from pajang_private.blocks where src=$1 and dst=$2',[person(a),person(b)]);
    }
    await assert.rejects(()=>state(8),{code:'42501'});
    await assert.rejects(()=>as(account(1),()=>rpc('pajang_member',['state',{}]),'anon'),{code:'42501'});
  });

  await t.test('radar portraits follow location opt-in and blocks without exposing an avatar configuration',async()=>{
    await installPortraits();
    await prepareRadar();
    await db.query('update pajang_private.people set avatar=$1::jsonb where id=$2',[{id:187,bg:6,form:'full'},person(2)]);
    await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:account(1)})]);
    const radar=()=>value("select pajang_private.nearby_people($1,$2,'pm',l) as value from pajang_private.locations l where l.person=$1",
      [person(1),today]);
    const visible=(await radar()).find(r=>r.id===person(2));
    assert.equal(visible.avatarId,187);
    assert.ok(!Object.hasOwn(visible,'avatar') && !Object.hasOwn(visible,'bg'));
    await db.query('insert into ojjuda_account_internal.location_preferences values($1,false)',[account(2)]);
    assert.ok(!(await radar()).some(r=>r.id===person(2)));
    await db.query('update ojjuda_account_internal.location_preferences set enabled=true where user_id=$1',[account(2)]);
    await db.query('insert into pajang_private.blocks values($1,$2)',[person(2),person(1)]);
    assert.ok(!(await radar()).some(r=>r.id===person(2)));
  });

  const installGenderVisibility = async () => {
    await installPortraits();
    const discovery=read('20261117210000_pajang_discovery_gender.sql');
    await db.exec(discovery.slice(discovery.indexOf('create function public.pajang_discovery_visibility'),
      discovery.indexOf('create function public.pajang_discovery_feed')));
    await db.exec(read('20261125110000_pajang_member_gender_defaults.sql'));
    await db.exec(read('20261125114508_pajang_member_gender_borders.sql'));
    await db.exec(read('20261125120844_pajang_combined_visibility_defaults.sql'));
    await prepareRadar();
  };

  await t.test('registered catalog governs storage while explicit gender hiding masks every public portrait',async()=>{
    await installGenderVisibility();
    await db.query('update pajang_private.people set avatar=$1 where id=$2',[{id:192,form:'mini',bg:6},person(1)]);
    await db.query('update ojjuda_account_internal.member_identity set gender=null where user_id=$1',[account(3)]);
    await db.exec(read('20261125134428_pajang_gender_bound_character_catalog.sql'));
    await db.exec(read('20261125134429_pajang_station_gallery_avatars.sql'));
    const mine = (n,modern=true) => as(account(n),()=>rpc('pajang_profile_details',['mine',modern?{avatarCatalog:modern===2?2:3}:{}]));
    const state = n => as(account(n),()=>rpc('pajang_member',['state',{}]));
    const submit = async(n,old,next,modern=true,other={}) => {
      const current=await mine(n,modern);
      return as(account(n),()=>rpc('pajang_profile_details',['save',{
        ...(modern?{avatarCatalog:modern===2?2:3}:{}),profilePerson:person(n),fields:current.fields,
        preferences:{},preferencesVersion:current.preferencesVersion,...other,
        ...(next?{avatar:next,previousAvatar:old}:{})
      }]));
    };
    const woman=await mine(1),man=await mine(2),unknown=await mine(3);
    assert.deepEqual([woman.avatarCollection,man.avatarCollection,unknown.avatarCollection],['female','male',null]);
    assert.deepEqual(woman.avatar,{id:92,form:'mini',bg:6});
    assert.deepEqual(man.avatar,{id:101,form:'full',bg:0});
    await assert.rejects(()=>submit(1,woman.avatar,{...woman.avatar,id:192}),{code:'22023'});
    await assert.rejects(()=>submit(2,man.avatar,{...man.avatar,id:99}),{code:'22023'});
    await assert.rejects(()=>submit(2,man.avatar,{...man.avatar,id:201}),{code:'23514'});
    for(const [n,original,allowed,otherCatalog] of [[1,woman.avatar,[202,204],203],[2,man.avatar,[203,205],204]]){
      await as(account(n),()=>rpc('pajang_discovery_visibility',[true]));
      let previous=original;
      for(const id of allowed){
        const picked={id,bg:4,form:'mini'};
        assert.deepEqual((await submit(n,previous,picked)).avatar,picked);
        assert.equal((await state(n)).me.avatarId,id);
        assert.equal((await mine(n,2)).avatar.catalogId,id);
        for(const client of [2,false]){
          const fallback=(await mine(n,client)).avatar;
          const changed=await submit(n,fallback,{...fallback,bg:5},client);
          assert.equal(changed.avatar.catalogId,id);
        }
        previous=(await mine(n)).avatar;
        await assert.rejects(()=>submit(n,previous,{...previous,id:otherCatalog}),{code:'22023'});
      }
      await submit(n,previous,original);
    }
    const oldMan=await mine(2,false);
    assert.deepEqual(oldMan.avatar,{id:1,catalogId:101,form:'full',bg:0});
    await assert.rejects(()=>submit(2,oldMan.avatar,{...oldMan.avatar,id:2},false),{code:'22023'});
    assert.equal((await submit(2,oldMan.avatar,{...oldMan.avatar,bg:7},false)).avatar.catalogId,101);
    const currentMan=(await mine(2)).avatar;
    const chosen={...currentMan,id:184,form:'mini'};
    assert.deepEqual((await submit(2,currentMan,chosen)).avatar,chosen);
    assert.deepEqual((await submit(2,currentMan,chosen)).avatar,chosen,'an already-applied retry is idempotent');
    await assert.rejects(()=>submit(2,currentMan,{...chosen,id:165}),{code:'40001'});
    await assert.rejects(()=>submit(3,unknown.avatar,{...unknown.avatar,id:2}),{code:'22023'});
    await assert.rejects(()=>submit(3,unknown.avatar,{...unknown.avatar,form:'mini'}),{code:'22023'});
    assert.equal((await submit(3,unknown.avatar,{...unknown.avatar,bg:3})).avatar.bg,3);
    assert.equal((await submit(3,null,null,true,{name:'별밤'})).name,'별밤');

    const visible = flag => as(account(2),()=>rpc('pajang_discovery_visibility',[flag]));
    const radar = async() => {
      await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:account(1)})]);
      return value("select pajang_private.nearby_people($1,$2,'pm',l) as value from pajang_private.locations l where l.person=$1",
        [person(1),today]);
    };
    const card = async() => (await feed()).items.find(r=>r.peer===person(2));
    for (const [a,b] of [[1,2],[2,1]]) {
      await db.query('insert into pajang_private.signals(src,dst,day,note,at) values($1,$2,$3,$4,1000)',
        [person(a),person(b),today,'']);
    }
    await visible(false);
    assert.deepEqual((await mine(2)).avatar,chosen);
    assert.equal((await mine(2)).avatarCollection,'male');
    const pub=await profile(person(2));
    assert.equal(pub.gender,null);
    for (const surface of [pub,(await state(2)).me,(await state(1)).people.find(r=>r.id===person(2)),
        await card(),(await radar()).find(r=>r.id===person(2))]) {
      assert.equal(surface.avatarId,201);
      for (const key of ['avatar','avatarCollection','catalogId','form','bg']) assert.ok(!Object.hasOwn(surface,key),key);
    }
    await visible(true);
    assert.equal((await card()).avatarId,184);
    assert.equal((await profile(person(2))).avatarId,184);
    assert.deepEqual((await mine(2)).avatar,chosen);
    await db.query("update ojjuda_account_internal.member_identity set gender='female' where user_id=$1",[account(2)]);
    assert.deepEqual((await mine(2)).avatar,{...chosen,id:84},'authorized registration correction');
    await db.query('insert into auth.users(id) values($1),($2)',[account(10),account(11)]);
    await db.query("insert into ojjuda_account_internal.member_identity values($1,'1990-01-01','male')",[account(10)]);
    for(const n of [10,11])await db.query("insert into pajang_private.people(id,owner_id,name,region,interest) values($1,$2,'새회원','서울특별시','coffee')",[person(n),account(n)]);
    assert.equal((await state(10)).me.avatarId,101,'new male member default');
    await db.query("insert into ojjuda_account_internal.member_identity values($1,'1990-01-01','male')",[account(11)]);
    assert.equal((await state(11)).me.avatarId,101,'late registration sets the correct default');
  });

  const checkOutfitPurchase=async(latest,female,male)=>{
    await installGenderVisibility();
    await db.exec(read('20261125134428_pajang_gender_bound_character_catalog.sql'));
    await db.exec(read('20261125134429_pajang_station_gallery_avatars.sql'));
    const membership=read('20261119033902_pajang_signal_purchase_preparation.sql');
    await db.exec(membership.slice(membership.indexOf('create function pajang_private.require_signal_member()'),
      membership.indexOf('revoke all on function pajang_private.require_signal_member')));
    await db.exec(`
      create schema ojjuda_note_internal;
      create table ojjuda_note_internal.spend_requests(request_id uuid primary key,
        user_id uuid references auth.users(id),kind text,coins integer,result jsonb);
      alter table public.user_private add column coins integer;
    `);
    const mocha=female===210;
    const upgradeCoins=mocha?10:0;
    for(const [n,coins] of [[1,20+upgradeCoins],[2,19+upgradeCoins],[3,20],[4,9],[5,20],[7,20]]){
      await db.query('insert into public.user_private(user_id,coins) values($1,$2)',[account(n),coins]);
    }
    await db.query('update pajang_private.people set avatar=$1 where id=$2',[{id:205,form:'mini',bg:7},person(4)]);
    await db.exec(read('20261125150231_pajang_character_purchases.sql'));
    await db.exec(read('20261126161452_pajang_city_walk_avatars.sql'));
    if(latest===5){
      // Upgrade real v4 selections in place, including their earlier ownership records.
      for(const [n,city] of [[1,206],[2,207]]){
        await db.query('insert into pajang_private.character_ownership values($1,$2)',[account(n),city]);
        await db.query('update pajang_private.people set avatar=$1 where id=$2',[{id:city,form:'full',bg:2},person(n)]);
      }
      const pinstripe=fs.readdirSync(directory).find(name=>name.endsWith('_pajang_pinstripe_avatars.sql'));
      await db.exec(read(pinstripe));
    }

    let request=1000;
    const buy=(n,id,key=account(++request),target=person(n))=>as(account(n),()=>rpc('pajang_character_purchase',[target,id,key]));
    const wire=version=>version===1?{}:{avatarCatalog:version};
    const mine=(n,version=latest)=>as(account(n),()=>rpc('pajang_profile_details',['mine',wire(version)]));
    const saveOutfit=async(n,previousAvatar,avatar,version=latest)=>{
      const current=await mine(n,version);
      return as(account(n),()=>rpc('pajang_profile_details',['save',{...wire(version),profilePerson:person(n),
        fields:current.fields,preferences:{},preferencesVersion:current.preferencesVersion,previousAvatar,avatar}]));
    };

    const pinstripeReceipts=new Map();
    if(mocha){
      // Real owners cross the upgrade with Pinstripe equipped and its original charge on record.
      for(const [n,id] of [[1,208],[2,209]]){
        const before=(await mine(n)).avatar;
        const key=account(++request);
        assert.equal((await buy(n,id,key)).charged,10);
        assert.equal((await saveOutfit(n,before,{...before,id})).avatar.id,id);
        pinstripeReceipts.set(n,key);
      }
      const migration=fs.readdirSync(directory).find(name=>name.endsWith('_pajang_mocha_avatars.sql'));
      await db.exec(read(migration));
    }

    assert.deepEqual((await mine(4,3)).avatar,{id:205,form:'mini',bg:7});
    assert.deepEqual((await mine(4,4)).ownedCharacters,[205]);
    if(latest===5){
      assert.equal((await buy(5,206)).charged,10);
      const olderShop=await mine(5,4);
      assert.deepEqual(olderShop.ownedCharacters,[206]);
      assert.equal(olderShop.characterCoins,10);
      if(mocha){
        assert.equal((await buy(5,female)).charged,10,'Mocha does not require Pinstripe');
        assert.deepEqual((await mine(5)).ownedCharacters,[206,female]);
      }
    }
    const peerPortraits=async()=>[
      (await profile(person(2),account(1))).avatarId,
      (await feed()).items.find(row=>row.peer===person(2)).avatarId
    ];
    for(const [n,id] of [[1,male],[2,female],[1,201],[2,male+1]]){
      assert.equal((await buy(n,id)).reason,'invalid');
    }
    assert.equal((await buy(1,female,account(++request),person(3))).reason,'invalid');
    assert.equal((await buy(4,male)).reason,'coins');
    assert.equal((await mine(4)).characterCoins,9);
    await db.query('update ojjuda_account_internal.member_identity set gender=null where user_id=$1',[account(3)]);
    assert.equal((await buy(3,female)).reason,'invalid');
    await assert.rejects(()=>buy(7,female),{code:'42501'});

    for(const [n,id,fallback,start] of [[1,female,1,20],[2,male,101,19]]){
      await as(account(n),()=>rpc('pajang_discovery_visibility',[true]));
      const initial=(await mine(n)).avatar;
      const city=n===1?206:207;
      const pin=n===1?208:209;
      const earlier=mocha?[city,pin]:latest===5?[city]:[];
      if(latest===5){
        assert.deepEqual(initial,{id:mocha?pin:city,form:'full',bg:2});
        assert.deepEqual((await mine(n,4)).avatar,mocha?{...initial,id:fallback,catalogId:pin}:initial);
        assert.deepEqual((await mine(n,4)).ownedCharacters,earlier);
      }
      if(mocha){
        assert.equal((await buy(n,pin,pinstripeReceipts.get(n))).charged,0);
        assert.equal((await mine(n)).characterCoins,start);
      }
      const picked={id,form:'mini',bg:4};
      await assert.rejects(()=>saveOutfit(n,initial,picked),{code:'23514'});
      const key=account(++request);
      assert.equal((await buy(n,id,key)).charged,10);
      assert.equal((await buy(n,id,key)).charged,0);
      assert.equal((await buy(n,id)).charged,0);
      assert.equal((await buy(n,n===1?204:205,key)).reason,'request_conflict');
      assert.equal((await mine(n)).characterCoins,start-10);
      assert.deepEqual((await mine(n)).ownedCharacters,[...earlier,id]);
      assert.deepEqual((await saveOutfit(n,initial,picked)).avatar,picked);
      assert.equal((await profile(person(n),account(n))).avatarId,id);
      if(mocha){
        const pinned=(await saveOutfit(n,picked,{...picked,id:pin})).avatar;
        assert.equal(pinned.id,pin);
        assert.deepEqual((await saveOutfit(n,pinned,picked)).avatar,picked);
        assert.equal((await buy(n,pin)).charged,0);
        assert.equal((await mine(n)).characterCoins,start-10);
      }
      for(let version=1;version<latest;version++){
        const view=await mine(n,version);
        const projected=version===1?1:fallback;
        assert.deepEqual(view.avatar,{id:projected,catalogId:id,form:'mini',bg:version===1?4:version-1});
        if(version>=3)assert.deepEqual(view.ownedCharacters,[...earlier,id]);
        await assert.rejects(()=>saveOutfit(n,view.avatar,picked,version),{code:'23514'});
        const scene=(await saveOutfit(n,view.avatar,{...view.avatar,bg:version},version)).avatar;
        const posed=(await saveOutfit(n,scene,{...scene,form:'full'},version)).avatar;
        assert.deepEqual((await mine(n)).avatar,{id,form:'full',bg:version});
        await saveOutfit(n,posed,{...posed,form:'mini'},version);
        assert.deepEqual((await mine(n)).avatar,{...picked,bg:version});
      }
      await as(account(n),()=>rpc('pajang_discovery_visibility',[false]));
      assert.equal((await profile(person(n),account(n))).avatarId,201);
      if(n===2)assert.deepEqual(await peerPortraits(),[201,201]);
      assert.equal((await mine(n)).avatar.id,id);
      await as(account(n),()=>rpc('pajang_discovery_visibility',[true]));
      assert.equal((await profile(person(n),account(n))).avatarId,id);
      if(n===2)assert.deepEqual(await peerPortraits(),[id,id]);
      const stale=(await mine(n,latest-1)).avatar;
      if(latest===5){
        // A v4 client can still deliberately switch to a known City Walk outfit.
        const changed=await saveOutfit(n,stale,{...stale,id:earlier[0]},4);
        assert.equal(changed.avatar.id,earlier[0]);
        assert.ok(!Object.hasOwn(changed.avatar,'catalogId'));
      }else{
        await saveOutfit(n,(await mine(n)).avatar,initial);
      }
      await assert.rejects(()=>saveOutfit(n,stale,{...stale,bg:7},latest-1),{code:'40001'});
    }
  };
  await t.test('City Walk requires one 10-coin purchase and legacy editors retain the equipped outfit',
    ()=>checkOutfitPurchase(4,206,207));
  await t.test('Pinstripe extends v5 purchases while v1 through v4 can still save their profiles',
    ()=>checkOutfitPurchase(5,208,209));
  await t.test('Mocha Date and Pinstripe share v5, retain both purchases and remain editable in older profiles',
    ()=>checkOutfitPurchase(5,210,211));

  await t.test('account gender is selected at entry and an explicit hide survives profile reads',async()=>{
    const discovery=read('20261117210000_pajang_discovery_gender.sql');
    await db.exec(discovery.slice(discovery.indexOf('create function public.pajang_discovery_visibility'),
      discovery.indexOf('create function public.pajang_discovery_feed')));
    await db.exec(read('20261125110000_pajang_member_gender_defaults.sql'));
    const entry=await as(account(1),()=>rpc('pajang_member',['entry',{}]));
    assert.equal(entry.accountGender,'female');
    assert.equal(entry.genderSharePending,true);
    const share={day:today,slot:'pm',body:'함께 걷기',questionId:'synthetic-question',shareAccountGender:true};
    await as(account(1),()=>rpc('pajang_member',['answer',share]));
    assert.equal((await as(account(1),()=>rpc('pajang_member',['entry',{}]))).genderSharePending,false);
    assert.equal((await as(account(3),()=>rpc('pajang_profile_preferences',[person(1)]))).gender,'female');
    await as(account(1),()=>rpc('pajang_discovery_visibility',[false]));
    await as(account(1),()=>rpc('pajang_member',['answer',share]));
    assert.equal((await as(account(3),()=>rpc('pajang_profile_preferences',[person(1)]))).gender,null);
    const readPublic=()=>as(account(1),()=>rpc('pajang_profile_preferences',[person(2)]));
    await as(account(2),()=>rpc('pajang_discovery_visibility',[true]));
    assert.equal((await readPublic()).gender,'male');
    await as(account(2),()=>rpc('pajang_discovery_visibility',[false]));
    assert.equal((await readPublic()).gender,null);
    assert.equal(await value('select gender_visibility_choice as value from pajang_private.people where id=$1',[person(2)]),false);
  });

  await t.test('unset members appear immediately and an explicit hide covers cards, profile, filters and state',async()=>{
    const discovery=read('20261117210000_pajang_discovery_gender.sql');
    await db.exec(discovery.slice(discovery.indexOf('create function public.pajang_discovery_visibility'),
      discovery.indexOf('create function public.pajang_discovery_feed')));
    const radar=read('20261121165547_pajang_nearby_recent_answers.sql');
    await db.exec(radar.slice(radar.indexOf('create function pajang_private.nearby_people'),radar.indexOf('revoke all on function')));
    await db.exec(read('20261125110000_pajang_member_gender_defaults.sql'));
    await db.exec(read('20261125114508_pajang_member_gender_borders.sql'));
    await db.exec(read('20261125120844_pajang_combined_visibility_defaults.sql'));
    const editor=(n,p_action,p_data={})=>as(account(n),()=>rpc('pajang_profile_details',[p_action,p_data]));
    const current=await editor(3,'mine');
    assert.equal(current.showAge,true);
    assert.equal(current.showGender,true);
    const previous=await editor(2,'mine');
    assert.equal(previous.showAge,false);
    assert.equal(previous.showGender,false);
    const edit=async(patch)=>{
      const mine=await editor(3,'mine');
      return editor(3,'save',{profilePerson:person(3),fields:{},preferencesVersion:mine.preferencesVersion,...patch});
    };
    await edit({showAge:false,showGender:false});
    assert.equal((await profile(person(3))).gender,null);
    let accepted=await value('select pajang_private.exchange_profile($1,false) as value',[person(3)]);
    assert.equal(accepted.age,null);
    assert.equal(accepted.gender,null);
    const unrelated=await edit({});
    assert.equal(unrelated.showAge,false);
    assert.equal(unrelated.showGender,false);
    await as(account(3),()=>rpc('pajang_discovery_visibility',[true]));
    assert.equal((await editor(3,'mine')).showGender,true);
    assert.equal((await editor(3,'mine')).showAge,false);
    await edit({showAge:true});
    accepted=await value('select pajang_private.exchange_profile($1,false) as value',[person(3)]);
    assert.ok(accepted.age>=19);
    assert.equal(accepted.gender,'여성');
    const card=async(n,gender='all')=>(await feed('all',null,'latest',gender)).items.find(item=>item.peer===person(n));
    const visibility=visible=>as(account(3),()=>rpc('pajang_discovery_visibility',[visible]));
    assert.equal((await card(3,'female')).gender,'female');
    assert.equal((await profile(person(3))).gender,'female');
    assert.equal((await visibility(null)).visible,true);
    assert.equal((await card(2)).gender,null,'a previous explicit hide survives migration');
    assert.equal(await card(2,'male'),undefined);
    await visibility(false);
    assert.equal((await card(3)).gender,null);
    assert.equal((await profile(person(3))).gender,null);
    assert.equal(await card(3,'female'),undefined);
    await as(account(3),()=>rpc('pajang_member',['answer',{day:today,slot:'pm',body:'함께 걷기',questionId:'synthetic-question',shareAccountGender:true}]));
    assert.equal((await visibility(null)).hidden,true,'a stale posting client cannot undo a hide');
    await visibility(true);
    const state=await as(account(1),()=>rpc('pajang_member',['state',{}]));
    assert.equal(state.people.find(p=>p.id===person(3)).gender,'female');
    assert.equal(state.me.gender,'female');
    await assert.rejects(as(account(1),()=>value('select pajang_private.visible_member_gender($1) as value',[person(3)])));
  });

  await t.test('one save updates public fields and private exchange data atomically',async()=>{
    const current=await as(account(1),()=>rpc('pajang_profile_details',['mine',{}]));
    const initialAvatar = {id:1,form:'full',bg:0};
    const pickedAvatar = {id:100,form:'mini',bg:8};
    assert.deepEqual(current.avatar,initialAvatar);
    assert.equal(current.person,person(1));
    assert.equal(current.name,'회원1');
    assert.equal(current.region,'서울특별시');
    assert.deepEqual(current.preferences.relationship_intents,[]);
    const submitted={profilePerson:person(1),avatar:pickedAvatar,previousAvatar:initialAvatar,name:'통합 회원',region:'경기도',
      interest:'book',fields:{job:'서점 직원',bio:'교환 뒤 보여요.'},
      showAge:true,showGender:false,preferences:{relationship_intents:['conversation'],meeting_styles:['deep_talk']},
      preferencesVersion:0};
    const saved=await as(account(1),()=>rpc('pajang_profile_details',['save',submitted]));
    assert.equal(saved.name,'통합 회원');
    assert.equal(saved.region,'경기도');
    assert.equal(saved.interest,'book');
    assert.equal(saved.fields.job,'서점 직원');
    assert.equal(saved.fields.bio,'교환 뒤 보여요.');
    assert.equal(saved.showAge,true);
    assert.deepEqual(saved.preferences.relationship_intents,['conversation']);
    assert.deepEqual(saved.preferences.meeting_styles,['deep_talk']);
    assert.equal(saved.preferencesVersion,1);
    const reopened=await as(account(1),()=>rpc('pajang_profile_details',['mine',{}]));
    assert.deepEqual(reopened.avatar,pickedAvatar);
    await assert.rejects(()=>as(account(1),()=>rpc('pajang_profile_details',['save',
      {...submitted,avatar:{...pickedAvatar,bg:0},preferencesVersion:1}])),{code:'40001'});
    await assert.rejects(()=>as(account(1),()=>rpc('pajang_profile_details',['save',
      {...submitted,previousAvatar:pickedAvatar,avatar:{...pickedAvatar,id:101},preferencesVersion:1}])),{code:'23514'});
    assert.equal(reopened.name,'통합 회원');
    assert.equal(reopened.region,'경기도');
    assert.equal(reopened.fields.job,'서점 직원');
    assert.equal((await profile()).preferences.relationship_intents[0],'conversation');
    assert.ok(!JSON.stringify(await profile()).includes('서점 직원'),
      'unauthorized viewers cannot retrieve exchanged details in the public preferences read');

    await assert.rejects(()=>as(account(1),()=>rpc('pajang_profile_details',['save',
      {...submitted,name:'오래된 요청',fields:{job:'변경 실패'},preferencesVersion:0}])),{code:'PT412'});
    assert.equal(await value('select name as value from pajang_private.people where id=$1',[person(1)]),'통합 회원');
    assert.equal((await as(account(1),()=>rpc('pajang_profile_details',['mine',{}]))).fields.job,'서점 직원');

    await assert.rejects(()=>as(account(1),()=>rpc('pajang_profile_details',['save',
      {...submitted,name:'저장되면 안 됨',fields:{height:'301'},preferencesVersion:1}])),{code:'22023'});
    assert.equal(await value('select name as value from pajang_private.people where id=$1',[person(1)]),'통합 회원');
    assert.equal((await as(account(1),()=>rpc('pajang_profile_details',['mine',{}]))).fields.job,'서점 직원');
    await assert.rejects(()=>as(account(2),()=>rpc('pajang_profile_details',['save',submitted])),{code:'42501'});
    await assert.rejects(()=>as(account(1),()=>rpc('pajang_profile_details',['save',
      {...submitted,preferencesVersion:1,secret:'not allowed'}])),{code:'22023'});

    // Older versions that save only exchange details keep the public fields.
    const legacy=await as(account(1),()=>rpc('pajang_profile_details',['save',{
      profilePerson:person(1),fields:{job:'이전 앱에서 수정'},showAge:true,showGender:false,
      interest:'book',preferences:{meeting_styles:['deep_talk']},preferencesVersion:1
    }]));
    assert.deepEqual(legacy.avatar,pickedAvatar);
    assert.equal(legacy.name,'통합 회원');
    assert.equal(legacy.region,'경기도');
    assert.deepEqual(legacy.preferences.relationship_intents,['conversation']);
    assert.equal(legacy.fields.job,'이전 앱에서 수정');
    const def=await db.query(`select proconfig,prosecdef from pg_proc
      where oid='pajang_private.profile_details(text,jsonb)'::regprocedure`);
    assert.equal(def.rows[0].prosecdef,true);
    assert.deepEqual(def.rows[0].proconfig,['search_path=""']);
  });

  await t.test('retired profile MBTI is omitted from own/peer/editor responses and ignored on legacy saves without rewriting existing rows',async()=>{
    const retire=read('20261201175546_pajang_remove_exchange_mbti.sql');
    const exchange=(n,action,peer=null,kind=null,data={})=>as(account(n),()=>rpc('pajang_exchange',[action,peer,kind,data]));
    const editor=(n,action,data={})=>as(account(n),()=>rpc('pajang_profile_details',[action,data]));
    const stored=()=>db.query('select * from pajang_private.exchange_profiles order by person').then(result=>result.rows);
    for(const [n,fields] of [[1,{mbti:'INTJ',job:'책방 직원',religion:'교환할 신앙',bloodType:'A'}],
      [2,{mbti:'ENFP',job:'비공개 직업',religion:'교환할 때만 공개'}]]){
      await db.query(`insert into pajang_private.exchange_profiles(person,fields) values($1,$2)
        on conflict(person) do update set fields=excluded.fields`,[person(n),fields]);
    }
    const beforeRows=await stored(),beforeFunctions=await definitions();
    assert.equal((await editor(1,'mine')).fields.mbti,'INTJ');
    await db.exec(retire);
    assert.deepEqual(await stored(),beforeRows,'migration never updates existing profile rows');
    const afterFunctions=await definitions();
    assert.deepEqual(afterFunctions.filter(row=>row.definition!==beforeFunctions.find(prior=>prior.name===row.name)?.definition)
      .map(row=>row.name).sort(),['pajang_private.exchange_fields(jsonb)','pajang_private.exchange_profile(uuid,boolean)']);
    for(const row of afterFunctions){
      const prior=beforeFunctions.find(item=>item.name===row.name);
      assert.deepEqual([row.proacl,row.prosecdef,row.proconfig],[prior.proacl,prior.prosecdef,prior.proconfig]);
    }
    for(const n of [1,2]){
      const expected={...beforeRows.find(row=>row.person===person(n)).fields};delete expected.mbti;
      assert.deepEqual((await exchange(n,'mine')).fields,expected);
      assert.deepEqual((await editor(n,'mine')).fields,expected);
    }
    assert.deepEqual(await stored(),beforeRows,'reading a profile does not erase its legacy stored value');
    await assert.rejects(()=>exchange(1,'state',person(2)),{code:'42501'});
    for(const [a,b] of [[1,2],[2,1]])await db.query(
      'insert into pajang_private.signals(src,dst,day,note,at) values($1,$2,$3,$4,1)',[person(a),person(b),today,'']);
    const messages=(a,b,count)=>db.query(`insert into pajang_private.messages(id,src,dst,body,at)
      select gen_random_uuid(),$1,$2,'검사용 대화',n from generate_series(1,$3::int) n`,[person(a),person(b),count]);
    await messages(1,2,5);await messages(2,1,4);
    assert.equal((await exchange(1,'state',person(2))).eligible,false);
    await assert.rejects(()=>exchange(1,'request',person(2),'profile'),{code:'42501'});
    await messages(2,1,1);
    assert.equal((await exchange(1,'state',person(2))).peerProfile,null,'messages alone do not disclose a profile');
    await exchange(1,'request',person(2),'profile');
    assert.equal((await exchange(1,'state',person(2))).peerProfile,null,'a pending request does not disclose a profile');
    await exchange(2,'accept',person(1),'profile');
    for(const [a,b] of [[1,2],[2,1]]){
      const peer=(await exchange(a,'state',person(b))).peerProfile;
      const expected={...beforeRows.find(row=>row.person===person(b)).fields};delete expected.mbti;
      assert.deepEqual(peer.fields,expected);
    }
    await db.query('insert into pajang_private.blocks values($1,$2)',[person(2),person(1)]);
    await assert.rejects(()=>exchange(1,'state',person(2)),{code:'42501'});
    await db.query('delete from pajang_private.blocks where src=$1 and dst=$2',[person(2),person(1)]);
    await exchange(2,'revoke',person(1),'profile');
    assert.equal((await exchange(1,'state',person(2))).peerProfile,null);
    const mine=await editor(1,'mine');
    const saved=await editor(1,'save',{profilePerson:person(1),preferencesVersion:mine.preferencesVersion,
      fields:{mbti:{oldClient:'invalid value is ignored'},job:'새 직업',religion:'신앙 선택',height:'178',bloodType:'ab'}});
    assert.deepEqual(saved.fields,{job:'새 직업',religion:'신앙 선택',height:178,bloodType:'AB'});
    assert.equal('mbti' in (await stored()).find(row=>row.person===person(1)).fields,false);
    assert.equal((await stored()).find(row=>row.person===person(2)).fields.mbti,'ENFP','other existing rows remain untouched');
    for(const mbti of ['INTJ','not-a-type',null,{legacy:true},['invalid'],42]){
      const legacy=await exchange(2,'save',null,null,{fields:{mbti,job:'구 화면에서 수정',bloodType:'o'}});
      assert.deepEqual(legacy.fields,{job:'구 화면에서 수정',bloodType:'O'});
    }
    assert.equal('mbti' in (await stored()).find(row=>row.person===person(2)).fields,false);
    for(const fields of [{mbti:'INTJ',unknown:'blocked'},{mbti:'INTJ',height:'301'},[],null]){
      await assert.rejects(()=>exchange(2,'save',null,null,{fields}),{code:'22023'});
    }
    assert.deepEqual((await exchange(2,'mine')).fields,{job:'구 화면에서 수정',bloodType:'O'});
    for(const actor of [null,account(7),account(8)])await assert.rejects(
      ()=>as(actor,()=>rpc('pajang_exchange',['mine'])),{code:'42501'});
    for(const role of ['anon','service_role'])await assert.rejects(
      ()=>as(account(1),()=>rpc('pajang_exchange',['mine']),role),{code:'42501'});
    await assert.rejects(()=>as(account(1),()=>value('select fields as value from pajang_private.exchange_profiles')),{code:'42501'});
    assert.equal(await value("select relrowsecurity as value from pg_class where oid='pajang_private.exchange_profiles'::regclass"),true);
  });

  await t.test('profile MBTI retirement fails before changing either helper when audited output has drifted',async()=>{
    const prior=await definitions();
    const original=prior.find(row=>row.name==='pajang_private.exchange_profile(uuid,boolean)').definition;
    await db.exec(original.replace("'fields',coalesce(p.fields,'{}'::jsonb),","'fields',coalesce(p.fields,jsonb_build_object()),"));
    const drifted=await definitions();
    await db.exec('savepoint retired_mbti');
    await assert.rejects(()=>db.exec(read('20261201175546_pajang_remove_exchange_mbti.sql')),/exchange profile functions changed/);
    await db.exec('rollback to savepoint retired_mbti; release savepoint retired_mbti');
    assert.deepEqual(await definitions(),drifted,'a failed preflight leaves both functions untouched');
  });

  await t.test('old and new profile editors can share male avatar state without losing a newer choice', async () => {
    const latest = {avatarCatalog:2};
    const readProfile = (opts = {}) => as(account(1), () => rpc('pajang_profile_details', ['mine',opts]));
    const saveProfile = async (patch, opts = {}) => {
      const profile = await readProfile(opts);
      return as(account(1), () => rpc('pajang_profile_details', ['save',{
        ...opts, profilePerson:profile.person, preferencesVersion:profile.preferencesVersion,
        fields:profile.fields, showAge:profile.showAge, showGender:profile.showGender, ...patch,
      }]));
    };

    const original = (await readProfile()).avatar;
    const male = {id:200,form:'mini',bg:8};
    assert.deepEqual((await readProfile(latest)).avatar,original);
    assert.deepEqual((await saveProfile({avatar:male,previousAvatar:original},latest)).avatar,male);

    const projected = (await readProfile()).avatar;
    assert.deepEqual(projected,{id:100,form:'mini',bg:8,catalogId:200});
    await saveProfile({fields:{job:'서점 직원'}});
    assert.deepEqual((await readProfile(latest)).avatar,male);
    const oldBackground = {...projected,bg:3};
    await saveProfile({previousAvatar:projected,avatar:oldBackground});
    assert.deepEqual((await readProfile(latest)).avatar,{...male,bg:3});

    // Simulate a cached tab selecting a new outfit after another tab chose a male character.
    await assert.rejects(() => saveProfile({previousAvatar:original,avatar:{...original,id:3}}), {code:'40001'});
    const current = (await readProfile(latest)).avatar;
    await assert.rejects(() => saveProfile({previousAvatar:current,avatar:{...current,id:201}},latest));
    await assert.rejects(() => saveProfile({previousAvatar:current,avatar:{...current,bg:9}},latest));
    assert.deepEqual((await readProfile(latest)).avatar,current);

    const oldCurrent = (await readProfile()).avatar;
    const oldChoice = {...oldCurrent,id:7,form:'full'};
    await saveProfile({previousAvatar:oldCurrent,avatar:oldChoice});
    assert.deepEqual((await readProfile(latest)).avatar,{id:7,form:'full',bg:3});
  });

  await t.test('patches only discovery filters and preserves member, payment, exchange and grants',async()=>{
    const feedName='pajang_discovery_feed(jsonb,text,text,text)';
    for(const original of before) {
      const current=after.find(row=>row.name===original.name);
      assert.ok(current,original.name);
      if(original.name!==feedName) assert.deepEqual(current,original,`${original.name} stays untouched`);
      else {
        assert.equal(current.prosecdef,original.prosecdef);
        assert.deepEqual(current.proacl,original.proacl);
        assert.deepEqual(current.proconfig,original.proconfig);
        assert.match(current.definition,/a\.publication_window_days/);
        assert.match(current.definition,/pajang_private\.visible_answers/g);
        assert.match(current.definition,/relationship_intents/);
      }
    }
    const state=await save({name:'새 이름'});
    assert.equal(state.me.name,'새 이름');
    assert.equal(state.remaining,13);
    assert.equal(state.paidRemaining,10);
    assert.deepEqual((await profile()).preferences.relationship_intents,[]);
    assert.equal(await value('select count(*)::int as value from pajang_private.public_profile_preferences'),0,'no inferred or backfilled selection');
  });

  await t.test('caps legacy lists on read without rewriting stored choices on a no-op',async()=>{
    const legacy=selection();
    legacy.meeting_styles=catalog.profilePreferenceGroups[0].options.slice(3,10).map(item=>item.key);
    legacy.custom.life_priorities=['첫째','둘째','셋째','넷째','다섯째'];
    await store(1,legacy);
    const capped=(await profile()).preferences;
    assert.deepEqual(capped,catalog.normalizeProfilePreferences(legacy));
    assert.deepEqual(capped.meeting_styles,legacy.meeting_styles.slice(0,5));
    assert.deepEqual(capped.custom.life_priorities,legacy.custom.life_priorities.slice(0,4));
    const noOp=await save({preferences:capped,preferencesVersion:1});
    assert.equal(noOp.me.preferencesVersion,1);
    assert.deepEqual(await value("select preferences->'meeting_styles' as value from pajang_private.public_profile_preferences where person=$1",[person(1)]),legacy.meeting_styles);
  });

  await t.test('saves five combined choices per list, custom text and basic profile in one operation',async()=>{
    const preferences=selection();
    preferences.meeting_styles.push('deep_talk');
    preferences.custom.meeting_styles=['  새벽시장 구경  ','새벽시장 구경','별 보러 가기'];
    const saved=await save({name:'바뀐 이름',region:'경기도',preferences,preferencesVersion:0});
    assert.equal(saved.me.name,'바뀐 이름');
    assert.equal(saved.me.preferencesVersion,1);
    assert.deepEqual(saved.me.preferences.meeting_styles,['deep_talk','cafe_talk']);
    assert.deepEqual(saved.me.preferences.custom.meeting_styles,['새벽시장 구경','별 보러 가기']);
    assert.deepEqual((await profile()).preferences,saved.me.preferences);
    const allChoices={relationship_intents:catalog.relationshipIntents.map(item=>item.key)};
    for(const group of catalog.profilePreferenceGroups) allChoices[group.key]=group.options.slice(0,group.key==='meeting_styles'?3:5).map(item=>item.key);
    const all=await save({preferences:allChoices,preferencesVersion:1});
    for(const group of catalog.profilePreferenceGroups) assert.deepEqual(all.me.preferences[group.key],allChoices[group.key]);
    assert.deepEqual(all.me.preferences.relationship_intents,allChoices.relationship_intents);
    assert.deepEqual(all.me.preferences.custom.meeting_styles,['새벽시장 구경','별 보러 가기'],'omitted nested choices survive');
    const cleared=await save({preferences:{relationship_intents:[],custom:{meeting_styles:[]}},preferencesVersion:2});
    assert.deepEqual(cleared.me.preferences.relationship_intents,[]);
    assert.deepEqual(cleared.me.preferences.custom.meeting_styles,[]);
    assert.equal(cleared.me.preferences.life_priorities.length,5);
    await as(account(1),()=>rpc('pajang_member',['profile',{name:'구버전 저장',interest:'walk'}]));
    assert.deepEqual((await profile()).preferences,cleared.me.preferences,'legacy profile writes preserve new choices');
    assert.equal((await profile()).version,3);
    const same=await save({preferences:{relationship_intents:[]},preferencesVersion:3});
    assert.equal(same.me.preferencesVersion,3,'unchanged selections do not advance the version');
  });

  await t.test('rejects invalid data or stale edits without partially saving the nickname',async()=>{
    const invalid=[
      null,[],{unknown:[]},{relationship_intents:['unknown']},{relationship_intents:'dating'},
      {meeting_styles:[null]},{meeting_styles:['unknown']},{life_priorities:['trust']},
      {meeting_styles:catalog.profilePreferenceGroups[0].options.slice(0,6).map(item=>item.key)},
      {meeting_styles:catalog.profilePreferenceGroups[0].options.slice(0,5).map(item=>item.key),custom:{meeting_styles:['새 취향']}},
      {custom:{meeting_styles:Array.from({length:6},(_,i)=>'취향'+i)}},
      {custom:null},{custom:{unknown:[]}},{custom:{meeting_styles:'text'}},
      {custom:{meeting_styles:['   ']}},{custom:{meeting_styles:[42]}},
      {custom:{meeting_styles:['가'.repeat(41)]}},
      {meeting_styles:catalog.profilePreferenceGroups[0].options.map(item=>item.key),custom:{meeting_styles:Array.from({length:9},(_,i)=>`직접 ${i}`)}},
    ];
    for(const preferences of invalid) {
      await assert.rejects(()=>save({name:'저장되면 안됨',preferences,preferencesVersion:0}),{code:'22023'});
      assert.equal(await value('select name as value from pajang_private.people where id=$1',[person(1)]),'회원1');
      assert.equal((await profile()).version,0);
    }
    for(const version of [undefined,null,-1,'0',0.5]) {
      const payload={name:'저장되면 안됨',preferences:selection()};
      if(version!==undefined)payload.preferencesVersion=version;
      await assert.rejects(()=>save(payload),{code:'22023'});
    }
    await save({preferences:selection(),preferencesVersion:0});
    await assert.rejects(()=>save({name:'다른 계정 초안',profilePerson:person(2),preferences:selection(),preferencesVersion:1}),{code:'42501'});
    assert.equal(await value('select name as value from pajang_private.people where id=$1',[person(1)]),'회원1');
    await assert.rejects(()=>save({name:'오래된 창',preferences:{relationship_intents:['marriage']},preferencesVersion:0}),{code:'PT412'});
    assert.equal(await value('select name as value from pajang_private.people where id=$1',[person(1)]),'회원1');
    assert.deepEqual((await profile()).preferences.relationship_intents,['dating','friendship']);
    const unicode=await save({preferences:{custom:{meeting_styles:['🌿'.repeat(40)]}},preferencesVersion:1});
    assert.equal([...unicode.me.preferences.custom.meeting_styles[0]].length,40);
  });

  await t.test('first participation is atomic, consented and harmless to retry',async()=>{
    await assert.rejects(()=>save({name:'첫 참여',preferences:selection(),preferencesVersion:0},account(9),true));
    assert.equal(await value('select count(*)::int as value from pajang_private.people where owner_id=$1',[account(9)]),0);
    await assert.rejects(()=>save({name:'첫 참여',consent:true,preferences:{meeting_styles:['invalid']},preferencesVersion:0},account(9),true),{code:'22023'});
    assert.equal(await value('select count(*)::int as value from pajang_private.people where owner_id=$1',[account(9)]),0);
    const joined=await save({name:'첫 참여',consent:true,preferences:selection(),preferencesVersion:0},account(9),true);
    assert.equal(joined.me.preferencesVersion,1);
    const retry=await save({name:'재시도 이름',consent:true,preferences:{relationship_intents:['marriage']},preferencesVersion:0},account(9),true);
    assert.equal(retry.me.name,'첫 참여');
    assert.deepEqual(retry.me.preferences,joined.me.preferences);
    assert.equal(retry.me.preferencesVersion,1);
    await db.query('delete from auth.users where id=$1',[account(9)]);
    assert.equal(await value('select count(*)::int as value from pajang_private.public_profile_preferences where person=$1',[joined.me.id]),0,'withdrawal cascades');
  });

  await t.test('requires an eligible authenticated actor and denies direct data access',async()=>{
    const operations=[()=>rpc('pajang_profile_preferences',[null]),()=>rpc('pajang_profile_save',[{name:'금지'},false])];
    for(const [actor,role,claims] of [[null,'authenticated',{}],[account(1),'anon',{}],[account(1),'service_role',{}],
      [account(7),'authenticated',{}],[account(8),'authenticated',{}],[account(1),'authenticated',{is_anonymous:true}]]) {
      for(const operation of operations)await assert.rejects(()=>as(actor,operation,role,claims),{code:'42501'});
    }
    await assert.rejects(()=>profile(null,account(9)),{code:'42501'});
    for(const role of ['anon','authenticated','service_role']) {
      await assert.rejects(()=>as(account(1),()=>db.query('select * from pajang_private.public_profile_preferences'),role),{code:'42501'});
    }
    assert.equal(await value("select relrowsecurity as value from pg_class where oid='pajang_private.public_profile_preferences'::regclass"),true);
    assert.equal(await value("select has_schema_privilege('authenticated','pajang_private','USAGE') as value"),false);
    for(const name of ['pajang_profile_preferences','pajang_profile_save']) {
      assert.equal(after.find(row=>row.name.startsWith(`${name}(`)).prosecdef,false,'public entrypoint is an invoker wrapper');
    }
    await save({owner_id:account(2),person:person(2),preferences:selection(),preferencesVersion:0});
    assert.equal(await value('select count(*)::int as value from pajang_private.public_profile_preferences where person=$1',[person(2)]),0,'caller cannot select the saved owner');
  });

  await t.test('reads only self, visible answer authors or existing signal peers and respects both block directions',async()=>{
    await store(2,{relationship_intents:['conversation'],meeting_styles:['deep_talk']});
    const visible=await profile(person(2));
    assert.equal(visible.person,person(2));
    assert.deepEqual(visible.preferences.relationship_intents,['conversation']);
    assert.deepEqual(Object.keys(visible).sort(),['person','preferences','version']);
    assert.ok(!JSON.stringify(visible).includes('교환할 때만 공개'));
    assert.equal((await profile(person(3))).person,person(3),'published past answers are still reachable');
    for(const peer of [person(4),person(5),person(6),person(99),account(2)]) {
      await assert.rejects(()=>profile(peer),{code:'42501'});
    }
    await db.query('insert into pajang_private.signals values($1,$2,$3,$4,$5)',[person(1),person(5),today,'',1]);
    assert.equal((await profile(person(5))).person,person(5),'existing signal remains a profile entrypoint');
    for(const [src,dst] of [[person(1),person(2)],[person(2),person(1)]]) {
      await db.query('insert into pajang_private.blocks values($1,$2)',[src,dst]);
      await assert.rejects(()=>profile(person(2)),{code:'42501'});
      await db.query('delete from pajang_private.blocks where src=$1 and dst=$2',[src,dst]);
    }
    await db.query('insert into pajang_private.blocks values($1,$2)',[person(5),person(1)]);
    await assert.rejects(()=>profile(person(5)),{code:'42501'});
  });

  await t.test('relationship filters run before counts and pagination and preserve legacy filters',async()=>{
    await installPortraits();
    await store(2,{relationship_intents:['conversation','dating']});
    await store(3,{relationship_intents:['friendship','marriage']});
    await store(4,{relationship_intents:['dating']});
    await store(5,{relationship_intents:['dating']});
    assert.equal((await feed('dating')).total,1,'hidden and expired answers are excluded');
    assert.deepEqual((await feed('dating')).items[0].relationship_intents,['conversation','dating']);
    assert.equal((await feed('marriage')).total,1);
    assert.equal((await feed('casual')).total,0);
    assert.equal((await feed('all')).total,2);
    assert.equal((await feed('coffee')).total,1);
    assert.equal((await feed('walk')).total,1);
    assert.equal((await feed('dating',null,'latest','male')).total,0,'gender still needs its separate opt-in');
    await db.query('insert into pajang_private.discovery_gender_opt_ins values($1)',[person(2)]);
    assert.equal((await feed('dating',null,'latest','male')).total,1);
    assert.equal((await feed('all',null,'local')).items[0].peer,person(2));
    await db.query('insert into pajang_private.blocks values($1,$2)',[person(2),person(1)]);
    assert.equal((await feed('dating')).total,0);
    await db.query('delete from pajang_private.blocks where src=$1',[person(2)]);
    for(let n=20;n<50;n++) {
      await db.query('insert into auth.users(id) values($1)',[account(n)]);
      await db.query('insert into pajang_private.people(id,owner_id,name,region,interest) values($1,$2,$3,$4,$5)',
        [person(n),account(n),`친구${n}`,'서울특별시','coffee']);
      await db.query(`insert into pajang_private.answers(person,day,slot,body,at,question_prompt)
        values($1,$2,'pm','새 답변',$3,'현재 질문')`,[person(n),today,1000+n]);
      if(n!==49)await store(n,{relationship_intents:['friendship',...(n%2?['casual']:[])]});
    }
    const first=await feed('friendship');
    assert.equal(first.total,30);
    assert.equal(first.items.length,24);
    assert.equal(first.nextCursor.interest,'friendship');
    const second=await feed('friendship',first.nextCursor);
    assert.equal(second.total,30);
    assert.equal(second.items.length,6);
    assert.ok([...first.items,...second.items].every(row=>row.avatarId===1));
    assert.equal(second.nextCursor,null);
    assert.equal(new Set([...first.items,...second.items].map(item=>`${item.peer}/${item.day}/${item.slot}`)).size,30);
    assert.ok(![...first.items,...second.items].some(item=>item.peer===person(49)),'unselected members are not inferred into a relationship');
    assert.ok((await feed('all')).items.some(item=>item.peer===person(49)),'unselected members remain in All');
    await assert.rejects(()=>feed('dating',first.nextCursor),{code:'22023'});
    await assert.rejects(()=>feed('unknown'),{code:'22023'});
    const legacy=await as(account(1),()=>rpc('pajang_discovery_feed',[null,'coffee','latest']));
    assert.equal(legacy.total,31,'three-argument clients keep working');
  });

  await t.test('fails closed if the audited discovery anchors have drifted',async()=>{
    const original=before.find(row=>row.name==='pajang_discovery_feed(jsonb,text,text,text)').definition;
    await db.exec(original.replace("and (p_interest='all' or p.interest=p_interest)","and (p_interest='all' or p.interest=p_interest or false)"));
    const start=migration.indexOf('do $migration$');
    const end=migration.indexOf('$migration$;',start)+'$migration$;'.length;
    assert.ok(start>=0 && end>start);
    await db.exec('savepoint drift');
    await assert.rejects(()=>db.exec(migration.slice(start,end)),/Unexpected Pajang discovery/);
    await db.exec('rollback to savepoint drift; release savepoint drift');
    assert.equal((await definitions()).find(row=>row.name==='pajang_member(text,jsonb)').definition,
      before.find(row=>row.name==='pajang_member(text,jsonb)').definition);
  });
});
