const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');

test('counts unique viewers and only ordered signals, reciprocal pairs and their first chat',async t=>{
  const db=new PGlite();t.after(()=>db.close());
  await db.exec(`
    create role anon; create role authenticated;
    create schema pajang_private; create schema cron;
    create function cron.schedule(text,text,text) returns bigint language sql as 'select 1::bigint';
    create function public.is_admin() returns boolean language sql as
      $$select current_setting('test.admin',true)='yes'$$;
    create function pajang_private.require_signal_member() returns uuid language sql as
      $$select current_setting('test.owner')::uuid$$;
    create table pajang_private.people(id uuid primary key,owner_id uuid unique);
    create table pajang_private.signals(src uuid,dst uuid,at bigint,primary key(src,dst));
    create table pajang_private.messages(src uuid,dst uuid,at bigint);
  `);
  const dir=path.resolve(__dirname,'../supabase/migrations');
  const file=fs.readdirSync(dir).find(f=>f.endsWith('_pajang_answer_conversion.sql'));
  await db.exec(fs.readFileSync(path.join(dir,file),'utf8'));
  const ids=Array.from({length:8},(_,i)=>'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'));
  for(const id of ids)await db.query('insert into pajang_private.people values($1,$1)',[id]);
  const record=(id)=>db.query('select public.pajang_record_answer_view($1)',[id]);
  const report=async()=>(await db.query('select public.admin_pajang_answer_conversion() v')).rows[0].v;
  await db.exec("set role authenticated");
  await assert.rejects(report(),{code:'42501'});
  await db.query("select set_config('test.owner',$1,false)",[ids[0]]);
  await db.exec(`set request.headers='{"dnt":"1"}'`);await record(ids[0]);
  await db.exec(`set request.headers='{}'`);await record(ids[1]);
  await db.exec("set test.admin='yes'");assert.equal((await report()).readers,0);
  await record(ids[0]);await record(ids[0]);assert.equal((await report()).readers,1);
  await db.exec("reset role");
  for(const id of ids.slice(1,5))await db.query(`insert into pajang_private.answer_read_days
    values((now() at time zone 'Asia/Seoul')::date,$1,100)`,[id]);
  await db.query('update pajang_private.answer_read_days set first_at=100 where person=$1',[ids[0]]);
  for(const [a,b,at] of [[0,5,110],[5,0,120],[1,6,109],[2,7,111],[7,2,89],[3,6,75],[4,7,110],[7,4,111]])
    await db.query('insert into pajang_private.signals values($1,$2,$3)',[ids[a],ids[b],at]);
  for(const [a,b,at] of [[5,0,125],[4,7,80],[7,4,130],[2,6,150]])
    await db.query('insert into pajang_private.messages values($1,$2,$3)',[ids[a],ids[b],at]);
  const {readers,senders,matched,chatted}=await report();
  assert.deepEqual([readers,senders,matched,chatted],[5,4,3,1]);
  await db.exec("set role anon");
  await assert.rejects(record(ids[0]),{code:'42501'});
  await assert.rejects(report(),{code:'42501'});
});
