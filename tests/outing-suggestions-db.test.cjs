const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const migration = readFileSync(join(__dirname,'../supabase/migrations/20261216063000_outing_suggestions.sql'),'utf8');
const uid = n => '00000000-0000-4000-8000-' + String(n).padStart(12,'0');
const item = n => '10000000-0000-4000-8000-' + String(n).padStart(12,'0');
const a = uid(1), b = uid(2), admin = uid(3), blocked = uid(4);
const prefix = 'data:image/jpeg;base64,';
const dbSetup = `
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create table auth.users(id uuid primary key, banned_until timestamptz);
  create table public.user_private(user_id uuid primary key, banned_until timestamptz,coins integer default 0);
  create schema ojjuda_restaurants_internal;
  create schema nadeuri;
  create table nadeuri.posts(kind text, title text, published boolean,body jsonb);
  insert into nadeuri.posts values('food','중앙식당',true,'{"address":"대전 중앙로 1"}');
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
  $$;
  create function public.is_admin() returns boolean language sql stable as $$
    select auth.uid()='${admin}'
  $$;
  create function public.mask_banned(t text) returns text language sql stable as $$
    select replace(t,'금칙어','❤️❤️')
  $$;
  create function public.admin_adjust_coins(p_user uuid,p_delta integer,p_reason text)
    returns int language plpgsql as $$
  declare result integer;
  begin
    if not public.is_admin() then raise exception 'not_admin'; end if;
    update public.user_private set coins=coins+p_delta where user_id=p_user returning coins into result;
    if not found then raise exception 'no_wallet'; end if;
    return result;
  end;
  $$;
  create function ojjuda_restaurants_internal.author_visible(u uuid)
     returns boolean language sql stable as $$select exists(select from auth.users where id=u)$$;
  create function ojjuda_restaurants_internal.require_member()
     returns uuid language plpgsql stable as $$
  begin
    if not exists(select from auth.users where id=auth.uid() and banned_until is null) then
      raise exception 'member_unavailable';
    end if;
    return auth.uid();
  end;
  $$;
  insert into auth.users(id) values('${a}'),('${b}'),('${admin}'),('${blocked}');
  insert into public.user_private(user_id) select id from auth.users;
  update auth.users set banned_until=now()+interval '1 day' where id='${blocked}';
`;

