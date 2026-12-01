const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {test} = require('node:test');
const {PGlite} = require('@electric-sql/pglite');
const {definition} = require('./monthly-game-rankings-fixture.cjs');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const migrationName = fs.readdirSync(path.join(root, 'supabase/migrations')).find(name => name.endsWith('_select_monthly_rewards_from_archived_rankings.sql'));
const migration = read('supabase/migrations/' + migrationName);
const core = read('supabase/scripts/rewards/rewards_core.sql');
const delivery = read('supabase/scripts/rewards/rewards_message_delivery.sql');
const ranking = read('supabase/migrations/20261031085535_monthly_game_rankings_archive.sql');
const table = (source, schema, name) => {
  const result = source.match(new RegExp('create table ' + schema + '\\.' + name + ' \\([\\s\\S]*?\\n\\);'))?.[0];
  assert.ok(result, schema + '.' + name + ' uses the shipped table definition');
  return result;
};
const withClock = sql => sql.replace(/\b(?:statement_timestamp|clock_timestamp|now)\(\)/g, 'fixture.clock()');
const games = ['onecard','bang','tank','tour','yut','ttang','janggi','chess','billiards',
  'solitaire','sacheonseong','mines','saetbyeol','mole','runner','stacker','breakout',
  'screw_box','screw_flat','spot','archery','chacha_rush','matgo','poker','roulette','photo_ttang'];

