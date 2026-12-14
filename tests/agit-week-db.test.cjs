const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const read=require('node:fs').readFileSync;
const original=read(require.resolve('../supabase/migrations/20261213060728_agit_stack_week.sql'),'utf8');
const sql=read(require.resolve('../supabase/migrations/20261214014944_agit_stack_week_member_scope.sql'),'utf8');
test('weekly personal peaks, tied ranks, boundary, exclusions and authorization',async t=>{
 const db=new PGlite();t.after(()=>db.close());
 const id=n=>'00000000-0000-4000-8000-00000000000'+n;
 await db.exec(`
 create role anon; create role authenticated;create schema auth;create schema ojjuda_guest_internal;
 create table auth.users(id uuid primary key,is_anonymous boolean);
 create table profiles(id uuid primary key);
 create table public.user_private(user_id uuid primary key,banned_until timestamptz);
 alter table public.user_private enable row level security;
 insert into public.user_private values ('${id(5)}',now()+interval '1 hour'),('${id(2)}',now()-interval '1 hour');
 create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;
 create function public.is_banned(u uuid) returns boolean language plpgsql security definer set search_path='' as $$
 begin
  if not coalesce(auth.uid()=u,false) and current_setting('role') not in ('postgres','none') then
   raise exception 'helper_scope_denied' using errcode='42501';
  end if;
  return exists(select from public.user_private where user_id=u and banned_until>now());
 end $$;
 create table ojjuda_guest_internal.arcade_round_receipts(actor_key text,game text,submitted_score int,finished_at timestamptz,received_at timestamptz,receipt jsonb);
 insert into auth.users values ${[1,2,3,4,5].map(n=>"('"+id(n)+"',"+(n===4)+")").join(',')};
 insert into profiles select id from auth.users;
 ${original}
 insert into ojjuda_guest_internal.arcade_round_receipts
 select 'member:'||id,'stacker',points,(date_trunc('week',now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')-lagtime,now(),'{"ok":true}'::jsonb
 from (values ('${id(1)}',12,interval '0'),('${id(1)}',15,interval '0'),('${id(1)}',60,interval '1 second'),
 ('${id(2)}',20,interval '0'),('${id(3)}',15,interval '0'),('${id(4)}',80,interval '0'),('${id(5)}',90,interval '0')) t(id,points,lagtime);
 set role authenticated; set request.jwt.claim.sub = '${id(1)}';`);
 const read=async n=>(await db.query('select public.agit_stack_week($1) as result',[id(n)])).rows[0].result;
 await assert.rejects(read(1),/helper_scope_denied/);
 await db.exec('reset role;'+sql+'set role authenticated;');
 assert.equal(await read(2),null);
 await assert.rejects(db.query('select public.is_banned($1)',[id(2)]),/helper_scope_denied/);
 await assert.rejects(db.query('select user_id from public.user_private'),/permission denied/);
 const {week,...scores}=await read(1);
 assert.deepEqual(scores,{top:20,players:3,place:2,best:15});
 await db.exec(`set request.jwt.claim.sub = '${id(5)}';`);
 assert.equal(await read(5),null,'a banned caller cannot read the week');
 await db.exec(`set request.jwt.claim.sub = '${id(4)}';`);
 assert.equal(await read(4),null,'an anonymous account with authenticated role cannot read the week');
 await db.exec('reset role;set role anon');
 await assert.rejects(read(1),/permission denied/);
});
