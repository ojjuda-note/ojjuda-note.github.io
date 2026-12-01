const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {PGlite} = require('@electric-sql/pglite');

const migrations = path.join(__dirname, '../supabase/migrations');
const read = name => fs.readFileSync(path.join(migrations, name), 'utf8');
const migration = fs.readdirSync(migrations).find(name => name.endsWith('_friend_message_app_isolation.sql'));
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const messageId = n => '10000000-0000-4000-8000-' + String(n).padStart(12, '0');
const requestId = n => '20000000-0000-4000-8000-' + String(n).padStart(12, '0');
const [A, B, C, D, ADMIN] = [1, 2, 3, 4, 5].map(id);

test('friend messages and read receipts stay within the selected app, with a read-only legacy archive', async t => {
  assert.ok(migration, 'the app-isolation migration exists');
  const db = new PGlite();
  t.after(() => db.close());
  const value = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.value;
  async function as(user, sql, args = []) {
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user || '']);
    await db.exec('set role authenticated');
    try { return await value(sql, args); } finally { await db.exec('reset role'); }
  }
  const send = (who, app, to, body, request) => as(who,
    'select public.send_friend_message($1::text,$2::uuid,$3::text,$4::uuid) as value', [app, to, body, request]);
  const thread = (who, app, peer, {limit = 30, before = null, anchor = null} = {}) => as(who,
    'select public.friend_message_thread($1::text,$2::uuid,$3::integer,$4::timestamptz,$5::uuid,$6::uuid) as value',
    [app, peer, limit, before?.created_at || null, before?.id || null, anchor]);
  const target = (who, app, mid) => as(who,
    'select public.friend_message_target($1::text,$2::uuid) as value', [app, mid]);
  const inbox = (who, app, {limit = 30, before = null} = {}) => as(who,
    'select public.list_app_notifications($1::text,$2::integer,$3::timestamptz,$4::text) as value',
    [app, limit, before?.created_at || null, before?.id || null]);
  const summary = (who, app) => as(who, 'select public.app_notification_summary($1::text) as value', [app]);
  const mark = (who, app, ids = null, expected = null, before = null) => as(who,
    'select public.mark_app_notifications_read($1::text,$2::text[],$3::timestamptz,$4::timestamptz) as value',
    [app, ids, expected, before]);
  const eventId = mid => 'world:message:' + mid;
  const resetReads = who => db.query('delete from ojjuda_note_internal.world_notification_reads where user_id=$1', [who]);

  // Synthetic accounts and empty unrelated inbox sources. All SQL executes in
  // this local in-memory database; no production messages or receipts are used.
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema ojjuda_note; create schema ojjuda_note_internal;
    create schema ojjuda_arcade_internal; create schema ojjuda_rewards_internal;
    create schema ojjuda_groups_internal; create schema ojjuda_updates_internal;
    create table auth.users(id uuid primary key);
    create table public.profiles(id uuid primary key,nickname text);
    create table public.friendships(id text primary key,requester uuid,addressee uuid,status text,
      created_at timestamptz default now(),accepted_at timestamptz);
    create table public.blocks(blocker uuid,blocked uuid);
    create table ojjuda_note_internal.blocks(blocker_id uuid,blocked_id uuid);
    create table public.guestbook(id text,owner_id uuid,author_id uuid,hidden boolean,is_read boolean,created_at timestamptz);
    create table public.media(id text,user_id uuid);
    create table public.media_comments(id text,media_id text,author_id uuid,created_at timestamptz);
    create table public.arcade_friend_invites(id uuid,room_code text,sender_id uuid,recipient_id uuid);
    create table ojjuda_arcade_internal.drinking_rooms(code text,title text);
    create table ojjuda_rewards_internal.visit_gifts(user_id uuid,first_visit_ju integer,launch_ju integer,claimed_at timestamptz);
    create table ojjuda_groups_internal.invitations(id uuid,room_id uuid,sender_id uuid,recipient_id uuid);
    create table ojjuda_groups_internal.rooms(id uuid,name text);
    create table ojjuda_updates_internal.daily_notices(report_date date,items jsonb);
    create table ojjuda_updates_internal.broadcast_notices(id text,summary text);
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function public.is_admin() returns boolean language sql stable as $$select auth.uid()='${ADMIN}'$$;
    create function public.is_banned(uuid) returns boolean language sql stable as $$select false$$;
    create function public.blocked_between(uuid,uuid) returns boolean language sql stable as $$select false$$;
    create function public.mask_banned(text) returns text language sql immutable as $$select replace($1,'금칙어','❤️❤️')$$;
    create function ojjuda_note_internal.visible_notifications()
      returns table(id uuid,kind text,card_id uuid,inquiry_id uuid,created_at timestamptz,read_at timestamptz)
      language sql stable as $$select null::uuid,null::text,null::uuid,null::uuid,null::timestamptz,null::timestamptz where false$$;
    create function ojjuda_note_internal.mark_notifications_read(uuid[],timestamptz,timestamptz)
      returns integer language sql as $$select 0$$;
    create function ojjuda_note.list_retention_alerts()
      returns table(id uuid,card_id uuid,created_at timestamptz,archive_due_at timestamptz,read_at timestamptz)
      language sql stable as $$select null::uuid,null::uuid,null::timestamptz,null::timestamptz,null::timestamptz where false$$;
    grant usage on schema auth,ojjuda_note to authenticated;
    insert into auth.users values('${A}'),('${B}'),('${C}'),('${D}'),('${ADMIN}');
    insert into public.profiles values('${A}','회원 A'),('${B}','회원 B'),('${C}','회원 C'),('${D}','회원 D'),('${ADMIN}','관리자');
    insert into public.friendships(id,requester,addressee,status) values
      ('ab','${A}','${B}','accepted'),('cd','${C}','${D}','accepted');
  `);
  for (const name of ['20260928065241_shared_app_notifications.sql', '20261020222420_friend_messages.sql',
    '20261031053059_notification_summary_and_retired_reads.sql', '20261127010333_app_scoped_notifications.sql']) await db.exec(read(name));

  // Preserve the real deployed trigger and logical-length/retry changes; only
  // the unrelated prohibited-word catalog itself is replaced by a small stub.
  const masking = read('20261119051724_all_service_word_rules.sql');
  const triggerStart = masking.indexOf('-- BEGIN changed member text trigger');
  await db.exec(masking.slice(triggerStart, masking.indexOf('create trigger shared_word_mask', triggerStart)));
  await db.exec(`create trigger shared_word_mask before insert or update of body on ojjuda_note_internal.friend_messages
    for each row execute function ojjuda_note_internal.mask_member_text('','body');`);
  const patchStart = masking.indexOf('-- BEGIN patch ojjuda_note_internal.send_friend_message');
  await db.exec(masking.slice(patchStart, masking.indexOf('-- END patch ojjuda_note_internal.send_friend_message', patchStart)));
  const constraintAt = masking.indexOf("where conrelid='ojjuda_note_internal.friend_messages'::regclass");
  await db.exec(masking.slice(masking.lastIndexOf('do $constraint$', constraintAt), masking.indexOf('$constraint$;', constraintAt) + '$constraint$;'.length));

  // Exercise the optional installed-operator-function branch too. Use the real
  // coupon delivery function, restoring only its pre-isolation INSERT shape.
  // Unrelated award/storage services use local synthetic fixtures.
  await db.exec(`
    create schema storage;
    create table storage.objects(bucket_id text,name text,owner_id text,metadata jsonb);
    create table ojjuda_rewards_internal.awards(id uuid primary key,kind text,recipient_id uuid,
      status text,month_start date,game text,delivery_channel text,sent_at timestamptz,
      provider_receipt text,status_reason text);
    create table ojjuda_rewards_internal.coupon_deliveries(award_id uuid,sender_id uuid,storage_path text,
      coupon_fingerprint text,title text,expires_on date,message_id uuid);
    create table ojjuda_rewards_internal.monthly_results(award_id uuid,month_start date,game text,winner_id uuid,reason text);
    create function ojjuda_rewards_internal.active_admin() returns boolean language sql stable as
      $$select auth.uid()='${ADMIN}'$$;
    create function ojjuda_rewards_internal.exclusion_reason(uuid) returns text language sql as $$select null::text$$;
    create function ojjuda_rewards_internal.coupon_upload_allowed(text) returns boolean language sql as $$select true$$;
    grant usage on schema ojjuda_rewards_internal to authenticated;
  `);
  const delivery = fs.readFileSync(path.join(__dirname, '../supabase/scripts/rewards/rewards_message_delivery.sql'), 'utf8');
  const couponStart = delivery.indexOf('create function ojjuda_rewards_internal.send_coupon(');
  assert.ok(couponStart >= 0, 'the actual operator coupon function exists');
  const coupon = delivery.slice(couponStart, delivery.indexOf('end;$$;', couponStart) + 'end;$$;'.length);
  await db.exec(coupon.replace(
    "friend_messages(app,sender_id,recipient_id,body,request_id)\n  values('agit',sender,",
    'friend_messages(sender_id,recipient_id,body,request_id)\n  values(sender,'
  ));
  await db.exec(`revoke all on function ojjuda_rewards_internal.send_coupon(uuid,text,text,text,date) from public,anon;
    grant execute on function ojjuda_rewards_internal.send_coupon(uuid,text,text,text,date) to authenticated;`);

  await db.query(`insert into ojjuda_note_internal.friend_messages(id,sender_id,recipient_id,body,request_id,created_at)
    values($1,$2,$3,'이전 원문 A',$4,'2026-10-20T00:00:00Z'),
          ($5,$3,$2,'이전 원문 B',$6,'2026-10-20T00:00:01Z'),
          ($7,$8,$9,'이전 원문 C',$10,'2026-10-20T00:00:02Z')`,
    [messageId(1), A, B, requestId(1), messageId(2), requestId(2), messageId(3), C, D, requestId(3)]);
  await db.query(`insert into ojjuda_note_internal.world_notification_reads(user_id,event_id,event_created_at)
    values($1,$2,'2026-10-20T00:00:00Z')`, [B, eventId(messageId(1))]);
  const prior = (await db.query('select id,sender_id,recipient_id,body,request_id,created_at from ojjuda_note_internal.friend_messages order by id')).rows;
  await db.exec(read(migration));

  await t.test('existing rows and read receipts survive as a read-only legacy archive', async () => {
    assert.deepEqual((await db.query('select id,sender_id,recipient_id,body,request_id,created_at from ojjuda_note_internal.friend_messages order by id')).rows, prior);
    assert.equal(await value("select count(*)::integer as value from ojjuda_note_internal.friend_messages where app='legacy'"), 3);
    assert.equal(await value('select count(*)::integer as value from ojjuda_note_internal.world_notification_reads'), 1);
    const old = await thread(A, 'legacy', B);
    assert.equal(old.app, 'legacy');
    assert.equal(old.can_send, false);
    assert.deepEqual(old.items.map(row => row.body), ['이전 원문 A', '이전 원문 B']);
    for (const app of ['agit', 'park']) {
      const current = await thread(A, app, B);
      assert.equal(current.app, app); assert.deepEqual(current.items, []);
      assert.equal(current.has_legacy, true);
      await assert.rejects(() => target(B, app, messageId(1)));
    }
    assert.equal((await target(B, 'legacy', messageId(1))).app, 'legacy');
    await assert.rejects(() => send(A, 'legacy', B, '보관함에는 보내지 않음', requestId(10)));
    await assert.rejects(() => target(C, 'legacy', messageId(1)));
    await db.query(`insert into ojjuda_note_internal.friend_messages(id,sender_id,recipient_id,body,request_id)
      values($1,$2,$3,'앱을 지정하지 않은 내부 자료',$4)`, [messageId(4), A, B, requestId(4)]);
    assert.equal(await value('select app as value from ojjuda_note_internal.friend_messages where id=$1', [messageId(4)]), 'legacy');
  });

  let agit, park;
  await t.test('new sends have an explicit app, canonical masking, and no cross-app retry replay', async () => {
    agit = await send(A, 'agit', B, '아지트 원문', requestId(20));
    park = await send(A, 'park', B, '공원 원문', requestId(21));
    assert.equal(agit.app, 'agit'); assert.equal(park.app, 'park');
    assert.equal((await send(A, 'agit', B, '아지트 원문', requestId(20))).id, agit.id);
    await assert.rejects(() => send(A, 'park', B, '아지트 원문', requestId(20)), /request_conflict/);
    const original = '  앞 금칙어 뒤  ', masked = await send(A, 'park', B, original, requestId(22));
    assert.equal(await value('select body as value from ojjuda_note_internal.friend_messages where id=$1', [masked.id]), '앞 ❤️❤️ 뒤');
    assert.equal((await send(A, 'park', B, original, requestId(22))).id, masked.id);
    await assert.rejects(() => send(A, 'park', B, '다른 내용', requestId(22)), /request_conflict/);
    const long = '가'.repeat(999) + '❤️❤️';
    const allowed = await send(A, 'agit', B, long, requestId(23));
    assert.equal(await value('select body as value from ojjuda_note_internal.friend_messages where id=$1', [allowed.id]), long);
    await assert.rejects(() => send(A, 'agit', B, '가'.repeat(1001), requestId(24)));
    for (const app of [null, '', 'pajang', 'Park', 'all']) {
      await assert.rejects(() => send(A, app, B, '앱 확인', requestId(25)));
      await assert.rejects(() => thread(A, app, B));
      await assert.rejects(() => target(B, app, park.id));
    }
    assert.equal((await target(B, 'park', park.id)).app, 'park');
    await assert.rejects(() => target(B, 'agit', park.id));
    await assert.rejects(() => thread(B, 'agit', A, {anchor: park.id}));
    assert.ok((await thread(B, 'agit', A)).items.every(row => ![park.id, masked.id].includes(row.id)));
  });

  await t.test('old unscoped message RPCs cannot read or create a conversation', async () => {
    for (const [sql, args] of [
      ['select public.send_friend_message($1::uuid,$2::text,$3::uuid) as value', [B, '구버전 전송', requestId(30)]],
      ['select public.friend_message_thread($1::uuid) as value', [B]],
      ['select public.friend_message_target($1::uuid) as value', [park.id]]
    ]) await assert.rejects(() => as(A, sql, args), /message_app_required/);
  });

  const byApp = {agit: [], park: []};
  for (let n = 0; n < 5; n++) for (const [index, app] of ['agit', 'park'].entries()) {
    const mid = messageId(100 + n * 2 + index);
    byApp[app].push(mid);
    await db.query(`insert into ojjuda_note_internal.friend_messages(id,sender_id,recipient_id,body,request_id,created_at,app)
      values($1,$2,$3,$4,$5,$6::timestamptz,$7)`, [mid, C, D, app + ' 목록 ' + n,
      requestId(100 + n * 2 + index), `2026-11-20T00:00:0${n}Z`, app]);
  }
  await t.test('thread pagination, anchors and returned-row read receipts cannot cross apps', async () => {
    await resetReads(D);
    const page = await thread(D, 'park', C, {limit: 2});
    assert.equal(page.app, 'park'); assert.equal(page.has_more, true);
    assert.equal(page.items.length, 2); assert.ok(page.items.every(row => byApp.park.includes(row.id)));
    const older = await thread(D, 'park', C, {limit: 2, before: page.next_cursor});
    assert.equal(new Set([...page.items, ...older.items].map(row => row.id)).size, 4);
    assert.ok(older.items.every(row => byApp.park.includes(row.id)));
    assert.equal(await value('select count(*)::integer as value from ojjuda_note_internal.world_notification_reads where user_id=$1', [D]), 4);
    assert.equal((await summary(D, 'agit')).notifications, 5);
    assert.equal((await summary(D, 'park')).notifications, 1);
    const crossedCursor = await thread(D, 'agit', C, {limit: 2, before: page.next_cursor});
    assert.ok(crossedCursor.items.every(row => byApp.agit.includes(row.id)));
    await assert.rejects(() => thread(D, 'agit', C, {anchor: byApp.park[2]}));
    const anchored = await thread(D, 'park', C, {limit: 2, anchor: byApp.park[2]});
    assert.equal(anchored.items.at(-1).id, byApp.park[2]);
    assert.ok(anchored.items.every(row => byApp.park.includes(row.id)));
  });

  await t.test('inbox lists, badges, snapshots and bulk reads apply the same app boundary', async () => {
    await resetReads(D);
    for (const app of ['agit', 'park']) {
      const result = await inbox(D, app);
      assert.deepEqual(result.items.filter(row => row.kind === 'world_message').map(row => row.target_id).sort(), [...byApp[app]].sort());
      assert.ok(result.items.every(row => row.source === 'world' && row.id === eventId(row.target_id)));
      assert.equal(result.unread_count, 5);
      assert.equal((await summary(D, app)).notifications, 5);
      const first = await inbox(D, app, {limit: 2}), next = await inbox(D, app, {limit: 2, before: first.next_cursor});
      assert.equal(new Set([...first.items, ...next.items].map(row => row.id)).size, 4);
      assert.ok([...first.items, ...next.items].every(row => byApp[app].includes(row.target_id)));
    }
    assert.equal((await summary(D, 'pajang')).notifications, 0);
    assert.equal((await inbox(D, 'pajang')).items.length, 0);
    assert.equal(await mark(D, 'agit', [eventId(byApp.park[0])]), 0);
    assert.equal(await mark(D, 'park', [eventId(byApp.park[0])], '2025-01-01T00:00:00Z'), 0);
    assert.equal(await mark(D, 'agit', null, null, '2026-11-20T00:00:02Z'), 3);
    assert.equal((await summary(D, 'agit')).notifications, 2);
    assert.equal((await summary(D, 'park')).notifications, 5);
    assert.equal(await mark(D, 'agit', null, null, '2030-01-01T00:00:00Z'), 2);
    assert.equal((await summary(D, 'agit')).notifications, 0);
    assert.equal((await summary(D, 'park')).notifications, 5);
    assert.equal(await value('select count(*)::integer as value from ojjuda_note_internal.world_notification_reads where user_id=$1 and event_id=$2', [D, eventId(messageId(3))]), 0,
      'read-all does not mark the legacy archive');
    assert.equal(await mark(D, 'park', null, null, '2030-01-01T00:00:00Z'), 5);
    assert.equal((await summary(D, 'park')).notifications, 0);
  });

  await t.test('legacy notification APIs cannot expose or mark messages from any app', async () => {
    await resetReads(D);
    const oldInbox = await as(D, 'select public.list_app_notifications() as value');
    assert.equal(oldInbox.items.filter(row => row.kind === 'world_message').length, 0);
    assert.equal(await as(D, 'select public.app_notification_unread_count() as value'), 0);
    assert.equal((await as(D, 'select public.app_notification_summary() as value')).notifications, 0);
    assert.equal(await as(D, 'select public.mark_app_notifications_read(null::text[],null::timestamptz,$1::timestamptz) as value', ['2030-01-01T00:00:00Z']), 0);
    assert.equal(await as(D, 'select public.mark_app_notifications_read($1::text[],null::timestamptz,null::timestamptz) as value', [[eventId(byApp.park[0])]]), 0);
    assert.equal((await summary(D, 'agit')).notifications, 5);
    assert.equal((await summary(D, 'park')).notifications, 5);
    assert.equal(await value("select ojjuda_note_internal.notification_in_app('park','world','world_message') as value"), false);
    assert.equal(await value("select ojjuda_note_internal.notification_in_app('park','world','world_message','not-a-uuid') as value"), false);
  });

  await t.test('legacy mark still reads common friend-accepted notifications without reading messages', async () => {
    await db.query(`insert into public.friendships(id,requester,addressee,status,accepted_at)
      values('d-admin',$1,$2,'accepted','2026-11-21T00:00:00Z')`, [D, ADMIN]);
    const accepted = 'world:friend_accepted:d-admin';
    const oldInbox = await as(D, 'select public.list_app_notifications() as value');
    assert.deepEqual(oldInbox.items.map(row => row.id), [accepted]);
    const messageEvents = [eventId(byApp.agit[0]), eventId(byApp.park[0])];
    assert.equal(await as(D,
      'select public.mark_app_notifications_read($1::text[],null::timestamptz,null::timestamptz) as value',
      [[accepted, ...messageEvents]]), 1);
    assert.equal(await as(D, 'select public.app_notification_unread_count() as value'), 0);
    assert.equal(await value(`select count(*)::integer as value
      from ojjuda_note_internal.world_notification_reads where user_id=$1 and event_id=any($2::text[])`,
      [D, messageEvents]), 0);
    assert.equal((await summary(D, 'agit')).notifications, 5);
    assert.equal((await summary(D, 'park')).notifications, 5);
  });

  await t.test('account ownership, both block tables, former friends and RLS stay enforced', async () => {
    await assert.rejects(() => send(null, 'park', B, '비회원', requestId(40)));
    await assert.rejects(() => thread(null, 'park', B));
    await assert.rejects(() => target(C, 'park', park.id));
    await assert.rejects(() => send(C, 'park', B, '친구 아님', requestId(41)));
    for (const table of ['public.blocks', 'ojjuda_note_internal.blocks']) for (const pair of [[A, B], [B, A]]) {
      await db.query(`insert into ${table} values($1,$2)`, pair);
      for (const app of ['agit', 'park', 'legacy']) await assert.rejects(() => thread(B, app, A));
      await assert.rejects(() => target(B, 'park', park.id));
      await assert.rejects(() => send(A, 'park', B, '차단 상태', requestId(42)));
      assert.equal((await inbox(B, 'park')).items.filter(row => row.kind === 'world_message').length, 0);
      await db.exec(`delete from ${table}`);
    }
    await db.exec("update public.friendships set status='removed' where id='ab'");
    assert.equal((await thread(B, 'park', A)).can_send, false);
    assert.equal((await thread(B, 'legacy', A)).can_send, false);
    await assert.rejects(() => send(A, 'park', B, '삭제한 친구', requestId(43)));
    await db.query("delete from ojjuda_note_internal.friend_messages where app<>'legacy' and sender_id=$1 and recipient_id=$2", [A, B]);
    for (const app of ['agit', 'park']) {
      const archiveEntry = await thread(B, app, A);
      assert.deepEqual(archiveEntry.items, []);
      assert.equal(archiveEntry.has_legacy, true);
      assert.equal(archiveEntry.can_send, false);
      assert.equal(archiveEntry.app, app);
    }
    assert.ok((await thread(B, 'legacy', A)).items.some(row => row.id === messageId(1)),
      'former friends with only legacy messages can still enter their archive');
    for (const role of ['anon', 'authenticated']) {
      for (const table of ['friend_messages', 'world_notification_reads']) assert.equal(await value(
        "select has_table_privilege($1,$2,'select,insert,update,delete,truncate,references,trigger') as value",
        [role, 'ojjuda_note_internal.' + table]), false);
      for (const signature of ['ojjuda_note_internal.mark_app_notifications_read(text[],timestamptz,timestamptz)',
        'ojjuda_note_internal.visible_app_notifications()', 'ojjuda_note_internal.notification_in_app(text,text,text,text)']) {
        assert.equal(await value('select has_function_privilege($1,$2,$3) as value', [role, signature, 'execute']), false);
      }
    }
    for (const signature of ['public.send_friend_message(text,uuid,text,uuid)',
      'public.friend_message_thread(text,uuid,integer,timestamptz,uuid,uuid)', 'public.friend_message_target(text,uuid)']) {
      assert.equal(await value('select has_function_privilege($1,$2,$3) as value', ['anon', signature, 'execute']), false);
      assert.equal(await value('select has_function_privilege($1,$2,$3) as value', ['authenticated', signature, 'execute']), true);
    }
    await db.exec('set role authenticated');
    await assert.rejects(() => db.query('select * from ojjuda_note_internal.friend_messages'), /permission denied/);
    await assert.rejects(() => db.query('select ojjuda_note_internal.mark_app_notifications_read(null::text[],null::timestamptz,now())'), /permission denied/);
    await db.exec('reset role');
  });

  await t.test('installed operator coupon deliveries create Agit messages and never enter Park', async () => {
    const award = id(500), upload = `${ADMIN}/${award}/${id(501)}.png`;
    await db.query(`insert into ojjuda_rewards_internal.awards(id,kind,recipient_id,status,month_start,game)
      values($1,'monthly_game',$2,'awaiting_coupon','2026-11-01','fixture')`, [award, D]);
    await db.query(`insert into ojjuda_rewards_internal.monthly_results(award_id,month_start,game,winner_id)
      values($1,'2026-11-01','fixture',$2)`, [award, D]);
    await db.query(`insert into storage.objects values('reward-coupons',$1,$2,'{"size":1000,"mimetype":"image/png"}')`, [upload, ADMIN]);
    const result = await as(ADMIN,
      'select ojjuda_rewards_internal.send_coupon($1::uuid,$2::text,$3::text,$4::text,$5::date) as value',
      [award, upload, 'FIXTURE-12345', '관리자 선물', '2099-01-01']);
    assert.equal(result.ok, true);
    assert.equal(await value('select app as value from ojjuda_note_internal.friend_messages where id=$1', [result.message_id]), 'agit');
    assert.equal((await target(D, 'agit', result.message_id)).app, 'agit');
    await assert.rejects(() => target(D, 'park', result.message_id));
    await assert.rejects(() => target(D, 'legacy', result.message_id));
    assert.ok((await inbox(D, 'agit')).items.some(row => row.target_id === result.message_id));
    assert.ok(!(await inbox(D, 'park')).items.some(row => row.target_id === result.message_id));
  });
});
