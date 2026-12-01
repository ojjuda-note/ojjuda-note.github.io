const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const {createRewardFixture,read} = require('./fixtures/november-reward-corrections-fixture.cjs');

const migration = () => {
  const names = fs.readdirSync(path.join(__dirname,'../supabase/migrations'))
    .filter(name=>name.endsWith('_reconcile_november_prize_assignments.sql'));
  assert.equal(names.length,1,'one reconciliation migration');
  return read('supabase/migrations/'+names[0]);
};
const without = (row,...keys) => Object.fromEntries(Object.entries(row).filter(([key]) => !keys.includes(key)));
const byId = rows => new Map(rows.map(row => [row.id,row]));
const denied = (run,pattern) => assert.rejects(run,error => error.code === '42501' && (!pattern || pattern.test(error.message)));

test('the two November coupons move with audited access, five unpaid winners enter the queue, and retries are inert', async t => {
  const f = await createRewardFixture(t);
  const {db,value,member,users,awards,messages,paths,snapshot,inbox} = f;
  // Exercise old read-marker cleanup as well as the actual production case
  // where no marker exists. A marker never proves coupon redemption.
  await db.query(`insert into ojjuda_note_internal.world_notification_reads(user_id,event_id,event_created_at,read_at)
    select recipient_id,'world:message:'||id::text,created_at,'2026-12-01T01:00Z'
    from ojjuda_note_internal.friend_messages where id=$1`,[messages.janggi]);
  const before = await snapshot();
  const coupon = (who,award) => member(who,'select public.my_reward_coupon($1::uuid) value',[award]);
  const objects = (who,object) => member(who,'select count(*)::int value from storage.objects where bucket_id=\'reward-coupons\' and name=$1',[object]);
  const target = (who,app,message) => member(who,'select public.friend_message_target($1::text,$2::uuid) value',[app,message]);
  assert.equal((await coupon(users['한글'],awards.janggi)).game,'janggi');
  assert.equal(await objects(users['한글'],paths.janggi),1);
  await denied(() => coupon(users['민준이바보'],awards.janggi),/coupon_unavailable/);
  assert.equal((await target(users['한글'],'legacy',messages.janggi)).message_id,messages.janggi);

  await db.exec(migration());
  const after = await snapshot(), oldAwards = byId(before.awards), newAwards = byId(after.awards);
  const oldMessages = byId(before.messages), newMessages = byId(after.messages);
  const oldDeliveries = new Map(before.deliveries.map(row => [row.award_id,row]));
  const newDeliveries = new Map(after.deliveries.map(row => [row.award_id,row]));
  assert.equal(after.awards.length,24,'19 existing awards plus exactly five awaiting coupons');
  assert.equal(after.deliveries.length,17,'no new coupon, purchase or delivery receipt');
  assert.equal(after.messages.length,17,'the two linked messages are corrected without duplicate messages');
  assert.equal(after.results.length,41,'the November catalog expands from 18 to all 26');
  assert.deepEqual(after.archives,before.archives,'both original 01:00 archives remain byte-for-byte identical');
  const moved = newAwards.get(awards.janggi), reassigned = newAwards.get(awards.photo_ttang);
  assert.equal(moved.recipient_id,users['민준이바보']);
  assert.equal(reassigned.recipient_id,users['쥬아']);
  assert.equal(reassigned.game,'archery');
  assert.equal(reassigned.award_key,'monthly:2026-11-01:archery');
  for(const current of [moved,reassigned]) {
    const original = oldAwards.get(current.id);
    assert.equal(current.status,'sent'); assert.equal(current.amount,5000);
    assert.equal(current.kind,'monthly_game');
    assert.equal(current.provider_receipt,original.provider_receipt);
    assert.equal(current.provider_order_id,original.provider_order_id);
    assert.equal(current.delivery_channel,original.delivery_channel);
    const receipt = newDeliveries.get(current.id), old = oldDeliveries.get(current.id);
    assert.deepEqual(without(receipt,'delivered_at'),without(old,'delivered_at'),
      'coupon fingerprint, object path, expiry, title, sender and message link stay the same');
  }
  const janggiMessage = newMessages.get(messages.janggi), photoMessage = newMessages.get(messages.photo_ttang);
  assert.equal(janggiMessage.recipient_id,users['민준이바보']);
  assert.equal(janggiMessage.app,'agit'); assert.match(janggiMessage.body,/장기/);
  assert.equal(photoMessage.recipient_id,users['쥬아']);
  assert.equal(photoMessage.app,'agit'); assert.match(photoMessage.body,/바람의 궁수/);
  for(const game of ['janggi','photo_ttang']) {
    assert.equal(newMessages.get(messages[game]).id,oldMessages.get(messages[game]).id);
    assert.equal(newMessages.get(messages[game]).request_id,oldMessages.get(messages[game]).request_id);
  }
  assert.ok(Date.parse(janggiMessage.created_at)>Date.parse(oldMessages.get(messages.janggi).created_at));
  assert.equal(janggiMessage.created_at,moved.sent_at);
  assert.equal(janggiMessage.created_at,newDeliveries.get(awards.janggi).delivered_at);
  assert.equal(photoMessage.created_at,oldMessages.get(messages.photo_ttang).created_at);
  assert.equal(reassigned.sent_at,oldAwards.get(awards.photo_ttang).sent_at);
  assert.equal(newDeliveries.get(awards.photo_ttang).delivered_at,oldDeliveries.get(awards.photo_ttang).delivered_at);
  for(const original of before.awards) {
    if([awards.janggi,awards.photo_ttang].includes(original.id)) continue;
    assert.deepEqual(newAwards.get(original.id),original,'non-target award preserved');
  }
  for(const original of before.deliveries) {
    if([awards.janggi,awards.photo_ttang].includes(original.award_id)) continue;
    assert.deepEqual(newDeliveries.get(original.award_id),original,'non-target receipt preserved');
  }
  for(const original of before.messages) {
    if([messages.janggi,messages.photo_ttang].includes(original.id)) continue;
    assert.deepEqual(newMessages.get(original.id),original,'non-target private message preserved');
  }
  for(const original of before.results) {
    if(original.month_start === '2026-11-01' && ['janggi','photo_ttang'].includes(original.game)) continue;
    const current = after.results.find(row => row.month_start===original.month_start && row.game===original.game);
    if(original.month_start === '2026-11-01') {
      assert.deepEqual(without(current,'captured_at'),without(original,'captured_at'),
        'other November recipients, scores and coupon links remain unchanged');
      assert.equal(current.captured_at,after.archives.find(row=>row.month_start==='2026-11-01').captured_at,
        'the reconciled selection cites the actual 01:00 source snapshot');
    } else assert.deepEqual(current,original,'other months remain unchanged');
  }
  const november = new Map(after.results.filter(row => row.month_start==='2026-11-01').map(row => [row.game,row]));
  assert.equal(november.get('janggi').winner_id,users['민준이바보']);
  assert.equal(november.get('janggi').score,9); assert.equal(november.get('janggi').award_id,awards.janggi);
  assert.equal(november.get('archery').winner_id,users['쥬아']);
  assert.equal(november.get('archery').score,21); assert.equal(november.get('archery').award_id,awards.photo_ttang);
  assert.equal(november.get('photo_ttang').winner_id,users['짭잘한 바다']);
  assert.equal(november.get('photo_ttang').score,20);
  assert.equal(november.get('photo_ttang').reason,'admin_excluded');
  assert.equal(november.get('photo_ttang').award_id,null,'excluded first place does not promote a runner-up');
  assert.deepEqual(after.awards.filter(row => row.status==='awaiting_coupon').map(row => row.game).sort(),
    ['bang','chacha_rush','sacheonseong','solitaire','yut']);
  assert.equal(after.awards.filter(row => row.status==='awaiting_coupon').reduce((sum,row)=>sum+row.amount,0),25000);

  await t.test('old recipient loses both coupon and message access; the new recipient receives one unread Agit event',async () => {
    await denied(() => coupon(users['한글'],awards.janggi),/coupon_unavailable/);
    assert.equal(await objects(users['한글'],paths.janggi),0);
    for(const app of ['legacy','agit']) await denied(() => target(users['한글'],app,messages.janggi),/friend_message_unavailable/);
    for(const app of ['agit','park']) assert.ok(!(await inbox(users['한글'],app)).items.some(row => row.target_id===messages.janggi));
    assert.equal((await coupon(users['민준이바보'],awards.janggi)).game,'janggi');
    assert.equal(await objects(users['민준이바보'],paths.janggi),1);
    assert.equal((await target(users['민준이바보'],'agit',messages.janggi)).message_id,messages.janggi);
    const events = (await inbox(users['민준이바보'],'agit')).items.filter(row => row.target_id===messages.janggi);
    assert.equal(events.length,1); assert.equal(events[0].read_at,null);
    assert.ok(!(await inbox(users['민준이바보'],'park')).items.some(row => row.target_id===messages.janggi));
    assert.equal((await coupon(users['쥬아'],awards.photo_ttang)).game,'archery');
    assert.equal(await objects(users['쥬아'],paths.photo_ttang),1);
    await denied(() => coupon(users['민준이바보'],awards.photo_ttang),/coupon_unavailable/);
    const originalRead = before.reads.find(row => row.event_id==='world:message:'+messages.photo_ttang);
    assert.deepEqual(after.reads.find(row => row.event_id===originalRead.event_id),originalRead);
    assert.ok(!after.reads.some(row => row.user_id===users['한글'] && row.event_id==='world:message:'+messages.janggi));
  });
  await t.test('private audit retains originals and cannot authorize later or unrelated sent-award edits',async () => {
    assert.equal(await value('select count(*)::int value from ojjuda_rewards_internal.monthly_prize_reconciliations'),1);
    assert.equal(await value('select count(*)::int value from ojjuda_rewards_internal.award_assignment_corrections'),2);
    const journal = await value('select before_state value from ojjuda_rewards_internal.monthly_prize_reconciliations');
    assert.deepEqual(journal.results,before.results.filter(row=>row.month_start==='2026-11-01'),
      'the original 23:59 selection, including its capture time, remains in the audit');
    const audits = (await db.query('select award_before,award_after,message_before,message_after,delivery_before,delivery_after,read_markers from ojjuda_rewards_internal.award_assignment_corrections')).rows;
    for(const audit of audits) {
      assert.deepEqual(audit.award_before,oldAwards.get(audit.award_before.id));
      assert.deepEqual(audit.award_after,newAwards.get(audit.award_after.id));
      assert.deepEqual(audit.message_before,oldMessages.get(audit.message_before.id));
      assert.deepEqual(audit.message_after,newMessages.get(audit.message_after.id));
      assert.deepEqual(audit.delivery_before,oldDeliveries.get(audit.delivery_before.award_id));
      assert.deepEqual(audit.delivery_after,newDeliveries.get(audit.delivery_after.award_id));
      assert.deepEqual(audit.read_markers,before.reads.filter(row=>row.event_id==='world:message:'+audit.message_before.id),
        'the original recipient read markers remain in the private audit');
    }
    await assert.rejects(db.exec("update ojjuda_rewards_internal.award_assignment_corrections set award_before='{}'::jsonb"),/immutable/);
    await assert.rejects(db.exec('delete from ojjuda_rewards_internal.award_assignment_corrections'),/immutable/);
    await assert.rejects(db.exec("update ojjuda_rewards_internal.monthly_prize_reconciliations set after_state='{}'::jsonb"),/immutable/);
    await assert.rejects(db.exec('delete from ojjuda_rewards_internal.monthly_prize_reconciliations'),/immutable/);
    await assert.rejects(db.query("update ojjuda_rewards_internal.awards set game='unrelated' where id=$1",[awards.janggi]),/sent_award_is_immutable/);
    await assert.rejects(db.query('update ojjuda_rewards_internal.awards set recipient_id=$2 where id=$1',[awards.janggi,users['한글']]),/sent_award_is_immutable/);
    for(const role of ['anon','authenticated','service_role']) {
      await db.exec('set role '+role);
      try {
        await denied(() => db.query('select * from ojjuda_rewards_internal.award_assignment_corrections'));
        await denied(() => db.query('select * from ojjuda_rewards_internal.monthly_prize_reconciliations'));
        await denied(() => db.query('insert into ojjuda_rewards_internal.award_assignment_corrections default values'));
        await denied(() => db.query("update ojjuda_rewards_internal.awards set game='unrelated'"));
      } finally { await db.exec('reset role'); }
    }
  });
  const beforeRetry = await snapshot();
  await db.exec(migration());
  assert.deepEqual(await snapshot(),beforeRetry,'replaying the full migration changes no records or read markers');
  assert.equal(await value('select count(*)::int value from ojjuda_rewards_internal.award_assignment_corrections'),2);
});

