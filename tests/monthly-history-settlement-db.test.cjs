const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {test} = require('node:test');
const {createFixture, definition, read} = require('./monthly-game-rankings-fixture.cjs');

const root = path.join(__dirname, '..');
const migration = read(fs.readdirSync(path.join(root, 'supabase/migrations')).find(name => name.endsWith('_monthly_history_settlement_results.sql')));
const withClock = sql => sql.replace(/\b(?:clock_timestamp|statement_timestamp|now)\(\)/g, 'fixture.clock()');
const rewardCore = fs.readFileSync(path.join(root, 'supabase/scripts/rewards/rewards_core.sql'), 'utf8');
const rewardTable = name => {
  const sql = rewardCore.match(new RegExp('create table ojjuda_rewards_internal\\.' + name + ' \\([\\s\\S]*?\\n\\);'))?.[0];
  assert.ok(sql, 'the real reward table definition is available: ' + name);
  return sql;
};

test('closed ranking history projects recorded monthly settlements without changing awards or archive data', async t => {
  const {db, clock, claim, actor} = await createFixture();
  t.after(() => db.close());
  const value = async (sql, args = []) => (await db.query(sql, args)).rows[0].value;
  const history = (games = ['janggi', 'photo_ttang', 'runner'], month = '2026-11-01') =>
    value('select public.community_game_monthly_history($1,$2) value', [games, month]);
  const archiveWinner = randomUUID(), winner = randomUUID(), viewer = randomUUID(), minor = randomUUID(), anonymous = randomUUID();
  await actor(archiveWinner, '보관된 다른 선수');
  await actor(winner, '현재 수상자 이름');
  await actor(viewer, '조회 회원');
  await actor(minor, '미성년 회원', '2015-01-01');
  await actor(anonymous, '익명 계정');
  await db.query('update auth.users set is_anonymous=true where id=$1', [anonymous]);
  await db.exec(`
    create schema ojjuda_rewards_internal;
    ${rewardTable('awards')}
    ${rewardTable('monthly_results')}
    alter table ojjuda_rewards_internal.awards drop constraint awards_status_check;
    alter table ojjuda_rewards_internal.awards add constraint awards_status_check
      check(status in('awaiting_provider','awaiting_coupon','ready','sending','sent','blocked','failed','unknown'));
    alter table ojjuda_rewards_internal.awards enable row level security;
    alter table ojjuda_rewards_internal.monthly_results enable row level security;
    revoke all on all tables in schema ojjuda_rewards_internal from public,anon,authenticated,service_role;
    grant usage on schema ojjuda_rewards_internal to authenticated;
    create function auth.jwt() returns jsonb language sql stable as $$
      select jsonb_build_object('is_anonymous',coalesce(nullif(current_setting('request.jwt.claim.is_anonymous',true),''),'false')::boolean)
    $$;
    ${definition(read('20261129011532_member_only_arcade_rankings.sql'), 'public.community_game_monthly_history')}
    revoke execute on function public.community_game_monthly_history(text[],date) from public,anon;
    grant execute on function public.community_game_monthly_history(text[],date) to authenticated,service_role;
  `);
  await clock('2026-12-01T17:00:00Z');
  await claim(viewer);
  const capturedAt = '2026-11-30T14:59:00.000Z';
  const insertSettlement = async ({game, month = '2026-11-01', score = 1, recipient = winner, status = 'sent', label = '선정 당시 이름'}) => {
    const id = status === null ? null : randomUUID();
    if (id) await db.query(`insert into ojjuda_rewards_internal.awards
      (id,award_key,kind,recipient_id,recipient_phone_hash,amount,game,month_start,status,sent_at,provider_receipt,status_reason)
      values($1,$2,'monthly_game',$3,'fixture-only-phone-hash',5000,$4,$5,$6,$7,$8,'private-award-reason')`,
    [id, 'fixture:' + id, recipient, game, month, status, status === 'sent' ? capturedAt : null, status === 'sent' ? 'fixture-only-receipt' : null]);
    await db.query(`insert into ojjuda_rewards_internal.monthly_results
      (month_start,game,winner_id,winner_label,score,captured_at,award_id,reason)
      values($1,$2,$3,$4,$5,$6,$7,'private-result-reason')`, [month, game, recipient, label, score, capturedAt, id]);
    return id;
  };
  const frozen = {
    janggi: {nick: '보관된 다른 선수', score: 9, _userId: archiveWinner, source: 'difficulty_streak', difficulty: 'grandmaster', variant: 'janggi'},
    photo_ttang: {nick: '보관된 다른 선수', score: 20, _userId: archiveWinner, source: 'photo_clears'},
    tank: {nick: '보관된 다른 선수', score: 9, _userId: archiveWinner, source: 'opponents_streak', opponents: 7},
    runner: {nick: '보관된 다른 선수', score: 900, _userId: archiveWinner, source: 'member_record'},
    sacheonseong: {nick: '보관된 다른 선수', score: 600, _userId: archiveWinner, source: 'member_record', stage: 5}
  };
  await db.query(`insert into ojjuda_ranking_internal.archives(month_start,starts_at,ends_at,winners,has_records)
    values('2026-11-01',ojjuda_ranking_internal.month_start('2026-11-01'),ojjuda_ranking_internal.month_start('2026-12-01'),$1,true)`, [frozen]);
  const janggiAward = await insertSettlement({game: 'janggi', score: 1});
  await insertSettlement({game: 'photo_ttang', score: 18});
  await insertSettlement({game: 'tank', score: 3});
  await db.query("insert into public.game_scores values($1,'runner',123,'2026-12-01T16:30:00Z')", [viewer]);

  const unchangedFunctions = () => db.query(`select p.oid::regprocedure::text signature,pg_get_functiondef(p.oid) definition,p.proacl::text acl
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where (n.nspname='ojjuda_ranking_internal' and p.proname<>'history')
      or (n.nspname='public' and p.proname='community_game_monthly_history')
    order by signature`).then(result => result.rows);
  const historySecurity = () => db.query(`select proowner,prosecdef,provolatile,proconfig,proacl::text
    from pg_proc where oid='ojjuda_ranking_internal.history(text[],date)'::regprocedure`).then(result => result.rows);
  const ledgerSnapshot = () => value(`select jsonb_build_object(
    'archives',(select jsonb_agg(to_jsonb(x) order by month_start) from ojjuda_ranking_internal.archives x),
    'results',(select jsonb_agg(to_jsonb(x) order by month_start,game) from ojjuda_rewards_internal.monthly_results x),
    'awards',(select jsonb_agg(to_jsonb(x) order by id) from ojjuda_rewards_internal.awards x),
    'economy',(select jsonb_agg(to_jsonb(x)) from fixture.economy x),
    'scores',(select jsonb_agg(to_jsonb(x)) from public.game_scores x)
  ) value`);
  const originalCurrent = await history(['runner'], null);
  const originalFunctions = await unchangedFunctions(), originalSecurity = await historySecurity(), originalLedgers = await ledgerSnapshot();

  await t.test('reproduces the two discrepant winners, then shows the settlement member and score', async () => {
    const before = await history();
    assert.deepEqual([before.leaders.janggi.nick, before.leaders.janggi.score, before.leaders.photo_ttang.score], ['보관된 다른 선수', 9, 20]);
    await db.exec(withClock(migration));
    const after = await history();
    assert.deepEqual([after.leaders.janggi.nick, after.leaders.janggi.score, after.leaders.photo_ttang.nick, after.leaders.photo_ttang.score],
      ['현재 수상자 이름', 1, '현재 수상자 이름', 18]);
    assert.equal(after.leaders.janggi.source, 'monthly_result');
    assert.equal(after.leaders.janggi.resultSource, 'monthly_settlement');
    assert.equal(after.leaders.janggi.rewardStatus, 'sent');
    assert.equal(Date.parse(after.leaders.janggi.capturedAt), Date.parse(capturedAt));
    for (const field of ['difficulty', 'variant', 'opponents', 'stage']) assert.equal(after.leaders.janggi[field], undefined);
    assert.equal((await history(['tank'])).leaders.tank.opponents, undefined);
    const fallback = await history(['runner', 'sacheonseong']);
    assert.deepEqual(fallback.leaders.runner, {nick: '보관된 다른 선수', score: 900, source: 'member_record', resultSource: 'ranking_archive', me: false});
    assert.equal(fallback.leaders.sacheonseong.stage, 5, 'archive-only detail remains intact');
    assert.equal(fallback.leaders.sacheonseong.rewardStatus, undefined);
    await claim(winner);
    assert.equal((await history()).leaders.janggi.me, true);
    await claim(viewer);
  });

  await t.test('preserves current rankings, 01:00 boundaries, function access and all stored ledgers', async () => {
    const current = await history(['runner'], null);
    assert.deepEqual(current.pendingGames, []);
    const {pendingGames, ...unchangedCurrent} = current;
    assert.deepEqual(unchangedCurrent, originalCurrent);
    assert.deepEqual((await history()).pendingGames, []);
    assert.deepEqual(await historySecurity(), originalSecurity);
    assert.deepEqual(await unchangedFunctions(), originalFunctions);
    assert.deepEqual(await ledgerSnapshot(), originalLedgers, 'migration and reads perform no award, archive or score writes');
    assert.equal(await value("select ojjuda_ranking_internal.month_key('2026-11-30T15:59:59.999999Z')::text value"), '2026-11-01');
    assert.equal(await value("select ojjuda_ranking_internal.month_key('2026-11-30T16:00:00Z')::text value"), '2026-12-01');
    assert.equal(Date.parse((await history()).endsAt), Date.parse('2026-11-30T16:00:00Z'));
    await db.exec(withClock(migration));
    assert.deepEqual(await ledgerSnapshot(), originalLedgers, 'reapplying the function definition is also read-only');
  });

  await t.test('publishes conservative delivery states only for a matching award', async () => {
    for (const [status, expected] of [
      ['sent', 'sent'], ['awaiting_provider', 'pending'], ['awaiting_coupon', 'pending'], ['ready', 'pending'],
      ['sending', 'pending'], ['unknown', 'unknown'], ['blocked', 'not_awarded'], ['failed', 'not_awarded']
    ]) {
      await db.query('update ojjuda_rewards_internal.awards set status=$2,sent_at=$3,provider_receipt=$4 where id=$1',
        [janggiAward, status, status === 'sent' ? capturedAt : null, status === 'sent' ? 'fixture-only-receipt' : null]);
      assert.equal((await history(['janggi'])).leaders.janggi.rewardStatus, expected, status);
    }
    await db.query("update ojjuda_rewards_internal.awards set status='sent',sent_at=$2,provider_receipt='fixture-only-receipt' where id=$1", [janggiAward, capturedAt]);
    for (const [column, invalid, correct] of [
      ['recipient_id', archiveWinner, winner], ['recipient_id', null, winner], ['game', 'chess', 'janggi'],
      ['month_start', '2026-10-01', '2026-11-01'], ['kind', 'referral', 'monthly_game']
    ]) {
      await db.query(`update ojjuda_rewards_internal.awards set ${column}=$2 where id=$1`, [janggiAward, invalid]);
      assert.equal((await history(['janggi'])).leaders.janggi.rewardStatus, 'unknown', 'mismatched ' + column);
      await db.query(`update ojjuda_rewards_internal.awards set ${column}=$2 where id=$1`, [janggiAward, correct]);
    }
    await db.exec("update ojjuda_rewards_internal.monthly_results set award_id=null where game='janggi'");
    assert.equal((await history(['janggi'])).leaders.janggi.rewardStatus, 'not_awarded');
    await db.query("update ojjuda_rewards_internal.monthly_results set award_id=$1 where game='janggi'", [janggiAward]);
    const payload = JSON.stringify(await history());
    for (const privateValue of [archiveWinner, winner, viewer, janggiAward, 'private-result-reason', 'private-award-reason', 'fixture-only-phone-hash', 'fixture-only-receipt'])
      assert.ok(!payload.includes(privateValue), 'private award and identity details stay out of history');
    assert.ok(!payload.includes('_userId') && !payload.includes('winner_id') && !payload.includes('recipient_id'));
  });

  await t.test('a settlement makes a missing archive available without inventing other game records', async () => {
    let past = await history(['janggi'], '2026-10-01');
    assert.equal(past.pending, true);
    assert.deepEqual(past.pendingGames, ['janggi']);
    assert.deepEqual(past.leaders, {});
    assert.deepEqual(past.months.find(row => row.month === '2026-10'), {month: '2026-10', pending: true, hasRecords: null});
    await insertSettlement({game: 'janggi', month: '2026-10-01', score: 2, status: null});
    past = await history(['janggi', 'runner'], '2026-10-01');
    assert.equal(past.pending, false);
    assert.equal(past.leaders.janggi.score, 2);
    assert.equal(past.leaders.runner, null);
    assert.deepEqual(past.pendingGames, ['runner']);
    assert.deepEqual(past.months.find(row => row.month === '2026-10'), {month: '2026-10', pending: false, hasRecords: true});
    const singlePending = await history(['runner'], '2026-10-01');
    assert.equal(singlePending.pending, true, 'a different requested game has no settled or archived record');
    assert.deepEqual(singlePending.pendingGames, ['runner']);
    const singleSettled = await history(['janggi'], '2026-10-01');
    assert.equal(singleSettled.pending, false);
    assert.deepEqual(singleSettled.pendingGames, []);
    assert.deepEqual(singleSettled.leaders.janggi, past.leaders.janggi, 'overview and detail show the same settled result');
    await db.exec("update ojjuda_rewards_internal.monthly_results set score=0 where month_start='2026-10-01'");
    past = await history(['janggi'], '2026-10-01');
    assert.equal(past.pending, false);
    assert.equal(past.leaders.janggi, null);
    assert.equal(past.months.find(row => row.month === '2026-10').hasRecords, false, 'month availability reflects visible merged records');
  });

  await t.test('keeps moderation, blocked-player and adult access rules without promoting an archived rival', async () => {
    await db.query("insert into public.user_private values($1,'2099-01-01Z')", [winner]);
    let response = await history(['janggi', 'photo_ttang', 'tank']);
    assert.ok(Object.values(response.leaders).every(record => record === null));
    assert.equal(response.months.find(row => row.month === '2026-11').hasRecords, false);
    await db.query('delete from public.user_private where user_id=$1', [winner]);
    await db.query('insert into fixture.blocks values($1,$2)', [viewer, winner]);
    assert.equal((await history(['tank'])).leaders.tank, null, 'blocked settled winner does not fall back to the other archived player');
    assert.equal((await history(['janggi'])).leaders.janggi.score, 1, 'games without this block policy keep their existing visibility');
    await db.exec('delete from fixture.blocks');
    await claim(minor);
    response = await history(['photo_ttang', 'janggi']);
    assert.equal(Object.hasOwn(response.leaders, 'photo_ttang'), false);
    assert.equal(response.leaders.janggi.score, 1);
    await claim(viewer);
    await db.exec("update ojjuda_rewards_internal.monthly_results set score=0 where month_start='2026-11-01' and game='janggi'");
    assert.equal((await history(['janggi'])).leaders.janggi, null, 'zero settlement stays hidden without restoring the archived winner');
    await db.exec("update ojjuda_rewards_internal.monthly_results set score=1 where month_start='2026-11-01' and game='janggi'");
  });

  await t.test('uses saved labels after profile removal and preserves member-only RPC/private table boundaries', async () => {
    await db.query('delete from public.profiles where id=$1', [winner]);
    assert.equal((await history(['janggi'])).leaders.janggi.nick, '선정 당시 이름');
    await db.query('insert into public.profiles values($1,$2)', [winner, '현재 수상자 이름']);
    await db.query('delete from auth.users where id=$1', [winner]);
    const deletedWinner = (await history(['janggi'])).leaders.janggi;
    assert.equal(deletedWinner.nick, '선정 당시 이름');
    assert.equal(deletedWinner.score, 1);
    assert.equal(deletedWinner.rewardStatus, 'sent', 'matching SET NULL identities retain a delivered award linked to this month and game');
    await db.exec('set role authenticated');
    assert.equal((await history(['janggi'])).leaders.janggi.score, 1);
    for (const table of ['ojjuda_rewards_internal.monthly_results', 'ojjuda_rewards_internal.awards', 'ojjuda_ranking_internal.archives'])
      await assert.rejects(db.query('select * from ' + table), /permission denied/);
    await assert.rejects(value("select ojjuda_ranking_internal.close_month('2026-11-01') value"), /permission denied/);
    await claim(null);
    await assert.rejects(history(), /member_required/);
    await claim(anonymous);
    await assert.rejects(history(), /not_signed_in/);
    await claim(viewer);
    await db.exec("set request.jwt.claim.is_anonymous='true'");
    await assert.rejects(history(), /member_required/);
    await db.exec("set request.jwt.claim.is_anonymous='false'; set role anon");
    await assert.rejects(history(), /permission denied/);
    await db.exec('reset role');
    await claim(viewer);
    await assert.rejects(history(['not-a-game']), /invalid_game/);
    await assert.rejects(history(['janggi'], '2026-11-02'), /invalid_month/);
    await assert.rejects(history(['janggi'], '2026-09-01'), /month_unavailable/);
    await assert.rejects(history(['janggi'], '2027-01-01'), /invalid_month/);
  });
});
