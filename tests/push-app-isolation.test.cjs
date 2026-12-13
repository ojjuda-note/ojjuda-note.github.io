const {PGlite}=require('@electric-sql/pglite');
const test=require('node:test');
const assert=require('node:assert/strict');
const read=name=>require('node:fs').readFileSync(__dirname+'/../supabase/migrations/'+name+'.sql','utf8');
test('one browser retains independent push consent and routing',async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  const base=read('20261206204000_ojjuda_web_push');
  await db.exec(`
    create schema auth; create table auth.users(id uuid primary key);
    create schema ojjuda_note_internal;
    ${base.slice(0,base.indexOf('create index'))}
    create table sent(app text);
    create function ojjuda_note_internal.dispatch_web_push(uuid,text,text,uuid default null) returns void
      language sql as $$insert into public.sent values($3)$$;
    create table ojjuda_note_internal.inquiries(id int,user_id uuid,app text);
    create table notices(recipient_id uuid, actor_id uuid, kind text, card_id uuid,inquiry_id int);
    create table friends(requester uuid, addressee uuid, app text, status text);
  `);
  await db.exec(read('20261213154750_push_app_isolation'));
  const query=async s=>(await db.query(s)).rows;
  const call=(op,app)=>db.query('select public.ojjuda_push_device($1,null,$2)',[op,JSON.stringify({
    app,endpoint:'https://example.invalid/sub',p256dh:'x'.repeat(32),auth:'y'.repeat(16),device_token:'device-test'
  })]);
  for(const app of ['agit','park','pajang','star','lifetime','park'])await call('subscribe',app);
  assert.equal((await query('select app from ojjuda_note_internal.push_subscriptions')).length,5);
  await call('unsubscribe','park');
  assert.deepEqual((await query('select app from ojjuda_note_internal.push_subscriptions order by app')).map(r=>r.app),['agit','lifetime','pajang','star']);
  await db.exec(`
    create trigger notices after insert on notices for each row execute function ojjuda_note_internal.trg_push_on_notification();
    create trigger friends after insert or update on friends for each row execute function ojjuda_note_internal.trg_push_on_friendship();
    insert into ojjuda_note_internal.inquiries values(1,gen_random_uuid(),'pajang');
    insert into notices select user_id,null,'reply',gen_random_uuid(),null from ojjuda_note_internal.inquiries;
    insert into notices select user_id,null,'inquiry_reply',null,id from ojjuda_note_internal.inquiries;
    insert into friends values(gen_random_uuid(),gen_random_uuid(),'park','pending');
    update friends set status='accepted';
  `);
  assert.deepEqual((await query('select app from sent order by app')).map(r=>r.app),['pajang','park','park','park']);
});
