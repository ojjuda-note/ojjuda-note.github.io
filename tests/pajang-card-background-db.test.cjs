const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const directory=path.join(__dirname,'../supabase/migrations');
const read=name=>fs.readFileSync(path.join(directory,name),'utf8');
const migration=read('20261209203703_pajang_card_background_photos.sql');
const separation=read('20261209212344_pajang_background_library_and_position.sql');
const cover=(file,x=50,y=50)=>({...file,position:{x,y}});

async function setup(t,upgrade=true){
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema storage;
    create schema ojjuda_restaurants_internal; create schema ojjuda_account_internal;
    create schema ojjuda_account_deletion; create schema pajang_assessment_internal;
    grant usage on schema auth,storage to anon,authenticated;
    create table auth.users(id uuid primary key,is_anonymous boolean not null default false,
      deleted_at timestamptz,banned_until timestamptz);
    create table public.profiles(id uuid primary key,nickname text);
    create table public.user_private(user_id uuid primary key,banned_until timestamptz);
    create table ojjuda_account_internal.member_identity(user_id uuid primary key,birth_date date,gender text);
    create table ojjuda_account_deletion.requests(user_id uuid primary key);
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text,owner_id text);
    alter table storage.objects enable row level security;
    grant select,insert,delete on storage.objects to authenticated;
    grant select on storage.objects to anon;
    create function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb;
    $$;
    create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
    create function storage.allow_only_operation(op text) returns boolean language sql stable
      as $$select coalesce(current_setting('storage.operation',true)=op,false)$$;
    create function storage.allow_any_operation(ops text[]) returns boolean language sql stable
      as $$select coalesce(current_setting('storage.operation',true)=any(ops),false)$$;
    create function ojjuda_account_deletion.pending() returns boolean language sql stable security definer as $$
      select exists(select from ojjuda_account_deletion.requests where user_id=auth.uid());
    $$;
    create function ojjuda_account_internal.adult_eligible_on(birth date,day date) returns boolean
      language sql immutable as $$select coalesce(birth<=day and extract(year from day)-extract(year from birth)>=19,false)$$;
    create function ojjuda_restaurants_internal.author_visible(account uuid) returns boolean
      language sql stable security definer as $$
      select exists(select from auth.users a join public.profiles p on p.id=a.id where a.id=account
        and a.is_anonymous is not true and a.deleted_at is null
        and (a.banned_until is null or a.banned_until<=now()))
        and not exists(select from public.user_private where user_id=account and banned_until>now())
        and not exists(select from ojjuda_account_deletion.requests where user_id=account);
    $$;
    create function ojjuda_restaurants_internal.member_allowed() returns boolean language sql stable security definer
      as $$select ojjuda_restaurants_internal.author_visible(auth.uid())$$;
    create function ojjuda_restaurants_internal.require_member() returns uuid language plpgsql stable security definer as $$
      begin
        if not ojjuda_restaurants_internal.member_allowed() then raise exception 'member unavailable' using errcode='42501'; end if;
        return auth.uid();
      end;
    $$;
    create function public.pajang_age_group() returns text language sql stable security definer as $$
      select case when exists(select from ojjuda_account_internal.member_identity where user_id=auth.uid()
        and ojjuda_account_internal.adult_eligible_on(birth_date,(now() at time zone 'Asia/Seoul')::date)) then 'adult' else 'unknown' end;
    $$;
  `);
  await db.exec(read('20261117060900_pajang_members.sql'));
  await db.exec(read('20261117200000_pajang_exchange.sql'));
  const photos=read('20261117201000_pajang_exchange_photos.sql');
  await db.exec(photos.slice(0,photos.indexOf('-- The member client')));
  await db.exec(read('20261125111749_pajang_exchange_photo_authenticated_info.sql'));
  // The access helpers are fixtures of the current adult/member boundary, not score calculations.
  await db.exec(`
    create function pajang_assessment_internal.peer_allowed(p_actor uuid,p_peer uuid) returns boolean
      language sql stable set search_path='' as $$
      select p_peer is not null and p_actor<>p_peer and pajang_private.clear_pair(p_actor,p_peer)
        and exists(select from pajang_private.people p
          join ojjuda_account_internal.member_identity i on i.user_id=p.owner_id
          join auth.users u on u.id=p.owner_id
          where p.id=p_peer and i.birth_date is not null
            and ojjuda_account_internal.adult_eligible_on(i.birth_date,(now() at time zone 'Asia/Seoul')::date)
            and ojjuda_restaurants_internal.author_visible(p.owner_id)
            and (u.banned_until is null or u.banned_until<=now())
            and not exists(select from public.user_private v where v.user_id=p.owner_id and v.banned_until>now()));
    $$;
    create or replace function pajang_private.exchange_actor() returns uuid
      language plpgsql security definer set search_path='' as $$
    declare account uuid:=ojjuda_restaurants_internal.require_member(); actor uuid;
    begin
      if public.pajang_age_group()<>'adult' then raise exception 'adult required' using errcode='42501'; end if;
      select p.id into actor from pajang_private.people p
        join ojjuda_account_internal.member_identity i on i.user_id=p.owner_id
        where p.owner_id=account and ojjuda_account_internal.adult_eligible_on(i.birth_date,(now() at time zone 'Asia/Seoul')::date);
      if actor is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
        raise exception 'adult required' using errcode='42501';
      end if;
      return actor;
    end; $$;
    create or replace function pajang_private.exchange_matched(actor uuid,peer uuid) returns boolean
      language sql stable security definer set search_path='' as $$
      select pajang_assessment_internal.peer_allowed(actor,peer)
        and exists(select from pajang_private.signals where src=actor and dst=peer)
        and exists(select from pajang_private.signals where src=peer and dst=actor);
    $$;
  `);
  const before=(await db.query(`select proacl::text,proowner,prosecdef,proconfig from pg_proc
    where oid='pajang_private.exchange_photo_access(text,text,text)'::regprocedure`)).rows[0];
  await db.exec('begin;\n'+migration+'\ncommit;');
  const applyUpgrade=()=>db.exec('begin;\n'+separation+'\ncommit;');
  if(upgrade)await applyUpgrade();
  assert.deepEqual((await db.query(`select proacl::text,proowner,prosecdef,proconfig from pg_proc
    where oid='pajang_private.exchange_photo_access(text,text,text)'::regprocedure`)).rows[0],before);

  const value=async(sql,args=[]) => (await db.query(sql,args)).rows[0]?.value;
  const as=async(actor,run,role='authenticated',extra={})=>{
    await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:actor?.id??null,...extra})]);
    await db.exec('set role '+role);
    try{return await run();}finally{await db.exec('reset role');}
  };
  const person=async()=>{
    const member={id:randomUUID(),person:randomUUID()};
    await db.query('insert into auth.users(id) values($1)',[member.id]);
    await db.query("insert into public.profiles values($1,'배경검증회원')",[member.id]);
    await db.query('insert into public.user_private(user_id) values($1)',[member.id]);
    await db.query("insert into ojjuda_account_internal.member_identity values($1,'1990-01-01','male')",[member.id]);
    await db.query("insert into pajang_private.people(id,owner_id,name,age,region,interest) values($1,$2,'배경검증회원',36,'서울특별시','book')",[member.person,member.id]);
    return member;
  };
  const photo=async(owner,upload=true,purpose='background')=>{
    const file=await as(owner,()=>value(purpose==='background'
      ?"select public.pajang_background_photos('reserve',$1) as value"
      :"select public.pajang_photos('reserve',null,$1) as value",[randomUUID()]));
    if(upload)await db.query("insert into storage.objects values('pajang-exchange-photos',$1,$2)",[file.path,owner.id]);
    return file;
  };
  const own=(actor,id=null,clear=false,expected=actor.person,publish=id!==null)=>as(actor,()=>value(
    'select public.pajang_card_background($1,$2,$3,$4) as value',[id,clear,expected,publish]));
  const list=(actor,ids)=>as(actor,()=>value('select public.pajang_card_backgrounds($1) as value',[ids]));
  const library=(actor,purpose='background',peer=null)=>as(actor,()=>value(purpose==='background'
    ?"select public.pajang_background_photos() as value"
    :"select public.pajang_photos('list',$1) as value",purpose==='background'?[]:[peer]));
  const readObject=async(actor,file,operation='object.get_authenticated')=>{
    await db.query("select set_config('storage.operation',$1,false)",[operation]);
    return as(actor,()=>value("select count(*)::integer as value from storage.objects where bucket_id='pajang-exchange-photos' and name=$1",[file.path]));
  };
  return {db,value,as,person,photo,own,list,library,readObject,applyUpgrade};
}

test('only an explicit owned-photo choice becomes a member card background and remains revocable',async t=>{
  const f=await setup(t),owner=await f.person(),viewer=await f.person();
  const first=await f.photo(owner),second=await f.photo(owner),foreign=await f.photo(viewer),pending=await f.photo(owner,false);
  assert.deepEqual(await f.own(owner),{person:owner.person,photo:null});
  assert.deepEqual(await f.list(viewer,[owner.person]),[]);
  assert.equal(await f.readObject(viewer,first),0);
  for(const [id,expected,publish,code] of [
    [first.id,owner.person,false,'22023'],[first.id,null,true,'42501'],
    [first.id,viewer.person,true,'42501'],[foreign.id,owner.person,true,'42501'],
    [pending.id,owner.person,true,'42501']
  ])await assert.rejects(f.own(owner,id,false,expected,publish),{code});
  assert.deepEqual(await f.own(owner,first.id),{person:owner.person,photo:cover(first)});
  assert.deepEqual(await f.list(viewer,[owner.person,viewer.person,owner.person]),[{person:owner.person,photo:cover(first)}]);
  assert.equal(await f.readObject(viewer,first),1);
  assert.equal(await f.readObject(viewer,first,'object.get_authenticated_info'),1);
  assert.equal(await f.readObject(viewer,second),0,'unselected background photos stay private');
  for(const operation of ['object.list','object.sign','object.copy','object.move','object.delete','object.delete_many']){
    assert.equal(await f.readObject(viewer,first,operation),0,operation+' cannot use card access');
  }
  await assert.rejects(f.as(viewer,()=>f.value("select public.pajang_photos('list',$1) as value",[owner.person])),{code:'42501'});
  await assert.rejects(f.as(viewer,()=>f.db.query('select * from pajang_private.card_backgrounds')),{code:'42501'});
  await assert.rejects(f.as(null,()=>f.value('select public.pajang_card_background() as value'),'anon'),{code:'42501'});
  await assert.rejects(f.as(null,()=>f.value('select public.pajang_card_backgrounds($1) as value',[[owner.person]])),{code:'42501'});
  await assert.rejects(f.as(viewer,()=>f.value('select public.pajang_card_background() as value'),'authenticated',{is_anonymous:true}),{code:'42501'});
  await assert.rejects(f.list(viewer,Array(101).fill(owner.person)),{code:'22023'});
  assert.deepEqual(await f.list(viewer,[]),[]);
  assert.deepEqual(await f.list(viewer,null),[]);
  assert.deepEqual(await f.own(owner,second.id),{person:owner.person,photo:cover(second)});
  assert.equal(await f.readObject(viewer,first),0,'replacing the cover revokes the previous choice');
  assert.equal(await f.readObject(viewer,second),1);
  assert.deepEqual(await f.own(owner,null,true),{person:owner.person,photo:null});
  assert.equal(await f.readObject(viewer,second),0);
  await f.own(owner,first.id);
  await f.db.query("delete from storage.objects where bucket_id='pajang-exchange-photos' and name=$1",[first.path]);
  assert.deepEqual(await f.own(owner),{person:owner.person,photo:null},'missing bytes restore the default without exposing a stale path');
  assert.deepEqual(await f.list(viewer,[owner.person]),[]);
  await f.as(owner,()=>f.value("select public.pajang_background_photos('release',$1) as value",[first.id]));
  assert.equal(await f.value('select count(*)::integer as value from pajang_private.card_backgrounds'),0,'photo reservation release cascades the cover');
});

test('background reads respect account, age and bilateral blocks while mutual private-photo exchange still works',async t=>{
  const f=await setup(t),owner=await f.person(),viewer=await f.person();
  const first=await f.photo(owner),second=await f.photo(owner,true,'exchange');
  await f.own(owner,first.id);
  const hidden=async()=>{
    assert.deepEqual(await f.list(viewer,[owner.person]),[]);
    assert.equal(await f.readObject(viewer,first),0);
  };
  for(const [hide,restore] of [
    ["update auth.users set is_anonymous=true where id=$1","update auth.users set is_anonymous=false where id=$1"],
    ["update auth.users set deleted_at=now() where id=$1","update auth.users set deleted_at=null where id=$1"],
    ["update auth.users set banned_until=now()+interval '1 day' where id=$1","update auth.users set banned_until=null where id=$1"],
    ["update public.user_private set banned_until=now()+interval '1 day' where user_id=$1","update public.user_private set banned_until=null where user_id=$1"],
    ["insert into ojjuda_account_deletion.requests values($1)","delete from ojjuda_account_deletion.requests where user_id=$1"],
    ["update ojjuda_account_internal.member_identity set birth_date=null where user_id=$1","update ojjuda_account_internal.member_identity set birth_date='1990-01-01' where user_id=$1"],
    ["update ojjuda_account_internal.member_identity set birth_date='2010-01-01' where user_id=$1","update ojjuda_account_internal.member_identity set birth_date='1990-01-01' where user_id=$1"]
  ]){
    await f.db.query(hide,[owner.id]);await hidden();await f.db.query(restore,[owner.id]);
    assert.equal(await f.readObject(viewer,first),1);
  }
  for(const [a,b] of [[owner,viewer],[viewer,owner]]){
    await f.db.query('insert into pajang_private.blocks values($1,$2)',[a.person,b.person]);
    await hidden();
    await f.db.query('delete from pajang_private.blocks where src=$1 and dst=$2',[a.person,b.person]);
  }
  await f.db.query("update auth.users set banned_until=now()+interval '1 day' where id=$1",[viewer.id]);
  await assert.rejects(f.list(viewer,[owner.person]),{code:'42501'});
  await f.db.query('update auth.users set banned_until=null where id=$1',[viewer.id]);
  await f.db.query("insert into pajang_private.signals values($1,$2,current_date,'',1),($2,$1,current_date,'',2)",[owner.person,viewer.person]);
  await f.db.query(`insert into pajang_private.messages select gen_random_uuid(),a,b,'합성 메시지',n from
    (values($1::uuid,$2::uuid),($2::uuid,$1::uuid)) pairs(a,b) cross join generate_series(1,5) n`,[owner.person,viewer.person]);
  await f.db.query("insert into pajang_private.exchanges values(least($1::uuid,$2::uuid),greatest($1::uuid,$2::uuid),'photos',$1,true)",[owner.person,viewer.person]);
  assert.equal(await f.readObject(viewer,second),1,'an accepted private exchange still grants the other photos');
  assert.deepEqual(await f.library(viewer,'exchange',owner.person),[second],'accepted chats never list the cover photo');
  await f.own(owner,null,true);
  assert.equal(await f.readObject(viewer,first),0,'private exchange consent never opens an unselected background');
  assert.equal(await f.readObject(viewer,second),1,'clearing the cover preserves private chat photos');
  await f.db.query('delete from pajang_private.exchanges');
  assert.equal(await f.readObject(viewer,first),0);
  assert.equal(await f.readObject(viewer,second),0);
  await f.own(owner,first.id);
  await f.db.query('delete from pajang_private.people where id=$1',[owner.person]);
  assert.deepEqual(await f.list(viewer,[owner.person]),[],'deleting a person cascades the cover');
});

test('the migration moves only explicitly selected photos and keeps their bytes, paths and selection',async t=>{
  const f=await setup(t,false),owner=await f.person(),viewer=await f.person();
  const selected=await f.photo(owner,true,'exchange'),privatePhoto=await f.photo(owner,true,'exchange');
  await f.own(owner,selected.id);
  const objects=await f.db.query('select * from storage.objects order by name');
  await f.applyUpgrade();
  assert.deepEqual(await f.db.query('select * from storage.objects order by name'),objects,'migration does not copy or edit Storage metadata');
  assert.deepEqual(await f.library(owner),[selected]);
  assert.deepEqual(await f.library(owner,'exchange'),[privatePhoto]);
  assert.deepEqual(await f.own(owner),{person:owner.person,photo:cover(selected)});
  assert.deepEqual(await f.list(viewer,[owner.person]),[{person:owner.person,photo:cover(selected)}]);
  assert.equal(await f.readObject(viewer,selected),1);
  assert.equal(await f.readObject(viewer,privatePhoto),0);
  await assert.rejects(f.own(owner,privatePhoto.id),{code:'42501'},'chat-only photos cannot be selected by the new editor');
});

test('background and private-photo reservations have independent ten-photo limits and cannot cross purposes',async t=>{
  const f=await setup(t),owner=await f.person(),viewer=await f.person();
  const backgrounds=[],privatePhotos=[];
  for(let i=0;i<10;i++)backgrounds.push(await f.photo(owner));
  for(let i=0;i<10;i++)privatePhotos.push(await f.photo(owner,true,'exchange'));
  assert.deepEqual(await f.library(owner),backgrounds);
  assert.deepEqual(await f.library(owner,'exchange'),privatePhotos);
  assert.deepEqual(await f.library(viewer),[],'the background library is always scoped to its authenticated owner');
  await assert.rejects(f.photo(owner),{code:'PT409'});
  await assert.rejects(f.photo(owner,true,'exchange'),{code:'PT409'});
  for(const action of ['reserve','release']){
    await assert.rejects(f.as(owner,()=>f.value('select public.pajang_photos($1,null,$2) as value',[action,backgrounds[0].id])),{code:'42501'});
    await assert.rejects(f.as(owner,()=>f.value('select public.pajang_background_photos($1,$2) as value',[action,privatePhotos[0].id])),{code:'42501'});
  }
  await assert.rejects(f.as(viewer,()=>f.value("select public.pajang_background_photos('reserve',$1) as value",[backgrounds[0].id])),{code:'42501'});
  await assert.rejects(f.as(null,()=>f.value('select public.pajang_background_photos() as value'),'anon'),{code:'42501'});
  assert.deepEqual(await f.library(owner,'exchange'),privatePhotos,'failed background requests cannot alter the private library');
  await f.db.query("delete from storage.objects where bucket_id='pajang-exchange-photos' and name=$1",[backgrounds[0].path]);
  await f.as(owner,()=>f.value("select public.pajang_background_photos('release',$1) as value",[backgrounds[0].id]));
  const replacement=await f.photo(owner);
  assert.equal(replacement.slot,backgrounds[0].slot);
  assert.deepEqual(await f.library(owner,'exchange'),privatePhotos,'background deletion leaves all private slots intact');
});

test('saved photo positions survive reads and old four-argument saves while invalid coordinates fail closed',async t=>{
  const f=await setup(t),owner=await f.person(),viewer=await f.person();
  const first=await f.photo(owner),second=await f.photo(owner);
  const positioned=(id,x,y,expected=owner.person)=>f.as(owner,()=>f.value(
    'select public.pajang_card_background($1,false,$2,true,$3,$4) as value',[id,expected,x,y]));
  assert.deepEqual(await positioned(first.id,17.25,89.5),{person:owner.person,photo:cover(first,17.25,89.5)});
  assert.deepEqual(await f.own(owner),{person:owner.person,photo:cover(first,17.25,89.5)});
  assert.deepEqual(await f.list(viewer,[owner.person]),[{person:owner.person,photo:cover(first,17.25,89.5)}]);
  assert.deepEqual(await f.own(owner,first.id),{person:owner.person,photo:cover(first,17.25,89.5)},'legacy four-argument saves preserve an existing crop');
  assert.deepEqual(await positioned(first.id,0,null),{person:owner.person,photo:cover(first,0,89.5)});
  assert.deepEqual(await positioned(first.id,null,100),{person:owner.person,photo:cover(first,0,100)});
  for(const [x,y] of [[-0.01,50],[100.01,50],[50,-1],[50,101],['NaN',50],[50,'Infinity']]){
    await assert.rejects(positioned(first.id,x,y),{code:'22023'});
  }
  await assert.rejects(positioned(first.id,50,50,viewer.person),{code:'42501'});
  await assert.rejects(f.as(owner,()=>f.value('select public.pajang_card_background(p_position_x=>25) as value')),{code:'22023'});
  assert.deepEqual(await f.own(owner),{person:owner.person,photo:cover(first,0,100)},'invalid and stale writes leave the saved position intact');
  assert.deepEqual(await f.own(owner,second.id),{person:owner.person,photo:cover(second)},'a different photo starts centered');
  assert.equal(await f.value("select count(*)::integer as value from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='pajang_card_background'"),1,'PostgREST sees a single unambiguous signature');
});
