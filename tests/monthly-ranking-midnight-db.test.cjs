const assert=require('node:assert/strict');
const {test}=require('node:test');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const {createFixture,definition,read}=require('./monthly-game-rankings-fixture.cjs');
const name=fs.readdirSync(path.join(__dirname,'../supabase/migrations')).find(x=>x.endsWith('_use_midnight_game_ranking_months.sql'));
const migration=read(name);
// PGlite has no pg_cron extension. Keep the actual scheduling call and exercise
// it through a small named-job adapter; only extension detection is replaced.
const executable=migration.replace("if exists(select 1 from pg_extension where extname='pg_cron') then",'if true then');

test('midnight migration restores December records while preserving old ledgers',async t=>{
 const {db,actor,claim,clock}=await createFixture();t.after(()=>db.close());
 const value=async(sql,args=[])=> (await db.query(sql,args)).rows[0].value;
 const member=randomUUID(),minor=randomUUID();await actor(member,'December player');await actor(minor,'Minor','2015-01-01');
 await claim(member);await clock('2026-12-01T08:00:00Z');
 // The shared fixture predates Chacha. Add its shipped score cap/catalog entry
 // without replacing any ranking-period or candidate calculation being tested.
 const cap=await value("select pg_get_functiondef('ojjuda_guest_internal.score_limit(text)'::regprocedure) value");
 await db.exec(cap.replace(/when\s+'mole'\s+then/i,"when 'chacha_rush' then 1999999999 when 'mole' then"));
 const catalog=await value("select pg_get_functiondef('ojjuda_ranking_internal.catalog()'::regprocedure) value");
 await db.exec(catalog.replace("'bang'","'chacha_rush','bang'"));
 await db.exec(`create schema cron;create table cron.job(jobname text primary key,schedule text,command text);
  create function cron.schedule(p_name text,p_schedule text,p_command text) returns bigint language plpgsql as $$begin
   insert into cron.job values(p_name,p_schedule,p_command) on conflict(jobname) do update set schedule=excluded.schedule,command=excluded.command;
   return 1;end;$$;
  insert into cron.job values('ojjuda_game_monthly_archive','0 16 $ * *','select ojjuda_ranking_internal.close_due_months();'),
   ('ojjuda_game_monthly_archive_catchup','5 * * * *','select ojjuda_ranking_internal.close_due_months();'),
   ('ojjuda_month_end_reward_snapshot','59 14 * * *','select fixture.reward_snapshot();');
  create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('is_anonymous',false)$$;
  ${definition(read('20261129011532_member_only_arcade_rankings.sql'),'public.community_game_monthly_history')}
  revoke execute on function public.community_game_monthly_history(text[],date) from public,anon;
  grant execute on function public.community_game_monthly_history(text[],date) to authenticated,service_role;
 `);
 for(const month of ['2026-10-01','2026-11-01'])await db.query(`insert into ojjuda_ranking_internal.archives(month_start,starts_at,ends_at,winners,has_records)
  values($1,ojjuda_ranking_internal.month_start($1),ojjuda_ranking_internal.month_start(($1::date+interval '1 month')::date),'{"photo_ttang":{"nick":"frozen","score":20}}',true)`,[month]);
 // Same affected-source pattern as the production audit: eight score events,
 // one Bang result and three photo completions between midnight and 01:00.
 const scoreEvents=[['chacha_rush',41],['chacha_rush',42],['mole',21],['mole',22],['mole',23],['mole',24],['runner',11],['stacker',31]];
 for(const [game,score] of scoreEvents)await db.query("insert into public.game_scores values($1,$2,$3,'2026-11-30T15:10:00Z')",[member,game,score]);
 await db.query("insert into public.game_scores values($1,'runner',999,'2026-11-30T14:59:59.999999Z')",[member]);
 await db.query("insert into ojjuda_bang_internal.results values($1,$2,true,'2026-11-30T15:20:00Z')",[randomUUID(),member]);
 for(const [stage,at] of [['1','2026-11-30T15:05:00Z'],['2','2026-11-30T15:10:00Z'],['3','2026-11-30T15:20:00Z']]){
  await db.query("insert into ojjuda_ranking_internal.picture_clears values('photo_ttang','member:'||$1::text,$1::uuid,null,$2,'2026-11-01',$3)",[member,stage,at]);
  await db.query("insert into ojjuda_photo_internal.game_clears values($1,'2026-12-01',$2,$3)",[member,stage,at]);
 }
 const snapshot=()=>value(`select jsonb_build_object(
  'archives',(select jsonb_agg(to_jsonb(x) order by month_start) from ojjuda_ranking_internal.archives x),
  'scores',(select jsonb_agg(to_jsonb(x) order by game,score,created_at) from public.game_scores x),
  'bang',(select jsonb_agg(to_jsonb(x) order by room_id) from ojjuda_bang_internal.results x),
  'calendar',(select jsonb_agg(to_jsonb(x) order by stage_key) from ojjuda_photo_internal.game_clears x),
  'old_picture',(select jsonb_agg(to_jsonb(x) order by game,actor_key,stage_key) from ojjuda_ranking_internal.picture_clears x where month_start<'2026-12-01'),
  'old_peaks',(select jsonb_agg(to_jsonb(x) order by game,guest_hash) from ojjuda_ranking_internal.guest_peaks x where month_start<'2026-12-01'),
  'economy',(select jsonb_agg(to_jsonb(x)) from fixture.economy x),
  'other_jobs',(select jsonb_agg(to_jsonb(x) order by jobname) from cron.job x where jobname<>'ojjuda_game_monthly_archive')) value`);
 const protections=()=>db.query(`select n.nspname,c.relname,c.relacl::text,c.relrowsecurity
  from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in('ojjuda_ranking_internal','ojjuda_guest_internal','ojjuda_photo_internal') and c.relkind='r' order by 1,2`).then(r=>r.rows);
 const before=await snapshot(),acl=await protections();
 await db.exec(executable);
 await t.test('includes all 12 first-hour events in December and copies exactly three photo rows',async()=>{
  assert.equal(await value("select count(*)::int value from public.game_scores where created_at>=ojjuda_ranking_internal.month_start('2026-12-01')"),8);
  const expected={chacha_rush:42,mole:24,runner:11,stacker:31,bang:1,photo_ttang:3};
  for(const [game,score] of Object.entries(expected)){
   const rows=await value('select ojjuda_ranking_internal.current_rows($1)::jsonb value',[game]);
   assert.equal(rows.find(r=>r.me)?.score,score,game);
  }
  assert.equal(await value("select count(*)::int value from ojjuda_ranking_internal.picture_clears where month_start='2026-12-01'"),3);
  assert.deepEqual(await snapshot(),before,'archives, old buckets, timestamps, economy and reward cron remain identical');
  assert.deepEqual(await protections(),acl,'no grants or RLS policies are changed');
  const repaired=await value("select jsonb_agg(to_jsonb(x) order by game,actor_key,stage_key) value from ojjuda_ranking_internal.picture_clears x where month_start='2026-12-01'");
  await db.exec(executable);
  assert.deepEqual(await value("select jsonb_agg(to_jsonb(x) order by game,actor_key,stage_key) value from ojjuda_ranking_internal.picture_clears x where month_start='2026-12-01'"),repaired,'retry is idempotent');
  assert.deepEqual(await snapshot(),before);
 });
 await t.test('uses exact Korea midnight for current periods and month-end archive scheduling',async()=>{
  await db.exec("set timezone='America/Los_Angeles'");
  for(const [time,month] of [['2026-11-30T14:59:59.999999Z','2026-11-01'],['2026-11-30T15:00:00Z','2026-12-01'],['2026-12-31T15:00:00Z','2027-01-01'],['2028-02-29T15:00:00Z','2028-03-01']])
   assert.equal(await value('select ojjuda_ranking_internal.month_key($1)::text value',[time]),month);
  assert.equal(Date.parse(await value("select ojjuda_ranking_internal.month_start('2026-12-01') value")),Date.parse('2026-11-30T15:00:00Z'));
  await clock('2026-11-30T15:00:00Z');
  const current=await value("select public.community_game_monthly_history(array['runner'],null) value");
  assert.equal(current.month,'2026-12');assert.equal(current.closed,false);
  assert.equal(Date.parse(current.startsAt),Date.parse('2026-11-30T15:00:00Z'));
  assert.equal(await value("select schedule value from cron.job where jobname='ojjuda_game_monthly_archive'"),'0 15 $ * *');
  await clock('2026-12-01T08:00:00Z');
  await db.exec(`insert into ojjuda_ranking_internal.archives values('2026-12-01','2026-11-30T15:00:00Z','2026-12-31T15:00:00Z','2027-01-01T00:00:00Z','{}',false)`);
  await assert.rejects(db.exec("update ojjuda_ranking_internal.archives set starts_at='2026-11-30T16:00:00Z' where month_start='2026-12-01'"),/archives_check/);
  await assert.rejects(db.exec("insert into ojjuda_ranking_internal.guest_peaks values('2026-12-01','runner',repeat('f',64),1,'2026-12-31T15:00:00Z')"),/guest_peaks_check/);
 });
 await t.test('keeps membership, adult access and private source protection',async()=>{
  await db.exec('set role anon');
  await assert.rejects(db.query("select public.community_game_monthly_history(array['runner'],null)"),/permission denied/);
  await db.exec('reset role');await claim(null);await db.exec('set role authenticated');
  await assert.rejects(db.query("select public.community_game_monthly_history(array['runner'],null)"),/member_required/);
  await db.exec('reset role');await claim(minor);await db.exec('set role authenticated');
  const result=await value("select public.community_game_monthly_history(array['runner','photo_ttang'],null) value");
  assert.equal(Object.hasOwn(result.leaders,'photo_ttang'),false);
  await assert.rejects(db.query('select * from ojjuda_ranking_internal.picture_clears'),/permission denied/);
  await db.exec('reset role');
 });
});

