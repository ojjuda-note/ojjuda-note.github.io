const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const test = require('node:test');
const {PGlite} = require('@electric-sql/pglite');

const migration = name => readFileSync(join(__dirname, '../supabase/migrations', name + '.sql'), 'utf8');
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const owner = 'f'.repeat(32);
// 16x16 기준선 JPEG(JFIF APP0, 썸네일 0x0) — 앱이 보내는 축소본과 같은 검사를 통과한다.
const PHOTO = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDzm2sOnFa9tYdOKvW1h04rXtrDpxXPXxZvleO21P/Z';

test('관리자는 학습 사진을 직접 넣고 지울 수 있고, 출시 현황판은 서버 상태를 쓴다', async t => {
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
    create table cron.job(jobname text primary key, schedule text, command text);
    create function cron.schedule(name text, schedule text, command text) returns int language sql as $$
      insert into cron.job values (name, schedule, command) returning 1
    $$;
    create function public.is_admin() returns boolean language sql stable
        as $$select current_setting('test.admin', true)::boolean$$;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
    create schema focus_learning;
    create function focus_learning.grouped_recipes(p_token uuid default null) returns jsonb
        language sql stable as $$select '{"recipes":[]}'::jsonb$$;
    grant usage on schema focus_learning to authenticated;
    grant execute on function focus_learning.grouped_recipes(uuid) to authenticated;
  `);
  for (const name of ['20261205054234_focus_detail_review', '20261205063039_focus_detail_extended_controls',
    '20261210020000_focus_reference_review', '20261210110719_focus_approved_reference_recipes',
    '20261211050447_focus_keep_approved_photos', '20261211052329_focus_expire_approved_photo_bytes',
    '20261211150000_focus_admin_photo_manage']) await db.exec(migration(name));

  const call = (name, args = []) => value(
    `select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) as value`, args
  );
  const look = (overrides = {}) => ({
    kind: 'color', x: 0.5, y: 0.5, size: 0, light: 0.4, range: 0.6,
    warm: 0.02, tint: -0.01, saturation: 0.35, shutter_rate: 0, f_number: 0, ...overrides
  });
  const addPhoto = (scene, overrides = {}) => call('focus_reference_admin_add',
    [scene, look({kind: scene, ...overrides}), PHOTO, null, 102]);
  const recipes = async () => (await call('focus_style_recipes', [])).recipes;

  await t.test('일반 사용자는 관리자 RPC 를 쓸 수 없다', async () => {
    for (const role of ['anon', 'authenticated']) {
      await as(role, false, async () => {
        await assert.rejects(addPhoto('color'), {code: '42501'});
        await assert.rejects(call('focus_reference_admin_delete', [id(1)]), {code: '42501'});
        await assert.rejects(call('focus_detail_admin_delete', [id(1)]), {code: '42501'});
        await assert.rejects(call('focus_study_admin_list'), {code: '42501'});
        await assert.rejects(call('focus_study_admin_exclude', ['photo', 'File:a.jpg']), {code: '42501'});
        await assert.rejects(call('focus_study_admin_include', ['photo', 'File:a.jpg']), {code: '42501'});
        await assert.rejects(call('launch_board_read'), {code: '42501'});
        await assert.rejects(call('launch_board_write', [{metrics: [], apps: [], checks: []}]), {code: '42501'});
        await assert.rejects(call('launch_board_check_set', ['keystore', true]), {code: '42501'});
      });
    }
  });

  await t.test('사진을 넣으면 학습 레시피에 바로 반영되고, 지우면 즉시 빠진다', async () => {
    await as('authenticated', true, async () => {
      assert.deepEqual(await recipes(), []);
      const added = await addPhoto('color');
      assert.equal(added.status, 'approved');
      assert.equal(added.source, 'admin');
      const approved = await call('focus_reference_approved');
      assert.equal(approved.length, 1);
      assert.equal(approved[0].id, added.id);
      assert.equal(approved[0].has_photo, true);
      assert.equal(approved[0].source, 'admin');
      const learned = await recipes();
      assert.equal(learned.length, 1);
      assert.equal(learned[0].k, 0);
      assert.equal(learned[0].l, 3, '밝기 0.4 → 8단계 3');
      assert.equal(learned[0].r, 5, '명암 폭 0.6 → 8단계 5');
      assert.equal(learned[0].s, 3);
      const media = await call('focus_reference_approved_photo', [added.id]);
      assert.equal(media.photo, PHOTO);
      const removed = await call('focus_reference_admin_delete', [added.id]);
      assert.deepEqual(removed, {id: added.id, status: 'approved', deleted: true});
      assert.deepEqual(await recipes(), []);
      await assert.rejects(call('focus_reference_admin_delete', [added.id]), {code: 'PT404'});
    });
  });

  await t.test('잘못된 값은 거부한다', async () => {
    await as('authenticated', true, async () => {
      const baseline = await recipes();
      await assert.rejects(addPhoto('face'), {code: '22023'}, '장면 값');
      await assert.rejects(call('focus_reference_admin_add', ['color', {kind: 'color', light: 0.5}, PHOTO]), {code: '22023'}, '필수 값 누락');
      await assert.rejects(call('focus_reference_admin_add', ['color', look({light: 2}), PHOTO]), {code: '22023'}, '범위 밖');
      await assert.rejects(call('focus_reference_admin_add', ['color', look(), 'bm90IGEganBlZw==']), {code: '22023'}, 'JPEG 아님');
      await assert.rejects(call('focus_reference_admin_add', ['color', look(), PHOTO, 'ㄱ'.repeat(121)]), {code: '22023'}, '메모 길이');
      assert.deepEqual(await recipes(), baseline, '잘못된 입력은 학습 레시피를 바꾸지 않는다');
    });
  });

  await t.test('수동 보정 사진을 지우면 승인 합계도 되돌아간다', async () => {
    await db.query(`insert into focus_detail.submissions(id,owner_hash,scene,settings,status,decided_at,photo,before_photo,lighting)
      values($1,sha256(convert_to($2,'UTF8')),'face','{"eye_size":2}','approved',now(),null,null,'normal')`, [id(9), owner]);
    const aggregate = () => value("select jsonb_build_array(observations->>'eye_size', sums->>'eye_size') as value from focus_detail.totals where scene='face' and band='all'");
    const before = await aggregate();
    assert.deepEqual(before, ['1', '2']);
    await as('authenticated', true, async () => {
      const removed = await call('focus_detail_admin_delete', [id(9)]);
      assert.deepEqual(removed, {id: id(9), status: 'approved', deleted: true});
      await assert.rejects(call('focus_detail_admin_delete', [id(9)]), {code: 'PT404'});
    });
    assert.deepEqual(await aggregate(), ['0', '0']);
  });

  await t.test('공식 사진 제외 목록을 기록하고 해제한다', async () => {
    await as('authenticated', true, async () => {
      assert.deepEqual(await call('focus_study_admin_list'), []);
      await call('focus_study_admin_exclude', ['photo', 'File:Rheinberg.jpg', 'Steffen Rheinberg']);
      const list = await call('focus_study_admin_list');
      assert.equal(list.length, 1);
      assert.equal(list[0].type, 'photo');
      assert.equal(list[0].name, 'File:Rheinberg.jpg');
      assert.equal(list[0].author, 'Steffen Rheinberg');
      await call('focus_study_admin_exclude', ['photo', 'File:Rheinberg.jpg', 'Steffen Rheinberg']);
      assert.equal((await call('focus_study_admin_list')).length, 1, '같은 사진은 한 번만 기록');
      assert.deepEqual(await call('focus_study_admin_include', ['photo', 'File:Rheinberg.jpg']),
        {type: 'photo', name: 'File:Rheinberg.jpg', excluded: false});
      assert.deepEqual(await call('focus_study_admin_list'), []);
      await assert.rejects(call('focus_study_admin_exclude', ['video', 'x']), {code: '22023'});
    });
  });

  await t.test('출시 현황판은 서버에 저장하고 함께 읽는다', async () => {
    await as('authenticated', true, async () => {
      const seeded = await call('launch_board_read');
      assert.equal(seeded.state.apps.length, 6);
      assert.equal(seeded.state.apps.find(app => app.name === '포커스').chips.includes('관리자 0.9.1'), true);
      assert.deepEqual(seeded.checks, {'keystore': false, 'agit-appeal': false, 'focus-sql': true, 'naver-index': false});
      await call('launch_board_check_set', ['keystore', true]);
      assert.equal((await call('launch_board_read')).checks.keystore, true);
      const state = {...seeded.state, snapshot_at: '2026-12-11T18:00:00+09:00'};
      const written = await call('launch_board_write', [state]);
      assert.ok(written.updated_at);
      assert.equal((await call('launch_board_read')).state.snapshot_at, '2026-12-11T18:00:00+09:00');
      await assert.rejects(call('launch_board_write', [{metrics: 'x', apps: [], checks: []}]), {code: '22023'});
      await assert.rejects(call('launch_board_check_set', ['', true]), {code: '22023'});
    });
  });
});
