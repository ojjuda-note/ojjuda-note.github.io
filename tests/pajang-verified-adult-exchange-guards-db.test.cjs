const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {fixture}=require('./fixtures/pajang-authorization-fixture.cjs');
const root=path.resolve(__dirname,'..');
const migration=fs.readFileSync(path.join(root,'supabase/migrations/20261202090253_pajang_verified_adult_exchange_guards.sql'),'utf8');
const beforeGuards=fs.readFileSync(path.join(__dirname,'fixtures/pajang-authorization-before-guards.sql'),'utf8');
const read=name=>fs.readFileSync(path.join(root,'supabase/migrations',name),'utf8');
const consent={name:'권한검증회원',region:'서울특별시',interest:'book',consent:true};
const roleError=error=>error.code==='42501';

async function setup(t){
  const f=await fixture(t);
  await f.db.exec(read('20261117200000_pajang_exchange.sql'));
  await f.db.exec(`
    create schema pajang_assessment_internal;
    revoke all on schema pajang_assessment_internal from public,anon,authenticated,park_junior;
    create table pajang_private.balance_votes(member uuid,day date,choice integer,skipped boolean);
    create view pajang_private.visible_balance_votes as select * from pajang_private.balance_votes;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text,owner_id text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select,insert,delete on storage.objects to authenticated;
    create function storage.allow_only_operation(op text) returns boolean language sql stable
      as $$select coalesce(current_setting('storage.operation',true)=op,false)$$;
    create function storage.allow_any_operation(ops text[]) returns boolean language sql stable
      as $$select coalesce(current_setting('storage.operation',true)=any(ops),false)$$;
  `);
  const photoMigration=read('20261117201000_pajang_exchange_photos.sql');
  await f.db.exec(photoMigration.slice(0,photoMigration.indexOf('-- The member client')));
  await f.db.exec(beforeGuards);
  const join=async()=>{
    const actor=await f.seed(),state=await f.rpc(actor,'participate',consent);
    return {...actor,person:state.me.id};
  };
  const exchange=(actor,action,peer=null,kind=null,data={})=>f.as(actor,()=>f.value(
    'select public.pajang_exchange($1,$2,$3,$4) as value',[action,peer?.person??null,kind,data]));
  const photos=(actor,action='list',peer=null,id=null)=>f.as(actor,()=>f.value(
    'select public.pajang_photos($1,$2,$3) as value',[action,peer?.person??null,id]));
  const readPhoto=async(actor,photo,operation='object.get_authenticated_info')=>{
    await f.db.query("select set_config('storage.operation',$1,false)",[operation]);
    return f.as(actor,async()=>{
      assert.equal(await f.value('select current_user as value'),'authenticated');
      return (await f.db.query('select name from storage.objects where name=$1',[photo.path])).rows;
    });
  };
  const makePhoto=async actor=>{
    const photo=await f.as(actor,()=>f.value("select public.pajang_photos('reserve',null,gen_random_uuid()) as value"));
    await f.db.query("insert into storage.objects values('pajang-exchange-photos',$1,$2)",[photo.path,actor.id]);
    return photo;
  };
  const connect=(a,b)=>f.db.query(`insert into pajang_private.signals(src,dst,day,note,at)
    values($1,$2,current_date,'',1),($2,$1,current_date,'',2)`,[a.person,b.person]);
  const messages=(a,b,count=5)=>f.db.query(`insert into pajang_private.messages(id,src,dst,body,at)
    select gen_random_uuid(),$1::uuid,$2::uuid,'합성 검증 메시지',n from generate_series(1,$3::integer) n`,[a.person,b.person,count]);
  const accepted=async(a,b)=>{
    for(const kind of ['profile','photos']){
      await exchange(a,'request',b,kind);
      await exchange(b,'accept',a,kind);
    }
  };
  const privileges=()=>f.db.query(`select p.oid::regprocedure::text as signature,
    p.proowner,p.proacl::text,p.prosecdef,p.provolatile,p.proparallel,p.proconfig
    from pg_proc p where p.oid in ('pajang_private.balance_actor()'::regprocedure,
      'pajang_private.exchange_matched(uuid,uuid)'::regprocedure,
      'pajang_assessment_internal.peer_allowed(uuid,uuid)'::regprocedure) order by signature`);
  const patch=()=>f.db.exec('begin;\n'+migration+'\ncommit;');
  return {...f,join,exchange,photos,readPhoto,makePhoto,connect,messages,accepted,privileges,patch};
}

