const fs=require('node:fs');
const path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');

const root=path.resolve(__dirname,'../..');
const migrations=path.join(root,'supabase/migrations');
const filename=fs.readdirSync(migrations).find(name=>name.endsWith('_pajang_assessments.sql'));
const migration=fs.readFileSync(path.join(migrations,filename),'utf8');
const clinical=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/catalog-clinical.json'),'utf8'));
const personality=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/catalog-personality.json'),'utf8'));
const rolesFilename=fs.readdirSync(migrations).find(name=>name.endsWith('_pajang_assessment_roles.sql'));
const rolesMigration=fs.readFileSync(path.join(migrations,rolesFilename),'utf8');
const distanceFilename=fs.readdirSync(migrations).find(name=>name.endsWith('_pajang_match_distance_age.sql'));
const distanceMigration=fs.readFileSync(path.join(migrations,distanceFilename),'utf8');
const rangesFilename=fs.readdirSync(migrations).find(name=>name.endsWith('_pajang_match_score_ranges.sql'));
const rangesMigration=fs.readFileSync(path.join(migrations,rangesFilename),'utf8');
const revisionFilename=fs.readdirSync(migrations).find(name=>name.endsWith('_pajang_result_revision_lifetime.sql'));
const revisionLifetimeMigration=fs.readFileSync(path.join(migrations,revisionFilename),'utf8');
const types=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/catalog-types.json'),'utf8'));
const adultTests=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/catalog-adult.json'),'utf8'));
const smcl=adultTests.find(item=>item.id==='smcl_48');
const typeTest=types.find(item=>item.id==='ipip_type_40');
const account=n=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const person=n=>`20000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const answersFor=(test,value)=>Object.fromEntries(test.questions.filter(q=>q.required!==false).map(q=>[q.id,value]));
const fixtureTest={
  id:'fixture',version:1,title:'SQL fixture',category:'fixture',sensitive:false,clinical:false,
  source:{name:'Synthetic test only',url:'https://example.test',license:'Test fixture'},
  scale:{min:1,max:5,labels:['1','2','3','4','5']},
  questions:[{id:'q1',text:'Q1'},{id:'q2',text:'Q2'},{id:'q3',text:'Q3'},{id:'q4',text:'Q4'}],
  dimensions:[
    {id:'first',label:'First',method:'mean',items:[{id:'q1'},{id:'q2',reverse:true}]},
    {id:'second',label:'Second',method:'sum',offset:20,multiplier:2,items:[{id:'q3'},{id:'q4',weight:-1}]}
  ]
};

// Match the existing visibility boundaries and stored answer identities. The
// migration under test calls these same deployed helpers instead of reimplementing
// free-answer consent or replacing the moderation views.
const answerSchema=`
  create schema ojjuda_admin_internal;
  create table pajang_private.balance_votes(
    member uuid,day date,slot text,question_index integer,choice integer,
    skipped boolean not null default false,at timestamptz not null default now(),primary key(day,slot,member));
  create table pajang_private.answers(
    person uuid,day date,slot text,question_prompt text,body text,at bigint,
    archived boolean not null default false,publication_window_days smallint not null default 365,
    primary key(person,day,slot));
  create table ojjuda_admin_internal.pajang_balance_moderation(person uuid,day date,slot text,primary key(person,day,slot));
  create table ojjuda_admin_internal.pajang_answer_moderation(person uuid,day date,slot text,primary key(person,day,slot));
  create view pajang_private.visible_balance_votes with (security_invoker=true,security_barrier=true) as
    select v.* from pajang_private.balance_votes v where not exists(
      select from ojjuda_admin_internal.pajang_balance_moderation h
      where (h.person,h.day,h.slot)=(v.member,v.day,v.slot));
  create view pajang_private.visible_answers with (security_invoker=true,security_barrier=true) as
    select a.* from pajang_private.answers a where not exists(
      select from ojjuda_admin_internal.pajang_answer_moderation h
      where (h.person,h.day,h.slot)=(a.person,a.day,a.slot));
  create function pajang_private.answer_window(instant timestamptz)
  returns table(day date,slot text,next_at timestamptz) language sql stable strict set search_path='' as $$
    select local_time::date,case when local_time::time<time '12:00' then 'am' else 'pm' end,
      (local_time::date+case when local_time::time<time '12:00' then interval '12 hours' else interval '1 day' end)
        at time zone 'Asia/Seoul'
    from (select instant at time zone 'Asia/Seoul' as local_time) clock; $$;
  create function pajang_private.answer_is_visible(answer_day date,answer_slot text,shared_beyond_round boolean,
    current_day date,current_slot text,publication_window_days smallint,answer_at bigint)
  returns boolean language sql immutable set search_path='' as $$
    select answer_day between current_day-(case when publication_window_days=365 then 364 else 29 end) and current_day
      and ((answer_day=current_day and answer_slot=current_slot)
        or (shared_beyond_round and (answer_day<current_day or (answer_slot='am' and current_slot='pm')))); $$;
  revoke all on all tables in schema pajang_private,ojjuda_admin_internal from public,anon,authenticated,service_role;
