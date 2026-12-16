/* Account-scoped arcade progress: reads, monotonic rank protection, and the
   guest boundary. Runs the real migration against an in-process Postgres. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { PGlite } = require('@electric-sql/pglite');

const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';
const GUEST = '00000000-0000-4000-8000-000000000003';
const root = path.resolve(__dirname, '..');
const migration = fs.readFileSync(
  path.join(root, 'supabase/migrations/20261216150000_arcade_progress_cloud.sql'), 'utf8');

async function fixture() {
  const db = new PGlite();
  await db.exec(`create role anon;create role authenticated;create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key,is_anonymous boolean default false);
    create function auth.uid() returns uuid language sql stable
      as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated;`);
  await db.exec(migration);
  for (const [id, anonymous] of [[A, false], [B, false], [GUEST, true]]) {
    await db.query('insert into auth.users values($1,$2)', [id, anonymous]);
  }
  async function call(actor, sql, values = [], role = 'authenticated') {
    return db.transaction(async tx => {
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [actor || '']);
      await tx.exec('set local role ' + role);
      return (await tx.query(sql, values)).rows[0]?.value;
    });
  }
  const list = actor => call(actor, 'select public.arcade_progress_list() as value');
  const save = (actor, game, rank, payload) => call(actor,
    'select public.arcade_progress_save($1,$2,$3) as value', [game, rank, JSON.stringify(payload)]);
  return { db, call, list, save };
}

test('a member save is stored and read back as the game wrote it', async () => {
  const { list, save } = await fixture();
  assert.deepEqual(await list(A), []);
  const saved = await save(A, 'breakout', 12, { 'ojjuda-breakout-last-stage-v1': '12' });
  assert.equal(saved.status, 'saved');
  assert.equal(saved.progress.rank, 12);
  assert.equal(saved.progress.payload['ojjuda-breakout-last-stage-v1'], '12');
  const rows = await list(A);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].game, 'breakout');
  assert.ok(Date.parse(rows[0].updated_at) > 0);
});

test('a save that is behind keeps the further progress instead of replacing it', async () => {
  const { save } = await fixture();
  await save(A, 'sacheonseong', 10 * 1e6 + 10 * 1e3, { 'ojjuda-sacheonseong-v1': '{"unlocked":10,"stage":10}' });
  const stale = await save(A, 'sacheonseong', 1 * 1e6 + 1 * 1e3, { 'ojjuda-sacheonseong-v1': '{"unlocked":1,"stage":1}' });
  assert.equal(stale.status, 'stale');
  assert.equal(stale.progress.rank, 10 * 1e6 + 10 * 1e3, 'the first level of a blank device cannot overwrite it');
  assert.equal(JSON.parse(stale.progress.payload['ojjuda-sacheonseong-v1']).unlocked, 10);
  const equal = await save(A, 'sacheonseong', 10 * 1e6 + 10 * 1e3, { 'ojjuda-sacheonseong-v1': '{"unlocked":10,"stage":10,"sound":true}' });
  assert.equal(equal.status, 'saved', 'the same level can still save its settings');
});

test('one member never reads or writes another member progress', async () => {
  const { db, call, list, save } = await fixture();
  await save(A, 'ant', 500, { ['ojjuda:ant-hunter:v1:' + A]: '{"kills":500}' });
  assert.deepEqual(await list(B), []);
  await save(B, 'ant', 3, { ['ojjuda:ant-hunter:v1:' + B]: '{"kills":3}' });
  const a = await list(A), b = await list(B);
  assert.equal(a[0].payload['ojjuda:ant-hunter:v1:' + A], '{"kills":500}');
  assert.equal(b[0].payload['ojjuda:ant-hunter:v1:' + B], '{"kills":3}');
  const stored = await db.query('select count(*)::int as count from arcade_private.progress');
  assert.equal(stored.rows[0].count, 2);
  await assert.rejects(
    () => call(A, 'select count(*) as value from arcade_private.progress'),
    /permission denied/,
    'the table itself stays closed to clients'
  );
});

test('a guest session and a signed-out caller cannot store progress', async () => {
  const { call, save } = await fixture();
  await assert.rejects(() => save(GUEST, 'ant', 10, { key: 'value' }), /not_signed_in/);
  await assert.rejects(() => save(null, 'ant', 10, { key: 'value' }), /not_signed_in/);
  await assert.rejects(
    () => call(GUEST, 'select public.arcade_progress_list() as value'),
    /not_signed_in/
  );
});

test('a save keeps only small string values under a game key', async () => {
  const { save } = await fixture();
  await assert.rejects(() => save(A, 'Bad Key', 1, { key: 'value' }), /invalid_game/);
  await assert.rejects(() => save(A, 'ant', -1, { key: 'value' }), /invalid_rank/);
  await assert.rejects(() => save(A, 'ant', 1, ['nope']), /invalid_payload/);
  await assert.rejects(() => save(A, 'ant', 1, { key: { nested: true } }), /invalid_payload/);
  await assert.rejects(() => save(A, 'ant', 1, { key: 'x'.repeat(70000) }), /payload_too_large/);
  const ok = await save(A, 'ant', 1, { key: 'value' });
  assert.equal(ok.status, 'saved');
});
