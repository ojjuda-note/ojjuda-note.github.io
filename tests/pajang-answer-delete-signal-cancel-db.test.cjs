const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs');
const path=require('node:path');
const migration=fs.readFileSync(path.join(__dirname,'../supabase/migrations/20261218100000_pajang_answer_delete_signal_cancel.sql'),'utf8');
const owner='00000000-0000-4000-8000-000000000001';
const member='00000000-0000-4000-8000-000000000002';
const otherOwner='00000000-0000-4000-8000-000000000003';
const peer='00000000-0000-4000-8000-000000000004';
const replacement='00000000-0000-4000-8000-000000000005';

async function fixture(t){
  const db=new PGlite();t.after(()=>db.close());
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema pajang_private; create schema pajang_assessment_internal;
    create schema ojjuda_restaurants_internal;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.owner',true),'')::uuid$$;
    create function ojjuda_restaurants_internal.require_member() returns uuid language plpgsql as $$
      begin if auth.uid() is null then raise exception 'member required' using errcode='42501'; end if; return auth.uid(); end; $$;
    create table pajang_private.people(id uuid primary key,owner_id uuid unique);
    create table pajang_private.answers(person uuid references pajang_private.people(id),day date,slot text,question_prompt text,body text,primary key(person,day,slot));
    create table pajang_private.answer_likes(person uuid,day date,slot text,foreign key(person,day,slot) references pajang_private.answers on delete cascade);
    create table pajang_private.superseded_answers(replacement_id uuid,person uuid,day date,slot text,question_prompt text,body text,primary key(replacement_id,person));
    create table pajang_private.signals(src uuid references pajang_private.people(id),dst uuid references pajang_private.people(id),day date,at bigint,note text,primary key(src,dst));
    create table pajang_private.signal_packs(enabled boolean,price int);
    create table pajang_private.signal_balances(user_id uuid primary key,paid_remaining int);
    insert into pajang_private.people values('${member}','${owner}'),('${peer}','${otherOwner}');
    insert into pajang_private.signal_balances values('${owner}',2);
    create function public.pajang_member(text default 'state',jsonb default '{}') returns jsonb language sql as $$
      select jsonb_build_object('authenticated',true,'me',jsonb_build_object('id',id)) from pajang_private.people where owner_id=auth.uid()
    $$;
    create function pajang_private.signal_quota(p_user uuid,p_day date) returns jsonb language sql stable as $$select '{}'::jsonb$$;
    create function pajang_private.member_before_current_replacement(text,jsonb) returns bigint language plpgsql as $$
    declare mine pajang_private.people; today date:=current_date; lim bigint;
    begin
      select * into mine from pajang_private.people where owner_id=auth.uid();
      if (select count(*) from pajang_private.signals where src=mine.id and day=today)>=3 then null; end if;
      select count(*) into lim from pajang_private.signals where src=mine.id and day=today;
      return lim;
    end; $$;
  `);
  const pair='perform pg_advisory_xact_lock(hashtextextended(least(actor,p_peer)::text||greatest(actor,p_peer)::text,126));';
  const count='(select count(*) from pajang_private.signals where src=actor and day=today)';
  // Model the exact live quota fragments without importing unrelated private matching code.
  for(const [signature,n,lock] of [
    ['public.pajang_balance_signal(p_peer uuid,date,text,text)',2,true],
    ['public.pajang_intro_signal(p_peer uuid,text)',2,true],
    ['public.pajang_match_signal(p_peer uuid,text,integer)',2,true],
    ['pajang_assessment_internal.send_signal(p_person uuid,p_peer uuid,text)',1,true],
    ['public.pajang_balance_feed(text,text,text,integer,text)',1,false]
  ]){
    await db.exec(`create function ${signature} returns bigint language plpgsql as $$
      declare actor uuid:='${member}'; today date:=current_date; begin
        ${lock?pair:''}
        ${n===2?'if '+count+'>=3 then null; end if;':''}
        return ${count}; end; $$;`);
  }
  await db.exec(`
    create function public.pajang_answer_feed(jsonb) returns bigint language plpgsql as $$
      declare viewer uuid:='${member}'; today date:=current_date; available bigint; begin
      select greatest(0,3-count(*)) into available from pajang_private.signals where src=viewer and day=today; return available; end; $$;
    create function public.pajang_discovery_feed(jsonb,text,text,text) returns bigint language plpgsql as $$
      declare viewer pajang_private.people; today date:=current_date; available bigint; begin
      select * into viewer from pajang_private.people where id='${member}';
      select greatest(0,3-count(*)) into available from pajang_private.signals where src=viewer.id and day=today; return available; end; $$;
    create function pajang_private.balance_state(p_actor uuid,p_day date) returns bigint language sql as $$
      select (select count(*) from pajang_private.signals
        where src=p_actor and day=(now() at time zone 'Asia/Seoul')::date)
    $$;
    create function pajang_private.balance_state(p_actor uuid,p_day date,p_slot text) returns bigint language sql as $$
      select (select count(*) from pajang_private.signals
        where src=p_actor and day=(now() at time zone 'Asia/Seoul')::date)
        + (select count(*) from pajang_private.signals
          where src=p_actor and day=(now() at time zone 'Asia/Seoul')::date)
    $$;
  `);
  await db.exec(migration);
  const value=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
  const as=async(id,run)=>{await db.query("select set_config('test.owner',$1,false)",[id]);await db.exec('set role authenticated');try{return await run();}finally{await db.exec('reset role');}};
  return {db,value,as};
}
test('member can delete only the exact own active or replaced answer; likes cascade',async t=>{
  const {db,value,as}=await fixture(t);
  await db.exec(`insert into pajang_private.answers values
    ('${member}','2026-12-17','am','질문','내 답변'),('${peer}','2026-12-17','am','질문','다른 답변');
    insert into pajang_private.answer_likes values('${member}','2026-12-17','am');
    insert into pajang_private.superseded_answers values('${replacement}','${member}','2026-12-17','am','이전 질문','이전 답변');`);
  const remove=(id,body,question='질문',rep=null)=>value('select public.pajang_answer_delete($1,$2,$3,$4,$5,$6)',[id,'2026-12-17','am',question,body,rep]);
  await assert.rejects(()=>as(otherOwner,()=>remove(member,'내 답변')),e=>e.code==='42501');
  await assert.rejects(()=>as(owner,()=>remove(member,'오래된 답변')),e=>e.code==='PT409');
  await as(owner,()=>remove(member,'이전 답변','이전 질문',replacement));
  assert.equal(await value('select count(*) from pajang_private.superseded_answers'),0);
  assert.equal(await value('select count(*) from pajang_private.answers'),2);
  await as(owner,()=>remove(member,'내 답변'));
  assert.equal(await value('select count(*) from pajang_private.answers'),1);
  assert.equal(await value('select count(*) from pajang_private.answer_likes'),0);
  assert.equal(await value(`select has_function_privilege('anon','public.pajang_answer_delete(uuid,date,text,text,text,uuid)','execute')`),false);
});
test('cancellation is owner-scoped, stale-safe, idempotent, and cannot restore the quota or break a match',async t=>{
  const {db,value,as}=await fixture(t);
  const insert=(a,b,stamp)=>db.query("insert into pajang_private.signals values($1,$2,(now() at time zone 'Asia/Seoul')::date,$3,'synthetic')",[a,b,stamp]);
  await insert(member,peer,101);
  const cancel=(id,peerId,stamp)=>value('select public.pajang_signal_cancel($1,$2,$3)',[id,peerId,stamp]);
  const quota=()=>value("select pajang_private.signal_quota($1,(now() at time zone 'Asia/Seoul')::date)",[owner]);
  const before=await quota();
  await assert.rejects(()=>as(otherOwner,()=>cancel(member,peer,101)),e=>e.code==='42501');
  await assert.rejects(()=>as(owner,()=>cancel(member,peer,999)),e=>e.code==='PT409');
  await as(owner,()=>cancel(member,peer,101));
  await as(owner,()=>cancel(member,peer,101));
  assert.equal(await value('select count(*) from pajang_private.signals'),0);
  assert.equal(await value('select used from pajang_private.cancelled_signal_usage'),1);
  assert.deepEqual(await quota(),before);
  await insert(member,peer,102);await insert(peer,member,103);
  await assert.rejects(()=>as(owner,()=>cancel(member,peer,102)),e=>e.code==='PT409');
  assert.equal(await value('select count(*) from pajang_private.signals'),2);
  assert.equal(await value(`select has_function_privilege('anon','public.pajang_signal_cancel(uuid,uuid,bigint)','execute')`),false);
  assert.equal(await value(`select has_table_privilege('authenticated','pajang_private.cancelled_signal_usage','select')`),false);
});
