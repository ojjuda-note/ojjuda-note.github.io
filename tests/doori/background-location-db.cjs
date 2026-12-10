const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const root=path.resolve(__dirname,'../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;

test('native background capabilities: one-use handoff, upload-only scope, restored claims and revocation',async()=>{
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
   'supabase/migrations/20261201105500_doori_archive_on_disconnect.sql','supabase/doori/members.sql',
   'supabase/doori/location-history.sql','supabase/doori/background-location.sql']) await db.exec('begin;'+read(p)+'\ncommit;');
  for(let n=1;n<=5;n++) {
   await db.query('insert into auth.users(id) values($1)',[uid(n)]);
   await db.query("insert into auth.sessions(id,user_id,not_after) values($1,$2,now()+interval '1 hour')",[uid(n+1000),uid(n)]);
   await db.query('insert into public.profiles(id,nickname) values($1,$2)',[uid(n),'회원'+n]);
   await db.query('insert into doori_private.people(user_id,name) values($1,$2)',[uid(n),'회원'+n]);
  }
  const ab=uid(101),ac=uid(102),de=uid(103);
  for(const [pair,a,b] of [[ab,1,2],[ac,1,3],[de,4,5]]) {
   await db.query('insert into doori_private.pairs(id) values($1)',[pair]);
   await db.query('insert into doori_private.memberships(pair_id,user_id,slot) values($1,$2,1),($1,$3,2)',[pair,uid(a),uid(b)]);
   await db.query("insert into doori_private.records(pair_id,kind,id,rev,data) values($1,'diaries','keep',1,'{\"title\":\"보존\"}')",[pair]);
  }
  const val=async(sql,p=[])=>(await db.query(sql,p)).rows[0]?.value;
  const as=async(n,sid=n+1000)=>{
   await db.exec(`reset role;set role ${n?'authenticated':'anon'};`);
   await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
    [n?uid(n):'',JSON.stringify(n?{sub:uid(n),role:'authenticated',session_id:uid(sid),marker:'original'}:{role:'anon',marker:'original'})]);
  };
  const owner=()=>db.exec('reset role');
  const bg=(action,p={})=>val('select public.doori_location_background($1,$2::jsonb) value',[action,JSON.stringify(p)]);
  const loc=(action,p={})=>val('select public.doori_location($1,$2::jsonb) value',[action,JSON.stringify(p)]);
  const spaces=(action,p={})=>val('select public.doori_spaces($1,$2::jsonb) value',[action,JSON.stringify(p)]);
  const now=()=>val('select extract(epoch from clock_timestamp())::double precision*1000 value');
  const tokenHash=t=>crypto.createHash('sha256').update(t).digest('hex');
  const status=t=>bg('status',{upload_token:t});
  const stop=t=>bg('stop',{upload_token:t});
  const point=async(t,extra={})=>bg('point',{upload_token:t,lat:37.5,lng:127,accuracy:10,sampled_at:await now(),...extra});
  const issue=pair=>bg('issue',{pair_id:pair});
  const claim=code=>bg('claim',{handoff_code:code});
  const start=t=>bg('start',{upload_token:t});
  const newToken=async(n,pair)=>{await as(n);const handoff=await issue(pair);await as(0);const result=await claim(handoff.handoff_code);await start(result.upload_token);return result;};
  const deadline=async(n,pair)=>{await owner();return val('select consent_until::text value from doori_private.live_locations where pair_id=$1 and user_id=$2',[pair,uid(n)]);};
  const claims=()=>val('select auth.jwt() value');

  await as(0);await assert.rejects(issue(ab),/background_unavailable/);
  await assert.rejects(db.query('select * from doori_private.location_handoffs'),/permission denied/);
  await assert.rejects(db.query('select * from doori_private.location_uploads'),/permission denied/);
  await assert.rejects(val('select doori_private.background_member_call($1,$2,$3,$4) value',['check',{pair_id:ab},uid(1),uid(1001)]),/permission denied/);
  await assert.rejects(loc('today',{pair_id:ab}),/permission denied/,'capability API never opens ordinary location reads');
  await assert.rejects(bg('today',{pair_id:ab}),/background_invalid/);
  await assert.rejects(bg('point',{upload_token:'a'.repeat(64),pair_id:ac}),/background_invalid/);
  await assert.rejects(bg('claim',{handoff_code:'x'.repeat(4096)}),/background_invalid/);
  await as(3);await assert.rejects(issue(ab),/background_unavailable/);
  await as(1,1002);await assert.rejects(issue(ab),/background_unavailable/);
  await as(1);const old=await issue(ab),handoff=await issue(ab);
  assert.match(handoff.handoff_code,/^[a-f0-9]{64}$/);assert.notEqual(handoff.handoff_code,old.handoff_code);
  assert.ok(handoff.expires_at>(await now())/1000+85);assert.ok(handoff.expires_at<(await now())/1000+91);
  assert.equal((await spaces('status',{pair_id:ab})).location.mine,false,'issue does not activate sharing or GPS');
  await owner();assert.equal(await val('select count(*)::int value from doori_private.live_locations'),0);
  assert.equal(await val('select encode(code_hash,\'hex\') value from doori_private.location_handoffs where user_id=$1',[uid(1)]),tokenHash(handoff.handoff_code));
  await as(0);await assert.rejects(claim(old.handoff_code),/background_unavailable/);

  // Keep the transaction open: local impersonation must be restored before return.
  const original=await claims();await db.exec('begin');
  const claimed=await claim(handoff.handoff_code),token=claimed.upload_token;
  assert.deepEqual(await claims(),original);assert.equal(await val('select auth.uid() value'),null);
  assert.deepEqual(Object.keys(claimed).sort(),['upload_token','expires_at','interval_seconds','owner_name','partner_name'].sort());
  assert.match(token,/^[a-f0-9]{64}$/);assert.equal(claimed.interval_seconds,600);
  assert.equal(claimed.owner_name,'회원1');assert.equal(claimed.partner_name,'회원2');
  assert.equal(claimed.expires_at,Number(await val("select extract(epoch from (((clock_timestamp() at time zone 'Asia/Seoul')::date+1)::timestamp at time zone 'Asia/Seoul')) value")));
  await db.exec('commit');
  await assert.rejects(claim(handoff.handoff_code),/background_unavailable/,'handoff is consumed once');
  await assert.rejects(status(token),/background_unavailable/,'pending claim cannot poll or collect');
  await assert.rejects(point(token),/background_unavailable/);
  await as(1);let pendingState=(await spaces('status',{pair_id:ab})).location;
  assert.equal(pendingState.mine,false);assert.equal(pendingState.history_mine,false);assert.equal(pendingState.background_mine,false);
  await as(0);await db.exec('begin');assert.deepEqual(Object.keys(await start(token)).sort(),['ok','expires_at'].sort());
  assert.deepEqual(await claims(),original);assert.equal(await val('select auth.uid() value'),null);await db.exec('commit');
  const startedDeadline=await deadline(1,ab);await as(0);await start(token);assert.equal(await deadline(1,ab),startedDeadline,'start retry does not rotate or renew the lease');await as(0);
  const statusBefore=await status(token);assert.deepEqual(Object.keys(statusBefore).sort(),['ok','expires_at'].sort());
  await db.exec('begin read only');assert.equal((await status(token)).ok,true);await db.exec('rollback');
  const leaseBefore=await deadline(1,ab);await as(0);await status(token);assert.equal(await deadline(1,ab),leaseBefore,'status never renews the lease');
  await as(1);assert.equal((await spaces('status',{pair_id:ab})).location.background_mine,true);
  await as(2);assert.equal((await spaces('status',{pair_id:ab})).location.background_mine,false);
  await owner();assert.equal(await val('select count(*)::int value from doori_private.location_history'),0,'claim never captures location');
  assert.equal(await val('select encode(token_hash,\'hex\') value from doori_private.location_uploads where user_id=$1',[uid(1)]),tokenHash(token));

  await as(0);await db.exec('begin');
  const uploaded=await point(token);assert.deepEqual(Object.keys(uploaded).sort(),['ok','accepted','expires_at'].sort());assert.equal(uploaded.accepted,true);
  assert.deepEqual(await claims(),original);assert.equal(await val('select auth.uid() value'),null);
  await db.exec('commit');
  const renewed=await deadline(1,ab);assert.ok(new Date(renewed)>new Date(leaseBefore));
  await as(0);assert.equal((await point(token,{accuracy:1000})).accepted,false);
  assert.equal(await deadline(1,ab),renewed,'rejected GPS cannot keep a capability alive');
  await as(0);await assert.rejects(point(token,{lat:'bad'}));assert.deepEqual(await claims(),original);
  await assert.rejects(bg('point',{upload_token:token,user_id:uid(2),lat:37,lng:127,accuracy:10,sampled_at:await now()}),/background_invalid/);
  await owner();assert.equal(await val('select count(*)::int value from doori_private.live_locations where pair_id=$1',[ac]),0,'token cannot act in another space');

  // Web off cascades token revocation; a stale token cannot recreate a lease.
  await as(1);let lease=await val("select (public.doori_spaces('status',$1)->'location'->>'mine')::boolean value",[{pair_id:ab}]);assert.equal(lease,true);
  await owner();lease=await val('select lease::text value from doori_private.live_locations where pair_id=$1 and user_id=$2',[ab,uid(1)]);
  await as(1);await loc('location',{pair_id:ab,mode:'off',lease});
  await as(0);await assert.rejects(status(token),/background_unavailable/);await assert.rejects(point(token),/background_unavailable/);
  assert.deepEqual(await stop(token),{ok:true});assert.deepEqual(await stop(token),{ok:true});

  // Native confirmation must not reveal previously stopped routes before Start.
  await as(2);const partnerLease=(await loc('location',{pair_id:ab,mode:'on',share_today:true})).lease;
  await owner();await db.query(`insert into doori_private.location_history(pair_id,user_id,day,sampled_at,lat,lng,accuracy,segment,own_lease,peer_lease)
    values($1,$2,(clock_timestamp() at time zone 'Asia/Seoul')::date,clock_timestamp(),37.5,127,10,gen_random_uuid(),gen_random_uuid(),$3)`,[ab,uid(1),partnerLease]);
  await as(1);const confirmation=await issue(ab);await as(0);const prepared=await claim(confirmation.handoff_code);
  await as(2);assert.equal((await loc('today',{pair_id:ab})).shared,false);assert.deepEqual((await loc('today',{pair_id:ab})).trails,[]);
  await as(1);pendingState=(await spaces('status',{pair_id:ab})).location;assert.equal(pendingState.mine,false);assert.equal(pendingState.history_mine,false);
  await as(0);await start(prepared.upload_token);
  await as(2);assert.equal((await loc('today',{pair_id:ab})).shared,true);assert.equal((await loc('today',{pair_id:ab})).trails[0].points.length,1);
  await as(0);await stop(prepared.upload_token);
  // Explicit Stop without a live row cancels pending activation and unclaimed handoffs.
  await as(1);const cancelledHandoff=await issue(ab);await as(0);const cancelledPending=await claim(cancelledHandoff.handoff_code);
  await as(1);const cancelledUnclaimed=await issue(ab);await loc('location',{pair_id:ab,mode:'off',lease:null});
  await as(0);await assert.rejects(start(cancelledPending.upload_token),/background_unavailable/);await assert.rejects(claim(cancelledUnclaimed.handoff_code),/background_unavailable/);

  // Replacing a lease invalidates a collector. Its later stop must leave the replacement alone.
  let fresh=await newToken(1,ab);await as(1);const replacement=(await loc('location',{pair_id:ab,mode:'on',share_today:true})).lease;
  await as(0);await assert.rejects(status(fresh.upload_token),/background_unavailable/);await stop(fresh.upload_token);
  await as(1);assert.equal((await spaces('status',{pair_id:ab})).location.mine,true);assert.equal((await spaces('status',{pair_id:ab})).location.background_mine,false);
  await owner();assert.equal(await val('select lease::text value from doori_private.live_locations where pair_id=$1 and user_id=$2',[ab,uid(1)]),replacement);
  fresh=await newToken(1,ab);const superseding=await newToken(1,ab);
  await assert.rejects(status(fresh.upload_token),/background_unavailable/);assert.equal((await status(superseding.upload_token)).ok,true);
  await stop(superseding.upload_token);
  // Cancelling another native confirmation does not stop an already running collector.
  fresh=await newToken(1,ab);await as(1);const anotherHandoff=await issue(ab);await as(0);const anotherPending=await claim(anotherHandoff.handoff_code);
  assert.equal((await status(fresh.upload_token)).ok,true);await stop(anotherPending.upload_token);assert.equal((await status(fresh.upload_token)).ok,true);await stop(fresh.upload_token);

  // Ticket age, short lease and next-midnight expiry are independent boundaries.
  await as(1);const aged=await issue(ab);await owner();
  await db.exec("update doori_private.location_handoffs set created_at=created_at-interval '2 minutes',expires_at=expires_at-interval '2 minutes'");
  await as(0);await assert.rejects(claim(aged.handoff_code),/background_expired/);
  fresh=await newToken(1,ab);await owner();await db.query("update doori_private.live_locations set consent_until=clock_timestamp()-interval '1 second' where pair_id=$1 and user_id=$2",[ab,uid(1)]);
  await as(0);await assert.rejects(status(fresh.upload_token),/background_unavailable/);await assert.rejects(point(fresh.upload_token),/background_unavailable/);await stop(fresh.upload_token);
  fresh=await newToken(1,ab);await owner();await db.query("update doori_private.location_uploads set created_at=clock_timestamp()-interval '2 seconds',expires_at=clock_timestamp()-interval '1 second' where user_id=$1",[uid(1)]);
  await as(0);await assert.rejects(status(fresh.upload_token),/background_expired/);await assert.rejects(point(fresh.upload_token),/background_expired/);await stop(fresh.upload_token);
  fresh=await newToken(1,ab);await owner();await db.query('update doori_private.live_locations set consent_day=consent_day-1 where pair_id=$1 and user_id=$2',[ab,uid(1)]);
  await as(0);await assert.rejects(status(fresh.upload_token),/background_unavailable/);await stop(fresh.upload_token);

  // Either app's block list and bans stop collection before native GPS acquisition.
  for(const table of ['public.blocks','ojjuda_note_internal.blocks']) {
   fresh=await newToken(1,ab);await owner();await db.query(`insert into ${table} values($1,$2)`,[uid(2),uid(1)]);
   await as(0);await assert.rejects(status(fresh.upload_token),/background_unavailable/);await assert.rejects(point(fresh.upload_token),/background_unavailable/);
   await stop(fresh.upload_token);
   await as(1);await assert.rejects(issue(ab),/background_unavailable/);
   await owner();await db.exec(`delete from ${table}`);
  }
  fresh=await newToken(1,ab);await owner();await db.query("insert into public.user_private(user_id,banned_until) values($1,now()+interval '1 day')",[uid(1)]);
  await as(0);await assert.rejects(status(fresh.upload_token),/background_unavailable/);await stop(fresh.upload_token);
  await owner();await db.exec('delete from public.user_private');

  // Revoking the originating login destroys the capability even if the same id is later restored in the fixture.
  fresh=await newToken(1,ab);await owner();await db.query('delete from auth.sessions where id=$1',[uid(1001)]);
  await as(0);await assert.rejects(status(fresh.upload_token),/background_unavailable/);await stop(fresh.upload_token);
  await owner();await db.query("insert into auth.sessions(id,user_id,not_after) values($1,$2,now()+interval '1 hour')",[uid(1001),uid(1)]);
  await as(0);await assert.rejects(status(fresh.upload_token),/background_unavailable/);

  // Closing a pair erases both pending handoffs and active collectors, preserving its diary.
  fresh=await newToken(1,ab);await as(2);const pending=await issue(ab);await as(1);await spaces('unpair',{pair_id:ab});
  assert.equal((await spaces('state',{pair_id:ab})).records[0].id,'keep');
  await as(0);await assert.rejects(status(fresh.upload_token),/background_unavailable/);await assert.rejects(claim(pending.handoff_code),/background_unavailable/);

  // Withdrawal also clears capabilities before any later collection can start.
  fresh=await newToken(4,de);await as(5);const withdrawalTicket=await issue(de);
  await owner();await db.query('insert into ojjuda_account_deletion.requests(user_id) values($1)',[uid(4)]);
  await as(0);await assert.rejects(status(fresh.upload_token),/background_unavailable/);await assert.rejects(claim(withdrawalTicket.handoff_code),/background_unavailable/);
  await owner();assert.equal(await val('select count(*)::int value from doori_private.records where pair_id=$1',[de]),1);

  // Existing minute cleanup also expires unused handoffs and abandoned collectors.
  fresh=await newToken(1,ac);await as(1);await issue(ac);await owner();
  await db.exec("update doori_private.location_handoffs set created_at=created_at-interval '2 minutes',expires_at=expires_at-interval '2 minutes'");
  await db.query("update doori_private.live_locations set consent_until=clock_timestamp()-interval '1 second' where pair_id=$1",[ac]);
  await val('select doori_private.purge_location_history() value');
  assert.equal(await val('select count(*)::int value from doori_private.location_handoffs'),0);
  assert.equal(await val('select count(*)::int value from doori_private.location_uploads'),0);
 } finally {await db.close();}
});