test('legacy balance routes fail closed on unknown age and retain the real authenticated member boundary',async t=>{
  const f=await setup(t),a=await f.join(),b=await f.join();
  const match=()=>f.as(a,()=>f.value('select public.pajang_match_of($1) as value',[b.person]));
  const privileges=await f.privileges();
  await f.db.query('update ojjuda_account_internal.member_identity set birth_date=null where user_id=$1',[a.id]);
  await assert.rejects(f.rpc(a,'entry'),roleError);
  assert.deepEqual(await match(),{percent:null,common:0,agree:0},'audited old RPC accepted an unverified birth date');
  await f.patch();
  assert.deepEqual(await f.privileges(),privileges,'ownership, grants, security mode, volatility and search_path stay unchanged');
  await assert.rejects(match(),roleError);
  await f.db.query('delete from ojjuda_account_internal.member_identity where user_id=$1',[a.id]);
  await assert.rejects(match(),roleError);
  for(const birth of ['2099-01-01','2010-01-01','2007-12-03']){
    await f.db.query(`insert into ojjuda_account_internal.member_identity values($1,$2,null)
      on conflict(user_id) do update set birth_date=excluded.birth_date`,[a.id,birth]);
    await assert.rejects(match(),roleError);
  }
  await f.db.query("update ojjuda_account_internal.member_identity set birth_date='2007-12-02' where user_id=$1",[a.id]);
  assert.deepEqual(await match(),{percent:null,common:0,agree:0});
  await assert.rejects(f.as(a,()=>f.value('select public.pajang_match_of($1) as value',[b.person]),'authenticated',
    {is_anonymous:true}),roleError);
  await assert.rejects(f.as(null,()=>f.value('select public.pajang_match_of($1) as value',[b.person])),roleError);
  await f.db.query("update auth.users set banned_until=now()+interval '1 day' where id=$1",[a.id]);
  await assert.rejects(match(),roleError);
});

const restrictions=[
  ['withdrawal',"insert into ojjuda_account_deletion.requests(user_id) values($1)","delete from ojjuda_account_deletion.requests where user_id=$1"],
  ['auth suspension',"update auth.users set banned_until=now()+interval '1 day' where id=$1","update auth.users set banned_until=null where id=$1"],
  ['wallet suspension',"update public.user_private set banned_until=now()+interval '1 day' where user_id=$1","update public.user_private set banned_until=null where user_id=$1"],
  ['soft deletion',"update auth.users set deleted_at=now() where id=$1","update auth.users set deleted_at=null where id=$1"],
  ['anonymous account',"update auth.users set is_anonymous=true where id=$1","update auth.users set is_anonymous=false where id=$1"],
  ['unknown birth',"update ojjuda_account_internal.member_identity set birth_date=null where user_id=$1","update ojjuda_account_internal.member_identity set birth_date='1990-01-01' where user_id=$1"],
  ['underage',"update ojjuda_account_internal.member_identity set birth_date='2010-01-01' where user_id=$1","update ojjuda_account_internal.member_identity set birth_date='1990-01-01' where user_id=$1"],
  ['missing identity',"delete from ojjuda_account_internal.member_identity where user_id=$1","insert into ojjuda_account_internal.member_identity values($1,'1990-01-01',null)"],
  ['missing common profile',"delete from public.profiles where id=$1","insert into public.profiles values($1,'복구된검증회원')"]
];

test('accepted private profile and Storage photos stop at each peer restriction and recover only after it is removed',async t=>{
  const f=await setup(t),a=await f.join(),b=await f.join();
  await f.connect(a,b);await f.messages(a,b);await f.messages(b,a);
  await f.exchange(b,'save',null,null,{fields:{job:'합성 비공개 프로필'}});
  const photo=await f.makePhoto(b);
  await f.accepted(a,b);
  const visible=async()=>{
    const state=await f.exchange(a,'state',b);
    assert.equal(state.peerProfile.fields.job,'합성 비공개 프로필');
    assert.equal((await f.photos(a,'list',b))[0].path,photo.path);
    for(const op of ['object.get_authenticated','object.get_authenticated_info'])
      assert.equal((await f.readPhoto(a,photo,op)).length,1);
  };
  await visible();
  await f.db.query(restrictions[0][1],[b.id]);
  await assert.rejects(f.rpc(b,'entry'),roleError);
  await visible(); // reproduces the audited stale peer grant before the patch
  await f.db.query(restrictions[0][2],[b.id]);
  const privileges=await f.privileges();
  await f.patch();
  assert.deepEqual(await f.privileges(),privileges);
  for(const [label,apply,reset] of restrictions){
    await f.db.query(apply,[b.id]);
    await assert.rejects(f.exchange(a,'state',b),roleError,label);
    await assert.rejects(f.photos(a,'list',b),roleError,label);
    for(const op of ['object.get_authenticated','object.get_authenticated_info'])
      assert.deepEqual(await f.readPhoto(a,photo,op),[],label+' peer photo must be invisible');
    await f.db.query(reset,[b.id]);
    await visible(); // every next case starts from a working, unrestricted pair
  }
});

