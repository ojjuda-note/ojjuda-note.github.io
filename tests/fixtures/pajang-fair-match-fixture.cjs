const fs=require('node:fs');
const path=require('node:path');
const base=require('./pajang-assessment-fixture.cjs');
const root=path.resolve(__dirname,'../..');
const migrations=path.join(root,'supabase/migrations');
const read=suffix=>fs.readFileSync(path.join(migrations,fs.readdirSync(migrations).find(name=>name.endsWith(suffix))),'utf8');
const starter=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/match-starter.json'),'utf8'));
const fairMigration=read('_pajang_fair_matching.sql');
const unknownLastMigration=read('_pajang_unknown_last.sql');
async function fixture(t,prepare,{revisionLifetime=true}={}){
  const f=await base.fixture(t,{revisionLifetime:false});
  await f.db.exec(`create table pajang_private.balance_catalog(question_index integer primary key,prompt text,choices text[]);
    revoke all on pajang_private.balance_catalog from public,anon,authenticated,service_role;`);
  await f.db.exec(read('_pajang_type_chart_compatibility.sql'));
  await f.db.exec(read('_pajang_self_selected_type.sql'));
  if(prepare)await prepare(f);
  const snapshot=async()=> (await f.db.query(`select jsonb_build_object(
    'results',(select md5(coalesce(jsonb_agg(to_jsonb(r) order by r.member,r.test_id)::text,'')) from pajang_private.assessment_results r),
    'answers',(select md5(coalesce(jsonb_agg(to_jsonb(a) order by a.person,a.day,a.slot)::text,'')) from pajang_private.answers a),
    'votes',(select md5(coalesce(jsonb_agg(to_jsonb(v) order by v.member,v.day,v.slot)::text,'')) from pajang_private.balance_votes v),
    'catalog',(select md5(jsonb_agg(to_jsonb(c) order by c.test_id,c.version)::text) from pajang_private.assessment_catalog c),
    'functions',(select jsonb_agg(jsonb_build_object('name',p.proname,'hash',md5(pg_get_functiondef(p.oid))) order by p.proname)
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='pajang_assessment_internal'
      and p.proname in ('actor','write_actor','peer_allowed','score','save_result','share_result','select_type','shared_comparisons'))
    ) as snapshot`)).rows[0].snapshot;
  const before=await snapshot();
  await f.db.exec(fairMigration);
  await f.db.exec(unknownLastMigration);
  if(revisionLifetime)await f.db.exec('begin;\n'+base.revisionLifetimeMigration+'\ncommit;');
  const after=await snapshot();
  const startRead=n=>f.as(n,()=>f.call('select public.pajang_match_starter() as value'));
  const startSave=(n,answers,revision=0,share=true,expected=n)=>f.as(n,()=>f.call(
    'select public.pajang_match_starter_save($1,$2,$3,$4) as value',[base.person(expected),JSON.stringify(answers),revision,share]));
  const startDelete=(n,revision)=>f.as(n,()=>f.call('select public.pajang_match_starter_delete($1,$2) as value',[base.person(n),revision]));
  const evidence=async(n,target)=> (await f.db.query('select * from pajang_assessment_internal.answer_evidence($1) where member=$2',
    [base.person(n),base.person(target)])).rows[0];
  const catalog=(index,prompt,choices=['첫 번째 선택이에요.','두 번째 선택이에요.'])=>f.db.query(
    'insert into pajang_private.balance_catalog values($1,$2,$3)',[index,prompt,choices]);
  const selectType=(n,type,revision=0)=>f.as(n,()=>f.call('select public.pajang_assessment_type_select($1,$2,$3) as value',[base.person(n),type,revision]));
  return {...f,startRead,startSave,startDelete,evidence,catalog,selectType,before,after};
}
const starterAnswers=(length=8,index=0)=>Object.fromEntries(starter.questions.slice(0,length).map(q=>[q.id,q.options[index].id]));
module.exports={...base,fixture,starter,starterAnswers,fairMigration,unknownLastMigration};
