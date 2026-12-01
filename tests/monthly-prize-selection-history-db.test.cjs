const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {test} = require('node:test');
const {createFixture, definition, read} = require('./monthly-game-rankings-fixture.cjs');
const migrationName = fs.readdirSync(path.join(__dirname, '../supabase/migrations')).find(name => name.endsWith('_publish_past_rankings_from_prize_selection.sql'));
const migration = read(migrationName);
const withClock = sql => sql.replace(/\b(?:clock_timestamp|statement_timestamp|now)\(\)/g, 'fixture.clock()');
const root = path.join(__dirname, '..');
const core = fs.readFileSync(path.join(root, 'supabase/scripts/rewards/rewards_core.sql'), 'utf8');
const delivery = fs.readFileSync(path.join(root, 'supabase/scripts/rewards/rewards_message_delivery.sql'), 'utf8');
const table = (source, name) => {
  const sql = source.match(new RegExp('create table ojjuda_rewards_internal\\.' + name + ' \\([\\s\\S]*?\\n\\);'))?.[0];
  assert.ok(sql, 'real table definition exists: ' + name);
  return sql;
};

test('October/November use prize-selection scores without reusing 01:00 archive scores', async t => {
  const {db, actor, claim, clock} = await createFixture();
  t.after(() => db.close());
  const value = async (sql, args = []) => (await db.query(sql, args)).rows[0].value;
  const games = ['onecard','bang','tank','tour','yut','ttang','janggi','chess','billiards','solitaire','sacheonseong','mines','saetbyeol','mole','runner','stacker','breakout','screw_box','screw_flat','spot','archery','chacha_rush','matgo','poker','roulette','photo_ttang'];
  const paidGames = ['tank','tour','ttang','janggi','chess','billiards','mines','saetbyeol','mole','runner','stacker','breakout','spot','photo_ttang'];
  const op=randomUUID(), paid=randomUUID(), other=randomUUID(), viewer=randomUUID(), minor=randomUUID(), anonymous=randomUUID();
  await actor(op,'ojjuda');await actor(paid,'상품권 수상자');await actor(other,'다른 순위 회원');await actor(viewer,'조회 회원');
  await actor(minor,'미성년 회원','2015-01-01');await actor(anonymous,'익명 계정');
  await db.exec(`create schema ojjuda_rewards_internal;create schema ojjuda_note_internal;
    create table ojjuda_note_internal.friend_messages(id uuid primary key);
    ${table(core,'awards')}
    ${table(core,'monthly_results')}
    alter table ojjuda_rewards_internal.awards add column delivery_channel text not null default 'private_message';
    ${table(delivery,'coupon_deliveries')}
    alter table ojjuda_rewards_internal.awards enable row level security;
    alter table ojjuda_rewards_internal.monthly_results enable row level security;
    alter table ojjuda_rewards_internal.coupon_deliveries enable row level security;
    revoke all on all tables in schema ojjuda_rewards_internal from public,anon,authenticated,service_role;
    grant usage on schema ojjuda_rewards_internal to authenticated;
    create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('is_anonymous',false)$$;
    ${definition(read('20261129011532_member_only_arcade_rankings.sql'),'public.community_game_monthly_history')}
    revoke execute on function public.community_game_monthly_history(text[],date) from public,anon;
    grant execute on function public.community_game_monthly_history(text[],date) to authenticated,service_role;
  `);
  await db.query('update auth.users set is_anonymous=true where id=$1',[anonymous]);
  // History only needs the shipped catalog/access guards, not live game engines.
  await db.exec(`create or replace function ojjuda_ranking_internal.catalog() returns text[] language sql immutable set search_path='' as $$select array[${games.map(g=>"'"+g+"'").join(',')}]::text[]$$`);
  await db.exec(withClock(definition(read('20261031123640_roulette_arcade_integration.sql'),'ojjuda_ranking_internal.allowed_games')));
  const visible = withClock(definition(read('20261031123640_roulette_arcade_integration.sql'),'ojjuda_ranking_internal.visible_winners'));
  await db.exec(visible.replace("'bang','tank'","'onecard','bang','tank'"));
  const history=(month='2026-11-01',requested=games)=>value('select public.community_game_monthly_history($1,$2) value',[requested,month]);
  const archive=Object.fromEntries(games.map((game,i)=>[game,{nick:'다른 순위 회원',score:i+100,_userId:other,source:'original_record',stage:4}]));
  archive.photo_ttang={nick:'다른 순위 회원',score:20,_userId:other,source:'photo_clears'};
  archive.onecard={nick:'예전 운영자 이름',score:5,_userId:op,source:'best_streak'};
  archive.archery={nick:'ojjuda',score:900,_userId:other,source:'archery_stage_score',stage:7};
  for(const month of ['2026-10-01','2026-11-01','2026-12-01']) await db.query(`insert into ojjuda_ranking_internal.archives(month_start,starts_at,ends_at,winners,has_records)
    values($1,ojjuda_ranking_internal.month_start($1),ojjuda_ranking_internal.month_start(($1::date+interval '1 month')::date),$2,true)`,[month,archive]);
  const awards=new Map();
  const addPaid=async(month,game)=>{
    const id=randomUUID(),message=randomUUID();
    await db.query('insert into ojjuda_note_internal.friend_messages values($1)',[message]);
    await db.query(`insert into ojjuda_rewards_internal.awards(id,award_key,kind,recipient_id,recipient_phone_hash,amount,game,month_start,status,sent_at,provider_receipt)
      values($1,$2,'monthly_game',$3,'private-phone-hash',5000,$4,$5,'sent','2026-12-01T08:00:00Z',$6)`,[id,'fixture:'+id,paid,game,month,'message:'+message]);
    await db.query(`insert into ojjuda_rewards_internal.monthly_results values($1,$2,$3,'선정 당시 이름',$4,'2026-11-30T14:59:00Z',$5,'private-reason')`,[month,game,paid,game==='photo_ttang'?18:1,id]);
    await db.query(`insert into ojjuda_rewards_internal.coupon_deliveries(award_id,sender_id,storage_path,coupon_fingerprint,title,expires_on,message_id)
      values($1,$2,$3,$4,'private-title','2027-12-31',$5)`,[id,op,'private-path:'+id,'private-code:'+id,message]);
    awards.set(month+':'+game,{id,message});
  };
  for(const game of paidGames) await addPaid('2026-11-01',game);
  for(const game of ['runner','chess','photo_ttang']) await addPaid('2026-10-01',game);
  await addPaid('2026-12-01','runner');
  for(const month of ['2026-10-01','2026-11-01'])await db.query("insert into ojjuda_rewards_internal.monthly_results values($1,'onecard',$2,'ojjuda',3,'2026-11-30T14:59:00Z',null,'admin_excluded')",[month,op]);
  await clock('2026-12-02T17:00:00Z');await claim(viewer);
  await db.query("insert into public.game_scores values($1,'runner',77,'2026-12-02T16:00:00Z')",[viewer]);
  const snapshot=()=>value(`select jsonb_build_object(
    'archives',(select jsonb_agg(to_jsonb(x) order by month_start) from ojjuda_ranking_internal.archives x),
    'results',(select jsonb_agg(to_jsonb(x) order by month_start,game) from ojjuda_rewards_internal.monthly_results x),
    'awards',(select jsonb_agg(to_jsonb(x) order by id) from ojjuda_rewards_internal.awards x),
    'receipts',(select jsonb_agg(to_jsonb(x) order by award_id) from ojjuda_rewards_internal.coupon_deliveries x),
    'economy',(select jsonb_agg(to_jsonb(x)) from fixture.economy x)) value`);
  const functions=()=>db.query(`select p.oid::regprocedure::text signature,pg_get_functiondef(p.oid) definition,p.proacl::text acl
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in('public','ojjuda_rewards_internal','ojjuda_ranking_internal') and not(n.nspname='ojjuda_ranking_internal' and p.proname='history') order by 1`).then(r=>r.rows);
  const oldLedger=await snapshot(),oldFunctions=await functions(),oldCurrent=await history(null,['runner']);
  await db.exec(withClock(migration));
  await t.test('returns 14 recipients plus 12 ojjuda entries in November, and 3 plus 23 in October',async()=>{
    for(const [month,count] of [['2026-11-01',14],['2026-10-01',3]]){
      const result=await history(month),rows=Object.values(result.leaders);
      assert.equal(rows.length,26);
      assert.equal(rows.filter(x=>x?.nick==='상품권 수상자').length,count);
      assert.equal(rows.filter(x=>x?.nick==='ojjuda').length,26-count);
      for(const x of rows.filter(x=>x?.manualDisplay))assert.equal(x.score,null,'another member score is never reassigned');
      assert.equal(result.leaders.onecard.score,3,'the 23:59 operator score is used instead of its higher 01:00 score');
      assert.equal(result.leaders.onecard.source,undefined,'01:00 record details are never copied');
      assert.equal(result.leaders.archery.score,null,'a matching nickname without matching account cannot donate its score');
    }
    const result=await history();assert.equal(result.leaders.photo_ttang.score,18);
    assert.equal(result.leaders.photo_ttang.source,undefined,'different archived details never attach to the recipient');
    const serialized=JSON.stringify(result);
    for(const hidden of [op,paid,other,viewer,'_userId','rewardStatus','monthly_settlement','settlements','private-reason','private-phone-hash','private-code'])assert.ok(!serialized.includes(hidden),hidden);
  });
  await t.test('selected months remain available without an archive, and no archive score leaks into them',async()=>{
    const before=await history();
    await db.exec('begin');
    try {
      await db.exec("delete from ojjuda_ranking_internal.archives where month_start in('2026-10-01','2026-11-01')");
      assert.deepEqual(await history(),before,'selection records supply availability without reading archived winner values');
    } finally {await db.exec('rollback');}
  });
  await t.test('changes no source records, awards, receipts, other functions or current/future rankings',async()=>{
    assert.deepEqual(await snapshot(),oldLedger);assert.deepEqual(await functions(),oldFunctions);
    assert.deepEqual(await history(null,['runner']),oldCurrent);
    await clock('2027-01-02T17:00:00Z');
    const future=await history('2026-12-01',['runner']);
    assert.equal(future.leaders.runner.nick,'다른 순위 회원');
    assert.equal(future.leaders.runner.score,archive.runner.score);assert.equal(future.leaders.runner.manualDisplay,undefined);
    await clock('2026-12-02T17:00:00Z');
    assert.deepEqual(await snapshot(),oldLedger);
  });
  await t.test('requires linked sent award and authentic receipt, and tolerates deletion of the delivered message',async()=>{
    const {id,message}=awards.get('2026-11-01:janggi');
    for(const [column,bad,correct] of [['recipient_id',other,paid],['game','chess','janggi'],['month_start','2026-10-01','2026-11-01'],['kind','referral','monthly_game'],['delivery_channel','provider','private_message'],['provider_receipt','message:'+randomUUID(),'message:'+message]]){
      await db.query(`update ojjuda_rewards_internal.awards set ${column}=$2 where id=$1`,[id,bad]);
      assert.equal((await history('2026-11-01',['janggi'])).leaders.janggi.manualDisplay,true,column);
      await db.query(`update ojjuda_rewards_internal.awards set ${column}=$2 where id=$1`,[id,correct]);
    }
    await db.query("update ojjuda_rewards_internal.awards set status='blocked',sent_at=null where id=$1",[id]);
    assert.equal((await history('2026-11-01',['janggi'])).leaders.janggi.nick,'ojjuda');
    await db.query("update ojjuda_rewards_internal.awards set status='sent',sent_at='2026-12-01T08:00:00Z' where id=$1",[id]);
    await db.query("update ojjuda_rewards_internal.monthly_results set award_id=null where month_start='2026-11-01' and game='janggi'");
    assert.equal((await history('2026-11-01',['janggi'])).leaders.janggi.nick,'ojjuda');
    await db.query("update ojjuda_rewards_internal.monthly_results set award_id=$1 where month_start='2026-11-01' and game='janggi'",[id]);
    await db.query('delete from ojjuda_note_internal.friend_messages where id=$1',[message]);
    assert.equal((await history('2026-11-01',['janggi'])).leaders.janggi.nick,'상품권 수상자','receipt remains valid after message FK is cleared');
    await db.query("update ojjuda_rewards_internal.awards set provider_receipt='not-a-message' where id=$1",[id]);
    assert.equal((await history('2026-11-01',['janggi'])).leaders.janggi.nick,'ojjuda');
    await db.query('update ojjuda_rewards_internal.awards set provider_receipt=$2 where id=$1',[id,'message:'+message]);
    const receipt=(await db.query('select * from ojjuda_rewards_internal.coupon_deliveries where award_id=$1',[id])).rows[0];
    await db.query('delete from ojjuda_rewards_internal.coupon_deliveries where award_id=$1',[id]);
    assert.equal((await history('2026-11-01',['janggi'])).leaders.janggi.nick,'ojjuda','sent without receipt is insufficient');
    await db.query('insert into ojjuda_rewards_internal.coupon_deliveries select * from jsonb_populate_record(null::ojjuda_rewards_internal.coupon_deliveries,$1)',[receipt]);
  });
  await t.test('keeps account-based me, membership/adult access, bans and blocks without replacing a hidden recipient',async()=>{
    await claim(op);let result=await history();
    assert.equal(result.leaders.bang.me,true);assert.equal(result.leaders.onecard.me,true);assert.equal(result.leaders.janggi.me,false);
    await claim(paid);result=await history();assert.equal(result.leaders.janggi.me,true);assert.equal(result.leaders.bang.me,false);
    await claim(viewer);await db.query('insert into fixture.blocks values($1,$2)',[viewer,paid]);
    assert.equal((await history('2026-11-01',['tank'])).leaders.tank,null,'a hidden recipient is not changed to ojjuda');
    await db.exec('delete from fixture.blocks');await db.query('insert into fixture.blocks values($1,$2)',[viewer,op]);
    assert.equal((await history('2026-11-01',['bang'])).leaders.bang,null);
    await db.exec('delete from fixture.blocks');await db.query("insert into public.user_private values($1,'2099-01-01Z')",[op]);
    assert.equal((await history('2026-11-01',['bang'])).leaders.bang,null);
    await db.query('delete from public.user_private where user_id=$1',[op]);
    await claim(minor);result=await history();for(const game of ['photo_ttang','matgo','poker','roulette'])assert.equal(Object.hasOwn(result.leaders,game),false);
    await claim(viewer);await db.exec('set role authenticated');assert.equal((await history()).leaders.janggi.score,1);
    for(const name of ['awards','monthly_results','coupon_deliveries'])await assert.rejects(db.query('select * from ojjuda_rewards_internal.'+name),/permission denied/);
    await claim(null);await assert.rejects(history(),/member_required/);
    await claim(anonymous);await assert.rejects(history(),/not_signed_in/);
    await db.exec('set role anon');await assert.rejects(history(),/permission denied/);
    await db.exec('reset role');await claim(viewer);
    await assert.rejects(history('2026-09-01'),/month_unavailable/);await assert.rejects(history('2027-01-01'),/invalid_month/);
  });
});
