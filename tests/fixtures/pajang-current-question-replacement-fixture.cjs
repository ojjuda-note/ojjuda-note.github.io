const fs=require('node:fs');
const path=require('node:path');
const {fixture:noRepeatFixture,read,clock}=require('./pajang-no-repeat-fixture.cjs');
const directory=path.resolve(__dirname,'../../supabase/migrations');

function releaseSQL(){
  const names=fs.readdirSync(directory).filter(name=>name.endsWith('_pajang_current_question_replacement.sql'));
  if(names.length!==1)throw Error('Expected exactly one Pajang current-question replacement migration');
  return fs.readFileSync(path.join(directory,names[0]),'utf8');
}

async function fixture(t){
  const f=await noRepeatFixture(t,{apply:false}),{db,value}=f;
  // These published repository revisions postdate the old catalog seed. Model
  // the already-deployed catalog before bootstrapping its permanent history;
  // replaying their one-off old-calendar migration after two-windows would
  // intentionally fail that migration's original-date assertions.
  const revisions=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../features/pajang/content/personality-revisions.json'),'utf8'));
  const revised=await db.query(`update pajang_private.personality_question_catalog c
    set id=r.id,category=r.category,prompt=r.prompt,samples=r.samples
    from jsonb_to_recordset($1) as r(replaces integer,id integer,category text,prompt text,samples text[])
    where c.id=r.replaces returning c.id`,[JSON.stringify(revisions)]);
  if(revised.rows.length!==revisions.length)throw Error('All deployed catalog revisions must be represented');
  f.baseline={...f.baseline,snapshot:await f.snapshot(),november:await f.question('2026-11-27','pm'),
    current:await f.question('2026-12-10','am'),preview:await f.question('2026-12-10','pm'),
    nextDay:await f.question('2026-12-11','am')};
  await f.applyRelease();
  // The live read-only preflight established 40012 as the unused first choice.
  // This local fixture deliberately has different synthetic historical answers.
  // Retire any earlier local candidate before recording the test baseline, while
  // leaving the real selector and every publication/assignment guard unchanged.
  let candidate;
  for(let n=0;n<25;n++){
    candidate=await value("select pajang_private.unused_question_for_window('2026-12-10','am') as value");
    if(candidate?.id===40012)break;
    if(!candidate)throw Error('Missing authorized replacement candidate');
    await db.query("select pajang_private.remember_question('2026-11-17','pm','question',$1)",[candidate]);
  }
  if(candidate?.id!==40012)throw Error('The local preflight must model the known unused candidate 40012');
  // Reuse the real catalog, old publication ledger, guarded selector and
  // moderation schema. The previously captured live RPC definitions exercise
  // the actual answer read/write keys. Only unrelated profile/location services
  // receive small local adapters; no production member data is copied.
  await db.exec(`
    alter table pajang_private.people add column location_enabled boolean not null default false,
      add column location_version bigint not null default 0,
      add foreign key(owner_id) references auth.users(id) on delete cascade;
    alter table pajang_private.answers add foreign key(person)
      references pajang_private.people(id) on delete cascade;
    create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,nickname text);
    insert into public.profiles select id,'지역 테스트 회원' from auth.users;
    create table pajang_private.locations(person uuid primary key references pajang_private.people(id) on delete cascade,
      day date,lat integer,lon integer,direction boolean);
    create table pajang_private.region_choices(region text primary key);
    create or replace function ojjuda_restaurants_internal.require_member() returns uuid
      language plpgsql stable security definer set search_path='' as $$
    begin
      if auth.uid() is null or not exists(select from auth.users where id=auth.uid() and not suspended) then
        raise exception 'member_unavailable' using errcode='42501';
      end if;
      return auth.uid();
    end $$;
    create or replace function public.pajang_age_group() returns text
      language sql stable security definer set search_path='' as $$
      select case when exists(select from ojjuda_account_internal.member_identity
        where user_id=auth.uid() and birth_date<=(public.pajang_moderation_test_now() at time zone 'Asia/Seoul')::date-interval '19 years')
        then 'adult' else 'unknown' end $$;
    create function public.ojjuda_location_preference(p_enabled boolean default null,
      p_expected_version bigint default null,p_account_id uuid default null) returns jsonb
      language sql stable as $$ select '{"enabled":false,"version":0}'::jsonb $$;
    create function pajang_private.rangeinfo(pajang_private.locations,pajang_private.locations) returns jsonb
      language sql stable as $$ select '{}'::jsonb $$;
    create function pajang_private.nearby_people(uuid,date,text,pajang_private.locations) returns jsonb
      language sql stable as $$ select '[]'::jsonb $$;
    create function pajang_private.signal_quota(p_user uuid,p_day date) returns jsonb
      language sql stable as $$ select jsonb_build_object('remaining',greatest(0,3-(
        select count(*) from pajang_private.signals s join pajang_private.people p on p.id=s.src
          where p.owner_id=p_user and s.day=p_day))) $$;
  `);
  const likes=read('_pajang_answer_likes.sql');
  await db.exec(likes.slice(0,likes.indexOf('create function public.pajang_answer_like')));
  await db.exec(clock(fs.readFileSync(path.join(__dirname,'pajang-current-question-functions.sql'),'utf8')));
  await db.exec(`
    revoke all on all tables in schema pajang_private,ojjuda_admin_internal from public,anon,authenticated,service_role;
    revoke all on all functions in schema pajang_private from public,anon,authenticated,service_role;
    revoke all on function public.pajang_member(text,jsonb),public.pajang_my_answers(),
      public.pajang_answer_like(uuid,date,text,boolean,uuid) from public,anon,authenticated,service_role;
    grant execute on function public.pajang_member(text,jsonb) to authenticated,service_role;
    grant execute on function public.pajang_my_answers(),
      public.pajang_answer_like(uuid,date,text,boolean,uuid) to authenticated;
  `);
  const body='이전 질문에 남긴 합성 답변';
  const old=f.baseline.current;
  const stamp=Date.parse('2026-12-10T00:10:20.123Z');
  await db.query(`insert into pajang_private.answers(person,day,slot,body,at,question_prompt,archived,publication_window_days)
    values($1,'2026-12-10','am',$2,$3,$4,true,365)`,[f.person(1),body,stamp,old.q[0]]);
  const originalAnswer=await value(`select to_jsonb(a) as value from pajang_private.answers a
    where person=$1 and day='2026-12-10' and slot='am'`,[f.person(1)]);
  const member=(actor,action='state',data={})=>f.as(actor,()=>f.rpc('public.pajang_member',[action,data]));
  const mine=actor=>f.as(actor,()=>f.rpc('public.pajang_my_answers'));
  const snapshot=()=>value(`select jsonb_build_object(
    'assignments',(select jsonb_agg(to_jsonb(a) order by day,slot,kind) from pajang_private.question_assignments a),
    'used',(select jsonb_agg(to_jsonb(u) order by key_kind,key_value) from pajang_private.question_used_keys u),
    'history',(select jsonb_agg(to_jsonb(h) order by day,slot) from pajang_private.question_window_history h),
    'answers',(select jsonb_agg(to_jsonb(a) order by person,day,slot) from pajang_private.answers a),
    'votes',(select jsonb_agg(to_jsonb(v) order by member,day,slot) from pajang_private.balance_votes v),
    'likes',(select jsonb_agg(to_jsonb(l) order by person,day,slot,liker) from pajang_private.answer_likes l),
    'moderation',(select jsonb_agg(to_jsonb(m) order by person,day,slot) from ojjuda_admin_internal.pajang_answer_moderation m),
    'signals',(select jsonb_agg(to_jsonb(s) order by src,dst) from pajang_private.signals s),
    'messages',(select jsonb_agg(to_jsonb(m) order by id) from pajang_private.messages m)
  ) as value`);
  const applyReplacement=async()=>{
    try{return await db.exec(clock(releaseSQL()));}
    catch(error){await db.exec('rollback');throw error;}
  };
  return {...f,member,mine,originalAnswer,snapshot,applyReplacement,releaseSQL};
}
module.exports={fixture,releaseSQL};
