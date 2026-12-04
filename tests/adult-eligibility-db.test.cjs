const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const {PGlite} = require('@electric-sql/pglite');

const migrations = path.join(__dirname, '../supabase/migrations');
function migration(suffix) {
  const matches = fs.readdirSync(migrations).filter(file => file.endsWith('_' + suffix + '.sql'));
  assert.equal(matches.length, 1, suffix);
  return fs.readFileSync(path.join(migrations, matches[0]), 'utf8');
}
const updated = migration('adult_eligibility_birth_year_kst');
const activation = migration('activate_adult_birth_year_december_5');
const identity = fs.readFileSync(path.join(migrations, '20260928151422_member_identity_and_card_gender.sql'), 'utf8');
const ageOn = identity.match(/create function ojjuda_account_internal\.age_on\([\s\S]*?\$\$;/i)[0];
const member = '65000000-0000-4000-8000-000000000001';
const missing = '65000000-0000-4000-8000-000000000002';

test('adult service calendar, Seoul boundaries, private group admission and actual ages', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema ojjuda_account_internal; create schema ojjuda_groups_internal;
    create table ojjuda_account_internal.member_identity(user_id uuid primary key, birth_date date not null);
    ${ageOn}
    ${updated.slice(0, updated.indexOf('do $migration$'))}
    ${activation}
  `);
  const eligible = async (birth, stamp) => {
    const {rows} = await db.query(`select ojjuda_account_internal.adult_eligible_on($1::date,
      ($2::timestamptz at time zone 'Asia/Seoul')::date) eligible`, [birth, stamp]);
    return rows[0].eligible;
  };

  for (const [birth, stamp, expected] of [
    ['2007-12-04','2026-12-04T14:59:59.999Z',true],
    ['2007-12-31','2026-12-04T14:59:59.999Z',false],
    ['2007-12-31','2026-12-04T15:00:00.000Z',true],
    ['2008-01-01','2026-12-04T15:00:00.000Z',false],
    ['2008-12-31','2026-12-31T14:59:59.999Z',false],
    ['2008-12-31','2026-12-31T15:00:00.000Z',true],
    ['2009-12-31','2027-12-31T14:59:59.999Z',false],
    ['2009-12-31','2027-12-31T15:00:00.000Z',true],
    ['2009-01-01','2027-12-31T15:00:00.000Z',true],
    ['2008-02-29','2027-01-04T15:00:00.000Z',true],
    ['2010-01-01','2027-12-31T15:00:00.000Z',false],
    ['2030-01-01','2027-12-31T15:00:00.000Z',false],
    [null,'2027-12-31T15:00:00.000Z',false],
    ['2008-12-31',null,false]
  ]) assert.equal(await eligible(birth,stamp),expected,`${birth} at ${stamp}`);

  await db.query('insert into ojjuda_account_internal.member_identity values($1,$2)',[member,'2008-12-31']);
  async function group(policy, day, who = member) {
    const {rows} = await db.query(`select ojjuda_groups_internal.member_age_matches(
      $1::text, 18, 18, $2::uuid, $3::date) eligible`, [policy,who,day]);
    return rows[0].eligible;
  }
  assert.equal(await group('minors','2026-12-31'),true);
  assert.equal(await group('adults','2026-12-31'),false);
  assert.equal(await group('minors','2027-01-01'),false);
  assert.equal(await group('adults','2027-01-01'),true);
  assert.equal(await group('range','2027-01-01'),true,'the member is still actually 18');
  assert.equal(await group('range','2027-12-31'),false);
  for (const policy of ['adults','minors','range']) assert.equal(await group(policy,'2027-01-01',missing),false);
  assert.equal(await group('all','2027-01-01',missing),true);
  await db.query('update ojjuda_account_internal.member_identity set birth_date=$1 where user_id=$2', ['2013-12-31',member]);
  assert.equal(await group('minors','2027-12-30'),false,'the actual 14th birthday is still required');
  assert.equal(await group('minors','2027-12-31'),true);
  const {rows} = await db.query(`select
    has_function_privilege('anon','ojjuda_account_internal.adult_eligible_on(date,date)','execute') as guest,
    has_function_privilege('authenticated','ojjuda_groups_internal.member_age_matches(text,integer,integer,uuid,date)','execute') as peer_lookup`);
  assert.deepEqual(rows[0],{guest:false,peer_lookup:false});
});
