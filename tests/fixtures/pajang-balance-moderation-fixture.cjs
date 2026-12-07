const fs=require('node:fs');
const path=require('node:path');
const {fixture:windowFixture,adult,adult2,person}=require('./pajang-two-windows-fixture.cjs');
const directory=path.join(__dirname,'../../supabase/migrations');
const read=name=>fs.readFileSync(path.join(directory,name),'utf8');
const admin='10000000-0000-4000-8000-000000000009';
const account=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');

// Install an unchanged historical function alongside the current two-window
// functions. Replaying its entire old migration would also restore old RPCs.
function definition(sql,name){
  const expression=new RegExp(`create(?: or replace)? function ${name.replaceAll('.','\\.')}\\(`,'i');
  const start=sql.search(expression);
  if(start<0)throw new Error(`Missing fixture function ${name}`);
  const tail=sql.slice(start);
  const delimiter=tail.match(/\bas\s+(\$\w*\$)/i);
  const bodyStart=delimiter.index+delimiter[0].length;
  const end=tail.indexOf(delimiter[1]+';',bodyStart)+delimiter[1].length+1;
  return tail.slice(0,end).replace(/^create function/i,'create or replace function');
}

async function fixture(t){
  const db=await windowFixture(t);
  const value=async(sql,args=[])=> (await db.query(sql,args)).rows[0]?.value;
  await db.exec(`
    drop view pajang_private.visible_answers;
    drop table ojjuda_admin_internal.pajang_answer_moderation;
    create table pajang_private.messages(id uuid primary key,src uuid,dst uuid,body text,at bigint);
    create schema ojjuda_trash_internal;
    create table ojjuda_trash_internal.access_log(
      id bigint generated always as identity primary key,admin_id uuid not null,item_ids text[] not null);
    create table public.app_admins(user_id uuid primary key);
    create table public.admin_log(id bigint generated always as identity primary key,
      admin_id uuid,action text,target text,detail jsonb);
    create function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$
      select case when current_setting('test.null_admin',true)='true' then null
        else exists(select from public.app_admins where user_id=auth.uid()) end $$;
    insert into auth.users(id) values('${admin}'),('${account(3)}'),('${account(4)}');
    insert into public.app_admins values('${admin}');
    grant usage on schema auth to anon,authenticated,service_role;
    insert into pajang_private.people(id,owner_id,name,region,interest)
      values('${person(3)}','${account(3)}','건너뜀','서울특별시','book'),
        ('${person(4)}','${account(4)}','선택회원','서울특별시','book');
    create function public.pajang_moderation_test_now() returns timestamptz language sql stable as $$
      select coalesce(nullif(current_setting('test.now',true),''),'2026-12-01 04:00:00+00')::timestamptz $$;
  `);
  const original=read('20261119002758_pajang_admin_moderation.sql');
  // The shared fixture already uses the current visible-answer readers; install
  // the real original moderation schema/API without replaying its old read patch.
  await db.exec(original.slice(0,original.indexOf('-- Preserve deployed publication-window')));
  await db.exec(original.slice(original.indexOf('create function ojjuda_admin_internal.pajang_require_admin')));
  const balance=read('20261130210000_pajang_balance_365.sql');
  for(const name of ['pajang_private.balance_actor','pajang_private.balance_state'])
    await db.exec(definition(balance,name));
  await db.exec(read('20261130230000_pajang_intros.sql'));
  const matches=read('20261130234000_pajang_match_percent.sql');
  for(const name of ['pajang_private.balance_match_rows','pajang_private.intro_page','public.pajang_intros_list',
    'public.pajang_match_people','pajang_private.recent_member','public.pajang_match_signal','public.pajang_match_of'])
    await db.exec(definition(matches,name));
  // Fixed Seoul time keeps the real 11/30 mixed window in the public period.
  for(const row of (await db.query(`select p.oid::regprocedure::text as signature,pg_get_functiondef(p.oid) as body
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in ('pajang_private','public','ojjuda_admin_internal') and p.prokind='f'
      and p.proname<>'pajang_moderation_test_now'`)).rows){
    const body=row.body.replaceAll('clock_timestamp()','public.pajang_moderation_test_now()')
      .replace(/\bnow\(\)/g,'public.pajang_moderation_test_now()');
    if(body!==row.body)await db.exec(body);
  }
  await db.exec(`
    revoke all on all tables in schema pajang_private,ojjuda_admin_internal,ojjuda_trash_internal
      from public,anon,authenticated,service_role;
    revoke all on all functions in schema pajang_private from public,anon,authenticated,service_role;
    revoke all on function public.pajang_match_people(text,text,integer,integer),
      public.pajang_match_signal(uuid,text,integer),public.pajang_match_of(uuid)
      from public,anon,authenticated,service_role;
    grant execute on function public.pajang_match_people(text,text,integer,integer),
      public.pajang_match_signal(uuid,text,integer),public.pajang_match_of(uuid) to authenticated;
    -- A new private table/view must remain private even if the installation has
    -- permissive defaults. The migration explicitly revokes these inherited ACLs.
    alter default privileges grant all on tables to anon,authenticated,service_role;
    alter default privileges grant execute on functions to anon,authenticated,service_role;
  `);
  const as=async(actor,run,role='authenticated')=>{
    await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify(actor?{sub:actor}:{})]);
    await db.exec(`set role ${role}`);
    try{return await run();}finally{await db.exec('reset role');}
  };
  const rpc=(name,args=[])=>value(`select ${name}(${args.map((_,i)=>`$${i+1}`).join(',')}) as value`,args);
  return {db,value,as,rpc,read,admin,adult,adult2,person,account};
}
module.exports={fixture};
