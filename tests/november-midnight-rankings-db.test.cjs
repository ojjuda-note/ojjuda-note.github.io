const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {test} = require('node:test');
const {createFixture,installYutRankings,read,definition} = require('./monthly-game-rankings-fixture.cjs');
const root = path.join(__dirname,'..');
const files = fs.readdirSync(path.join(root,'supabase/migrations'));
const bySuffix = suffix => read(files.find(name=>name.endsWith(suffix)));
const migration = bySuffix('_restore_november_midnight_rankings.sql');
const withClock = sql=>sql.replace(/\b(?:clock_timestamp|statement_timestamp|now)\(\)/g,'fixture.clock()');
const core = fs.readFileSync(path.join(root,'supabase/scripts/rewards/rewards_core.sql'),'utf8');
const delivery = fs.readFileSync(path.join(root,'supabase/scripts/rewards/rewards_message_delivery.sql'),'utf8');
const rewardTable = (source,name)=>source.match(new RegExp('create table ojjuda_rewards_internal\\.'+name+' \\([\\s\\S]*?\\n\\);'))[0];

test('November is frozen from all 26 actual game candidates at midnight without changing prizes or old archives',async t=>{
 const {db,clock,claim,actor}=await createFixture();
 t.after(()=>db.close());
 const value=async(sql,args=[])=>(await db.query(sql,args)).rows[0].value;
 // Use the real production candidate dispatchers and catalogs, including the
 // game-specific precedence rules, rather than a stubbed list of 26 winners.
 await db.exec(`alter table public.user_private add column coins integer not null default 77;
  create schema ojjuda_arcade_internal;create schema ojjuda_matgo_internal;
  create table ojjuda_matgo_internal.rooms(host_id uuid,code text,status text);
  create table fixture.friends(a uuid,b uuid);
  create function public.is_friend(uuid,uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from fixture.friends where (a=$1 and b=$2) or (a=$2 and b=$1))$$;
  grant usage on schema ojjuda_arcade_internal,ojjuda_poker_internal to authenticated;
  create function ojjuda_poker_internal.arcade_rooms() returns jsonb language sql as $$select '{"ok":true,"rooms":[]}'::jsonb$$;
  create function ojjuda_bang_internal.arcade_rooms() returns jsonb language sql as $$select '{"ok":true,"rooms":[]}'::jsonb$$;
  grant execute on function ojjuda_poker_internal.arcade_rooms(),ojjuda_bang_internal.arcade_rooms() to authenticated;`);
 for(const name of ['20261009062933_arcade_friend_invites.sql','20261010134600_arcade_invite_popup.sql',
  '20261018081035_tank_friend_invites.sql','20261031123556_roulette_multiplayer_core.sql',
  '20261031123640_roulette_arcade_integration.sql','20261031130843_roulette_ranking_dispatch.sql'])await db.exec(read(name));
 await db.exec(`create schema ojjuda_note_internal;
  create table ojjuda_note_internal.spend_requests(request_id uuid primary key,user_id uuid,kind text,coins integer,result jsonb);`);
 await db.exec(definition(read('20261022121120_game_ranking_criteria.sql'),'public.guest_game_ranking'));
 for(const suffix of ['_archery_event_ammunition.sql','_archery_fresh_start.sql','_archery_timed_coach_pricing.sql',
  '_archery_120_stage_range.sql','_archery_records_reset_v3.sql','_archery_basic_coach.sql','_archery_220_stage_range.sql','_archery_single_launch.sql'])await db.exec(bySuffix(suffix));
 const limit=await value("select pg_get_functiondef('ojjuda_guest_internal.score_limit(text)'::regprocedure) value");
 await db.exec(limit.replace(/when\s+'mines'/i,"WHEN 'solitaire' THEN 299999999 WHEN 'mines'"));
 await db.exec(bySuffix('_solitaire_monthly_catalog.sql'));
 await db.exec(bySuffix('_chacha_rush_monthly_catalog.sql'));
 await installYutRankings(db);
 await db.exec('create sequence ojjuda_arcade_internal.rooms_room_no_seq start 1001');
 for(const name of files.filter(name=>/_onecard_.*\.sql$/.test(name)).sort())await db.exec(read(name));
 const funcs=await db.query(`select pg_get_functiondef(p.oid) definition from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in('ojjuda_roulette_internal','ojjuda_ranking_internal','ojjuda_arcade_internal','ojjuda_guest_internal','ojjuda_archery_internal','ojjuda_onecard_internal')`);
 for(const row of funcs.rows)if(withClock(row.definition)!==row.definition)await db.exec(withClock(row.definition));
 const jua=randomUUID(),bada=randomUUID(),janggiWinner=randomUUID(),paid=randomUUID(),viewer=randomUUID(),minor=randomUUID(),op=randomUUID(),anonymous=randomUUID();
 for(const [id,nick,birth] of [[jua,'쥬아'],[bada,'바다'],[janggiWinner,'장기 원래 1위'],[paid,'당시 지급자'],[viewer,'조회 회원'],[minor,'미성년','2015-01-01'],[op,'ojjuda'],[anonymous,'익명 계정']])await actor(id,nick,birth);
 await db.query('insert into public.user_private(user_id) select unnest($1::uuid[])',[[jua,bada,janggiWinner,paid,viewer,minor,op,anonymous]]);
 await db.query('update auth.users set is_anonymous=true where id=$1',[anonymous]);
 await clock('2026-12-02T17:00:00Z');await claim(viewer);
 const gameIds=await value('select ojjuda_ranking_internal.catalog() value');
 assert.equal(gameIds.length,26);
 const score=(id,game,points,time='2026-11-15T00:00:00Z')=>db.query('insert into public.game_scores values($1,$2,$3,$4)',[id,game,points,time]);
 for(const game of ['mole','runner','stacker','breakout','screw_box','screw_flat','saetbyeol','mines','chacha_rush'])await score(jua,game,10);
 await score(jua,'sacheonseong_15',1);await score(bada,'sacheonseong_14',1000);
 await score(jua,'solitaire',299999880);
 // The exact first instant belongs to November; the exact last instant does not.
 await score(jua,'runner',500,'2026-10-31T15:00:00Z');
 await score(bada,'runner',900,'2026-11-30T15:00:00Z');
 const practice=(id,game,level,i)=>db.query('insert into ojjuda_game_internal.practice_results values($1,$2,$3,$4,\'win\',$5)',
  [id,randomUUID(),game,level,`2026-11-15T00:${String(i).padStart(2,'0')}:00Z`]);
 for(const game of ['chess','carom4'])await practice(jua,game,'hard',1);
 for(let i=1;i<=9;i++)await practice(janggiWinner,'janggi','hard',i);
 for(let i=1;i<=10;i++)await practice(paid,'janggi','easy',i);
 const round=(game,points,opponents=null)=>db.query(`insert into ojjuda_guest_internal.round_records
  (game,actor_key,user_id,round_id,value,source,achieved_at,opponents)
  values($1,'member:'||$2,$2::uuid,$3,$4,'solo','2026-11-15T00:01:00Z',$5)`,[game,jua,randomUUID(),points,opponents]);
 await round('tank',1,5);
 for(const game of ['tour','yut','ttang'])await round(game,1);
 for(const game of ['matgo','poker'])await round(game,100);
 await db.query("insert into ojjuda_bang_internal.results values($1,$2,true,'2026-11-15T00:01:00Z')",[randomUUID(),jua]);
 await db.query("insert into ojjuda_onecard_internal.results values($1,1,$2,true,'multiplayer','2026-11-15T00:01:00Z')",[randomUUID(),jua]);
 for(const [id,count] of [[jua,18],[bada,20]])for(let i=1;i<=count;i++){
  const at=id===bada&&i>17?`2026-11-30T15:${String((i-18)*20).padStart(2,'0')}:00Z`:`2026-11-15T01:${String(i).padStart(2,'0')}:00Z`;
  await db.query("insert into ojjuda_ranking_internal.picture_clears values('photo_ttang','member:'||$1,$1::uuid,null,$2,'2026-11-01',$3)",[id,String(i),at]);
 }
 await db.query("insert into ojjuda_ranking_internal.picture_clears values('spot','member:'||$1,$1::uuid,null,'1','2026-11-01','2026-11-15T01:00:00Z')",[jua]);
 const room=randomUUID(),rid=randomUUID();
 await db.query("insert into ojjuda_roulette_internal.rooms(id,code,host_id) values($1,'ABCDEF12',$2)",[room,jua]);
 await db.query("insert into ojjuda_roulette_internal.rounds(id,room_id,round_no,number,started_at,duration_ms,variation) values($1,$2,1,17,'2026-11-15T00:00:00Z',20000,0.4)",[rid,room]);
 await db.query(`insert into ojjuda_roulette_internal.entries(round_id,room_id,user_id,bets,stake,gross,fee,payout,net,abandoned,settled_at)
  values($1,$2,$3,'{"n17":100}',100,1000,10,990,890,false,'2026-11-15T00:01:00Z')`,[rid,room,jua]);
 await db.query('insert into ojjuda_archery_internal.accounts(user_id) select unnest($1::uuid[])',[[jua,bada]]);
 for(const [id,stage,points] of [[jua,2,30],[bada,1,50]])await db.query(`insert into ojjuda_archery_internal.runs
  (user_id,stage,score,cleared,started_at,completed_at) values($1,$2,$3,true,'2026-11-15T00:00:00Z','2026-11-15T00:01:00Z')`,[id,stage,points]);
 assert.equal(await value("select ojjuda_ranking_internal.close_month('2026-11-01') value"),true);
 const original=await value("select winners value from ojjuda_ranking_internal.archives where month_start='2026-11-01'");
 assert.equal(original.photo_ttang.nick,'바다');assert.equal(original.photo_ttang.score,20);
 assert.equal(Object.values(original).filter(Boolean).length,26);
 await db.query(`insert into ojjuda_ranking_internal.archives(month_start,starts_at,ends_at,winners,has_records)
  values('2026-10-01',ojjuda_ranking_internal.month_start('2026-10-01'),ojjuda_ranking_internal.month_start('2026-11-01'),$1,true)`,[original]);
 await db.exec(withClock(bySuffix('_use_midnight_game_ranking_months.sql')));

 await db.exec(`create schema ojjuda_rewards_internal;
  create table ojjuda_note_internal.friend_messages(id uuid primary key);
  ${rewardTable(core,'awards')}
  ${rewardTable(core,'monthly_results')}
  alter table ojjuda_rewards_internal.awards add column delivery_channel text not null default 'private_message';
  ${rewardTable(delivery,'coupon_deliveries')}
  create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('is_anonymous',false)$$;
  ${definition(read('20261129011532_member_only_arcade_rankings.sql'),'public.community_game_monthly_history')}
  revoke execute on function public.community_game_monthly_history(text[],date) from public,anon;
  grant execute on function public.community_game_monthly_history(text[],date) to authenticated;`);
 for(const month of ['2026-10-01','2026-11-01']){
  const award=randomUUID(),message=randomUUID();
  await db.query('insert into ojjuda_note_internal.friend_messages values($1)',[message]);
  await db.query(`insert into ojjuda_rewards_internal.awards
   (id,award_key,kind,recipient_id,recipient_phone_hash,amount,game,month_start,status,sent_at,provider_receipt)
   values($1,$2,'monthly_game',$3,'fixture-hash',5000,'janggi',$4,'sent','2026-12-01T08:00:00Z',$5)`,[award,'fixture:'+award,paid,month,'message:'+message]);
  await db.query("insert into ojjuda_rewards_internal.monthly_results values($1,'janggi',$2,'당시 지급자',1,'2026-11-30T14:59:00Z',$3,'sent')",[month,paid,award]);
  await db.query(`insert into ojjuda_rewards_internal.coupon_deliveries
   (award_id,sender_id,storage_path,coupon_fingerprint,title,expires_on,message_id)
   values($1,$2,$3,$4,'Fixture coupon','2027-12-31',$5)`,[award,op,'fixture/'+award,'fixture:'+award,message]);
 }
 await db.exec(withClock(bySuffix('_publish_past_rankings_from_prize_selection.sql')));
 const history=(month='2026-11-01',requested=gameIds)=>value('select public.community_game_monthly_history($1,$2) value',[requested,month]);
 const ledger=()=>value(`select jsonb_build_object(
  'archives',(select jsonb_agg(to_jsonb(x) order by month_start) from ojjuda_ranking_internal.archives x),
  'results',(select jsonb_agg(to_jsonb(x) order by month_start,game) from ojjuda_rewards_internal.monthly_results x),
  'awards',(select jsonb_agg(to_jsonb(x) order by id) from ojjuda_rewards_internal.awards x),
  'receipts',(select jsonb_agg(to_jsonb(x) order by award_id) from ojjuda_rewards_internal.coupon_deliveries x),
  'economy',(select jsonb_agg(to_jsonb(x)) from fixture.economy x),
  'decemberPictures',(select jsonb_agg(to_jsonb(x) order by actor_key,stage_key) from ojjuda_ranking_internal.picture_clears x where month_start='2026-12-01')) value`);
 const protectedFunctions=()=>db.query(`select p.oid::regprocedure::text signature,pg_get_functiondef(p.oid) definition,p.proacl::text acl
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in('public','ojjuda_rewards_internal','ojjuda_ranking_internal') and not(n.nspname='ojjuda_ranking_internal' and p.proname='history') order by 1`).then(result=>result.rows);
 const oldLedger=await ledger(),oldFunctions=await protectedFunctions(),oldOctober=await history('2026-10-01'),oldCurrent=await history(null,['runner','photo_ttang']);
 assert.equal((await history()).leaders.janggi.score,1,'reproduces the replaced prize-recipient display');
 await db.exec(withClock(migration));
 const frozen=await value("select to_jsonb(x) value from ojjuda_ranking_internal.archive_corrections x where month_start='2026-11-01'");

 await t.test('restores original game winners, exact midnight bounds and complete game metadata',async()=>{
  const result=await history();
  assert.equal(Object.keys(result.leaders).length,26);assert.equal(result.pending,false);
  assert.equal(result.leaders.photo_ttang.nick,'쥬아');assert.equal(result.leaders.photo_ttang.score,18);
  assert.equal(result.leaders.janggi.nick,'장기 원래 1위');assert.equal(result.leaders.janggi.score,9);assert.equal(result.leaders.janggi.difficulty,'hard');
  assert.equal(result.leaders.archery.nick,'쥬아');assert.equal(result.leaders.archery.stage,2);assert.equal(result.leaders.archery.score,30);
  assert.equal(result.leaders.sacheonseong.stage,15);assert.equal(result.leaders.tank.opponents,5);
  assert.equal(result.leaders.billiards.variant,'carom4');
  assert.equal(result.leaders.runner.score,500,'first November instant included; December midnight 900 excluded');
  assert.equal(Date.parse(result.startsAt),Date.parse('2026-10-31T15:00:00Z'));
  assert.equal(Date.parse(result.endsAt),Date.parse('2026-11-30T15:00:00Z'));
  assert.ok(Object.values(result.leaders).every(row=>!row.manualDisplay&&!row.rewardStatus));
  assert.equal(await value("select source_archive_digest=md5(to_jsonb(a)::text) value from ojjuda_ranking_internal.archive_corrections c join ojjuda_ranking_internal.archives a using(month_start)"),true);
  assert.deepEqual(await ledger(),oldLedger);assert.deepEqual(await protectedFunctions(),oldFunctions);
  assert.deepEqual(await history('2026-10-01'),oldOctober);assert.deepEqual(await history(null,['runner','photo_ttang']),oldCurrent);
 });
 await t.test('uses the frozen correction on replay and never falls back to fabricated or current results',async()=>{
  await score(paid,'runner',1500,'2026-11-20T00:00:00Z');
  assert.equal((await history()).leaders.runner.score,500);
  await db.exec(withClock(migration));
  assert.deepEqual(await value("select to_jsonb(x) value from ojjuda_ranking_internal.archive_corrections x where month_start='2026-11-01'"),frozen);
  assert.equal(await value('select count(*)::int value from ojjuda_ranking_internal.archive_corrections'),1);
  await db.exec('begin');
  try{
   await db.exec("delete from ojjuda_ranking_internal.archive_corrections where month_start='2026-11-01'");
   const pending=await history();assert.equal(pending.pending,true);assert.deepEqual(pending.leaders,{});
  }finally{await db.exec('rollback');}
  assert.deepEqual(await ledger(),oldLedger);
 });
 await t.test('keeps private records, actor-aware visibility, adult access and account guards',async()=>{
  await claim(jua);assert.equal((await history()).leaders.archery.me,true);
  await claim(viewer);await db.query('insert into fixture.blocks values($1,$2)',[viewer,jua]);
  assert.equal((await history('2026-11-01',['tank'])).leaders.tank,null,'hidden winner is not replaced');
  await db.exec('delete from fixture.blocks');
  await db.query("update public.user_private set banned_until='2099-01-01Z' where user_id=$1",[janggiWinner]);
  assert.equal((await history('2026-11-01',['janggi'])).leaders.janggi,null);
  await db.query('update public.user_private set banned_until=null where user_id=$1',[janggiWinner]);
  await claim(minor);const filtered=await history();for(const game of ['photo_ttang','matgo','poker','roulette'])assert.equal(Object.hasOwn(filtered.leaders,game),false);
  await claim(viewer);await db.exec('set role authenticated');
  const visible=await history();assert.equal(visible.leaders.janggi.score,9);
  assert.ok(!JSON.stringify(visible).includes('_userId')&&!JSON.stringify(visible).includes(janggiWinner));
  await assert.rejects(db.query('select * from ojjuda_ranking_internal.archive_corrections'),/permission denied/);
  await assert.rejects(db.query("update ojjuda_ranking_internal.archive_corrections set winners='{}'"),/permission denied/);
  await claim(null);await assert.rejects(history(),/member_required/);
  await claim(anonymous);await assert.rejects(history(),/not_signed_in/);
  await db.exec('set role anon');await assert.rejects(history(),/permission denied/);
  await db.exec('reset role');await claim(viewer);
 });
});
