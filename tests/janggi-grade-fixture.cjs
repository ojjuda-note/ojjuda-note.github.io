const {randomUUID}=require('node:crypto');
const {createFixture,definition,read}=require('./monthly-game-rankings-fixture.cjs');

async function gradeFixture(){
 const {db,actor,claim}=await createFixture();
 try {
  const old=read('20261005053032_current_game_win_streaks.sql');
  await db.exec(`alter table ojjuda_game_internal.practice_results add primary key(user_id,round_id),alter column created_at set default clock_timestamp(),
   add constraint practice_results_difficulty_check check(difficulty in ('easy','normal','hard'));
   grant usage on schema ojjuda_game_internal to authenticated;
   alter table public.user_private add column coins integer not null default 0;
   create schema ojjuda_note_internal;
   create table ojjuda_note_internal.spend_requests(request_id uuid primary key,user_id uuid,kind text,coins int,result jsonb);`);
  await db.exec(definition(old,'ojjuda_game_internal.record_practice_game_result'));
  await db.exec(definition(old,'public.record_practice_game_result'));
  await db.exec(read('20261115105216_janggi_difficulty_streaks.sql'));
  await db.exec(read('20261128145249_janggi_paid_move_hints.sql'));
  const a=randomUUID(),b=randomUUID();
  await actor(a,'grade-a');await actor(b,'grade-b');
  const one=async(sql,params=[])=> (await db.query(sql,params)).rows[0]?.v;
  const record=(outcome,grade,round=randomUUID(),owner=a)=>one(
   'select public.record_janggi_grade_result($1,$2,$3,$4) v',[owner,round,outcome,grade]);
  const get=(owner=a)=>one('select public.get_janggi_grade($1) v',[owner]);
  const paid=randomUUID();
  await db.query("insert into ojjuda_note_internal.spend_requests values($1,$2,'janggi_round_hints',100,'{}')",[paid,a]);
  await db.exec(read('20270101155422_retire_janggi_round_hints.sql'));
  await db.exec('begin;'+read('20270101171641_janggi_grade_progress.sql')+'commit;');
  return {db,claim,a,b,one,record,get,paid};
 }catch(error){await db.close();throw error}
}
module.exports={gradeFixture};
