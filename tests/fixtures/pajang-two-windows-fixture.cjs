const fs=require('node:fs');
const path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const root=path.resolve(__dirname,'../..');
const migration=fs.readFileSync(path.join(root,'supabase/migrations/20261201053000_pajang_two_windows.sql'),'utf8');
const contentMigration=fs.readFileSync(path.join(root,'supabase/migrations/20261201163000_pajang_window_content.sql'),'utf8');
const adult='10000000-0000-4000-8000-000000000001';
const adult2='10000000-0000-4000-8000-000000000002';
const person=id=>'20000000-0000-4000-8000-'+String(id).padStart(12,'0');

// The two-window migration reads the catalogs, the member entry, the answer
// window and the balance actor the rest of Pajang already provides. This fixture
// gives it that schema with the old (day-only) vote table and a real vote from
// 2026-11-30, so the migration is checked against data that already exists.
async function fixture(t){
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema ojjuda_restaurants_internal; create schema ojjuda_account_internal;
    create schema ojjuda_admin_internal; create schema pajang_private;
    create table auth.users(id uuid primary key,suspended boolean not null default false);
    create table ojjuda_account_internal.member_identity(user_id uuid primary key,birth_date date,gender text);
    create table pajang_private.people(
      id uuid primary key default gen_random_uuid(),owner_id uuid not null unique,
      name text not null,age int not null default 30,region text not null default '서울특별시',
      interest text not null default 'book',joined_at timestamptz not null default now(),
      avatar jsonb default '{"id":31}'::jsonb,gender_visibility_choice boolean);
    create table pajang_private.signals(src uuid,dst uuid,day date not null,note text not null default '',at bigint not null);
    create table pajang_private.blocks(src uuid,dst uuid,primary key(src,dst));
    create table pajang_private.personality_question_catalog(
      id integer primary key,ordinal integer unique,category text not null,prompt text not null unique,
      occasion text,edition smallint,turn smallint,samples text[] not null);
    create table pajang_private.relationship_question_catalog(
      id integer primary key,ordinal integer not null unique,category text not null,prompt text not null unique,
      samples text[] not null);
    create table pajang_private.question_catalog(
      id integer primary key,occasion text,edition smallint,turn smallint,category text,prompt text not null unique,
      samples text[] not null);
    create table pajang_private.question_edits(
      id integer primary key,prompt text not null,samples text[] not null,day date,slot text,
      deleted boolean not null default false,revision integer not null,creation_key uuid unique,
      delivery_id integer not null,unique(day,slot),check((day is null)=(slot is null)));
    create table pajang_private.question_window_history(day date not null,slot text not null,question jsonb not null,primary key(day,slot));
    create view pajang_private.managed_questions with (security_invoker=true) as
      with catalog as (
        select id,prompt,samples,'성향'::text as kind from pajang_private.personality_question_catalog
        union all select id,prompt,samples,'연애' from pajang_private.relationship_question_catalog
        union all select id,prompt,samples,'이전 질문' from pajang_private.question_catalog)
      select coalesce(e.id,c.id) as id,coalesce(e.prompt,c.prompt) as prompt,
        coalesce(e.samples,c.samples) as samples,coalesce(c.kind,'직접 추가') as kind,
        e.day,e.slot,coalesce(e.revision,0) as revision,coalesce(e.delivery_id,c.id) as delivery_id
      from catalog c full join pajang_private.question_edits e using(id)
      where not coalesce(e.deleted,false);
    create table pajang_private.answers(
      person uuid not null,day date not null,slot text not null,body text not null,at bigint not null,
      question_prompt text,archived boolean not null default false,publication_window_days smallint not null default 30,
      primary key(person,day,slot));
    create table ojjuda_admin_internal.pajang_answer_moderation(person uuid,day date,slot text);
    create view pajang_private.visible_answers with (security_invoker=true) as
      select a.* from pajang_private.answers a
      where not exists(select from ojjuda_admin_internal.pajang_answer_moderation h
        where (h.person,h.day,h.slot)=(a.person,a.day,a.slot));
    -- The day-only balance table the release before this migration created.
    create table pajang_private.balance_votes(
      day date not null,member uuid not null references pajang_private.people(id) on delete cascade,
      question_index integer not null check(question_index between 1 and 365),
      choice integer,skipped boolean not null default false,reason text not null default '',
      at timestamptz not null default now(),primary key(day,member),
      constraint balance_votes_answer check((skipped and choice is null) or (not skipped and choice between 0 and 3)),
      constraint balance_votes_reason check(char_length(reason)<=80));
    create index balance_votes_tally on pajang_private.balance_votes(day,choice) where not skipped;

    create function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$
      select (auth.jwt()->>'sub')::uuid $$;
    create function ojjuda_restaurants_internal.require_member() returns uuid language plpgsql stable as $$
    begin return auth.uid(); end; $$;
    create function public.mask_banned(t text) returns text language sql immutable as $$
      select replace(t,'금칙','❤️❤️') $$;
    create function pajang_private.clear_pair(a uuid,b uuid) returns boolean language sql stable as $$
      select a<>b and not exists(select from pajang_private.blocks where (src=a and dst=b) or (src=b and dst=a)) $$;
    create function pajang_private.visible_member_gender(p_person uuid) returns text language sql stable as $$
      select i.gender from pajang_private.people p
        join ojjuda_account_internal.member_identity i on i.user_id=p.owner_id
        where p.id=p_person and p.gender_visibility_choice is distinct from false $$;
    create function pajang_private.public_portrait_id(p_avatar jsonb,p_visible boolean) returns integer
      language sql immutable as $$ select case when p_visible is false then 201 else (p_avatar->>'id')::integer end $$;
    create function pajang_private.answer_window(instant timestamptz)
    returns table(day date,slot text,next_at timestamptz) language sql stable strict as $$
      select local_time::date,
             case when local_time::time < time '12:00' then 'am' else 'pm' end,
             (local_time::date + case when local_time::time < time '12:00'
               then interval '12 hours' else interval '1 day' end) at time zone 'Asia/Seoul'
      from (select instant at time zone 'Asia/Seoul' as local_time) as clock; $$;
    create function pajang_private.answer_is_visible(answer_day date,answer_slot text,shared_beyond_round boolean,
      current_day date,current_slot text,publication_window_days smallint,answer_at bigint)
    returns boolean language sql immutable as $$
      select answer_day<=current_day
        and publication_day between current_day-(case when publication_window_days=365 then 364 else 29 end) and current_day
        and ((answer_day=current_day and answer_slot=current_slot)
          or (shared_beyond_round and (answer_day<current_day or (answer_slot='am' and current_slot='pm'))))
      from (select case when publication_window_days=365 then greatest(answer_day,
          (to_timestamp(answer_at/1000.0) at time zone 'Asia/Seoul')::date)
        else answer_day end as publication_day) as publication; $$;
    create function pajang_private.question_occasion(on_day date) returns table(kind text,day_no integer)
      language sql stable as $$ select null::text,null::integer where false $$;
    create function pajang_private.balance_match_rows(p_actor uuid)
    returns table(member uuid,common integer,agree integer,percent integer)
    language sql stable as $$ select null::uuid,0,0,0 where false $$;
    create function pajang_private.balance_actor() returns uuid language plpgsql stable as $$
    declare actor uuid;
    begin
      select p.id into actor from pajang_private.people p where p.owner_id=auth.uid();
      if actor is null then raise exception '먼저 파장에 참여해 주세요.' using errcode='42501'; end if;
      return actor;
    end; $$;
    create function pajang_private.balance_question_index(p_day date) returns integer
      language sql immutable as $$ select (((p_day - date '2026-01-01') % 365) + 365) % 365 + 1 $$;
    create function pajang_private.legacy_prompt(p_day date,p_slot text) returns text
      language sql immutable as $$ select null::text $$;
    create function pajang_private.default_question_for_window(on_day date,in_slot text) returns jsonb
      language sql stable as $$
        select case when on_day<date '2026-11-18' then null else jsonb_build_object(
          'id',20001,'q',jsonb_build_array('예전 두 창 질문'),'answers',jsonb_build_array('예전 하나','예전 둘','예전 셋')) end $$;
    create function public.pajang_member(p_action text default 'state',p_data jsonb default '{}'::jsonb)
    returns jsonb language sql stable as $$
      select jsonb_build_object('day',(now() at time zone 'Asia/Seoul')::date,
        'slot',case when extract(hour from (now() at time zone 'Asia/Seoul'))<12 then 'am' else 'pm' end,
        'joined',true,'me','{"id":"20000000-0000-4000-8000-000000000001"}'::jsonb) $$;
  `);
  // Twelve ordinary questions and two relationship ones: enough for the first
  // two weeks of the rotation and for the eleventh-spot relationship split.
  const samples=n=>[`예시 하나 ${n}`,`예시 둘 ${n}`,`예시 셋 ${n}`];
  for(let n=1;n<=12;n++)
    await db.query(`insert into pajang_private.personality_question_catalog(id,ordinal,category,prompt,samples)
      values($1,$2,'communication',$3,$4)`,[30000+n,n,`성향 질문 ${n}번`,samples(n)]);
  for(let n=1;n<=2;n++)
    await db.query(`insert into pajang_private.relationship_question_catalog(id,ordinal,category,prompt,samples)
      values($1,$2,'attraction',$3,$4)`,[50000+n,n,`연애 질문 ${n}번`,samples(`연애 ${n}`)]);
  await db.exec(`insert into auth.users(id) values('${adult}'),('${adult2}')`);
  for(const id of [adult,adult2])
    await db.query(`insert into ojjuda_account_internal.member_identity(user_id,birth_date,gender)
      values($1,((now() at time zone 'Asia/Seoul')::date-make_interval(years=>30))::date,'female')`,[id]);
  await db.query(`insert into pajang_private.people(id,owner_id,name,region,interest,gender_visibility_choice)
    values($1,$2,'보리','서울특별시','book',true)`,['20000000-0000-4000-8000-000000000001',adult]);
  await db.query(`insert into pajang_private.people(id,owner_id,name,region,interest,gender_visibility_choice)
    values($1,$2,'단비','서울특별시','walk',true)`,['20000000-0000-4000-8000-000000000002',adult2]);
  // A vote from the one-question days, under the old table shape.
  await db.query(`insert into pajang_private.balance_votes(day,member,question_index,choice,reason)
    values(date '2026-11-30',$1,334,1,'그날의 선택')`,[person(1)]);
  await db.exec(migration);
  await db.exec(contentMigration);
  await db.exec(`
    create trigger answers_question_guard before insert on pajang_private.answers
      for each row execute function pajang_private.validate_question_insert();
  `);
  await db.query('select set_config($1,$2,false)',['request.jwt.claims',JSON.stringify({sub:adult})]);
  return db;
}

module.exports={fixture,adult,adult2,person};
