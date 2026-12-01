const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {test} = require('node:test');
const {createFixture,installYutRankings,read,definition} = require('./monthly-game-rankings-fixture.cjs');
const root = path.join(__dirname,'..');
const files = fs.readdirSync(path.join(root,'supabase/migrations'));
const bySuffix = suffix => read(files.find(name=>name.endsWith(suffix)));
const correction = bySuffix('_restore_november_midnight_rankings.sql');
const migration = bySuffix('_restore_one_am_ranking_months.sql');
const withClock = sql=>sql.replace(/\b(?:clock_timestamp|statement_timestamp|now)\(\)/g,'fixture.clock()');
const executable=withClock(migration).replace("if exists(select 1 from pg_extension where extname='pg_cron') then",'if true then');
const core = fs.readFileSync(path.join(root,'supabase/scripts/rewards/rewards_core.sql'),'utf8');
const delivery = fs.readFileSync(path.join(root,'supabase/scripts/rewards/rewards_message_delivery.sql'),'utf8');
const rewardTable = (source,name)=>source.match(new RegExp('create table ojjuda_rewards_internal\\.'+name+' \\([\\s\\S]*?\\n\\);'))[0];

test('one-am restoration returns all original archives and removes only audited midnight copies',async t=>{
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
 for(const game of ['chess','carom4'])await practice(game==='chess'?bada:jua,game,'hard',1);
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
 await db.exec(withClock(correction));
 const frozen=await value("select to_jsonb(x) value from ojjuda_ranking_internal.archive_corrections x where month_start='2026-11-01'");

 // Preserve one genuine post-01:00 December completion and an exact-boundary
 // score alongside the three copied photo rows that must stop counting.
 await db.query("insert into ojjuda_ranking_internal.picture_clears values('photo_ttang','member:'||$1,$1::uuid,null,'35','2026-12-01','2026-11-30T16:15:00Z')",[bada]);
 await score(jua,'runner',123,'2026-11-30T16:00:00Z');
 await db.query(`insert into ojjuda_photo_internal.game_clears
  select user_id,'2026-12-01',stage_key,achieved_at from ojjuda_ranking_internal.picture_clears
  where game='photo_ttang' and month_start='2026-11-01' and achieved_at>='2026-11-30T15:00:00Z'`);
 await db.exec(`create schema cron;create table cron.job(jobname text primary key,schedule text,command text);
  create function cron.schedule(p_name text,p_schedule text,p_command text) returns bigint language plpgsql as $$begin
   insert into cron.job values(p_name,p_schedule,p_command) on conflict(jobname) do update set schedule=excluded.schedule,command=excluded.command;
   return 1;end;$$;
  insert into cron.job values('ojjuda_game_monthly_archive','0 15 $ * *','select ojjuda_ranking_internal.close_due_months();'),
   ('ojjuda_game_monthly_archive_catchup','5 * * * *','select ojjuda_ranking_internal.close_due_months();'),
   ('ojjuda_month_end_reward_snapshot','10 * * * *','select ojjuda_rewards_internal.capture_month_end();');
  ${rewardTable(core,'policy')}
  ${withClock(definition(bySuffix('_select_monthly_rewards_from_archived_rankings.sql'),'ojjuda_rewards_internal.capture_month_end'))}
 `);
 const immutable=()=>value(`select jsonb_build_object(
  'archives',(select jsonb_agg(to_jsonb(x) order by month_start) from ojjuda_ranking_internal.archives x),
  'correction',(select jsonb_agg(to_jsonb(x) order by month_start) from ojjuda_ranking_internal.archive_corrections x),
  'oldPictures',(select jsonb_agg(to_jsonb(x) order by month_start,game,actor_key,stage_key) from ojjuda_ranking_internal.picture_clears x where month_start<'2026-12-01'),
  'sourcePictures',(select jsonb_agg(to_jsonb(x) order by user_id,month_start,stage_key) from ojjuda_photo_internal.game_clears x),
  'scores',(select jsonb_agg(to_jsonb(x) order by user_id,game,score,created_at) from public.game_scores x),
  'results',(select jsonb_agg(to_jsonb(x) order by month_start,game) from ojjuda_rewards_internal.monthly_results x),
  'awards',(select jsonb_agg(to_jsonb(x) order by id) from ojjuda_rewards_internal.awards x),
  'receipts',(select jsonb_agg(to_jsonb(x) order by award_id) from ojjuda_rewards_internal.coupon_deliveries x),
  'economy',(select jsonb_agg(to_jsonb(x)) from fixture.economy x),
  'otherJobs',(select jsonb_agg(to_jsonb(x) order by jobname) from cron.job x where jobname<>'ojjuda_game_monthly_archive')) value`);
 const stableFunctions=()=>db.query(`select p.oid::regprocedure::text signature,pg_get_functiondef(p.oid) definition,p.proacl::text acl
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in('public','ojjuda_rewards_internal','ojjuda_ranking_internal')
   and not(n.nspname='ojjuda_ranking_internal' and p.proname in('history','month_key','month_start')) order by 1`).then(r=>r.rows);
 const copiedBefore=await value("select jsonb_agg(to_jsonb(x) order by stage_key) value from ojjuda_ranking_internal.picture_clears x where month_start='2026-12-01' and achieved_at<'2026-11-30T16:00:00Z'");
 const before=await immutable(),functionsBefore=await stableFunctions();

 await t.test('fails atomically if a copy differs from its original or an extra invalid row appears',async()=>{
  await db.exec('begin');
  try{
   await db.query("update ojjuda_ranking_internal.picture_clears set achieved_at='2026-11-30T15:55:00Z' where month_start='2026-12-01' and actor_key='member:'||$1 and stage_key='18'",[bada]);
   await assert.rejects(db.exec(executable),/midnight_copy_original_mismatch/);
  }finally{await db.exec('rollback');}
  await db.exec('begin');
  try{
   await db.query("insert into ojjuda_ranking_internal.picture_clears values('photo_ttang','member:'||$1,$1::uuid,null,'36','2026-12-01','2026-11-30T15:10:00Z')",[bada]);
   await assert.rejects(db.exec(executable),/expected_three_midnight_picture_copies/);
  }finally{await db.exec('rollback');}
  assert.deepEqual(await immutable(),before);
  assert.equal(await value("select to_regclass('ojjuda_ranking_internal.midnight_picture_copy_removals')::text value"),null,'failed repair leaves no partial audit or helper changes');
 });

 await db.exec(executable);
 await t.test('restores every original archive and preserves financial records and real December completions',async()=>{
  const result=await history();
  const expected=await value('select ojjuda_ranking_internal.visible_winners($1,$2,$3) value',[original,gameIds,viewer]);
  assert.deepEqual(result.leaders,expected);assert.equal(Object.keys(result.leaders).length,26);
  assert.equal(result.leaders.photo_ttang.nick,'바다');assert.equal(result.leaders.photo_ttang.score,20);
  assert.equal(result.leaders.chess.nick,'바다');assert.equal(result.leaders.chess.score,1);
  assert.equal(result.leaders.janggi.score,9);assert.equal(result.leaders.archery.stage,2);
  assert.equal(result.leaders.runner.score,900,'original 01:00 archive is authoritative');
  assert.equal(Date.parse(result.startsAt),Date.parse('2026-10-31T16:00:00Z'));
  assert.equal(Date.parse(result.endsAt),Date.parse('2026-11-30T16:00:00Z'));
  assert.ok(Object.values(result.leaders).every(x=>!x.manualDisplay&&!x.rewardStatus));
  assert.deepEqual((await history('2026-10-01')).leaders,expected,'October also reads its original archive, independent of payment overlays');
  assert.deepEqual(await immutable(),before);assert.deepEqual(await stableFunctions(),functionsBefore);
  const current=await history(null,['runner','photo_ttang']);
  assert.equal(current.leaders.runner.score,123);assert.equal(current.leaders.photo_ttang.score,1);
  assert.equal(await value("select count(*)::int value from ojjuda_ranking_internal.picture_clears where month_start='2026-12-01'"),1);
  assert.deepEqual(await value('select jsonb_agg(row_before order by stage_key) value from ojjuda_ranking_internal.midnight_picture_copy_removals'),copiedBefore);
  assert.equal(await value(`select bool_and(to_jsonb(jsonb_populate_record(null::ojjuda_ranking_internal.picture_clears,row_before))=row_before) value
   from ojjuda_ranking_internal.midnight_picture_copy_removals`),true,'typed rows can be reconstructed exactly from the private undo audit');
  const audit=await value('select jsonb_agg(to_jsonb(x) order by stage_key) value from ojjuda_ranking_internal.midnight_picture_copy_removals x');
  await db.exec(executable);
  assert.deepEqual(await value('select jsonb_agg(to_jsonb(x) order by stage_key) value from ojjuda_ranking_internal.midnight_picture_copy_removals x'),audit);
  assert.deepEqual(await immutable(),before,'replay changes no source or ledger');
  // Neither correction nor prize data may become a fallback for a missing archive.
  await db.exec('begin');
  try{
   await db.exec("delete from ojjuda_ranking_internal.archives where month_start='2026-11-01'");
   const pending=await history();assert.equal(pending.pending,true);assert.deepEqual(pending.leaders,{});
  }finally{await db.exec('rollback');}
 });

 await t.test('shares exact 00:00/01:00 and leap-day boundaries with future archive rewards',async()=>{
  for(const [time,month] of [
   ['2026-10-31T15:00:00Z','2026-10-01'],['2026-10-31T15:59:59.999999Z','2026-10-01'],['2026-10-31T16:00:00Z','2026-11-01'],
   ['2026-11-30T15:00:00Z','2026-11-01'],['2026-11-30T15:59:59.999999Z','2026-11-01'],['2026-11-30T16:00:00Z','2026-12-01'],
   ['2026-12-31T15:59:59.999999Z','2026-12-01'],['2026-12-31T16:00:00Z','2027-01-01'],['2028-02-29T16:00:00Z','2028-03-01']])
   assert.equal(await value('select ojjuda_ranking_internal.month_key($1)::text value',[time]),month);
  assert.equal(await value("select schedule value from cron.job where jobname='ojjuda_game_monthly_archive'"),'0 16 $ * *');
  await clock('2026-12-31T15:59:59.999999Z');
  const early=await value('select ojjuda_rewards_internal.capture_month_end() value');
  assert.equal(early.skipped,'month_not_closed');assert.equal(Date.parse(early.cutoff),Date.parse('2026-12-31T16:00:00Z'));
  await clock('2026-12-31T16:00:00Z');
  assert.equal((await value('select ojjuda_rewards_internal.capture_month_end() value')).skipped,'archive_pending');
  assert.deepEqual(await immutable(),before,'neither early nor archive-pending capture changes prizes');
  await clock('2026-12-02T17:00:00Z');
 });

 await t.test('preserves account visibility and rejects direct access to the private undo rows',async()=>{
  await claim(bada);assert.equal((await history()).leaders.photo_ttang.me,true);
  await claim(viewer);await db.query('insert into fixture.blocks values($1,$2)',[viewer,jua]);
  assert.equal((await history('2026-11-01',['tank'])).leaders.tank,null);
  await db.exec('delete from fixture.blocks');
  await db.query("update public.user_private set banned_until='2099-01-01Z' where user_id=$1",[bada]);
  assert.equal((await history('2026-11-01',['photo_ttang'])).leaders.photo_ttang,null);
  await db.query('update public.user_private set banned_until=null where user_id=$1',[bada]);
  await claim(minor);assert.equal(Object.hasOwn((await history()).leaders,'photo_ttang'),false);
  await claim(viewer);await db.exec('set role authenticated');
  for(const role of ['authenticated','service_role']){
   await db.exec('set role '+role);
   await assert.rejects(db.query('select * from ojjuda_ranking_internal.midnight_picture_copy_removals'),/permission denied/);
  }
  await db.exec('set role authenticated');
  const result=await history();for(const secret of ['_userId',bada,jua,'row_before','original_row','source_archive_digest'])assert.ok(!JSON.stringify(result).includes(secret));
  await claim(null);await assert.rejects(history(),/member_required/);
  await db.exec('set role anon');await assert.rejects(history(),/permission denied/);
  await db.exec('reset role');await claim(viewer);
 });

 await t.test('late first-hour retries stay in November while a real post-01:00 replay can count in December',async()=>{
  await db.exec('alter table public.photo_stages add column created_at timestamptz');
  await db.exec(withClock(read('20261117235500_picture_clear_completion_times.sql')));
  await claim(bada);
  const record=(time)=>value('select public.record_photo_ttang_clear_at($1,$2,$3) value',['18',time,bada]);
  const previous=await record('2026-11-30T15:00:00Z');assert.equal(previous.previous_period,true);
  assert.equal(await value("select count(*)::int value from ojjuda_ranking_internal.picture_clears where month_start='2026-12-01'"),1);
  assert.equal((await record('2026-11-30T16:00:00Z')).previous_period,false);
  assert.equal(await value("select count(*)::int value from ojjuda_ranking_internal.picture_clears where month_start='2026-12-01'"),2);
  await record('2026-11-30T16:00:00Z');
  assert.equal(await value("select count(*)::int value from ojjuda_ranking_internal.picture_clears where month_start='2026-12-01'"),2,'retry remains deduplicated');
  assert.equal((await history()).leaders.photo_ttang.score,20,'all retries leave the archived November winner frozen');
 });
});