test('exchange consent, five-message threshold, owner checks, blocks and pending-owner deletion remain intact',async t=>{
  const f=await setup(t);await f.patch();
  const a=await f.join(),b=await f.join(),stranger=await f.join();
  const photo=await f.makePhoto(b);
  await assert.rejects(f.exchange(a,'state',b),roleError);
  await assert.rejects(f.photos(a,'list',b),roleError);
  await f.connect(a,b);await f.messages(a,b);await f.messages(b,a,4);
  assert.equal((await f.exchange(a,'state',b)).eligible,false);
  await assert.rejects(f.exchange(a,'request',b,'profile'),roleError);
  await f.messages(b,a,1);
  await f.exchange(b,'save',null,null,{fields:{job:'합성 비공개 프로필'}});
  await f.exchange(a,'request',b,'profile');
  assert.equal((await f.exchange(a,'state',b)).peerProfile,null);
  await assert.rejects(f.exchange(a,'accept',b,'profile'),roleError);
  await f.exchange(b,'accept',a,'profile');
  assert.equal((await f.exchange(a,'state',b)).peerProfile.fields.job,'합성 비공개 프로필');
  assert.deepEqual(await f.readPhoto(a,photo),[],'profile consent cannot disclose photos');
  await f.exchange(a,'request',b,'photos');await f.exchange(b,'accept',a,'photos');
  assert.equal((await f.readPhoto(a,photo)).length,1);
  for(const operation of ['object.sign','object.list','object.copy','object.get_public'])
    assert.deepEqual(await f.readPhoto(a,photo,operation),[]);
  await assert.rejects(f.exchange(stranger,'state',b),roleError);
  assert.deepEqual(await f.readPhoto(stranger,photo),[]);
  await f.exchange(a,'revoke',b,'profile');
  assert.equal((await f.exchange(a,'state',b)).peerProfile,null);
  assert.equal((await f.readPhoto(a,photo)).length,1,'separate photo consent stays active');
  await f.exchange(b,'revoke',a,'photos');
  assert.deepEqual(await f.readPhoto(a,photo),[]);
  await f.accepted(a,b);
  for(const [apply,reset] of [[restrictions[0][1],restrictions[0][2]],[restrictions[1][1],restrictions[1][2]]]){
    await f.db.query(apply,[a.id]);
    await assert.rejects(f.exchange(a,'state',b),roleError);
    await assert.rejects(f.readPhoto(a,photo),roleError);
    await f.db.query(reset,[a.id]);
  }
  await f.rpc(a,'block',{peer:b.person});
  await assert.rejects(f.exchange(a,'state',b),roleError);
  await assert.rejects(f.exchange(b,'state',a),roleError);
  assert.deepEqual(await f.readPhoto(a,photo),[]);
  assert.equal(await f.value('select count(*)::int as value from pajang_private.exchanges'),0);
  await f.db.query('insert into ojjuda_account_deletion.requests(user_id) values($1)',[b.id]);
  await assert.rejects(f.rpc(b,'entry'),roleError);
  for(const operation of ['object.delete','object.delete_many']){
    assert.equal((await f.readPhoto(b,photo,operation)).length,1,'withdrawal retains owner file cleanup');
    assert.deepEqual(await f.readPhoto(a,photo,operation),[],'another member cannot delete the file');
  }
  await f.db.query("select set_config('storage.operation','object.delete',false)");
  const deleted=await f.as(b,()=>f.db.query('delete from storage.objects where name=$1 returning name',[photo.path]));
  assert.equal(deleted.rows.length,1);
});

test('migration refuses an unaudited helper definition before changing either guard',async t=>{
  const f=await setup(t);
  const previous=await f.value("select prosrc as value from pg_proc where oid='pajang_private.balance_actor()'::regprocedure");
  await f.db.exec(`create or replace function pajang_assessment_internal.peer_allowed(p_actor uuid,p_peer uuid)
    returns boolean language sql stable set search_path='' as $$select false$$;`);
  await assert.rejects(f.patch(),/Pajang access guards changed/);
  await f.db.exec('rollback');
  assert.equal(await f.value("select prosrc as value from pg_proc where oid='pajang_private.balance_actor()'::regprocedure"),previous);
});
