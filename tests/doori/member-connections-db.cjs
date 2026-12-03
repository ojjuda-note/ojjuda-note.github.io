const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const root=path.resolve(__dirname,'../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;

test('member partners: consent, account/session guards, isolation, retries, blocks and archive preservation',async()=>{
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
  for(const p of ['supabase/doori/schema.sql','supabase/doori/push.sql','supabase/doori/spaces.sql',
   'supabase/doori/cycle.sql','supabase/migrations/20261201105500_doori_archive_on_disconnect.sql','supabase/doori/members.sql']) {
   await db.exec('begin;'+read(p)+'\ncommit;');
  }
  for(let n=1;n<=75;n++) {
   await db.query('insert into auth.users(id) values($1)',[uid(n)]);
   await db.query('insert into auth.sessions(id,user_id,not_after) values($1,$2,now()+interval \'1 hour\')',[uid(n+1000),uid(n)]);
   await db.query('insert into public.profiles(id,nickname) values($1,$2)',[uid(n),n===10?'별':'회원'+n]);
  }
  const val=async(sql,p=[])=>(await db.query(sql,p)).rows[0]?.value;
  const as=async(n,session=n+1000)=>{
   await db.exec(`reset role;set role ${n?'authenticated':'anon'};`);
   await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
    [n?uid(n):'',JSON.stringify(n?{sub:uid(n),role:'authenticated',session_id:uid(session)}:{})]);
  };
  const owner=()=>db.exec('reset role');
  const api=(action,p={})=>val('select public.doori_members($1,$2::jsonb) value',[action,JSON.stringify(p)]);
  const spaces=(action,p={})=>val('select public.doori_spaces($1,$2::jsonb) value',[action,JSON.stringify(p)]);

  await as(0);await assert.rejects(api('search',{query:'회원'}),/permission denied/);
  await as(1);await assert.rejects(db.query('select * from doori_private.member_requests'),/permission denied/);
  await assert.rejects(val('select doori_private.member_request_snapshot($1) value',[uid(2)]),/permission denied/);
  await assert.rejects(api('send',{user_id:uid(1)}));
  assert.deepEqual((await api('search',{query:''})).members,[]);
  assert.deepEqual((await api('search',{query:'%'})).members,[]);
  assert.deepEqual((await api('search',{query:'_'})).members,[]);
  assert.deepEqual((await api('search',{query:'별'})).members.map(m=>m.id),[uid(10)]);
  assert.equal((await api('search',{query:'회원'})).members.length,20,'bounded search');
  const second=(await api('search',{query:'회원2'})).members.find(m=>m.id===uid(2));
  assert.ok(second);assert.equal(second.connected,false);
  assert.deepEqual(Object.keys(second).sort(),['connected','id','name','pair_id','request_direction','request_id'].sort());
  await db.exec('begin read only');
  assert.ok((await api('search',{query:'회원2'})).members.length);assert.deepEqual(await api('requests'),{incoming:[],outgoing:[]});
  await db.exec('rollback');

  const first=await api('send',{user_id:uid(2)});
  assert.equal(first.sent,true);assert.equal(first.outgoing.length,1);
  assert.equal((await api('send',{user_id:uid(2)})).id,first.id,'send retry keeps request and expiry');
  assert.equal((await api('search',{query:'회원2'})).members.find(m=>m.id===uid(2)).request_direction,'outgoing');
  assert.equal((await spaces('state')).spaces.length,0,'sending never grants a space');
  await assert.rejects(api('accept',{id:first.id}),'sender cannot self-accept');
  await as(3);assert.deepEqual(await api('requests'),{incoming:[],outgoing:[]});
  await assert.rejects(api('accept',{id:first.id}));await assert.rejects(api('cancel',{id:first.id}));
  await as(2);assert.equal((await api('requests')).incoming[0].name,'회원1');
  assert.equal((await api('search',{query:'회원1'})).members.find(m=>m.id===uid(1)).request_direction,'incoming');
  const reverse=await api('send',{user_id:uid(1)});
  assert.equal(reverse.received,true);assert.equal(reverse.sent,false);assert.equal(reverse.id,first.id);
  assert.equal((await spaces('state')).spaces.length,0,'crossing requests never auto-accept');
  const accepted=await api('accept',{id:first.id}),ab=accepted.pair.id;
  assert.equal(accepted.pair.partner.id,uid(1));assert.equal(accepted.reused,false);
  assert.equal(accepted.spaces[0].relation,'연인');assert.equal(accepted.records.length,2);
  assert.equal((await api('accept',{id:first.id})).pair.id,ab,'accept retry preserves room');
  await as(1);assert.equal((await spaces('state',{pair_id:ab})).spaces[0].relation,'연인');
  assert.equal((await api('send',{user_id:uid(2)})).pair_id,ab);
  assert.equal((await api('search',{query:'회원2'})).members.find(m=>m.id===uid(2)).connected,true);
  assert.deepEqual(await api('requests'),{incoming:[],outgoing:[]});

  // Another accepted partner gets an independent space and cannot read AB's records.
  const toThird=await api('send',{user_id:uid(3)});
  await spaces('sync',{pair_id:ab,ops:[{kind:'diaries',id:'kept-note',rev:0,data:{title:'기존 기록',date:'2026-12-03',text:'두 사람만의 기록',mood:'행복',comments:[]}}]});
  const preserved=(await spaces('state',{pair_id:ab})).records;
  await as(3);const ac=(await api('accept',{id:toThird.id})).pair.id;assert.notEqual(ac,ab);
  assert.equal((await spaces('state',{pair_id:ab})).pair,null);
  assert.equal((await spaces('state',{pair_id:ac})).records.some(r=>r.id==='kept-note'),false);
  await as(1);assert.equal((await spaces('state')).spaces.length,2);
  assert.deepEqual((await spaces('state',{pair_id:ab})).records,preserved);

  // Archive keeps records. Reconnection uses a new room, never resurrects the old consent.
  await spaces('unpair',{pair_id:ab});
  const archived=await spaces('state',{pair_id:ab});assert.ok(archived.pair.archived_at);
  assert.deepEqual(archived.records,preserved);
  await as(2);await assert.rejects(api('accept',{id:first.id}),/종료된 요청/);
  await as(1);const again=await api('send',{user_id:uid(2)});
  await as(2);const ab2=(await api('accept',{id:again.id})).pair.id;assert.notEqual(ab2,ab);
  assert.deepEqual((await spaces('state',{pair_id:ab})).records,preserved);

  // Decline and cancellation never create a room and are retry-safe.
  await as(4);const declined=await api('send',{user_id:uid(5)});
  await as(5);await api('decline',{id:declined.id});await api('decline',{id:declined.id});
  await assert.rejects(api('accept',{id:declined.id}),/이미 처리/);
  await as(4);await assert.rejects(api('send',{user_id:uid(5)}),/내일/);
  const cancelled=await api('send',{user_id:uid(6)});await api('cancel',{id:cancelled.id});await api('cancel',{id:cancelled.id});
  await as(6);await assert.rejects(api('accept',{id:cancelled.id}));

  // Expiry is enforced at read and write. A new send gets a new request id.
  await as(7);const expires=await api('send',{user_id:uid(8)});
  await owner();await db.query("update doori_private.member_requests set created_at=now()-interval '8 days',expires_at=now()-interval '1 day' where id=$1",[expires.id]);
  await as(8);assert.equal((await api('requests')).incoming.length,0);await assert.rejects(api('accept',{id:expires.id}),/만료/);
  await as(7);assert.notEqual((await api('send',{user_id:uid(8)})).id,expires.id);

  // Both block systems, in either direction, suppress search and requests and forbid acceptance.
  for(const table of ['public.blocks','ojjuda_note_internal.blocks']) {
   await as(11);const blocked=await api('send',{user_id:uid(12)});
   await owner();await db.query(`insert into ${table} values($1,$2)`,[uid(12),uid(11)]);
   await as(11);assert.deepEqual((await api('search',{query:'회원12'})).members,[]);await assert.rejects(api('send',{user_id:uid(12)}));
   assert.deepEqual(await api('requests'),{incoming:[],outgoing:[]});
   await as(12);assert.deepEqual(await api('requests'),{incoming:[],outgoing:[]});await assert.rejects(api('accept',{id:blocked.id}));
   await owner();await db.exec(`delete from ${table}`);
  }
  // User metadata is never used to allow banned, anonymous, deleted or deletion-pending accounts.
  const guards=[
   ["update auth.users set is_anonymous=true where id=$1","update auth.users set is_anonymous=false where id=$1"],
   ["update auth.users set deleted_at=now() where id=$1","update auth.users set deleted_at=null where id=$1"],
   ["update auth.users set banned_until=now()+interval '1 day' where id=$1","update auth.users set banned_until=null where id=$1"],
   ["insert into public.user_private(user_id,banned_until) values($1,now()+interval '1 day')","delete from public.user_private where user_id=$1"],
   ["insert into ojjuda_account_deletion.requests(user_id) values($1)","delete from ojjuda_account_deletion.requests where user_id=$1"]
  ];
  for(const [deny,restore] of guards) {
   await owner();await db.query(deny,[uid(15)]);
   await as(14);assert.deepEqual((await api('search',{query:'회원15'})).members,[]);await assert.rejects(api('send',{user_id:uid(15)}));
   await as(15);await assert.rejects(api('requests'),/계정/);
   await owner();await db.query(restore,[uid(15)]);
  }
  await as(16,1017);await assert.rejects(api('requests'),/로그인/,'another user session is invalid');
  await owner();await db.query("update auth.sessions set not_after=now()-interval '1 minute' where user_id=$1",[uid(16)]);
  await as(16);await assert.rejects(api('requests'),/로그인/);

  // An invitation-link join that wins the race is reused by request acceptance.
  await as(17);const linkRace=await api('send',{user_id:uid(18)});
  await spaces('state');const invite=(await spaces('invite')).code;
  await as(18);const joined=(await spaces('join',{code:invite})).pair.id;
  const merged=await api('accept',{id:linkRace.id});assert.equal(merged.pair.id,joined);assert.equal(merged.reused,true);
  assert.equal(merged.spaces.length,1);assert.equal(merged.spaces[0].relation,'연인');

  // Repeated cancellations do not reset the sending limit.
  await as(20);
  for(let n=21;n<=25;n++){const r=await api('send',{user_id:uid(n)});await api('cancel',{id:r.id});}
  await assert.rejects(api('send',{user_id:uid(26)}),/잠시 뒤/);
  await owner();
  assert.equal(await val("select count(*)::int value from doori_private.member_requests where sender_id=$1",[uid(20)]),5);
  assert.equal(await val("select count(*)::int value from doori_private.pairs p join doori_private.memberships a on a.pair_id=p.id and a.user_id=$1 join doori_private.memberships b on b.pair_id=p.id and b.user_id=$2 where p.archived_at is null",[uid(1),uid(2)]),1);
  // A full recipient inbox remains completely visible and rejects new requests.
  for(let n=26;n<=75;n++)await db.query('insert into doori_private.member_requests(sender_id,recipient_id) values($1,$2)',[uid(n),uid(19)]);
  await as(19);assert.equal((await api('requests')).incoming.length,50);
  await as(13);await assert.rejects(api('send',{user_id:uid(19)}),/잠시 뒤/);
  await as(19);assert.equal((await api('requests')).incoming.length,50);
 } finally {await db.close();}
});
