const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const sql=require('node:fs').readFileSync(require.resolve('../supabase/migrations/20261213060728_agit_stack_week.sql'),'utf8');
test('weekly personal peaks, tied ranks, boundary, exclusions and authorization',async t=>{
 const db=new PGlite();t.after(()=>db.close());
 const id=n=>'00000000-0000-4000-8000-00000000000'+n;
 await db.exec(`
 create role anon; create role authenticated;create schema auth;create schema ojjuda_guest_internal;
 create table auth.users(id uuid primary key,is_anonymous boolean);
 create table profiles(id uuid primary key);
 create function auth.uid() returns uuid language sql as $$ select '${id(1)}'::uuid $$;
 create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;
 create function public.is_banned(uuid) returns boolean language sql as $$ select $1='${id(5)}'::uuid $$;
 create table ojjuda_guest_internal.arcade_round_receipts(actor_key text,game text,submitted_score int,finished_at timestamptz,received_at timestamptz,receipt jsonb);
 insert into auth.users values ${[1,2,3,4,5].map(n=>"('"+id(n)+"',"+(n===4)+")").join(',')};
 insert into profiles select id from auth.users;
 ${sql}
 insert into ojjuda_guest_internal.arcade_round_receipts
 select 'member:'||id,'stacker',points,(date_trunc('week',now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')-lagtime,now(),'{"ok":true}'::jsonb
 from (values ('${id(1)}',12,interval '0'),('${id(1)}',15,interval '0'),('${id(1)}',60,interval '1 second'),
 ('${id(2)}',20,interval '0'),('${id(3)}',15,interval '0'),('${id(4)}',80,interval '0'),('${id(5)}',90,interval '0')) t(id,points,lagtime);
 set role authenticated;`);
 const read=async n=>(await db.query('select public.agit_stack_week($1) as result',[id(n)])).rows[0].result;
 assert.equal(await read(2),null);
 const {week,...scores}=await read(1);
 assert.deepEqual(scores,{top:20,players:3,place:2,best:15});
 await db.exec('reset role;set role anon');
 await assert.rejects(read(1),/permission denied/);
});
