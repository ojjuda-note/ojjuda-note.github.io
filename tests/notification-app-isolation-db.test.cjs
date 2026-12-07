const assert = require('node:assert/strict');
const test = require('node:test');
const {createFixture, id, migration} = require('./fixtures/notification-app-isolation-fixture.cjs');

test('non-common notifications, inquiry access and read receipts stay in their origin app', async t => {
  const fixture = await createFixture();
  const {db, value, member, viewer, peer, outsider, admin} = fixture;
  t.after(() => db.close());
  const apps = ['agit', 'park', 'pajang'];
  const [agitFriend, parkFriend, laterFriend] = [5, 6, 7].map(id);
  const legacyInquiry = id(100), legacyMessage = id(101), rootCard = id(102), commentCard = id(103);
  const commonBroadcast = 'sitewide-fixture';
  const gameBroadcast = 'arcade-poker-roulette-end-2026-11-30';
  const inquiry = (who, app, request, body) => member(who,
    'select ojjuda_note.submit_inquiry($1::text,$2::uuid,$3::text) as value', [app, request, body]);
  const getInquiry = (who, app, inquiryId) => member(who,
    'select ojjuda_note.get_my_inquiry($1::text,$2::uuid) as value', [app, inquiryId]);
  const inquiryList = (who, app) => member(who,
    "select coalesce(jsonb_agg(to_jsonb(i)),'[]'::jsonb) as value from ojjuda_note.list_my_inquiries($1::text) i", [app]);
  const inbox = (who, app, limit = 100, cursor = null) => member(who,
    'select public.list_app_notifications($1::text,$2::integer,$3::timestamptz,$4::text) as value',
    [app, limit, cursor?.created_at || null, cursor?.id || null]);
  const summary = (who, app) => member(who,
    'select public.app_notification_summary($1::text) as value', [app]);
  const mark = (who, app, ids = null, expected = null, before = null) => member(who,
    'select public.mark_app_notifications_read($1::text,$2::text[],$3::timestamptz,$4::timestamptz) as value',
    [app, ids, expected, before]);
  const markState = (who, app, ids = null, expected = null, before = null) => member(who,
    'select public.mark_app_notifications_read_state($1::text,$2::text[],$3::timestamptz,$4::timestamptz) as value',
    [app, ids, expected, before]);
  const accept = (who, app, request) => member(who,
    'select public.accept_friend($1::text,$2::text) as value', [request, app]);
  const requestFriend = (who, app, recipient, request) => member(who,
    'insert into public.friendships(id,requester,addressee,app) values($1,$2,$3,$4) returning id as value',
    [request, who, recipient, app]);
  const reply = async (inquiryId, text) => {
    const version = await value('select updated_at::text as value from ojjuda_note_internal.inquiries where id=$1', [inquiryId]);
    return member(admin, 'select ojjuda_note.admin_reply_inquiry($1::uuid,$2::text,$3::timestamptz) as value',
      [inquiryId, text, version]);
  };
  const resetReads = () => db.exec(`
    delete from ojjuda_note_internal.world_notification_reads;
    delete from ojjuda_updates_internal.notice_reads;
    delete from ojjuda_updates_internal.broadcast_reads;
    update ojjuda_note_internal.notifications set read_at=null;
  `);
  const itemsByKind = (result, kind) => result.items.filter(row => row.kind === kind);

  // Unknown historical origins are seeded before the new migration. Keep the
  // relationships and private records; never guess an app from their content.
  await db.query('insert into auth.users values($1),($2),($3)', [agitFriend, parkFriend, laterFriend]);
  await db.query("insert into public.profiles values($1,'아지트 요청자'),($2,'공원 요청자'),($3,'나중 요청자')", [agitFriend, parkFriend, laterFriend]);
  await db.query(`insert into public.friendships(id,requester,addressee,status,created_at,accepted_at)
    values('legacy-accepted',$1,$2,'accepted',now()-interval '3 days',now()-interval '2 days'),
      ('legacy-pending',$3,$1,'pending',now()-interval '3 days',null)`, [viewer, peer, outsider]);
  await db.query(`insert into ojjuda_note_internal.inquiries(id,user_id,request_id,body,created_at)
    values($1,$2,$3,'이전 문의 원문',now()-interval '3 days')`, [legacyInquiry, viewer, id(110)]);
  await reply(legacyInquiry, '이전 문의 답변');
  await db.query(`insert into ojjuda_note_internal.friend_messages(id,sender_id,recipient_id,body,request_id,app)
    values($1,$2,$3,'이전 공통 쪽지 원문',$4,'legacy')`, [legacyMessage, peer, viewer, id(111)]);
  await db.query(`insert into ojjuda_updates_internal.daily_notices values(current_date,
    '[{"text":"오늘의 전체 소식"}]',now()-interval '10 minutes')`);
  for (const [key, text] of [[commonBroadcast, '전체 회원 소식'], [gameBroadcast, '아지트 게임 소식']]) {
    await db.query(`insert into ojjuda_updates_internal.broadcast_notices(id,summary,published_at,expires_at,source_sha,deployment_url)
      values($1,$2,now()-interval '11 minutes',now()+interval '1 day',repeat('a',40),
        'https://github.com/ojjuda-note/ojjuda-note.github.io/actions/runs/123')`, [key, text]);
  }
  await db.query(`insert into ojjuda_rewards_internal.visit_gifts values($1,10,20,now()-interval '12 minutes',null)`, [viewer]);
  const before = (await db.query('select id,user_id,request_id,body,reply from ojjuda_note_internal.inquiries order by id')).rows;
  await db.exec(migration('_notification_app_isolation.sql'));

  await t.test('legacy origins stay hidden while common notices and the shared gift survive', async () => {
    assert.deepEqual((await db.query('select id,user_id,request_id,body,reply from ojjuda_note_internal.inquiries order by id')).rows, before);
    assert.equal(await value('select app as value from ojjuda_note_internal.inquiries where id=$1', [legacyInquiry]), 'legacy');
    assert.equal(await value("select count(*)::integer as value from public.friendships where app='legacy'"), 2);
    assert.equal(await value('select app as value from ojjuda_updates_internal.broadcast_notices where id=$1', [gameBroadcast]), 'agit');
    for (const app of apps) {
      const result = await inbox(viewer, app);
      assert.equal(result.app, app);
      assert.ok(!result.items.some(row => ['world_friend_request', 'world_friend_accepted', 'inquiry_reply', 'world_message'].includes(row.kind)));
      const common = result.items.filter(row => row.origin_app === 'common');
      assert.deepEqual(common.map(row => row.kind).sort(), ['broadcast_update', 'daily_update', 'visit_gift']);
      assert.equal(result.items.some(row => row.id === 'broadcast:' + gameBroadcast), app === 'agit');
      assert.equal(itemsByKind(result, 'visit_gift')[0].first_visit_ju, 10);
      assert.equal(itemsByKind(result, 'visit_gift')[0].launch_ju, 20);
      assert.equal(itemsByKind(result, 'visit_gift')[0].claimed, false);
      const count = await summary(viewer, app);
      assert.equal(count.app, app); assert.equal(count.notifications, result.unread_count);
    }
    assert.equal((await getInquiry(viewer, 'legacy', legacyInquiry)).body, '이전 문의 원문');
    assert.deepEqual((await inquiryList(viewer, 'legacy')).map(row => row.id), [legacyInquiry]);
    for (const app of apps) assert.equal(await getInquiry(viewer, app, legacyInquiry), null);
    await assert.rejects(() => db.query(`insert into ojjuda_updates_internal.broadcast_notices
      (id,summary,published_at,expires_at,source_sha,deployment_url)
      values('missing-origin','앱을 지정하지 않은 소식',now(),now()+interval '1 day',repeat('a',40),
        'https://github.com/ojjuda-note/ojjuda-note.github.io/actions/runs/123')`), /not-null constraint/);
    for (const app of ['park', 'pajang']) {
      await db.query(`insert into ojjuda_updates_internal.broadcast_notices
        (id,summary,published_at,expires_at,source_sha,deployment_url,app)
        values($1,'해당 앱의 새 소식',now(),now()+interval '1 day',repeat('a',40),
          'https://github.com/ojjuda-note/ojjuda-note.github.io/actions/runs/123',$2)`, ['new-' + app, app]);
      for (const selected of apps) assert.equal(
        (await inbox(viewer, selected)).items.some(row => row.id === 'broadcast:new-' + app), selected === app);
    }
  });

  await t.test('friend requests and acceptance notifications use the immutable request origin', async () => {
    await requestFriend(agitFriend, 'agit', viewer, 'request-agit');
    await requestFriend(parkFriend, 'park', viewer, 'request-park');
    await assert.rejects(() => requestFriend(agitFriend, 'park', viewer, 'duplicate-app-request'),
      error => error.code === '23505' && /friendships_pair/.test(error.message),
      'a pending request in another app still occupies the shared friendship pair');
    for (const app of ['agit', 'park']) {
      assert.deepEqual(itemsByKind(await inbox(viewer, app), 'world_friend_request').map(row => row.target_id), ['request-' + app]);
    }
    assert.equal(itemsByKind(await inbox(viewer, 'pajang'), 'world_friend_request').length, 0);
    await assert.rejects(() => accept(viewer, 'agit', 'request-park'));
    await assert.rejects(() => member(viewer, 'select public.accept_friend($1::text) as value', ['request-park']), /friend_app_required/);
    for (const app of [null, '', 'legacy', 'pajang']) {
      await assert.rejects(() => requestFriend(laterFriend, app, viewer, 'invalid-origin'));
    }
    await assert.rejects(() => member(laterFriend,
      'insert into public.friendships(requester,addressee) values($1,$2) returning id as value', [laterFriend, viewer]), /friend_app_required/);
    await assert.rejects(() => db.query("update public.friendships set app='agit' where id='request-park'"));
    await accept(viewer, 'agit', 'request-agit');
    await accept(viewer, 'park', 'request-park');
    for (const [requester, app] of [[agitFriend, 'agit'], [parkFriend, 'park']]) {
      assert.deepEqual(itemsByKind(await inbox(requester, app), 'world_friend_accepted').map(row => row.target_id), ['request-' + app]);
      for (const other of apps.filter(item => item !== app)) {
        assert.equal(itemsByKind(await inbox(requester, other), 'world_friend_accepted').length, 0);
      }
      assert.equal(await member(requester, 'select public.is_friend($1::uuid,$2::uuid) as value', [requester, viewer]), true,
        'accepted friendship remains shared for member features');
    }
  });

  const inquiries = {}, noteEvents = {}, messages = {};
  await t.test('inquiry submit/list/get and moderator replies retain their originating app', async () => {
    for (const [index, app] of apps.entries()) {
      const request = id(200 + index), body = app + ' 앞 금칙어 뒤';
      inquiries[app] = await inquiry(viewer, app, request, body);
      assert.equal(await inquiry(viewer, app, request, body), inquiries[app]);
      await assert.rejects(() => inquiry(viewer, apps[(index + 1) % apps.length], request, body), /request_conflict/);
      await reply(inquiries[app], app + ' 답변 금칙어');
      const own = await getInquiry(viewer, app, inquiries[app]);
      assert.equal(own.app, app); assert.equal(own.body, app + ' 앞 ❤️❤️ 뒤');
      assert.equal(own.reply, app + ' 답변 ❤️❤️');
      for (const other of apps.filter(item => item !== app)) assert.equal(await getInquiry(viewer, other, inquiries[app]), null);
      assert.equal(await getInquiry(outsider, app, inquiries[app]), null);
      await assert.rejects(() => db.query('update ojjuda_note_internal.inquiries set app=$1 where id=$2', [apps[(index + 1) % apps.length], inquiries[app]]));
    }
    for (const app of apps) {
      const own = await inquiryList(viewer, app);
      assert.deepEqual(own.map(row => row.id), [inquiries[app]]);
      assert.equal(own[0].app, app);
      const events = itemsByKind(await inbox(viewer, app), 'inquiry_reply');
      assert.equal(events.length, 1); assert.equal(events[0].inquiry_id, inquiries[app]);
      assert.equal(events[0].target_id, inquiries[app]); assert.equal(events[0].target_type, 'inquiry');
      assert.equal(events[0].origin_app, app); noteEvents[app] = events[0];
    }
    for (const [sql, args] of [
      ['select ojjuda_note.submit_inquiry($1::uuid,$2::text) as value', [id(230), '구버전 문의']],
      ["select count(*) as value from ojjuda_note.list_my_inquiries()", []],
      ['select ojjuda_note.get_my_inquiry($1::uuid) as value', [inquiries.park]]
    ]) await assert.rejects(() => member(viewer, sql, args), /inquiry_app_required/);
    await assert.rejects(() => inquiry(viewer, 'legacy', id(231), '보관함 문의'));
  });

  await t.test('existing Park activity, Agit invitations and message isolation remain scoped', async () => {
    await db.query(`insert into ojjuda_note.cards values($1,null,$2,'root'),($3,$1,$4,'comment')`, [rootCard, viewer, commentCard, peer]);
    await db.query("insert into ojjuda_note.reactions values($1,$2,'like')", [rootCard, peer]);
    await db.query(`insert into ojjuda_note_internal.notifications(recipient_id,actor_id,event_key,kind,card_id)
      values($1,$2,'like:fixture','like',$3),($1,$2,'reply:fixture','reply',$4)`, [viewer, peer, rootCard, commentCard]);
    await db.query("insert into ojjuda_groups_internal.rooms values($1,'친구 모임',false,$2)", [id(300), peer]);
    await db.query("insert into ojjuda_groups_internal.invitations values($1,$2,$3,$4,'pending',now())", [id(301), id(300), peer, viewer]);
    await db.query("insert into ojjuda_arcade_internal.drinking_rooms values('fixture-room','친구 술게임방')");
    await db.query(`insert into public.arcade_friend_invites values($1,'fixture-room',$2,$3,'drinking','pending',now(),now()+interval '1 hour')`, [id(302), peer, viewer]);
    for (const app of ['agit', 'park']) {
      const result = await member(peer,
        'select public.send_friend_message($1::text,$2::uuid,$3::text,$4::uuid) as value',
        [app, viewer, app + ' 쪽지', id(app === 'agit' ? 303 : 304)]);
      messages[app] = result.id;
    }
    for (const app of apps) {
      const result = await inbox(viewer, app);
      for (const kind of ['like', 'reply']) assert.equal(itemsByKind(result, kind).length, app === 'park' ? 1 : 0);
      for (const kind of ['group_invite', 'drinking_invite']) assert.equal(itemsByKind(result, kind).length, app === 'agit' ? 1 : 0);
      assert.deepEqual(itemsByKind(result, 'world_message').map(row => row.target_id), messages[app] ? [messages[app]] : []);
      assert.ok(result.items.every(row => row.origin_app === app || row.origin_app === 'common'));
      const first = await inbox(viewer, app, 2), second = await inbox(viewer, app, 2, first.next_cursor);
      assert.equal(new Set([...first.items, ...second.items].map(row => row.id)).size, 4);
      assert.ok([...first.items, ...second.items].every(row => row.origin_app === app || row.origin_app === 'common'));
    }
  });

  await t.test('mark-one preserves app scope, updated reply snapshots and shared read signals', async () => {
    await resetReads();
    assert.deepEqual(await markState(viewer, 'agit', [noteEvents.park.id]), {app: 'agit', changed: 0, shared: false});
    assert.deepEqual(await markState(viewer, 'park', [noteEvents.park.id], noteEvents.park.created_at), {app: 'park', changed: 1, shared: false});
    assert.equal((await inbox(viewer, 'agit')).items.find(row => row.id === noteEvents.agit.id).read_at, null);
    await reply(inquiries.park, '새 공원 답변');
    const edited = itemsByKind(await inbox(viewer, 'park'), 'inquiry_reply')[0];
    assert.equal(edited.id, noteEvents.park.id); assert.notEqual(edited.created_at, noteEvents.park.created_at);
    assert.equal(edited.read_at, null);
    assert.equal(await mark(viewer, 'park', [edited.id], noteEvents.park.created_at), 0);
    assert.equal(await mark(viewer, 'park', [edited.id], edited.created_at), 1);
    assert.deepEqual(await markState(viewer, 'agit', ['broadcast:' + gameBroadcast]), {app: 'agit', changed: 1, shared: false});
    assert.deepEqual(await markState(viewer, 'pajang', ['broadcast:' + commonBroadcast]), {app: 'pajang', changed: 1, shared: true});
    assert.deepEqual(await markState(viewer, 'pajang', ['broadcast:' + commonBroadcast]), {app: 'pajang', changed: 0, shared: false});
  });

  await t.test('read-all snapshots read only the chosen app and common items', async () => {
    await resetReads();
    const before = await inbox(viewer, 'park');
    const future = new Date(new Date(before.as_of).getTime() + 1000).toISOString();
    await member(laterFriend, `insert into public.friendships(id,requester,addressee,app,created_at)
      values('after-snapshot',$1,$2,'park',$3::timestamptz) returning id as value`, [laterFriend, viewer, future]);
    const result = await markState(viewer, 'park', null, null, before.as_of);
    assert.deepEqual(result, {app: 'park', changed: before.unread_count, shared: true});
    const remaining = await inbox(viewer, 'park');
    assert.deepEqual(remaining.items.filter(row => !row.read_at).map(row => row.target_id), ['after-snapshot']);
    for (const app of ['agit', 'pajang']) {
      const other = await inbox(viewer, app);
      assert.ok(other.items.filter(row => row.origin_app === app).every(row => row.read_at === null));
      assert.ok(other.items.filter(row => row.origin_app === 'common').every(row => row.read_at !== null));
      assert.equal((await summary(viewer, app)).notifications, other.unread_count);
    }
    assert.equal(await value('select count(*)::integer as value from ojjuda_note_internal.world_notification_reads where event_id=$1', ['world:message:' + legacyMessage]), 0);
    assert.equal(await value('select count(*)::integer as value from ojjuda_note_internal.notifications where inquiry_id=$1 and read_at is not null', [legacyInquiry]), 0);
  });

  await t.test('old no-app APIs expose and mark common items only; raw Note APIs cannot bypass scope', async () => {
    await resetReads();
    const oldInbox = await member(viewer, 'select public.list_app_notifications() as value');
    assert.equal(oldInbox.items.length, 3);
    assert.ok(oldInbox.items.every(row => row.origin_app === 'common'));
    assert.equal(await member(viewer, 'select public.app_notification_unread_count() as value'), 3);
    const oldSummary = await member(viewer, 'select public.app_notification_summary() as value');
    assert.equal(oldSummary.notifications, 3); assert.equal(oldSummary.retention, 0);
    const otherIds = [noteEvents.agit.id, noteEvents.park.id, noteEvents.pajang.id,
      'world:message:' + messages.agit, 'world:message:' + messages.park, 'world:friend_request:after-snapshot',
      'broadcast:' + gameBroadcast];
    assert.equal(await member(viewer,
      'select public.mark_app_notifications_read($1::text[],null::timestamptz,null::timestamptz) as value', [otherIds]), 0);
    assert.equal(await member(viewer,
      "select public.mark_app_notifications_read(null::text[],null::timestamptz,'2099-01-01'::timestamptz) as value"), 3);
    for (const app of apps) {
      const own = await inbox(viewer, app);
      assert.ok(own.items.filter(row => row.origin_app === app).every(row => row.read_at === null));
    }
    for (const [schema, signature, sql] of [
      ['ojjuda_note', 'list_notifications(integer,timestamptz,uuid)', 'list_notifications()'],
      ['ojjuda_note', 'notification_unread_count()', 'notification_unread_count()'],
      ['ojjuda_note', 'mark_notifications_read(uuid[],timestamptz,timestamptz)', 'mark_notifications_read()'],
      ['ojjuda_note_internal', 'list_notifications(integer,timestamptz,uuid)', 'list_notifications()'],
      ['ojjuda_note_internal', 'notification_unread_count()', 'notification_unread_count()'],
      ['ojjuda_note_internal', 'mark_notifications_read(uuid[],timestamptz,timestamptz)', 'mark_notifications_read()'],
      ['ojjuda_note_internal', 'visible_notifications(boolean)', 'visible_notifications()'],
      ['ojjuda_note_internal', 'visible_app_notifications()', 'visible_app_notifications()']
    ]) {
      assert.equal(await value('select has_function_privilege($1,$2,$3) as value', ['authenticated', schema + '.' + signature, 'execute']), false);
      await assert.rejects(() => member(viewer, 'select ' + schema + '.' + sql + ' as value'), /permission denied/);
    }
  });

  await t.test('unknown kinds, invalid origins, strangers and anonymous callers fail closed', async () => {
    for (const [source, kind, target] of [
      ['updates', 'unregistered_kind', commonBroadcast], ['support', 'inquiry_reply', 'not-a-uuid'],
      ['updates', 'broadcast_update', 'missing-broadcast'], ['world', 'unregistered_kind', 'anything']
    ]) assert.equal(await value('select ojjuda_note_internal.notification_origin_app($1,$2,$3) as value', [source, kind, target]), null);
    for (const bad of [null, '', 'other', 'legacy']) {
      const result = await inbox(viewer, bad);
      assert.equal(result.items.length, 0);
      assert.equal(await mark(viewer, bad, [noteEvents.park.id]), 0);
    }
    assert.equal((await inbox(outsider, 'park')).items.some(row => row.id === noteEvents.park.id), false);
    await assert.rejects(() => inbox(null, 'park'));
    await assert.rejects(() => markState(null, 'park', [noteEvents.park.id]));
    for (const signature of ['public.mark_app_notifications_read_state(text,text[],timestamptz,timestamptz)',
      'public.accept_friend(text,text)', 'ojjuda_note.submit_inquiry(text,uuid,text)',
      'ojjuda_note.list_my_inquiries(text)', 'ojjuda_note.get_my_inquiry(text,uuid)']) {
      assert.equal(await value('select has_function_privilege($1,$2,$3) as value', ['anon', signature, 'execute']), false);
      assert.equal(await value('select has_function_privilege($1,$2,$3) as value', ['authenticated', signature, 'execute']), true);
    }
    for (const table of ['ojjuda_note_internal.inquiries', 'ojjuda_note_internal.notifications',
      'ojjuda_note_internal.friend_messages', 'ojjuda_note_internal.world_notification_reads']) {
      assert.equal(await value("select has_table_privilege('authenticated',$1,'select,insert,update,delete') as value", [table]), false);
    }
  });
});

