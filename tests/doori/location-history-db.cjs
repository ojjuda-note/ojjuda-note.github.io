const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const root=path.resolve(__dirname,'../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;

test('today location: explicit consent, private live leases, fresh routes, expiry and erasure',async()=>{
 const db=new PGlite();
 try {
  await db.exec(`create role anon;create role authenticated;create role service_role;
   create schema auth;create schema ojjuda_note_internal;create schema ojjuda_account_deletion;
   create table auth.users(id uuid primary key,is_anonymous boolean default false,deleted_at timestamptz,banned_until timestamptz,raw_user_meta_data jsonb default '{}');
   create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id),not_after timestamptz);
   create table public.profiles(id uuid primary key references auth.users(id),nickname text);
   create table public.user_private(user_id uuid primary key,banned_until timestamptz);
   create table public.blocks(blocker uuid,blocked uuid);
   create table ojjuda_note_internal.blocks(blocker_id uuid,blocked_id uuid);
   create table ojjuda_account_deletion.requests(user_id uuid primary key references auth.users(id));
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
   grant usage on schema auth to anon,authenticated;
   create function ojjuda_note_internal.friend_message_blocked(peer uuid) returns boolean language sql stable security definer set search_path='' as $$
    select exists(select from public.blocks b where (b.blocker=auth.uid() and b.blocked=peer) or (b.blocker=peer and b.blocked=auth.uid()))
     or exists(select from ojjuda_note_internal.blocks b where (b.blocker_id=auth.uid() and b.blocked_id=peer) or (b.blocker_id=peer and b.blocked_id=auth.uid()))$$;
   revoke all on function ojjuda_note_internal.friend_message_blocked(uuid) from public,anon,authenticated;`);
  for(const p of ['supabase/doori/schema.sql','supabase/doori/push.sql','supabase/doori/spaces.sql','supabase/doori/cycle.sql',
   'supabase/migrations/20261201105500_doori_archive_on_disconnect.sql','supabase/doori/members.sql','supabase/doori/location-history.sql']) {
   await db.exec('begin;'+read(p)+'\ncommit;');
  }
  for(let n=1;n<=5;n++) {
   await db.query('insert into auth.users(id) values($1)',[uid(n)]);
   await db.query('insert into auth.sessions(id,user_id,not_after) values($1,$2,now()+interval \'1 hour\')',[uid(n+1000),uid(n)]);
   await db.query('insert into public.profiles(id,nickname) values($1,$2)',[uid(n),'회원'+n]);
   await db.query('insert into doori_private.people(user_id,name) values($1,$2)',[uid(n),'회원'+n]);
  }
  const ab=uid(101),ac=uid(102),de=uid(103);
  for(const [pair,a,b] of [[ab,1,2],[ac,1,3],[de,4,5]]) {
   await db.query('insert into doori_private.pairs(id) values($1)',[pair]);
   await db.query('insert into doori_private.memberships(pair_id,user_id,slot) values($1,$2,1),($1,$3,2)',[pair,uid(a),uid(b)]);
   await db.query("insert into doori_private.records(pair_id,kind,id,rev,data) values($1,'diaries','kept-note',1,'{\"title\":\"보존할 일기\"}')",[pair]);
  }
  const val=async(sql,p=[])=>(await db.query(sql,p)).rows[0]?.value;
  const as=async(n,sid=n+1000)=>{
   await db.exec(`reset role;set role ${n?'authenticated':'anon'};`);
   await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
    [n?uid(n):'',JSON.stringify(n?{sub:uid(n),role:'authenticated',session_id:uid(sid)}:{})]);
  };
  const owner=()=>db.exec('reset role');
  const api=(action,p={})=>val('select public.doori_location($1,$2::jsonb) value',[action,JSON.stringify(p)]);
  const spaces=(action,p={})=>val('select public.doori_spaces($1,$2::jsonb) value',[action,JSON.stringify(p)]);
  const state=async pair=>(await spaces('status',{pair_id:pair})).location;
  const today=pair=>api('today',{pair_id:pair});
  const on=(pair,share_today=true)=>api('location',{pair_id:pair,mode:'on',share_today});
  const point=(pair,lease,time,extra={})=>api('location',{pair_id:pair,mode:'point',lease,lat:37.5,lng:127.0,accuracy:10,sampled_at:time,...extra});
  const now=()=>val('select extract(epoch from clock_timestamp())::double precision*1000 value');
  const sample=async(pair,lease,extra={})=>point(pair,lease,await now(),extra);
  const rowCount=async pair=>{await owner();return val('select count(*)::int value from doori_private.location_history where pair_id=$1',[pair]);};

  await as(0);await assert.rejects(today(ab),/permission denied/);
  await as(3);await assert.rejects(today(ab),/공간 연결/);await assert.rejects(api('clear',{pair_id:ab}));
  await as(1);await assert.rejects(db.query('select * from doori_private.location_history'),/permission denied/);
  await assert.rejects(val('select doori_private.location_today_snapshot($1,$2) value',[uid(2),ab]),/permission denied/);
  await assert.rejects(val('select doori_private.purge_location_history() value'),/permission denied/);
  assert.deepEqual((await today(ab)).trails,[]);assert.equal((await today(ab)).shared_until,null);

  // Existing clients still share live positions, but never opt in or backfill a trail.
  const oldA=(await spaces('location',{pair_id:ab,mode:'on'})).lease;
  await as(2);const oldB=(await spaces('location',{pair_id:ab,mode:'on'})).lease;
  await as(1);await spaces('location',{pair_id:ab,mode:'point',lease:oldA,lat:37.5,lng:127,accuracy:10,sampled_at:await now()});
  assert.equal((await state(ab)).history_mine,false);assert.equal((await today(ab)).shared,false);
  assert.equal(await rowCount(ab),0);
  await as(1);const a=(await on(ab)).lease;
  await sample(ab,a);assert.equal((await today(ab)).shared,false);assert.equal((await state(ab)).history_theirs,false);
  await as(2);let b=(await on(ab)).lease;
  await as(1);const live=await state(ab);assert.equal(live.history_mine,true);assert.equal(live.history_theirs,true);
  assert.ok(live.shared_until>Date.now()/1000+14*60,'new sharing lease supports the ten-minute sampling interval');assert.equal((await today(ab)).shared,true);
  assert.equal((await point(ab,a,(await now())-2000)).recorded,false,'no cached fix from before both consents');

  // Backdate only fixture consent timestamps so realistic sample intervals need no sleeping.
  await owner();await db.query("update doori_private.live_locations set since=clock_timestamp()-interval '90 seconds',consent_since=clock_timestamp()-interval '90 seconds',sampled=null where pair_id=$1",[ab]);
  const t=await now();
  await as(1);assert.equal((await point(ab,a,t-70000)).recorded,true);
  await as(2);assert.equal((await point(ab,b,t-69000,{lat:37.5002})).recorded,true);
  await as(1);assert.equal((await point(ab,a,t-50000,{lat:37.5001})).recorded,false,'downsample under 30 seconds');
  assert.equal((await point(ab,a,t-39000,{lat:37.5002})).recorded,true);
  const expiresBeforeRejected=(await state(ab)).shared_until;
  assert.equal((await point(ab,a,t-40000,{lat:37.5003})).recorded,false,'out of order sample');
  assert.equal((await point(ab,a,t-8000,{lat:38.5})).recorded,false,'implausible GPS jump');
  assert.equal((await sample(ab,a,{accuracy:151})).recorded,false,'inaccurate fix');
  assert.equal((await point(ab,a,t-100000)).recorded,false,'stale fix');
  assert.equal((await point(ab,a,t+100000)).recorded,false,'future fix');
  assert.equal((await state(ab)).shared_until,expiresBeforeRejected,'rejected fixes do not extend the sharing lease');
  assert.equal((await state(ab)).points.find(p=>p.user_id===uid(1)).lat,37.5002,'rejected fixes keep reliable live marker');
  let route=await today(ab);assert.equal(route.trails.length,2);
  assert.equal(route.trails.find(r=>r.user_id===uid(1)).points.length,2);
  const segment=route.trails.find(r=>r.user_id===uid(1)).points[0].segment;
  assert.equal(route.trails.find(r=>r.user_id===uid(1)).points[1].segment,segment);
  assert.ok(route.shared_until>t/1000);
  await db.exec('begin read only');assert.equal((await today(ab)).shared,true);await db.exec('rollback');
  await owner();
  assert.ok(await val("select consent_until>clock_timestamp()+interval '14 minutes' value from doori_private.live_locations where pair_id=$1 and user_id=$2",[ab,uid(1)]),'fresh fix renews the fifteen-minute lease');
  await db.query("update doori_private.live_locations set sampled=clock_timestamp()-interval '10 minutes' where pair_id=$1 and user_id=$2",[ab,uid(1)]);
  await as(1);assert.ok((await state(ab)).points.some(p=>p.user_id===uid(1)),'last ten-minute update remains on the map');
  await owner();await db.query('update doori_private.live_locations set sampled=to_timestamp($3::double precision/1000) where pair_id=$1 and user_id=$2',[ab,uid(1),t-39000]);

  // A new peer lease creates a separate line segment. Stale off cannot revoke it.
  await as(2);const priorB=b;b=(await on(ab)).lease;
  await api('location',{pair_id:ab,mode:'off',lease:priorB});
  await as(1);assert.equal((await sample(ab,a,{lat:37.5003})).recorded,true);
  route=await today(ab);const aPoints=route.trails.find(r=>r.user_id===uid(1)).points;
  assert.equal(aPoints.length,3);assert.notEqual(aPoints[2].segment,segment);
  await as(2);await api('location',{pair_id:ab,mode:'off',lease:b});
  await as(1);route=await today(ab);assert.equal(route.shared,false);assert.equal(route.shared_until,null);assert.deepEqual(route.trails,[]);
  assert.deepEqual((await state(ab)).points,[]);assert.equal(await rowCount(ab),4,'off hides but does not erase today');
  await as(2);b=(await on(ab)).lease;

  // Legacy on always changes lease: the previous opt-in flag cannot carry across.
  const legacyNew=(await spaces('location',{pair_id:ab,mode:'on'})).lease;assert.notEqual(legacyNew,b);
  await as(1);assert.equal((await state(ab)).history_theirs,false);assert.equal((await today(ab)).shared,false);
  await as(2);b=(await on(ab)).lease;
  await owner();await db.query("update doori_private.live_locations set consent_until=clock_timestamp()-interval '1 second' where pair_id=$1 and user_id=$2",[ab,uid(2)]);
  await as(1);assert.equal((await today(ab)).shared,false);assert.equal((await state(ab)).shared_until,null);
  await as(2);b=(await on(ab)).lease;

  // Today's consent is not an unattended opt-in on the next KST day.
  await owner();await db.query("update doori_private.live_locations set consent_day=consent_day-1 where pair_id=$1 and user_id=$2",[ab,uid(2)]);
  await as(1);assert.equal((await state(ab)).theirs,true);assert.equal((await state(ab)).history_theirs,false);assert.equal((await today(ab)).shared,false);
  await as(2);b=(await on(ab)).lease;
  await owner();await db.query('delete from auth.sessions where id=$1',[uid(1002)]);
  await as(1);assert.equal((await state(ab)).theirs,false);assert.equal((await today(ab)).shared,false,'revoked peer session hides routes immediately');
  await owner();await db.query("insert into auth.sessions(id,user_id,not_after) values($1,$2,now()+interval '1 hour')",[uid(1002),uid(2)]);
  await as(2);b=(await on(ab)).lease;

  // Another private space has its own leases and routes.
  await as(1);const aOther=(await on(ac)).lease;
  await as(3);const c=(await on(ac)).lease;
  await as(1);assert.equal((await sample(ac,aOther,{lat:35.1,lng:129.0})).recorded,true);
  await as(3);assert.equal((await sample(ac,c,{lat:35.1001,lng:129.0})).recorded,true);
  assert.equal((await today(ac)).trails.some(r=>r.user_id===uid(2)),false);await assert.rejects(today(ab));
  await as(1);assert.equal((await today(ab)).trails.some(r=>r.points.some(p=>p.lat===35.1)),false);

  // Blocks and bans suppress both current coordinates and trail endpoints.
  for(const table of ['public.blocks','ojjuda_note_internal.blocks']) {
   await owner();await db.query(`insert into ${table} values($1,$2)`,[uid(2),uid(1)]);
   await as(1);assert.deepEqual((await state(ab)).points,[]);assert.equal((await today(ab)).shared,false);
   await assert.rejects(on(ab),/공유할 수 없어요/);
   await owner();await db.exec(`delete from ${table}`);
  }
  await owner();await db.query("insert into public.user_private(user_id,banned_until) values($1,now()+interval '1 day')",[uid(2)]);
  await as(1);assert.equal((await today(ab)).shared,false);assert.deepEqual((await state(ab)).points,[]);
  await owner();await db.exec('delete from public.user_private');
  await as(1);const cleared=await api('clear',{pair_id:ab});assert.equal(cleared.ok,true);
  assert.equal(cleared.trails.some(r=>r.user_id===uid(1)),false);assert.equal(cleared.trails.find(r=>r.user_id===uid(2)).points.length,1);

  // Stored gaps are separate segments even if a client has renewed the same leases.
  await owner();await db.query("update doori_private.location_history set sampled_at=clock_timestamp()-interval '26 minutes',day=((clock_timestamp()-interval '26 minutes') at time zone 'Asia/Seoul')::date,own_lease=$2,peer_lease=$3 where pair_id=$1 and user_id=$4",[ab,b,a,uid(2)]);
  const previousInToday=await val("select day=(clock_timestamp() at time zone 'Asia/Seoul')::date value from doori_private.location_history where pair_id=$1 and user_id=$2",[ab,uid(2)]);
  await db.query("update doori_private.live_locations set since=clock_timestamp()-interval '27 minutes',consent_since=clock_timestamp()-interval '27 minutes',sampled=null where pair_id=$1",[ab]);
  await as(2);assert.equal((await sample(ab,b)).recorded,true);
  const bPoints=(await today(ab)).trails.find(r=>r.user_id===uid(2)).points;assert.equal(bPoints.length,previousInToday?2:1);
  if(previousInToday)assert.notEqual(bPoints[0].segment,bPoints[1].segment);

  // The per-user/day cap is enforced even when the incoming sample is otherwise valid.
  await owner();await db.query(`insert into doori_private.location_history(pair_id,user_id,day,sampled_at,lat,lng,accuracy,segment,own_lease,peer_lease)
   select $1,$2,(clock_timestamp() at time zone 'Asia/Seoul')::date,clock_timestamp()-interval '60 seconds'+g*interval '0.01 seconds',37.5,127,10,gen_random_uuid(),$3,$4
   from generate_series(1,2880) g`,[ab,uid(1),a,b]);
  await as(1);assert.equal((await sample(ab,a)).recorded,false);assert.equal(await rowCount(ab),2882);

  // Yesterday is inaccessible before cleanup; the retention job erases it physically.
  await owner();await db.query(`insert into doori_private.location_history(pair_id,user_id,day,sampled_at,lat,lng,accuracy,segment,own_lease,peer_lease)
   values($1,$2,(clock_timestamp() at time zone 'Asia/Seoul')::date-1,clock_timestamp()-interval '1 day',37,127,10,gen_random_uuid(),$3,$4)`,[ab,uid(1),a,b]);
  await as(1);assert.equal((await today(ab)).trails.find(r=>r.user_id===uid(1)).points.length,2880);
  await owner();assert.equal(await val('select doori_private.purge_location_history() value'),previousInToday?1:2);

  // Disconnect erases locations while preserving the existing diary.
  await as(1);await spaces('unpair',{pair_id:ab});assert.equal(await rowCount(ab),0);
  await as(1);await assert.rejects(today(ab),/공간 연결/);assert.equal((await spaces('state',{pair_id:ab})).records[0].id,'kept-note');

  // Account withdrawal erases both sides' routes in each affected space, not diaries.
  await as(4);const d=(await on(de)).lease;
  await as(5);const e=(await on(de)).lease;
  await as(4);await sample(de,d);await as(5);await sample(de,e);
  assert.equal(await rowCount(de),2);
  await owner();await db.query('insert into ojjuda_account_deletion.requests(user_id) values($1)',[uid(4)]);
  assert.equal(await rowCount(de),0);
  assert.equal(await val('select count(*)::int value from doori_private.live_locations where pair_id=$1',[de]),0);
  assert.equal(await val('select count(*)::int value from doori_private.records where pair_id=$1',[de]),1);
  await as(5);assert.equal((await today(de)).shared,false);await as(4);await assert.rejects(today(de),/계정/);
  await as(1,1003);await assert.rejects(today(ac),/로그인/);
 } finally {await db.close();}
});