`;

async function fixture(t,{revisionLifetime=true}={}){
  const db=new PGlite();t.after(()=>db.close());
  await db.exec(`
    create role anon;create role authenticated;create role service_role;
    create schema auth;grant usage on schema auth to anon,authenticated;
    create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
    create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
    create table auth.users(id uuid primary key,banned_until timestamptz,deleted_at timestamptz,is_anonymous boolean default false);
    create table public.user_private(user_id uuid primary key,banned_until timestamptz);
    create schema ojjuda_account_internal;
    create table ojjuda_account_internal.member_identity(user_id uuid primary key,birth_date date,gender text);
    create table ojjuda_account_internal.location_preferences(user_id uuid primary key references auth.users(id) on delete cascade,
      enabled boolean not null default true,version bigint not null default 0);
    alter table ojjuda_account_internal.location_preferences enable row level security;
    revoke all on ojjuda_account_internal.location_preferences from public,anon,authenticated,service_role;
    create schema ojjuda_restaurants_internal;
    create function ojjuda_restaurants_internal.member_allowed() returns boolean language sql stable security definer set search_path='' as $$
      select exists(select from auth.users where id=auth.uid() and deleted_at is null and not is_anonymous
        and (banned_until is null or banned_until<=now()))
        and not exists(select from public.user_private where user_id=auth.uid() and banned_until>now())$$;
    create function ojjuda_restaurants_internal.require_member() returns uuid language plpgsql security definer set search_path='' as $$
    begin
      if auth.uid() is null or not ojjuda_restaurants_internal.member_allowed() then
        raise exception 'member_required' using errcode='42501';
      end if;
      return auth.uid();
    end;$$;
    create function ojjuda_restaurants_internal.author_visible(p_owner uuid) returns boolean language sql stable security definer set search_path='' as $$
      select exists(select from auth.users where id=p_owner and deleted_at is null and not is_anonymous)$$;
    create function public.pajang_age_group() returns text language sql stable security definer set search_path='' as $$
      select coalesce((select case when extract(year from age((now() at time zone 'Asia/Seoul')::date,birth_date))>=19 then 'adult' else 'blocked' end
        from ojjuda_account_internal.member_identity where user_id=auth.uid()),'blocked')$$;
    create function public.is_admin() returns boolean language sql stable as $$select auth.uid()='${account(1)}'::uuid$$;
    create function public.mask_banned(p_text text) returns text language sql immutable as $$select replace(p_text,'금칙','❤️❤️')$$;
    create schema pajang_private;
    revoke all on schema pajang_private from public,anon,authenticated;
    create table pajang_private.people(id uuid primary key,owner_id uuid not null unique references auth.users(id) on delete cascade,
      name text,region text,interest text,avatar jsonb,gender_visibility_choice boolean,
      age integer,location_enabled boolean not null default true);
    create table pajang_private.locations(person uuid primary key references pajang_private.people(id) on delete cascade,
      day date not null,lat integer not null check(abs(lat)<=9000),lon integer not null check(abs(lon)<=18000),
      direction boolean not null default false);
    alter table pajang_private.locations enable row level security;
    revoke all on pajang_private.locations from public,anon,authenticated,service_role;
    create table pajang_private.blocks(src uuid,dst uuid,primary key(src,dst));
    create table pajang_private.signals(src uuid,dst uuid,day date,note text,at bigint,primary key(src,dst));
    create table pajang_private.intros(member uuid primary key references pajang_private.people(id) on delete cascade,
      body text,created_at timestamptz default now(),updated_at timestamptz default now());
    create table pajang_private.signal_balances(user_id uuid primary key,paid_remaining integer check(paid_remaining>=0));
    create function pajang_private.clear_pair(a uuid,b uuid) returns boolean language sql stable as $$
      select a<>b and not exists(select from pajang_private.blocks where (src=a and dst=b) or (src=b and dst=a))$$;
    create function pajang_private.visible_member_gender(p_person uuid) returns text language sql stable as $$
      select i.gender from pajang_private.people p join ojjuda_account_internal.member_identity i on i.user_id=p.owner_id
      where p.id=p_person and p.gender_visibility_choice is distinct from false$$;
    create function pajang_private.public_portrait_id(p_avatar jsonb,p_visible boolean) returns integer language sql immutable as $$
      select case when p_visible is false then 201 else (p_avatar->>'id')::integer end$$;
    create function pajang_private.signal_quota(p_user uuid,p_day date) returns jsonb language sql stable as $$
      select jsonb_build_object('freeRemaining',greatest(0,3-(select count(*)::int from pajang_private.signals s
        join pajang_private.people p on p.id=s.src where p.owner_id=p_user and s.day=p_day)),
        'paidRemaining',coalesce((select paid_remaining from pajang_private.signal_balances where user_id=p_user),0),
        'remaining',greatest(0,3-(select count(*)::int from pajang_private.signals s join pajang_private.people p on p.id=s.src
        where p.owner_id=p_user and s.day=p_day))+coalesce((select paid_remaining from pajang_private.signal_balances where user_id=p_user),0),
        'purchasingEnabled',true)$$;
    create function public.pajang_intro_upsert(p_body text) returns jsonb language plpgsql security definer set search_path='' as $$
    declare actor uuid;keeps text:=public.mask_banned(btrim(p_body));
    begin
      select id into actor from pajang_private.people where owner_id=auth.uid();
      if char_length(keeps) not between 1 and 300 then raise invalid_parameter_value;end if;
      insert into pajang_private.intros(member,body) values(actor,keeps) on conflict(member) do update set body=excluded.body,updated_at=now();
      return jsonb_build_object('body',keeps);
    end;$$;
    create function public.pajang_intro_delete() returns jsonb language plpgsql security definer set search_path='' as $$
    begin
      delete from pajang_private.intros where member in(select id from pajang_private.people where owner_id=auth.uid());
      return jsonb_build_object('deleted',true);
    end;$$;
  `);
  await db.exec(answerSchema);
  await db.exec(migration);
  await db.exec(rolesMigration);
  const untouchedFunctions=async()=> (await db.query(`select p.proname,md5(pg_get_functiondef(p.oid)) as hash
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='pajang_assessment_internal'
      and p.proname in ('send_signal','actor','peer_allowed','shared_comparisons','share_result','save_result')
    order by p.proname`)).rows;
  const beforeDistance=await untouchedFunctions();
  await db.exec(distanceMigration);
  await db.exec(rangesMigration);
  const afterDistance=await untouchedFunctions();
  for(let n=1;n<=8;n++){
    await db.query('insert into auth.users(id) values($1)',[account(n)]);
    await db.query('insert into public.user_private(user_id) values($1)',[account(n)]);
    await db.query(`insert into ojjuda_account_internal.member_identity(user_id,birth_date,gender)
      values($1,case when $2::int=8 then null else (current_date-make_interval(years=>case when $2::int=7 then 16 else 30 end))::date end,$3)`,
      [account(n),n,n%2?'male':'female']);
    await db.query(`insert into pajang_private.people(id,owner_id,name,region,interest,avatar,gender_visibility_choice)
      values($1,$2,$3,'서울','book','{"id":31}',true)`,[person(n),account(n),`Member ${n}`]);
  }
  const insert=async definition=>db.query(`insert into pajang_private.assessment_catalog(test_id,version,enabled,definition)
    values($1,$2,true,$3)`,[definition.id,definition.version,definition]);
  await insert(fixtureTest);
  await insert({...fixtureTest,id:'sensitive',sensitive:true});
  for(const definition of [...personality,...clinical,...types,...adultTests])await insert(definition);
  const as=async (n,action)=>{
    await db.query('select set_config($1,$2,false)',['request.jwt.claims',JSON.stringify(n?{sub:account(n)}:{})]);
    return action();
  };
  const call=async (sql,args=[])=> (await db.query(sql,args)).rows[0].value;
  const save=(n,id='fixture',answers={q1:5,q2:1,q3:3,q4:5},consent=false,version=1,expected=n)=>as(n,()=>call(
    'select public.pajang_assessment_save($1,$2,$3,$4,$5) as value',[person(expected),id,version,answers,consent]));
  const share=(n,result,enabled=true,consent=false)=>as(n,()=>call(
    'select public.pajang_assessment_share($1,$2,$3,$4,$5,$6) as value',
    [person(n),result.testId,result.version,result.revision,enabled,consent]));
  const peer=(n,target)=>as(n,()=>call('select public.pajang_assessment_peer($1) as value',[person(target)]));
  const matches=(n,gender='all',offset=0)=>as(n,()=>call('select public.pajang_assessment_matches($1,$2) as value',[gender,offset]));
  const signal=(n,target,note='')=>as(n,()=>call('select public.pajang_assessment_signal($1,$2,$3) as value',[person(n),person(target),note]));
  const vote=(n,days=1,slot='am',question=1,choice=0,skipped=false)=>db.query(`
    insert into pajang_private.balance_votes(member,day,slot,question_index,choice,skipped)
    values($1,(now() at time zone 'Asia/Seoul')::date-$2::int,$3,$4,$5,$6)`,
    [person(n),days,slot,question,choice,skipped]);
  const answer=(n,body,days=1,slot='am',prompt='A stored official question',archived=true,period=365)=>db.query(`
    insert into pajang_private.answers(person,day,slot,question_prompt,body,archived,publication_window_days,at)
    values($1,(now() at time zone 'Asia/Seoul')::date-$2::int,$3,$4,$5,$6,$7,
      floor(extract(epoch from now())*1000))`,[person(n),days,slot,prompt,body,archived,period]);
  const locate=(n,lat=0,lon=0,days=0,direction=false)=>db.query(`
    insert into pajang_private.locations(person,day,lat,lon,direction)
    values($1,(now() at time zone 'Asia/Seoul')::date-$2::int,$3,$4,$5)
    on conflict(person) do update set day=excluded.day,lat=excluded.lat,lon=excluded.lon,direction=excluded.direction`,
    [person(n),days,lat,lon,direction]);
  const preference=(n,enabled)=>db.query(`insert into ojjuda_account_internal.location_preferences(user_id,enabled)
    values($1,$2) on conflict(user_id) do update set enabled=excluded.enabled`,[account(n),enabled]);
  if(revisionLifetime)await db.exec('begin;\n'+revisionLifetimeMigration+'\ncommit;');
  return {db,as,call,save,share,peer,matches,signal,insert,vote,answer,locate,preference,beforeDistance,afterDistance};
}

const smAnswers=(dominance,submission)=>Object.fromEntries(smcl.questions.map(q=>[
  q.id,q.id.startsWith('dominance_')?dominance:submission]));
const shareTest=async(f,n,definition,answers)=>{
  const sensitive=definition.sensitive||definition.clinical;
  return f.share(n,await f.save(n,definition.id,answers,sensitive,definition.version),true,sensitive);
};

module.exports={fixture,account,person,answersFor,fixtureTest,clinical,personality,smcl,typeTest,smAnswers,shareTest,revisionLifetimeMigration};
