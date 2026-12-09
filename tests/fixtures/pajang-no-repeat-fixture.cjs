const fs=require('node:fs');
const path=require('node:path');
const {fixture:moderationFixture}=require('./pajang-balance-moderation-fixture.cjs');
const root=path.resolve(__dirname,'../..');
const directory=path.join(root,'supabase/migrations');
const read=suffix=>fs.readFileSync(path.join(directory,
  fs.readdirSync(directory).find(name=>name.endsWith(suffix))),'utf8');
const clock=sql=>sql.replaceAll('clock_timestamp()','public.pajang_moderation_test_now()')
  .replace(/\bnow\(\)/g,'public.pajang_moderation_test_now()');
function definition(sql,name){
  const start=sql.search(new RegExp(`create(?: or replace)? function ${name.replaceAll('.','\\.')}\\(`,'i'));
  if(start<0)throw Error('Missing fixture function '+name);
  const tail=sql.slice(start),delimiter=tail.match(/\bas\s+(\$\w*\$)/i);
  const end=tail.indexOf(delimiter[1]+';',delimiter.index+delimiter[0].length)+delimiter[1].length+1;
  return tail.slice(0,end).replace(/^create function/i,'create or replace function');
}
function releaseSQL(){
  const names=fs.readdirSync(directory).filter(name=>name.endsWith('_pajang_questions_no_repeat.sql'));
  if(names.length!==1)throw Error('Expected exactly one Pajang no-repeat migration');
  return fs.readFileSync(path.join(directory,names[0]),'utf8');
}
function localReleaseSQL(){
  // PGlite cannot load pg_cron. Keep its real schedule call and record that call
  // in the local cron stand-in; remove only the extension-availability guard.
  return clock(releaseSQL()).replace(/if not exists\(select from pg_extension where extname='pg_cron'\) then\s*raise exception 'pg_cron is required for Pajang question replenishment';\s*end if;/,'');
}

