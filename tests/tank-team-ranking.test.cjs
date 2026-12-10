const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const {fixture,ids}=require('./tank-online-fixture.cjs');

(async()=>{
 const f=await fixture();
 const migrations=path.join(__dirname,'../supabase/migrations');
 const migration=fs.readFileSync(path.join(migrations,fs.readdirSync(migrations).find(n=>n.endsWith('_tank_rank_team_rounds.sql'))),'utf8');
 const enter=async(owner,mode,capacity=4)=>{
  const created=await f.call(owner,{action:'create',request_id:randomUUID(),options:{mode,teamBattle:true,title:'순위',capacity}});
  assert.ok(created.room,created.error);
  return created.room;
 };
 const scores=async room=>(await f.db.query("select user_id,value::int as value,opponents::int as opponents from ojjuda_guest_internal.round_records where round_id=$1 order by user_id",[room.id])).rows;
 const finish=(room,hp)=>{const game={...room.game,over:true,tanks:room.game.tanks.map((t,i)=>({...t,hp:hp[i]}))};
  return f.db.query("update ojjuda_tank_internal.rooms set state=$2::jsonb,status='finished',expires_at=now()+interval '24 hours' where id=$1",[room.id,JSON.stringify(game)]);
 };
 try{
  await f.db.exec(`create schema ojjuda_guest_internal;create schema ojjuda_game_internal;
   create table ojjuda_guest_internal.round_records(game text,actor_key text,user_id uuid,round_id uuid,round_no integer default 1,
    value bigint,source text,achieved_at timestamptz default now(),opponents smallint,primary key(game,actor_key,round_id,round_no));
   create function ojjuda_guest_internal.capture_tank_opponents() returns trigger language plpgsql as $$begin return new;end$$;
   create trigger round_record_tank_opponents before insert on ojjuda_guest_internal.round_records for each row when(new.game='tank') execute function ojjuda_guest_internal.capture_tank_opponents();
   create function ojjuda_game_internal.capture_ranked_round() returns trigger language plpgsql as $$begin return new;end$$;
   create trigger ranking_tank after update of status on ojjuda_tank_internal.rooms for each row execute function ojjuda_game_internal.capture_ranked_round();`);
  const old=(await f.start(ids[0],await enter(ids[0],'solo',12))).room;
  delete old.game.teams;
  await finish(old,[0,0,43,0,65,0,0,0,0,0,0,0]);
  await f.call(ids[0],{action:'leave',room_id:old.id});
  const pending=(await f.start(ids[1],await enter(ids[1],'solo'))).room;
  await f.db.exec(migration);
  assert.deepEqual(await scores(old),[{user_id:ids[0],value:1,opponents:6}]);
  assert.deepEqual(await scores(pending),[]);
  const recovered=await f.db.query("select rr.achieved_at=r.expires_at-interval '24 hours' as correct_time from ojjuda_tank_internal.rooms r join ojjuda_guest_internal.round_records rr on rr.round_id=r.id where r.id=$1",[old.id]);
  assert.equal(recovered.rows[0].correct_time,true);
  await f.db.query('select ojjuda_tank_internal.record_team_round(r,now()) from ojjuda_tank_internal.rooms r where id=$1',[old.id]);
  assert.equal((await scores(old)).length,1);
  await finish(pending,[0,100,0,70]);
  assert.deepEqual(await scores(pending),[{user_id:ids[1],value:0,opponents:2}]);

  let room=await enter(ids[2],'online');
  for(const id of ids.slice(3,6))room=(await f.join(id,room)).room;
  for(const [i,team] of [1,1,0,0].entries())room=(await f.call(ids[2+i],{action:'choose_team',room_id:room.id,version:room.version,team})).room;
  room=(await f.start(ids[2],room)).room;
  assert.deepEqual(room.rankExcluded,[]);
  await f.db.query("update ojjuda_tank_internal.rooms set rank_excluded=array[3] where id=$1",[room.id]);
  await finish(room,[0,90,0,0]);
  assert.deepEqual(await scores(room),[{user_id:ids[2],value:1,opponents:2},{user_id:ids[3],value:1,opponents:2},{user_id:ids[4],value:0,opponents:2}]);
  const local=(await f.start(ids[6],await enter(ids[6],'local'))).room;
  await finish(local,[100,0,100,0]);assert.deepEqual(await scores(local),[]);
  const draw=(await f.start(ids[7],await enter(ids[7],'solo'))).room;
  await finish(draw,[0,0,0,0]);assert.equal((await scores(draw))[0].value,0);
  console.log('PASS: team results, enemy counts, historic recovery, original finish time, deduplication and eligibility');
 }finally{await f.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
