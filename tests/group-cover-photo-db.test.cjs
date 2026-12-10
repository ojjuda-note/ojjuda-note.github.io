const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const dir=path.join(__dirname,'../supabase/migrations');
const read=name=>fs.readFileSync(path.join(dir,name),'utf8');
const base=read(fs.readdirSync(dir).find(x=>x.endsWith('_private_group_board.sql')));
const previews=read('20261107062758_group_media_previews.sql');
const legacy=read('20261107082627_group_legacy_photo_backfill_access.sql');
const covers=read('20261208063000_group_cover_photo.sql');
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const file=n=>`90000000-0000-4000-8000-${String(n).padStart(12,'0')}`;

test('group cover photos: the owner sets and clears one, everyone signed in can see it, and only covers are exposed',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;create schema ojjuda_account_deletion;create schema ojjuda_restaurants_internal;
create table auth.users(id uuid primary key,is_anonymous boolean default false,deleted_at timestamptz,banned_until timestamptz);
create table public.profiles(id uuid primary key references auth.users(id),nickname text);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function public.is_banned(uuid) returns boolean language sql stable as $$select false$$;
create function public.is_admin() returns boolean language sql stable as $$select coalesce(current_setting('test.admin',true),'')='yes'$$;
create function ojjuda_account_deletion.pending() returns boolean language sql stable as $$select coalesce(current_setting('test.pending',true),'')='yes'$$;
create function ojjuda_account_deletion.check_owner(uuid) returns uuid language sql as $$select auth.uid()$$;
create function ojjuda_restaurants_internal.photo_path_valid(text) returns boolean language sql immutable as $$select false$$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,owner uuid,owner_id text,metadata jsonb);
alter table storage.objects enable row level security;
create function storage.allow_any_operation(text[]) returns boolean language sql stable as $$select coalesce(current_setting('storage.operation',true),'')=any($1)$$;
grant usage on schema auth,storage to anon,authenticated;grant select,insert,update,delete on storage.objects to anon,authenticated;
create policy broad_legacy on storage.objects for all to anon,authenticated using(true) with check(true);`);
  await db.exec(base);await db.exec(previews);await db.exec(legacy);await db.exec(covers);
  for(let n=1;n<=3;n++)await db.query('insert into auth.users(id) values($1);',[uid(n)]);
  for(let n=1;n<=3;n++)await db.query('insert into public.profiles values($1,$2)',[uid(n),'회원'+n]);
  const as=async n=>db.exec(`reset role;set role ${n?'authenticated':'anon'};select set_config('request.jwt.claim.sub','${n?uid(n):''}',false);`);
  const json=async(sql,p=[])=>(await db.query(sql,p)).rows[0].value;
  const board=(action,payload={})=>json('select public.group_board($1,$2::jsonb) value',[action,JSON.stringify(payload)]);
  const coversOf=async ids=>json('select public.group_covers($1::uuid[]) value',[`{${ids.join(',')}}`]);
  const access=(name,op)=>json('select ojjuda_groups_internal.file_access($1,$2) value',[name,op]);

  await as(1);
  const room=(await board('create_room',{name:'사진 모임',description:'대표사진 시험'})).id;
  const code=(await board('invite',{room_id:room})).code;
  await as(2);await board('join',{code});
  await as(3);

  // A cover the owner uploaded, an unused one, and an entry-shaped attachment.
  const cover=`${uid(1)}/${room}/cover/${file(1)}.webp`;
  const spare=`${uid(1)}/${room}/cover/${file(2)}.webp`;
  const attachment=`${uid(1)}/${room}/${file(3)}/${file(4)}.jpg`;
  await db.exec('reset role');
  for(const [id,name,owner] of [[file(1),cover,1],[file(2),spare,1],[file(4),attachment,1]])
   await db.query(`insert into storage.objects(id,bucket_id,name,owner,owner_id,metadata) values($1,'group-media',$2,$3,$4,$5::jsonb)`,
    [id,name,uid(owner),uid(owner),JSON.stringify({mimetype:name.endsWith('.webp')?'image/webp':'image/jpeg',size:40960})]);
  // Path rules: covers are the only new accepted shape.
  await db.exec('reset role');
  assert.equal(await json('select ojjuda_groups_internal.path_valid($1) value',[cover]),true,'a cover path is valid');
  assert.equal(await json('select ojjuda_groups_internal.path_valid($1) value',[attachment]),true,'entry attachments stay valid');
  assert.equal(await json('select ojjuda_groups_internal.path_valid($1) value',[`${uid(1)}/${room}/cover/${file(1)}.mp4`]),false,'covers are images only');
  assert.equal(await json('select ojjuda_groups_internal.path_valid($1) value',[`${uid(1)}/${room}/${file(1)}/${file(2)}.webp`]),true,'a webp attachment keeps its entry shape');
  assert.equal(await json('select ojjuda_groups_internal.path_valid($1) value',[`${uid(1)}/${room}/${file(1)}/${file(2)}.thumb.webp`]),true,'thumbnails keep their entry shape');

  await as(1);
  // Nobody sees a cover before the owner chooses one.
  assert.deepEqual(await coversOf([room]),{});
  await as(3);assert.deepEqual(await coversOf([room]),{},'no cover yet for a non-member either');

  await as(1);
  const saved=await json('select public.group_cover($1::uuid,$2::text) value',[room,cover]);
  assert.equal(saved.cover_path,cover);assert.equal(saved.previous,null);
  assert.deepEqual(await coversOf([room]),{[room]:cover});

  // The directory cards of non-members show the same picture.
  await as(3);assert.deepEqual(await coversOf([room]),{[room]:cover},'a non-member reading the directory sees the cover');
  assert.equal(await access(cover,'read'),true,'any signed-in visitor can read the current cover');
  assert.equal(await access(spare,'read'),false,'an unused cover path stays closed');
  assert.equal(await access(attachment,'read'),false,'attachments remain member-only');

  // Members may look but not replace it; only the owner writes covers.
  await as(2);
  assert.deepEqual(await coversOf([room]),{[room]:cover});
  assert.equal(await access(cover,'upload'),false,'a member cannot upload over the owner');
  await assert.rejects(json('select public.group_cover($1::uuid,$2::text) value',[room,`${uid(2)}/${room}/cover/${file(3)}.webp`]),/방장만/);
  assert.deepEqual(await coversOf([room]),{[room]:cover},'a rejected change leaves the cover alone');

  // A different room's owner cannot point the path at another room.
  await as(1);
  await assert.rejects(json('select public.group_cover($1::uuid,$2::text) value',[room,`${uid(1)}/${room}/cover/${file(9)}.webp`]),/업로드를 완료/);
  assert.deepEqual(await coversOf([room]),{[room]:cover});

  // Replacing returns the old path so the client can delete it.
  const replaced=await json('select public.group_cover($1::uuid,$2::text) value',[room,spare]);
  assert.equal(replaced.cover_path,spare);assert.equal(replaced.previous,cover);
  assert.equal(await access(cover,'delete'),true,'the owner can delete the replaced picture');

  // Clearing returns to the automatic illustration.
  const cleared=await json('select public.group_cover($1::uuid,$2::text) value',[room,null]);
  assert.equal(cleared.cover_path,null);assert.equal(cleared.previous,spare);
  await as(3);
  assert.deepEqual(await coversOf([room]),{},'clearing hides the picture again');
  assert.equal(await access(spare,'read'),false);

  // A deleted room stops exposing its cover even if the row still points at it.
  await as(1);await json('select public.group_cover($1::uuid,$2::text) value',[room,cover]);
  await board('delete_room',{room_id:room});
  await as(3);assert.deepEqual(await coversOf([room]),{});
  assert.equal(await access(cover,'read'),false,'a deleting room exposes no cover');

  // Missing objects are not advertised to the list.
  await as(1);
  const other=(await board('create_room',{name:'사진 없는 방',description:''})).id;
  await db.exec('reset role');
  await db.query(`update ojjuda_groups_internal.rooms set cover_path=$2 where id=$1`,[other,`${uid(1)}/${other}/cover/${file(7)}.webp`]);
  assert.deepEqual(await coversOf([other]),{},'a cover row without an uploaded object is ignored');

  // The list read never grows past the requested ids.
  await as(3);
  assert.deepEqual(await coversOf([]),{});
 }finally{await db.close();}
});
