const {test} = require('node:test');
const assert = require('node:assert/strict');
const {PGlite} = require('@electric-sql/pglite');
const {id, migration, definition} = require('./fixtures/notification-app-isolation-fixture.cjs');

test('app location switches preserve opt-outs and cannot change Park, radar or other apps', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const [viewer,other,junior,parent,reply] = [1,2,3,4,5].map(id);
  await db.exec(`
    create role anon; create role authenticated; create role park_junior;
    create role agit_junior; create role service_role;
    create schema auth; create schema ojjuda_account_internal;
    create schema ojjuda_restaurants_internal; create schema pajang_private;
    create schema ojjuda_note; create schema ojjuda_note_internal;
    grant usage on schema ojjuda_account_internal,ojjuda_note_internal,ojjuda_note
      to authenticated,park_junior;
    create table auth.users(id uuid primary key,role text,is_anonymous boolean default false,
      raw_app_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.viewer',true),'')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$
      select jsonb_build_object('is_anonymous',current_setting('test.anonymous',true)='yes') $$;
    create function ojjuda_restaurants_internal.require_member() returns uuid
      language sql stable as $$select auth.uid()$$;
    create table ojjuda_account_internal.park_guardian_consents(
      child_user_id uuid,location_allowed boolean,revoked_at timestamptz);
    create table ojjuda_account_internal.location_preferences(
      user_id uuid primary key,enabled boolean,version bigint);
    create table pajang_private.people(id uuid,owner_id uuid,location_enabled boolean,location_version bigint);
    create table pajang_private.locations(person uuid);
    create table ojjuda_note.cards(id uuid primary key,parent_id uuid,kind text,tags text[] default '{}',
      created_at timestamptz default now(),body text default 'fixture',reply_count integer default 0);
    create view ojjuda_note.public_cards as select * from ojjuda_note.cards;
    create table ojjuda_note_internal.card_locations(card_id uuid,coarse_lat float8,coarse_lon float8);
    create function ojjuda_note_internal.distance_m(float8,float8,float8,float8) returns float8
      language sql immutable as $$select abs($1-$3)*1000$$;
    insert into auth.users(id,role) values
      ('${viewer}','authenticated'),('${other}','authenticated'),('${junior}','park_junior');
    insert into ojjuda_account_internal.park_guardian_consents values('${junior}',true,null);
    insert into ojjuda_account_internal.location_preferences values('${viewer}',false,7),('${other}',true,9);
    insert into ojjuda_note.cards(id,parent_id,kind) values
      ('${parent}',null,'memo'),('${reply}','${parent}','comment');
    insert into ojjuda_note_internal.card_locations values('${reply}',2.3,0);
    ${definition(migration('_park_junior_scope.sql'),'public.park_guardian_location_allowed')}
    ${definition(migration('_shared_park_pajang_location.sql'),'public.ojjuda_location_preference')}
    ${migration('_separate_park_pajang_location.sql')}
    ${migration('_park_glasses_visible_nearest_replies.sql')}
    ${migration('_park_glasses_nested_replies.sql')}
  `);
  const exec = async (sql,params=[]) => (await db.query('select '+sql+' as result',params)).rows[0].result;
  const pref = (app,enabled=null,version=null,account=viewer) =>
    exec('public.ojjuda_app_location_preference($1,$2,$3,$4)',[app,account,enabled,version]);
  const replies = () => exec('ojjuda_note.glasses_replies($1,0,0)',[parent]);
  const denied = promise => assert.rejects(promise,e=>e.code==='42501');
  const identity = async (role,who) => {
    await db.exec('reset role');
    await db.query("select set_config('test.viewer',$1,false)",[who||'']);
    await db.exec('set role '+role);
  };
  const apps = ['agit','doori','date','festival','restaurants','glasses'];
  await db.exec(migration('_separate_app_location_preferences.sql'));
  assert.equal(await exec("(select count(*)::int from ojjuda_account_internal.app_location_preferences)"),6);
  await identity('authenticated',viewer);
  await denied(db.query('select * from ojjuda_account_internal.app_location_preferences'));
  await denied(replies());
  for(const app of apps) assert.deepEqual(await pref(app),{enabled:false,version:1});
  assert.deepEqual(await pref('glasses',true,1),{enabled:true,version:2});
  assert.deepEqual((await replies()).items,[{id:reply,body:'fixture',has_replies:false,distance_band:'3km'}]);
  assert.deepEqual(await exec('public.ojjuda_location_preference()'),{enabled:false,version:7});
  assert.deepEqual(await exec('public.ojjuda_park_location_preference()'),{enabled:true,version:0});
  await exec('public.ojjuda_park_location_preference(false,0)');
  await exec('public.ojjuda_location_preference(true,7)');
  await exec('public.ojjuda_location_preference(false,8)');
  assert.equal((await replies()).total,1);
  await assert.rejects(pref('glasses',false,1),e=>e.code==='PT412');
  await pref('glasses',false,2);
  await denied(replies());
  await pref('agit',true,1);
  for(const app of apps.slice(1,5)) assert.deepEqual(await pref(app),{enabled:false,version:1});
  for(const bad of ['pajang','park','',null]) await assert.rejects(pref(bad),e=>e.code==='22023');
  for(const who of [other,null]) await denied(pref('date',true,0,who));
  await db.exec("set test.anonymous='yes'");
  await denied(pref('doori')); await denied(replies());
  await db.exec("set test.anonymous='no'");
  await identity('authenticated',other);
  assert.deepEqual(await exec("public.ojjuda_app_location_preference('date',$1)",[other]),{enabled:true,version:0});
  await identity('park_junior',junior);
  assert.deepEqual(await pref('glasses',null,null,junior),{enabled:true,version:0});
  await denied(pref('date',true,null,junior)); await denied(replies());
  await db.exec('reset role; update ojjuda_account_internal.park_guardian_consents set revoked_at=now()');
  await identity('park_junior',junior);
  await denied(pref('glasses',true,null,junior));
  await identity('agit_junior',other);
  await denied(pref('agit',true,null,other));
  await identity('anon',null);
  await denied(pref('agit')); await denied(replies());
});
