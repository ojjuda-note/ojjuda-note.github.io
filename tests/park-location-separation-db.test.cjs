// 공원 위치 설정을 파장 설정에서 떼어 내는 마이그레이션: 파장 레이더를 꺼 둔 회원도
// 공원 카드 좌표를 저장할 수 있고, 공원에서 직접 끈 경우에만 좌표 저장이 막힌다.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {PGlite} = require('@electric-sql/pglite');

const MIGRATION = '20261209231500_separate_park_pajang_location.sql';

async function createDb(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create schema ojjuda_note_internal; create schema ojjuda_account_internal; create schema ojjuda_restaurants_internal;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    create function auth.jwt() returns jsonb language sql stable as $$
      select jsonb_build_object('sub',auth.uid(),
        'is_anonymous',coalesce(nullif(current_setting('request.jwt.claim.is_anonymous',true),''),'false')::boolean)
    $$;
    create function ojjuda_restaurants_internal.require_member() returns uuid language sql stable as $$
      select auth.uid()
    $$;
    create table ojjuda_account_internal.location_preferences(
      user_id uuid primary key, enabled boolean not null default true, version bigint not null default 0);
    create table ojjuda_note_internal.card_locations(
      card_id uuid primary key, author_id uuid not null, exact_lat double precision, exact_lon double precision);
  `);
  await db.exec(fs.readFileSync(path.join(__dirname, '../supabase/migrations', MIGRATION), 'utf8'));
  // The live trigger created by the earlier shared-location migration.
  await db.exec(`
    create trigger shared_location_choice before insert or update of exact_lat,exact_lon
    on ojjuda_note_internal.card_locations for each row
    execute function ojjuda_account_internal.guard_park_location();
  `);
  return db;
}

test('a Pajang radar turn-off no longer refuses Park card coordinates', async t => {
  const db = await createDb(t);
  const member = randomUUID();
  await db.query('insert into auth.users values($1)', [member]);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [member]);
  await db.query('insert into ojjuda_account_internal.location_preferences values($1,false,3)', [member]);

  const save = () => db.query('insert into ojjuda_note_internal.card_locations values($1,$2,37.5,127.0)',
    [randomUUID(), member]);
  await save();   // 파장 레이더는 꺼져 있지만 공원 위치는 켜져 있다

  assert.deepEqual((await db.query('select enabled,version from ojjuda_account_internal.location_preferences where user_id=$1',
    [member])).rows[0], {enabled: false, version: 3}, 'the Pajang choice is never changed by Park');
});

test('only an explicit Park turn-off blocks a Park coordinate', async t => {
  const db = await createDb(t);
  const member = randomUUID();
  await db.query('insert into auth.users values($1)', [member]);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [member]);
  const save = () => db.query('insert into ojjuda_note_internal.card_locations values($1,$2,37.5,127.0)',
    [randomUUID(), member]);

  assert.deepEqual((await db.query('select public.ojjuda_park_location_preference() as value')).rows[0].value,
    {enabled: true, version: 0}, 'an untouched Park switch reads as on');
  await save();

  const off = (await db.query('select public.ojjuda_park_location_preference(false) as value')).rows[0].value;
  assert.deepEqual(off, {enabled: false, version: 1});
  await assert.rejects(save, /공원 위치가 꺼져 있어요/);
  await assert.rejects(db.query('select public.ojjuda_park_location_preference(true,0)'), error => error.code === 'PT412');

  const on = (await db.query('select public.ojjuda_park_location_preference(true) as value')).rows[0].value;
  assert.deepEqual(on, {enabled: true, version: 2});
  await save();
});

test('another account cannot read or change a Park choice', async t => {
  const db = await createDb(t);
  const member = randomUUID(), other = randomUUID();
  await db.query('insert into auth.users values($1),($2)', [member, other]);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [member]);
  await db.query('select public.ojjuda_park_location_preference(false)');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [other]);
  assert.equal((await db.query('select public.ojjuda_park_location_preference() as value')).rows[0].value.enabled, true,
    'the other account still reads on');
  await assert.rejects(db.query('select public.ojjuda_park_location_preference(false,$1,$2)', [null, member]), /회원 정보/);
  await db.query("select set_config('request.jwt.claim.is_anonymous','true',false)");
  await assert.rejects(db.query('select public.ojjuda_park_location_preference(false)'), /회원 정보/);
});