async function fixture(t,{apply=true,seedMixed=true}={}){
  const f=await moderationFixture(t),{db,value,as,rpc,admin}=f;
  const timings=[];
  async function measure(stage,run){
    const started=performance.now();
    try{return await run();}
    finally{
      const timing={stage,ms:Math.round(performance.now()-started)};timings.push(timing);
      if(process.env.PAJANG_TEST_TIMINGS==='1')process.stderr.write(JSON.stringify(timing)+'\n');
    }
  }
  await db.exec(`
    create function public.pajang_deletion_transaction_now() returns timestamptz language sql stable as $$
      select public.pajang_moderation_test_now() $$;
    create sequence pajang_private.admin_question_id start with 1000000;
    alter table pajang_private.question_edits alter column delivery_id
      set default nextval('pajang_private.admin_question_id');
    create schema cron;
    create table cron.job(jobid bigint generated always as identity primary key,jobname text unique,schedule text,command text);
    create function cron.schedule(job_name text,job_schedule text,job_command text) returns bigint
      language plpgsql as $$ declare result bigint; begin
        insert into cron.job(jobname,schedule,command) values(job_name,job_schedule,job_command)
        on conflict(jobname) do update set schedule=excluded.schedule,command=excluded.command
        returning jobid into result; return result; end $$;
  `);
  // The production 732 ordinary + 72 relationship rotation, without copying any
  // production account/answer data. The old two-window selector is real SQL.
  const personality=JSON.parse(read('_pajang_personality_questions.sql').split('$catalog$')[1]);
  const relationships=['relationship-attraction-dates.json','relationship-contact-affection.json','relationship-conflict-values.json']
    .flatMap(file=>JSON.parse(fs.readFileSync(path.join(root,'features/pajang/content',file),'utf8')))
    .sort((a,b)=>a.id-b.id).map((row,index)=>({...row,ordinal:index+1}));
  await db.exec('delete from pajang_private.personality_question_catalog; delete from pajang_private.relationship_question_catalog;');
  await db.query(`insert into pajang_private.personality_question_catalog(id,ordinal,category,prompt,occasion,edition,turn,samples)
    select id,ordinal,category,prompt,occasion,edition,turn,samples from jsonb_to_recordset($1)
      as q(id integer,ordinal integer,category text,prompt text,occasion text,edition smallint,turn smallint,samples text[])`,[JSON.stringify(personality)]);
  await db.query(`insert into pajang_private.relationship_question_catalog(id,ordinal,category,prompt,samples)
    select id,ordinal,category,prompt,samples from jsonb_to_recordset($1)
      as q(id integer,ordinal integer,category text,prompt text,samples text[])`,[JSON.stringify(relationships)]);
  // Pre-11/22 snapshots also need the original legacy catalog. These are public
  // repository question seeds, not member records.
  for(const name of fs.readdirSync(directory).filter(name=>/^2026111709010[1-8]_pajang_/.test(name)).sort())
    await db.exec(fs.readFileSync(path.join(directory,name),'utf8'));
  const legacySchema=read('_pajang_question_catalog.sql');
  await db.exec(legacySchema.slice(legacySchema.indexOf('create table pajang_private.lunar_festivals')));
  await db.exec(definition(read('_pajang_question_delivery.sql'),'pajang_private.question_occasion'));
  const old=read('_pajang_admin_question_catalog.sql');
  await db.exec(definition(old,'pajang_private.default_question_for_window'));
  await db.exec(clock(old.slice(old.indexOf('create function ojjuda_admin_internal.pajang_question_list'))));
  for(const suffix of ['_pajang_admin_balance_catalog.sql','_pajang_balance_moderation.sql',
    '_pajang_balance_question_deletion.sql','_pajang_admin_catalog_page_loading.sql',
    '_pajang_public_question.sql','_pajang_next_question_preview.sql'])await db.exec(clock(read(suffix)));
  // The shared fixture supplies a minimal member transport. Supply the real
  // window metadata the unchanged next-question RPC consumes, while keeping
  // its membership decision in the existing balance_actor fixture function.
  await db.exec(`create or replace function public.pajang_member(p_action text default 'state',p_data jsonb default '{}'::jsonb)
    returns jsonb language plpgsql stable security definer set search_path='' as $$
    declare actor uuid:=pajang_private.balance_actor(); w record;
    begin
      select * into w from pajang_private.answer_window(public.pajang_moderation_test_now());
      return jsonb_build_object('day',w.day,'slot',w.slot,'nextAt',w.next_at,'joined',true,
        'me',jsonb_build_object('id',actor),'question',pajang_private.question_for_window(w.day,w.slot));
    end $$;`);
  const at=instant=>db.query("select set_config('test.now',$1,false)",[instant]);
  await at('2026-12-10T01:00:00Z');
  const question=(day,slot)=>value('select pajang_private.question_for_window($1,$2) as value',[day,slot]);
  if(seedMixed){
    // A real historical mixed-window shape with entirely synthetic members and
    // answers. It predates the insert guard, so seed it as a historical import.
    await db.exec('alter table pajang_private.answers disable trigger answers_question_guard;');
    for(const [slot,owner,prompt] of [['am',f.person(1),personality.find(q=>q.id===20001).prompt],
      ['pm',f.person(2),relationships[0].prompt]]){
      await db.query(`insert into pajang_private.answers(person,day,slot,body,at,question_prompt,archived,publication_window_days)
        values($1,'2026-11-30',$2,$3,$4,$5,true,365)`,[owner,slot,'이전에 남긴 '+slot+' 답변',
        Date.parse(slot==='am'?'2026-11-30T01:00:00Z':'2026-11-30T04:00:00Z'),prompt]);
      await db.query(`insert into pajang_private.question_window_history(day,slot,question)
        values('2026-11-30',$1,$2)`,[slot,{kind:'question',q:[prompt],answers:['첫 생각','다른 생각','나머지 생각']}]);
    }
    await db.exec('alter table pajang_private.answers enable trigger answers_question_guard;');
  }
  const snapshot=()=>value(`select jsonb_build_object(
    'answers',(select coalesce(jsonb_agg(to_jsonb(a) order by a.day,a.slot,a.person),'[]') from pajang_private.answers a),
    'votes',(select coalesce(jsonb_agg(to_jsonb(v) order by v.day,v.slot,v.member),'[]') from pajang_private.balance_votes v),
    'history',(select coalesce(jsonb_agg(to_jsonb(h) order by h.day,h.slot),'[]') from pajang_private.question_window_history h)
  ) as value`);
  const baseline={snapshot:await snapshot(),november:await question('2026-11-27','pm'),
    current:await question('2026-12-10','am'),preview:await question('2026-12-10','pm'),
    nextDay:await question('2026-12-11','am')};
  const applyRelease=()=>measure('apply-release',()=>db.exec(localReleaseSQL()));
  if(apply)await applyRelease();
  let key=100;
  const write=(action,id,revision,prompt,samples=['첫 번째 생각','두 번째 생각','세 번째 생각'],day=null,slot=null,creationKey)=>
    measure('admin-'+action,()=>as(admin,()=>rpc('public.admin_pajang_question_write',[
      action,id,revision,prompt,samples,day,slot,creationKey??'40000000-0000-4000-8000-'+String(++key).padStart(12,'0')])));
  const removeBalance=(index,revision=0)=>measure('admin-balance-delete',()=>as(admin,()=>rpc('public.admin_pajang_balance_question_delete',[index,revision])));
  const assigned=(day,slot,kind)=>value('select pajang_private.assigned_question($1,$2,$3) as value',[day,slot,kind]);
  const replenish=(rebuild=false)=>measure('replenish-'+rebuild,()=>value('select pajang_private.replenish_question_assignments($1) as value',[rebuild]));
  return {...f,at,question,assigned,write,removeBalance,replenish,baseline,snapshot,applyRelease,
    releaseSQL,personality,relationships,timings};
}
module.exports={fixture,read,clock};