async function fixture(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema fixture; create schema ojjuda_account_internal;
    create schema ojjuda_rewards_internal; create schema ojjuda_ranking_internal; create schema ojjuda_note_internal;
    create table fixture.clock_value(value timestamptz);
    insert into fixture.clock_value values('2026-12-31T14:59:59.999999Z');
    create function fixture.clock() returns timestamptz language sql stable as $$select value from fixture.clock_value$$;
    create table auth.users(id uuid primary key,email_confirmed_at timestamptz,is_anonymous boolean not null default false);
    create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,nickname text);
    create table public.app_admins(user_id uuid primary key);
    create table public.user_private(user_id uuid primary key,banned_until timestamptz);
    create table ojjuda_account_internal.member_identity(user_id uuid primary key references auth.users(id) on delete cascade,phone_number text);
    create table ojjuda_note_internal.friend_messages(id uuid primary key);
    create function public.is_banned(uuid) returns boolean language sql stable as $$
      select exists(select 1 from public.user_private where user_id=$1 and banned_until>fixture.clock())$$;
    -- The common ranking boundary is midnight KST. The collector must use it,
    -- including the exact instant at which December closes.
    create function ojjuda_ranking_internal.month_start(p_month date) returns timestamptz
      language sql immutable strict set search_path='' as $$select p_month::timestamp at time zone 'Asia/Seoul'$$;
    ${table(ranking, 'ojjuda_ranking_internal', 'archives')}
    ${table(core, 'ojjuda_rewards_internal', 'policy')}
    ${table(core, 'ojjuda_rewards_internal', 'excluded_users')}
    ${table(core, 'ojjuda_rewards_internal', 'excluded_phones')}
    ${table(core, 'ojjuda_rewards_internal', 'awards')}
    ${table(core, 'ojjuda_rewards_internal', 'monthly_results')}
    ${table(delivery, 'ojjuda_rewards_internal', 'coupon_deliveries')}
    insert into ojjuda_rewards_internal.policy default values;
    alter table ojjuda_rewards_internal.awards drop constraint awards_status_check;
    alter table ojjuda_rewards_internal.awards add constraint awards_status_check
      check(status in('awaiting_provider','awaiting_coupon','ready','sending','sent','blocked','failed','unknown'));
    ${definition(core, 'ojjuda_rewards_internal.phone_hash')}
    ${withClock(definition(core, 'ojjuda_rewards_internal.exclusion_reason'))}
    create function ojjuda_rewards_internal.monthly_candidates(timestamptz)
      returns table(game text,user_id uuid,identity_key text,nickname text,score bigint,tie_at timestamptz)
      language plpgsql as $$begin raise exception 'separate_reward_ranking_must_not_run';end$$;
    ${withClock(definition(delivery, 'ojjuda_rewards_internal.capture_month_end'))}
    revoke all on function ojjuda_rewards_internal.capture_month_end() from public,anon,authenticated,service_role;
    grant execute on function ojjuda_rewards_internal.capture_month_end() to postgres;
  `);
  const member = randomUUID(), admin = randomUUID(), deleted = randomUUID(), banned = randomUUID(), noPhone = randomUUID();
  for (const [id, nickname] of [[member,'Current name'],[admin,'Admin'],[deleted,'Deleted'],[banned,'Banned'],[noPhone,'No phone']]) {
    await db.query('insert into auth.users values($1,$2,false)', [id, '2026-01-01T00:00:00Z']);
    await db.query('insert into public.profiles values($1,$2)', [id, nickname]);
    if (id !== noPhone) await db.query('insert into ojjuda_account_internal.member_identity values($1,$2)', [id, '01012345678']);
  }
  await db.query('insert into public.app_admins values($1)', [admin]);
  await db.query('insert into public.user_private values($1,$2)', [banned, '2099-01-01T00:00:00Z']);
  // Preserve a realistic pre-existing ledger: 33 results, 19 awards, 17 receipts.
  for (let i = 0; i < 33; i++) {
    const award = i < 19 ? randomUUID() : null, game = 'legacy_' + i;
    const month = i < 26 ? '2026-11-01' : '2026-10-01';
    if (award) {
      const sent = i < 17, message = sent ? randomUUID() : null;
      await db.query(`insert into ojjuda_rewards_internal.awards
        (id,award_key,kind,recipient_id,recipient_phone_hash,amount,game,month_start,status,sent_at,provider_receipt)
        values($1,$2,'monthly_game',$3,'original-hash',5000,$4,$5,$6,$7,$8)`,
      [award,'original:'+i,member,game,month,sent?'sent':'blocked',sent?'2026-11-30T15:30:00Z':null,sent?'message:'+message:null]);
      if (sent) {
        await db.query('insert into ojjuda_note_internal.friend_messages values($1)', [message]);
        await db.query(`insert into ojjuda_rewards_internal.coupon_deliveries
          (award_id,sender_id,storage_path,coupon_fingerprint,title,expires_on,message_id)
          values($1,$2,$3,$4,'Original coupon','2027-12-31',$5)`, [award,admin,'original/'+i,'original-'+i,message]);
      }
    }
    await db.query(`insert into ojjuda_rewards_internal.monthly_results values($1,$2,$3,'Original winner',1,$4,$5,$6)`,
      [month,game,member,'2026-11-30T14:59:00Z',award,i<17?'sent':award?'blocked':'admin_excluded']);
  }
  // Existing guards and their privileges are not weakened by the migration.
  await db.exec(`${definition(core, 'ojjuda_rewards_internal.guard_award')}
    create trigger reward_send_guard before insert or update on ojjuda_rewards_internal.awards
    for each row execute function ojjuda_rewards_internal.guard_award();`);
  const value = async (sql, args = []) => (await db.query(sql, args)).rows[0].value;
  const snapshot = () => value(`select jsonb_build_object(
    'results',(select jsonb_agg(to_jsonb(x) order by month_start,game) from ojjuda_rewards_internal.monthly_results x where month_start<'2026-12-01'),
    'awards',(select jsonb_agg(to_jsonb(x) order by award_key) from ojjuda_rewards_internal.awards x where month_start<'2026-12-01'),
    'receipts',(select jsonb_agg(to_jsonb(x) order by storage_path) from ojjuda_rewards_internal.coupon_deliveries x),
    'messages',(select jsonb_agg(to_jsonb(x) order by id) from ojjuda_note_internal.friend_messages x),
    'policy',(select to_jsonb(x) from ojjuda_rewards_internal.policy x),
    'guards',(select jsonb_agg(pg_get_functiondef(p.oid) order by proname) from pg_proc p
      where p.pronamespace='ojjuda_rewards_internal'::regnamespace and proname in('guard_award','exclusion_reason','phone_hash'))
  ) value`);
  const security = () => value(`select jsonb_build_object('acl',proacl::text,'owner',proowner,'definer',prosecdef,'config',proconfig)
    value from pg_proc where oid='ojjuda_rewards_internal.capture_month_end()'::regprocedure`);
  const before = await snapshot(), beforeSecurity = await security();
  await db.exec(withClock(migration));
  assert.deepEqual(await snapshot(), before, 'installing the migration does not alter historical or payment data');
  assert.deepEqual(await security(), beforeSecurity, 'the existing postgres-only invoker privilege is preserved');
  const clock = at => db.query('update fixture.clock_value set value=$1', [at]);
  const capture = () => value('select ojjuda_rewards_internal.capture_month_end() value');
  const archive = (winners, month='2026-12-01') => db.query(`insert into ojjuda_ranking_internal.archives
    (month_start,starts_at,ends_at,captured_at,winners,has_records)
    values($1,ojjuda_ranking_internal.month_start($1),ojjuda_ranking_internal.month_start(($1::date+interval '1 month')::date),
      '2026-12-31T15:05:00Z',$2,true)`, [month,winners]);
  return {db,value,member,admin,deleted,banned,noPhone,before,snapshot,security,beforeSecurity,clock,capture,archive};
}

test('December prizes use all 26 frozen winners at midnight, defer missing archives, and never award January', async t => {
  const f = await fixture(t);
  assert.equal((await f.capture()).skipped, 'month_not_closed');
  await f.clock('2026-12-31T15:00:00Z');
  assert.equal((await f.capture()).skipped, 'archive_pending', 'midnight is closed, but an archive is required');
  assert.equal(await f.value("select count(*)::int value from ojjuda_rewards_internal.awards where month_start='2026-12-01'"), 0);
  const winners = Object.fromEntries(games.map((game,i) => [game,{nick:'Frozen '+game,score:i+1,_userId:f.member,stage:99}]));
  await f.archive(winners);
  const frozen = await f.value("select to_jsonb(x) value from ojjuda_ranking_internal.archives x where month_start='2026-12-01'");
  await f.clock('2026-12-31T14:59:59.999999Z');
  assert.equal((await f.capture()).skipped, 'month_not_closed', 'even a pre-existing archive cannot authorize early awards');
  await f.clock('2026-12-31T15:00:00Z');
  const result = await f.capture();
  assert.equal(result.recorded_games, 26);
  assert.equal(Date.parse(result.cutoff), Date.parse('2026-12-31T15:00:00Z'));
  const rows = (await f.db.query(`select r.game,r.score,r.winner_id,r.winner_label,r.captured_at,a.status,a.amount,a.award_key
    from ojjuda_rewards_internal.monthly_results r join ojjuda_rewards_internal.awards a on a.id=r.award_id
    where r.month_start='2026-12-01' order by r.game`)).rows;
  assert.equal(rows.length, 26);
  for (const row of rows) {
    assert.equal(row.score, winners[row.game].score);
    assert.equal(row.winner_id, f.member);
    assert.equal(row.winner_label, winners[row.game].nick, 'the archived name is preserved, not rebuilt from profiles');
    assert.equal(Date.parse(row.captured_at), Date.parse('2026-12-31T15:05:00Z'));
    assert.equal(row.status, 'awaiting_coupon');
    assert.equal(row.amount, 5000);
    assert.equal(row.award_key, 'monthly:2026-12-01:'+row.game);
  }
  assert.equal((await f.capture()).recorded_games, 0, 'a replay creates no duplicate result or award');
  await f.archive({runner:{nick:'January winner',score:999,_userId:f.member}}, '2027-01-01');
  await f.clock('2027-02-01T00:00:00Z');
  assert.equal((await f.capture()).recorded_games, 0);
  assert.equal(await f.value("select count(*)::int value from ojjuda_rewards_internal.awards where month_start>='2027-01-01'"), 0);
  assert.deepEqual(await f.value("select to_jsonb(x) value from ojjuda_ranking_internal.archives x where month_start='2026-12-01'"), frozen);
  assert.deepEqual(await f.snapshot(), f.before, '33 historical results, 19 awards, 17 receipts, messages and policy stay unchanged');
  await f.db.exec('set role authenticated');
  await assert.rejects(f.capture(), /permission denied/);
  await f.db.exec('reset role');
});

test('late December retries preserve exclusions and deleted-account records without promoting another member', async t => {
  const f = await fixture(t);
  await f.clock('2027-03-01T00:00:00Z');
  assert.equal((await f.capture()).skipped, 'archive_pending');
  await f.db.query('delete from auth.users where id=$1', [f.deleted]);
  await f.archive({
    janggi:{nick:'Archived admin',score:9,_userId:f.admin},
    bang:{nick:'Archived guest',score:8,_userId:null},
    photo_ttang:{nick:'Archived deleted member',score:20,_userId:f.deleted},
    tank:{nick:'Archived banned member',score:7,_userId:f.banned},
    chess:{nick:'Archived member without phone',score:6,_userId:f.noPhone},
    yut:{nick:'Archived eligible member',score:5,_userId:f.member},
    runner:null,stacker:{nick:'No positive record',score:0,_userId:f.member}
  });
  assert.equal((await f.capture()).recorded_games, 6);
  const rows = (await f.db.query("select * from ojjuda_rewards_internal.monthly_results where month_start='2026-12-01' order by game")).rows;
  const byGame = Object.fromEntries(rows.map(row => [row.game,row]));
  for (const [game,reason] of Object.entries({janggi:'admin_excluded',bang:'not_a_member',photo_ttang:'unconfirmed_member',tank:'banned',chess:'missing_phone'})) {
    assert.equal(byGame[game].reason, reason);
    assert.equal(byGame[game].award_id, null, 'excluded winners never pass a prize to someone else');
  }
  assert.equal(byGame.photo_ttang.winner_id, null, 'the deleted auth UUID is not inserted into a foreign key');
  assert.equal(byGame.photo_ttang.winner_label, 'Archived deleted member');
  assert.equal(byGame.photo_ttang.score, 20);
  assert.equal(byGame.yut.winner_id, f.member);
  assert.equal(byGame.yut.reason, 'awaiting_coupon');
  assert.equal(await f.value("select count(*)::int value from ojjuda_rewards_internal.awards where month_start='2026-12-01'"), 1);
  assert.equal((await f.capture()).recorded_games, 0);
  assert.deepEqual(await f.snapshot(), f.before);
});

test('the only cron change is the existing reward collector at minute ten', () => {
  assert.deepEqual([...migration.matchAll(/cron\.schedule\(\s*'([^']+)'\s*,\s*'([^']+)'/g)].map(match => match.slice(1)),
    [['ojjuda_month_end_reward_snapshot','10 * * * *']]);
  assert.equal((migration.match(/create or replace function/g)||[]).length, 1);
  assert.doesNotMatch(migration, /(?:update|delete from)\s+ojjuda_rewards_internal\./i);
});
