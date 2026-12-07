const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { fixture } = require('./onecard-online-fixture.cjs');
const { definition } = require('./monthly-game-rankings-fixture.cjs');

const migrations = path.join(__dirname, '../supabase/migrations');
const read = name => fs.readFileSync(path.join(migrations, name), 'utf8');
const privacyFix = fs.readdirSync(migrations).find(name => name.endsWith('_onecard_ranking_private_visibility.sql'));
assert.ok(privacyFix, 'the privacy regression must exercise the shipped migration');

test('One Card rankings work for ordinary members without widening private helper access or changing records', async () => {
  const f = await fixture({ skipRankingPrivacyFix: true });
  const { db, users } = f;
  const [A, B, ZERO, BLOCKED, EXPIRED, OUT, BANNED, ANONYMOUS] = users;
  const scopeDenied = error => error.code === '42501' && /helper_scope_denied/.test(error.message);
  const asMember = (actor, query, params = []) => db.transaction(async tx => {
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [actor || '']);
    await tx.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({
      sub: actor, role: 'authenticated', is_anonymous: actor === ANONYMOUS,
    })]);
    await tx.exec('set local role authenticated');
    return (await tx.query(query, params)).rows[0]?.value;
  });
  const personal = actor => asMember(actor, "select public.community_game_monthly_personal('onecard',null) value");
  const leaders = actor => asMember(actor, "select public.community_game_monthly_leaders(array['onecard','tank']) value");
  const history = (actor, month = null) => asMember(actor,
    "select public.community_game_monthly_history(array['onecard','tank'],$1::date) value", [month]);
  const records = async () => (await db.query(
    'select * from ojjuda_onecard_internal.results order by room_id,round,user_id')).rows;
  const archives = async () => (await db.query(
    'select * from ojjuda_ranking_internal.archives order by month_start')).rows;
  const helperDefinition = async () => (await db.query(
    "select pg_get_functiondef('public.is_banned(uuid)'::regprocedure) value")).rows[0].value;
  const privileges = async () => (await db.query(`
    select p.oid::regprocedure::text signature,p.prosecdef,p.proowner,p.proacl,p.proconfig
    from pg_proc p where p.oid in (
      'public.is_banned(uuid)'::regprocedure,
      'public.blocked_between(uuid,uuid)'::regprocedure,
      'public.community_game_monthly_personal(text,text)'::regprocedure,
      'ojjuda_ranking_internal.current_rows(text,text)'::regprocedure,
      'ojjuda_ranking_internal.candidates(text,timestamptz,timestamptz)'::regprocedure,
      'ojjuda_ranking_internal.onecard_participants(timestamptz,timestamptz)'::regprocedure
    ) order by signature`)).rows;
  const seed = (actor, won, at) => db.query(
    'insert into ojjuda_onecard_internal.results values($1,1,$2,$3,$4,$5)',
    [randomUUID(), actor, won, 'solo', at]);

  try {
    await f.clock('2026-12-02T00:00:00Z');
    await db.exec(`
      create table public.blocks(blocker uuid,blocked uuid);
      create function auth.jwt() returns jsonb language sql stable as $$
        select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb
      $$;
    `);
    // Use the real privacy guards: a permissive is_banned stub or owner-only
    // query would miss the failure caused by another member's eligible score.
    const scopedHelpers = read('20260930231544_scope_world_privacy_helpers.sql');
    for (const name of ['is_banned', 'blocked_between']) {
      await db.exec(definition(scopedHelpers, 'public.' + name));
    }
    await db.exec(`
      revoke execute on function public.is_banned(uuid),public.blocked_between(uuid,uuid) from public,anon;
      grant execute on function public.is_banned(uuid),public.blocked_between(uuid,uuid) to authenticated,service_role;
    `);
    await db.exec(read('20261129011532_member_only_arcade_rankings.sql')
      .replace(/\b(?:statement_timestamp|clock_timestamp|now)\(\)/g, 'fixture.clock()'));

    await seed(A, true, '2026-12-01T00:00:05Z');
    await seed(B, true, '2026-12-01T00:00:00Z');
    await seed(B, true, '2026-12-01T00:00:01Z');
    await seed(ZERO, false, '2026-12-01T00:00:30Z');
    await seed(EXPIRED, true, '2026-12-01T00:00:40Z');
    for (let i = 0; i < 3; i++) await seed(BLOCKED, true, `2026-12-01T00:00:1${i}Z`);
    for (let i = 0; i < 4; i++) await seed(BANNED, true, `2026-12-01T00:00:2${i}Z`);
    await seed(ANONYMOUS, true, '2026-12-01T00:00:50Z');
    await seed(B, true, '2026-11-10T00:00:00Z');
    await seed(B, true, '2026-11-10T00:00:01Z');
    await db.query('insert into public.blocks values($1,$2)', [A, BLOCKED]);
    await db.query("insert into public.user_private(user_id,banned_until) values($1,'2000-01-01')", [EXPIRED]);
    await db.query("select ojjuda_ranking_internal.close_month('2026-11-01')");

    const originalRecords = await records(), originalArchives = await archives();
    const originalHelper = await helperDefinition(), originalPrivileges = await privileges();
    await assert.rejects(personal(A), scopeDenied, 'reproduce the ordinary member detail failure');
    await assert.rejects(leaders(A), scopeDenied, 'one failing candidate breaks the whole overview');
    await assert.rejects(history(A), scopeDenied, 'the current-month history reader uses the same candidates');

    await db.exec(read(privacyFix));
    assert.equal(await helperDefinition(), originalHelper, 'the public helper stays caller-scoped');
    assert.deepEqual(await privileges(), originalPrivileges, 'no function role or grant is broadened');
    assert.deepEqual(await records(), originalRecords, 'fixing visibility never rewrites a game result');
    assert.deepEqual(await archives(), originalArchives, 'published monthly archives are preserved');

    const ranking = await personal(A);
    assert.equal(ranking.month, '2026-12');
    assert.deepEqual(ranking.leaders.map(row => [row.nick, row.score]), [['두리', 2], ['하나', 1], ['다온', 1]]);
    assert.equal(ranking.leaders.find(row => row.nick === '하나').me, true);
    assert.equal(ranking.mine, null, 'the viewer already in the top ten is not duplicated');
    const batch = await leaders(A), current = await history(A);
    assert.deepEqual(batch.onecard, ranking.leaders[0]);
    assert.deepEqual(current.leaders.onecard, batch.onecard);
    assert.equal(current.closed, false);
    assert.equal(current.month, '2026-12');
    assert.ok(Object.hasOwn(batch, 'tank'), 'unrelated games stay in the overview');
    assert.equal(batch.tank, null);
    assert.deepEqual(await asMember(A, "select public.community_game_monthly_ranking('onecard') value"), ranking.leaders);
    assert.deepEqual((await personal(OUT)).leaders.map(row => row.nick), ['네로', '두리', '하나', '다온'],
      'blocking is viewer-specific; banned, anonymous and zero-only records remain excluded');

    const archived = await history(A, '2026-11-01');
    assert.equal(archived.closed, true);
    assert.equal(archived.month, '2026-11');
    assert.equal(archived.leaders.onecard.nick, '두리');
    assert.equal(archived.leaders.onecard.score, 2);
    assert.ok(!JSON.stringify(archived).includes('_userId') && !JSON.stringify(archived).includes(B),
      'monthly history does not disclose the private member identifier');
    await assert.rejects(asMember(A, 'select public.is_banned($1) value', [B]), scopeDenied);
    assert.equal(await asMember(A, 'select public.is_banned($1) value', [A]), false);
    await assert.rejects(asMember(A, 'select count(*) value from public.user_private'), /permission denied/);
    for (const actor of [null, ANONYMOUS]) {
      await assert.rejects(personal(actor), error => error.code === '42501' && /member_required/.test(error.message));
    }
    await assert.rejects(db.transaction(async tx => {
      await tx.exec('set local role anon');
      return tx.query("select public.community_game_monthly_personal('onecard',null)");
    }), error => error.code === '42501' && /permission denied/.test(error.message));
    assert.deepEqual(await records(), originalRecords);
    assert.deepEqual(await archives(), originalArchives);
  } finally {
    await f.close();
  }
});
