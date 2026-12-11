const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const test = require('node:test');
const {PGlite} = require('@electric-sql/pglite');

const migration = name => readFileSync(join(__dirname, '../supabase/migrations', name + '.sql'), 'utf8');
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const owner = 'f'.repeat(32);

test('Focus approval preserves photos, protects admin reads and still updates detail totals', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const value = async (sql, args = []) => (await db.query(sql, args)).rows[0].value;
  const as = async (role, admin, fn) => {
    await db.query("select set_config('test.admin', $1, false)", [String(admin)]);
    await db.exec('set role ' + role);
    try { return await fn(); } finally { await db.exec('reset role'); }
  };
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema cron;
    create function cron.schedule(text,text,text) returns int language sql as 'select 1';
    create function public.is_admin() returns boolean language sql stable
        as $$select current_setting('test.admin', true)::boolean$$;
  `);
  for (const name of ['20261205054234_focus_detail_review', '20261205063039_focus_detail_extended_controls',
    '20261210020000_focus_reference_review']) await db.exec(migration(name));

  const addReference = (n, status, photo) => db.query(`
    insert into focus_reference.submissions(id,owner_hash,scene,look,luma,status,decided_at,photo)
    values($1,sha256(convert_to($2,'UTF8')),'color','{"light":0.4}',100,$3,
        case when $3='pending' then null else now() end,$4)`, [id(n), owner, status, photo]);
  const addDetail = (n, status, photo, before) => db.query(`
    insert into focus_detail.submissions(id,owner_hash,scene,settings,status,decided_at,photo,before_photo,lighting)
    values($1,sha256(convert_to($2,'UTF8')),'face','{"eye_size":2}',$3,
        case when $3='pending' then null else now() end,$4,$5,'normal')`, [id(n), owner, status, photo, before]);

  await addReference(1, 'approved', null);
  await addDetail(2, 'approved', null, null);
  await db.exec(migration('20261211050447_focus_keep_approved_photos'));

  const jpeg = Buffer.from([1, 2, 3]);
  const before = Buffer.from([4, 5, 6]);
  await addReference(3, 'pending', jpeg);
  await addDetail(4, 'pending', jpeg, before);
  await addReference(5, 'pending', jpeg);
  await addDetail(6, 'pending', jpeg, before);
  await assert.rejects(addReference(7, 'pending', null), {code: '23514'});
  await assert.rejects(addReference(7, 'withdrawn', jpeg), {code: '23514'});
  await assert.rejects(addDetail(8, 'pending', jpeg, null), {code: '23514'});
  await assert.rejects(addDetail(8, 'rejected', null, before), {code: '23514'});

  const aggregate = () => value("select observations->>'eye_size' as value from focus_detail.totals where scene='face' and band='all'");
  const initialTotal = await aggregate();
  const call = (kind, name, args = []) => value(
    `select public.focus_${kind}_${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) as value`, args
  );
  for (const [kind, old, accepted, rejected] of [['reference', 1, 3, 5], ['detail', 2, 4, 6]]) {
    for (const run of [() => call(kind, 'approved'), () => call(kind, 'approved_photo', [id(old)])]) {
      await assert.rejects(as('anon', false, run), {code: '42501'});
      await assert.rejects(as('authenticated', false, run), {code: '42501'});
    }
    await as('authenticated', true, async () => {
      assert.equal((await call(kind, 'decide', [id(accepted), 'approve'])).status, 'approved');
      assert.equal((await call(kind, 'decide', [id(accepted), 'approve'])).status, 'approved');
      assert.equal((await call(kind, 'decide', [id(rejected), 'reject'])).status, 'rejected');
      const rows = await call(kind, 'approved');
      assert.deepEqual(rows.map(row => row.id).sort(), [id(old), id(accepted)]);
      assert.ok(rows.every(row => !('photo' in row) && !('before' in row) && !('owner_hash' in row)));
      assert.equal(rows.find(row => row.id === id(old)).has_photo, false);
      assert.equal((await call(kind, 'approved_photo', [id(old)])).photo, null);
      const media = await call(kind, 'approved_photo', [id(accepted)]);
      assert.equal(media.photo, jpeg.toString('base64'));
      if (kind === 'detail') assert.equal(media.before, before.toString('base64'));
      await assert.rejects(call(kind, 'approved_photo', [id(rejected)]), {code: 'PT404'});
    });
    const rejectedPhoto = await value(`select photo as value from focus_${kind}.submissions where id=$1`, [id(rejected)]);
    assert.equal(rejectedPhoto, null);
  }
  assert.equal(Number(await aggregate()), Number(initialTotal) + 1);
  await as('anon', false, async () => {
    await call('reference', 'withdraw', [id(3), owner]);
    await call('detail', 'withdraw', [id(4), owner]);
  });
  assert.equal(await aggregate(), initialTotal);
  assert.deepEqual(await value("select jsonb_build_array(photo,look) as value from focus_reference.submissions where id=$1", [id(3)]), [null, {}]);
  assert.deepEqual(await value("select jsonb_build_array(photo,before_photo,settings) as value from focus_detail.submissions where id=$1", [id(4)]), [null, null, {}]);
  await assert.rejects(as('authenticated', true, () => call('detail', 'approved_photo', [id(4)])), {code: 'PT404'});
});