test('Outing tips remain private through review and use existing credentials and reward rules', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(dbSetup);
  await db.exec(migration);
  const scalar = async(sql,args=[]) => (await db.query('select '+sql+' as val',args)).rows[0].val;
  const login = async user => db.exec("reset role; set role authenticated; set request.jwt.claim.sub='"+user+"'");
  const list = (scope='public',kind='restaurant') => scalar('outing_suggestions($1,$2)',[kind,scope]);
  const photo = id => scalar('outing_suggestion_photo($1)',[id]);
  const review = (id,approve,reward=0) => scalar('outing_review($1,$2,$3)',[id,approve,reward]);
  const react = (id,value) => scalar('outing_react($1,$2)',[id,value]);
  const remove = id => scalar('outing_suggestion_delete($1)',[id]);
  const submit = (id,options={}) => {
    const {kind='restaurant',name='중앙식당',address='대전 중앙로 1',reason='맛있는 금칙어 한 그릇',
      lat=null,lng=null,start=null,end=null,image=null} = options;
    return scalar('outing_suggest($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[id,kind,name,address,reason,lat,lng,start,end,image]);
  };
  // Build a frame envelope for server header validation, not a decodable photograph.
  const image = (size=64,width=1,marker=224) => {
    const bytes=Buffer.alloc(size);
    bytes.set([255,216,255,marker,0,4,0,0,255,192,0,11,8,0,1,width>>8,width&255,1,1,0,0,255,218,0,8]);
    bytes.set([255,217],size-2);
    if(size===102400){
      // Chromium exports APP2 ICC_PROFILE after its JFIF header.
      bytes.copyWithin(26,8,48);
      bytes.set([255,226,0,16,...Buffer.from('ICC_PROFILE'),0,1,1],8);
    }
    return prefix+bytes.toString('base64');
  };
  await t.test('anonymous, suspended and ordinary accounts cannot bypass access checks',async()=>{
    await db.exec('set role anon');
    await assert.rejects(list(),/permission denied/);
    await login(blocked);
    await assert.rejects(submit(item(1)),/member_unavailable/);
    await login(a);
    await assert.rejects(db.query('select * from ojjuda_outings_internal.suggestions'),/permission denied/);
    await assert.rejects(list('review'),/admin_required/);
    await assert.rejects(list('moderate'),/admin_required/);
    await assert.rejects(review(item(1),true),/admin_required/);
    await assert.rejects(scalar("ojjuda_outings_internal.review($1,true,50)",[item(1)]),/admin_required/);
  });
  await t.test('invalid uploads, dates and coordinates never consume the member quota',async()=>{
    const metadata=Buffer.from(image().slice(prefix.length),'base64');
    metadata.set([255,225,0,8,69,120,105,102,0,0],36);
    for(const bad of [prefix+metadata.toString('base64'),image(64,1,225),image(64,1,226), image(64,641), image(102401), 'https://example.invalid/', prefix+'not an image']) {
      await assert.rejects(submit(item(1),{image:bad}),/invalid_photo/);
    }
    await assert.rejects(submit(item(1),{kind:'festival',start:'2020-12-01'}),/invalid_dates/);
    await assert.rejects(submit(item(1),{kind:'festival'}),/invalid_dates/);
    await assert.rejects(submit(item(1),{lat:37.2}),/invalid_location/);
    await assert.rejects(submit(item(1),{lat:1,lng:2}),/invalid_location/);
    assert.deepEqual(await list('mine'),[]);
  });
  await t.test('a retry returns the same id; only the owner and reviewer can see pending content',async()=>{
    const tip = await submit(item(1),{image:image(102400,640),lat:36.3,lng:127.4});
    assert.deepEqual(tip,{id:item(1),status:'pending'});
    assert.deepEqual(await submit(item(1)),tip);
    assert.deepEqual(await list(),[]);
    const [own]=await list('mine');
    assert.equal(own.reason,'맛있는 ❤️❤️ 한 그릇');
    assert.equal(own.catalogued,true);
    assert.equal(own.lat,36.3);
    assert.equal(own.has_photo,true);
    assert.ok(!('photo' in own) && !('owner_id' in own));
    assert.equal(await photo(item(1)),image(102400,640));
    await assert.rejects(submit(item(2),{name:'중앙  식당',address:'대전 중앙로1'}),/duplicate_place/);
    await login(b);
    assert.equal(await photo(item(1)),null);
    assert.equal(await remove(item(1)),false);
    assert.deepEqual(await list('mine'),[]);
    await assert.rejects(react(item(1),'want'),/unavailable/);
    await submit(item(2));
    await login(admin);
    assert.equal((await list('review')).length,2);
    assert.equal(await photo(item(1)),image(102400,640));
  });
  await t.test('one paid approval, duplicate blocking at approval time, no self approval',async()=>{
    await assert.rejects(review(item(1),true,-2),/bad_amount/);
    assert.equal(await review(item(1),true,5),true);
    assert.equal(await review(item(1),true,5),true);
    await assert.rejects(review(item(1),true,10),/unavailable/);
    await assert.rejects(review(item(2),true,5),/duplicate_place/);
    await review(item(2),false);
    assert.equal((await list('moderate')).length,1);
    await submit(item(3),{kind:'date'});
    await assert.rejects(review(item(3),true),/self_review/);
    await db.exec('reset role');
    assert.equal(await scalar('(select coins from public.user_private where user_id=$1)',[a]),5);
    await login(a);
    assert.equal((await list('mine'))[0].reward,5);
    await assert.rejects(react(item(1),'want'),/own_reaction/);
  });
  await t.test('reaction totals update idempotently and a moderation decision revokes access',async()=>{
    await login(b);
    assert.equal((await list())[0].reward,null);
    assert.equal(await photo(item(1)),image(102400,640));
    assert.deepEqual(await react(item(1),'want'),{want:1,visited:0,reaction:'want'});
    assert.deepEqual(await react(item(1),'want'),{want:1,visited:0,reaction:'want'});
    assert.deepEqual(await react(item(1),'visited'),{want:0,visited:1,reaction:'visited'});
    await login(a);
    assert.equal((await list('mine'))[0].visited,1);
    await login(b);
    assert.deepEqual(await react(item(1),null),{want:0,visited:0,reaction:null});
    await login(admin);
    await review(item(1),false);
    await assert.rejects(review(item(1),true,5),/unavailable/);
    await login(b);
    assert.deepEqual(await list(),[]);
    assert.equal(await photo(item(1)),null);
    await assert.rejects(react(item(1),'want'),/unavailable/);
  });
  await t.test('deletion retries are safe and cannot bypass the daily limit or revive a tip',async()=>{
    await login(a);
    assert.equal(await remove(item(1)),true);
    assert.equal(await remove(item(1)),true);
    await assert.rejects(submit(item(1)),/unavailable/);
    await submit(item(4),{kind:'festival',start:'2099-01-01'});
    await login(admin);
    await db.exec("reset role;delete from public.user_private where user_id='"+a+"'");
    await login(admin);
    await assert.rejects(review(item(4),true,1),/no_wallet/);
    assert.deepEqual(await list('public','festival'),[]);
    assert.equal((await list('review','festival'))[0].status,'pending');
    await review(item(4),true);
    assert.equal((await list('public','festival'))[0].end,'2099-01-01');
    await db.exec("reset role; update auth.users set banned_until=now()+interval '1 day' where id='"+a+"'");
    await login(b);
    assert.deepEqual(await list('public','festival'),[]);
    await db.exec("reset role; update auth.users set banned_until=null where id='"+a+"'");
    await login(a);
    for(let i=5;i<=12;i++) await submit(item(i),{kind:'date',name:'산책로 '+i});
    await assert.rejects(submit(item(13)),/daily_limit/);
    await db.exec("reset role; delete from auth.users where id='"+a+"'");
    assert.equal(await scalar('(select count(*)::int from ojjuda_outings_internal.requests where owner_id=$1)',[a]),0);
    await login(b);
    assert.deepEqual(await list('public','festival'),[]);
  });
});
