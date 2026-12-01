const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { PGlite } = require('@electric-sql/pglite');

test('adult tags use the current member’s registered age without exposing identity records', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create schema auth;
      create schema ojjuda_account_internal;
      create schema ojjuda_note_internal;
      create role anon; create role authenticated; create role park_junior;
      create role service_role; create role ojjuda_note_feed_reader; create role unrelated;
      create function auth.jwt() returns jsonb language sql stable as $$
        select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb
      $$;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(auth.jwt()->>'sub','')::uuid
      $$;
      create table ojjuda_account_internal.member_identity(user_id uuid primary key, birth_date date);
      create function ojjuda_account_internal.age_on(p_birth date,p_today date)
      returns integer language sql immutable strict set search_path=pg_catalog as $$
        select extract(year from p_today)::integer-extract(year from p_birth)::integer
          -case when to_char(p_today,'MMDD')<to_char(p_birth,'MMDD') then 1 else 0 end
      $$;
      create function ojjuda_note_internal.park_member_session()
      returns boolean language sql stable set search_path='' as $$
        select auth.uid() is not null and coalesce(auth.jwt()->>'is_anonymous','false')<>'true'
      $$;
      create function ojjuda_note_internal.park_member_tags_allowed()
      returns boolean language sql stable set search_path='' as $$
        select ojjuda_note_internal.park_member_session()
          and coalesce(auth.jwt()->>'role','')<>'park_junior'
          and coalesce(auth.jwt()->'app_metadata'->>'park_guardian_account','false')<>'true'
      $$;
      revoke all on function ojjuda_note_internal.park_member_tags_allowed() from public;
      grant usage on schema auth,ojjuda_note_internal to anon,authenticated,park_junior,service_role,ojjuda_note_feed_reader;
      grant execute on function ojjuda_note_internal.park_member_tags_allowed()
        to anon,authenticated,park_junior,service_role,ojjuda_note_feed_reader;
      insert into ojjuda_account_internal.member_identity values
        ('00000000-0000-4000-8000-000000000019',((now() at time zone 'Asia/Seoul')::date-interval '19 years')::date),
        ('00000000-0000-4000-8000-000000000018',((now() at time zone 'Asia/Seoul')::date-interval '19 years'+interval '1 day')::date),
        ('00000000-0000-4000-8000-000000000020',((now() at time zone 'Asia/Seoul')::date-interval '19 years'-interval '1 day')::date),
        ('00000000-0000-4000-8000-000000000099',((now() at time zone 'Asia/Seoul')::date+1)),
        ('00000000-0000-4000-8000-000000000000',null);
    `);
    await db.exec(fs.readFileSync(path.join(__dirname,'../supabase/migrations/20261201073150_park_member_tags_require_adult_identity.sql'),'utf8'));
    async function allowed(role,sub,extra={}) {
      await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({role,sub,...extra})]);
      await db.exec('set role '+role);
      try { return (await db.query('select ojjuda_note_internal.park_member_tags_allowed() as allowed')).rows[0].allowed; }
      finally { await db.exec('reset role'); }
    }
    const adult='00000000-0000-4000-8000-000000000019';
    assert.equal(await allowed('anon',null),false,'guest');
    assert.equal(await allowed('authenticated','00000000-0000-4000-8000-000000000088'),false,'missing identity');
    assert.equal(await allowed('authenticated','00000000-0000-4000-8000-000000000000'),false,'missing birthday');
    assert.equal(await allowed('authenticated','00000000-0000-4000-8000-000000000099'),false,'future birthday');
    assert.equal(await allowed('authenticated','00000000-0000-4000-8000-000000000018'),false,'day before nineteenth birthday');
    assert.equal(await allowed('authenticated',adult),true,'nineteenth birthday in Korea');
    assert.equal(await allowed('authenticated','00000000-0000-4000-8000-000000000020'),true,'day after nineteenth birthday');
    assert.equal(await allowed('authenticated',adult,{is_anonymous:true}),false,'anonymous Auth account');
    assert.equal(await allowed('park_junior',adult),false,'junior role still restricted');
    assert.equal(await allowed('authenticated',adult,{app_metadata:{park_guardian_account:true}}),false,'guardian still restricted');
    assert.equal(await allowed('ojjuda_note_feed_reader',adult),true,'existing feed reader can evaluate the same member');
    assert.equal(await allowed('service_role',null),false,'background caller without a member');
    const permissions=(await db.query(`select
      has_function_privilege('unrelated','ojjuda_note_internal.park_adult_member()','execute') as public_exec,
      has_table_privilege('authenticated','ojjuda_account_internal.member_identity','select') as auth_identity,
      has_table_privilege('anon','ojjuda_account_internal.member_identity','select') as anon_identity,
      has_table_privilege('ojjuda_note_feed_reader','ojjuda_account_internal.member_identity','select') as feed_identity
    `)).rows[0];
    assert.ok(Object.values(permissions).every(value=>value===false),'no new public execution or identity-table access');
    const helper=(await db.query("select pronargs,prosecdef,proconfig from pg_proc where oid='ojjuda_note_internal.park_adult_member()'::regprocedure")).rows[0];
    assert.equal(helper.pronargs,0,'caller cannot choose someone else’s identity');
    assert.equal(helper.prosecdef,true);
    assert.deepEqual(helper.proconfig,['search_path=""']);
  } finally { await db.close(); }
});