test('only delivered coupons enrich the matching recipient’s Agit message, including previously read notices', async t => {
  const {db, member, viewer, peer, outsider} = await createFixture();
  t.after(() => db.close());
  await db.exec(migration('_notification_app_isolation.sql'));
  await db.exec(`
    create table ojjuda_rewards_internal.awards(id uuid primary key, recipient_id uuid, status text, delivery_channel text);
    create table ojjuda_rewards_internal.coupon_deliveries(award_id uuid, message_id uuid unique, title text, expires_on date, storage_path text, delivered_at timestamptz default now());
    create function ojjuda_rewards_internal.coupon_read_allowed(text) returns boolean language sql as $$select $1='fixture'$$;
  `);
  const [message, ordinary, award] = [801,802,803].map(id);
  for (const mid of [message, ordinary]) await db.query(`insert into ojjuda_note_internal.friend_messages
    (id, app, sender_id, recipient_id, body, request_id) values ($1,'agit',$2,$3,'상품권 안내',$1)`, [mid,peer,viewer]);
  await db.query("insert into ojjuda_rewards_internal.awards values ($1,$2,'sent','private_message')", [award,viewer]);
  await db.query("insert into ojjuda_rewards_internal.coupon_deliveries values ($1,$2,'상품권','2099-01-01','fixture')", [award,message]);
  await db.exec(migration('_reward_coupon_notifications.sql'));
  await db.exec(migration('_legacy_coupon_notification_history.sql'));
  const inbox = async (who, app) => (await member(who,'select public.list_app_notifications($1::text,100,null,null) as value',[app])).items;
  const eventId='world:message:'+message;
  await member(viewer,'select public.mark_app_notifications_read_state($1,$2,null,null) as value',['agit',[eventId]]);
  const list=await inbox(viewer,'agit'),gift=list.find(row=>row.id===eventId);
  assert.ok(gift.read_at);
  const filtered=(who,app)=>member(who,'select public.list_app_notifications($1,1,null,null,true) as value',[app]);
  const coupons=await filtered(viewer,'agit');
  assert.equal(coupons.has_coupon_notifications,true);
  assert.deepEqual(coupons.items.map(row=>row.id),[eventId]);
  assert.equal((await filtered(outsider,'agit')).has_coupon_notifications,false);
  await assert.rejects(()=>filtered(viewer,'park'),/scope/);
  assert.deepEqual(gift.coupon,{id:award,title:'상품권',expires_on:'2099-01-01'});
  assert.equal(list.find(row=>row.target_id===ordinary).coupon,undefined);
  for (const [who,app] of [[outsider,'agit'],[peer,'agit'],[viewer,'park'],[viewer,'pajang']])
    assert.ok((await inbox(who,app)).every(row=>!row.coupon));
  const oldMessage=id(804),oldAward=id(805);
  await db.query("insert into ojjuda_note_internal.friend_messages(id,app,sender_id,recipient_id,body,request_id) values ($1,'legacy',$2,$3,'이전 쪽지 원문',$1)",[oldMessage,peer,outsider]);
  await db.query("insert into ojjuda_rewards_internal.awards values($1,$2,'sent','private_message')",[oldAward,outsider]);
  await db.query("insert into ojjuda_rewards_internal.coupon_deliveries values ($1,$2,'이전 상품권','2098-02-01','fixture')",[oldAward,oldMessage]);
  const regular=await member(outsider,"select public.list_app_notifications('agit',1,null,null) as value");
  assert.equal(regular.has_coupon_notifications,true);
  assert.equal(regular.items.some(row=>row.target_id===oldMessage),false);
  const history=await filtered(outsider,'agit');
  assert.equal(history.unread_count,regular.unread_count);
  assert.deepEqual(history.items.map(row=>[row.coupon.id,row.coupon_history,row.origin_app]),[[oldAward,true,'agit']]);
  // The same recipient can have identical coupons in both generations of inbox.
  // Use the exact same timestamp to exercise the ID tie breaker on a page boundary.
  const secondMessage=id(806),secondAward=id(807);
  await db.query(`insert into ojjuda_note_internal.friend_messages(id,app,sender_id,recipient_id,body,request_id,created_at)
    select $1,'agit',$2,$3,'다른 상품권',$1,delivered_at from ojjuda_rewards_internal.coupon_deliveries where award_id=$4`,
    [secondMessage,peer,outsider,oldAward]);
  await db.query("insert into ojjuda_rewards_internal.awards values($1,$2,'sent','private_message')",[secondAward,outsider]);
  await db.query("insert into ojjuda_rewards_internal.coupon_deliveries values ($1,$2,'이전 상품권','2098-02-01','fixture')",[secondAward,secondMessage]);
  const first=await filtered(outsider,'agit');
  assert.ok(first.has_more);
  const after=await member(outsider,"select public.list_app_notifications('agit',1,$1,$2,true) as value",
    [first.next_cursor.created_at,first.next_cursor.id]);
  assert.equal(after.has_more,false);
  assert.deepEqual([first.items[0].coupon.id,after.items[0].coupon.id].sort(),[oldAward,secondAward].sort());
  await db.query("insert into public.blocks(blocker,blocked) values($1,$2)",[outsider,peer]);
  assert.equal((await filtered(outsider,'agit')).has_coupon_notifications,false);
  await db.exec("update ojjuda_rewards_internal.coupon_deliveries set storage_path='denied'");
  assert.ok((await inbox(viewer,'agit')).every(row=>!row.coupon));
});
