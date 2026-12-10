const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createFixture, read, definition } = require('./monthly-game-rankings-fixture.cjs');

test('timed games and mole reject impossible keys without losing legacy records or receipts', async t => {
  const { db, actor, claim } = await createFixture();
  t.after(() => db.close());
  const one = async (sql, params = []) => (await db.query(sql, params)).rows[0].v;
  const user = randomUUID(), guest = 'a'.repeat(64);
  await actor(user, 'Player');
  await claim(user);
  await db.exec(`
    alter table public.user_private add column coins integer default 0;
    insert into public.user_private(user_id) values ('${user}');
    alter table public.game_scores add column nick text, add column reward int, add column verified boolean;
  `);
  const baseline = readFileSync(join(__dirname, 'fixtures/continuous-score-functions-before.sql'), 'utf8');
  await db.exec(baseline.slice(baseline.indexOf('CREATE OR REPLACE FUNCTION ojjuda_game_internal.submit_score'))
    .replace(/'mole' THEN 3999/ig, "'mole' THEN 2000003999")
    .replace(/'mines' THEN 89999/ig, "'mines' THEN 2000089999"));
  await db.exec(definition(read('20261117231000_mole_extended_scores.sql'), 'ojjuda_guest_internal.mole_rank_key'));
  await db.exec(definition(read('20261117232000_mines_exact_finish_times.sql'), 'ojjuda_game_internal.mines_rank_score'));
  await db.exec(read('20261117235900_arcade_round_receipts.sql')
    .replace(/clock_timestamp\(\)/g, 'fixture.clock()'));
  const submit = (game, points, round = randomUUID(), owner = user) => one(
    'select public.submit_arcade_round($1,$2,$3,fixture.clock(),$4,$5) v',
    [game, points, round, owner ? null : guest, owner]);
  const legacyGuest = (game, points, id = randomUUID()) =>
    one('select ojjuda_guest_internal.submit_score($1,$2,$3,$4) v', [game, points, guest, id]);
  const legacyMember = (game, points) =>
    one('select ojjuda_game_internal.submit_score($1,$2) v', [game, points]);
  const rank = (game, period = 'month') =>
    one('select ojjuda_guest_internal.ranking($1,$2,null) v', [game, period]);

  // Reproduce the old issue. A zero-point large grid and a malformed 'normal'
  // finish used to outrank legitimate records by the same player.
  const oldRound = randomUUID(), oldGuestId = randomUUID();
  const receipt = await submit('solitaire', 200000000, oldRound);
  const guestReceipt = await legacyGuest('mines', 100, oldGuestId);
  assert.ok(receipt.ok && guestReceipt.ok);
  await db.exec(`
    insert into public.game_scores(user_id,game,score,created_at) values
      ('${user}','solitaire',199999921,fixture.clock()),
      ('${user}','mole',1500004000,fixture.clock()), ('${user}','mole',500004003,fixture.clock());
  `);
  assert.equal((await rank('solitaire'))[0].score, 200000000);
  assert.equal((await rank('mole'))[0].score, 1500004000);
  const fix = read('20261210061345_arcade_rank_valid_points.sql');
  await db.exec(fix);
  await db.exec(fix);
  for (const period of ['day', 'month']) {
    assert.equal((await rank('solitaire', period))[0].score, 199999921);
    assert.equal((await rank('mole', period))[0].score, 500004003);
    assert.deepEqual(await rank('mines', period), []);
  }
  assert.deepEqual(await submit('solitaire', 200000000, oldRound), receipt);
  assert.deepEqual(await legacyGuest('mines', 100, oldGuestId), guestReceipt);
  assert.equal((await submit('solitaire', 199999921, oldRound)).reason, 'request_conflict');
  assert.equal(await one('select count(*)::int v from public.game_scores'), 4);
  for (const [game, keys] of Object.entries({
    solitaire: [1, 100000000, 200000000], mines: [1, 9999],
    mole: [1000, 2000, 3000, 4000, 500004000, 1000004000, 1500004000]
  })) {
    for (const key of keys) {
      assert.equal((await submit(game, key)).reason, 'invalid');
      assert.equal((await legacyGuest(game, key)).reason, 'invalid');
      assert.equal((await legacyMember(game, key)).reason, 'invalid');
    }
  }
  assert.equal((await submit('mines', 10000)).best, 90000, 'legacy unmeasured time');
  assert.equal((await submit('runner', 0)).ok, true);
  assert.deepEqual(await rank('runner'), []);
  await claim(null);
  assert.equal((await submit('mole', 3001, randomUUID(), null)).best, 1500004001);
  assert.equal((await submit('solitaire', 299999940, randomUUID(), null)).ok, true);
  assert.equal((await rank('solitaire'))[0].score, 299999940);
  assert.equal((await rank('mole'))[0].score, 1500004001);
  for (const role of ['anon', 'authenticated']) {
    assert.equal(await one("select has_function_privilege($1,'ojjuda_ranking_internal.valid_solo_key(text,integer)','EXECUTE') v", [role]), false);
  }
});