test('repair uses real daily evidence and preserves stronger scores, tie times and distinct stages',async t=>{
 const {db,actor}=await createFixture();t.after(()=>db.close());
 const member=randomUUID();await actor(member,'Member');
 const hashes=['a','b','c'].map(c=>c.repeat(64));
 // A lower first-hour score did not beat November's peak; the exact daily best
 // proves its December value. Existing December peaks must not be downgraded.
 for(const [i,oldScore,oldAt,dailyScore,current] of [[0,900,'2026-11-20T00:00:00Z',50,null],[1,50,'2026-11-30T15:10:00Z',50,100],[2,50,'2026-11-30T15:10:00Z',50,50]]){
  await db.query("insert into ojjuda_ranking_internal.guest_peaks values('2026-11-01','runner',$1,$2,$3)",[hashes[i],oldScore,oldAt]);
  await db.query("insert into ojjuda_guest_internal.scores values('2026-12-01','runner',$1,$2,'2026-11-30T15:10:00Z','2026-11-30T15:10:00Z',$3,$2)",[hashes[i],dailyScore,randomUUID()]);
  if(current!==null)await db.query("insert into ojjuda_ranking_internal.guest_peaks values('2026-12-01','runner',$1,$2,'2026-11-30T16:10:00Z')",[hashes[i],current]);
 }
 // November already contained stage 1, so the first-hour completion survived
 // only in its calendar ledger. A later December duplicate also already exists.
 await db.query("insert into ojjuda_ranking_internal.picture_clears values('photo_ttang','member:'||$1::text,$1::uuid,null,'1','2026-11-01','2026-11-20T00:00:00Z')",[member]);
 await db.query("insert into ojjuda_ranking_internal.picture_clears values('photo_ttang','member:'||$1::text,$1::uuid,null,'1','2026-12-01','2026-11-30T16:10:00Z')",[member]);
 await db.query("insert into ojjuda_photo_internal.game_clears values($1,'2026-12-01','1','2026-11-30T15:10:00Z')",[member]);
 const original=(await db.query("select * from ojjuda_ranking_internal.guest_peaks where month_start='2026-11-01' order by guest_hash")).rows;
 await db.exec(migration);
 const rows=(await db.query("select score,achieved_at from ojjuda_ranking_internal.guest_peaks where month_start='2026-12-01' order by guest_hash")).rows;
 assert.deepEqual(rows.map(r=>r.score),[50,100,50]);
 assert.deepEqual(rows.map(r=>new Date(r.achieved_at).toISOString()),['2026-11-30T15:10:00.000Z','2026-11-30T16:10:00.000Z','2026-11-30T15:10:00.000Z']);
 assert.deepEqual((await db.query("select * from ojjuda_ranking_internal.guest_peaks where month_start='2026-11-01' order by guest_hash")).rows,original);
 const picture=(await db.query("select achieved_at from ojjuda_ranking_internal.picture_clears where month_start='2026-12-01'")).rows;
 assert.equal(picture.length,1);assert.equal(new Date(picture[0].achieved_at).toISOString(),'2026-11-30T15:10:00.000Z');
 await db.exec(migration);
 assert.deepEqual((await db.query("select score,achieved_at from ojjuda_ranking_internal.guest_peaks where month_start='2026-12-01' order by guest_hash")).rows,rows);
});