test('an ineligible replacement winner aborts the complete correction transaction',async t => {
  const f = await createRewardFixture(t);
  await f.db.query("insert into ojjuda_rewards_internal.excluded_users values($1,'synthetic exclusion',now())",[f.users['민준이바보']]);
  const before = await f.snapshot();
  await assert.rejects(f.db.exec(migration()),/excluded|eligib|recipient|precondition/i);
  await f.db.exec('rollback');
  assert.deepEqual(await f.snapshot(),before,'no partial coupon move, award queue, message or source-archive change');
  assert.equal(await f.value("select to_regclass('ojjuda_rewards_internal.award_assignment_corrections')::text value"),null,
    'audit DDL and guard changes roll back with the rejected data change');
});

test('a 26-entry archive with an unknown game cannot authorize a financial correction',async t => {
  const f = await createRewardFixture(t);
  await f.db.exec(`update ojjuda_ranking_internal.archives
    set winners=(winners-'onecard')||jsonb_build_object('unrecognized_game',winners->'onecard')
    where month_start='2026-11-01'`);
  assert.equal(await f.value("select count(*)::int value from ojjuda_ranking_internal.archives a,jsonb_each(a.winners) e where month_start='2026-11-01'"),26);
  const before = await f.snapshot();
  await assert.rejects(f.db.exec(migration()),/archive|catalog|original/i);
  await f.db.exec('rollback');
  assert.deepEqual(await f.snapshot(),before,'catalog mismatch leaves all coupons, awards and messages untouched');
});
