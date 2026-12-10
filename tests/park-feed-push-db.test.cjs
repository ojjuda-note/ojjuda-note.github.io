const assert = require('node:assert/strict');
const {test} = require('node:test');
const {PGlite} = require('@electric-sql/pglite');
const {definition, id, migration, read} = require('./fixtures/notification-app-isolation-fixture.cjs');

async function fixture(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role park_junior;
    create schema auth; create schema ojjuda_note; create schema ojjuda_note_internal; create schema net;
    grant usage on schema ojjuda_note to anon,authenticated,park_junior;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    create table public.profiles(id uuid primary key,nickname text);
    create table ojjuda_note.cards(id uuid primary key,author_id uuid,kind text default 'memo',parent_id uuid,
      body text default 'fixture',tags text[] default '{}',background_key text default '10',
      created_at timestamptz,edited_at timestamptz,identity_mode text default 'anonymous',
      archive_due_at timestamptz,permanent boolean default false,archived_at timestamptz);
    create table ojjuda_note.reactions(card_id uuid,user_id uuid,kind text);
    create table ojjuda_note_internal.card_moderation(card_id uuid,hidden boolean);
    create table ojjuda_note_internal.blocks(blocker_id uuid,blocked_id uuid);
    create table ojjuda_note_internal.thread_aliases(thread_id uuid,author_id uuid,display_name text);
    create table ojjuda_note_internal.card_locations(card_id uuid,coarse_lat double precision,coarse_lon double precision);
    create table ojjuda_note_internal.event_ads(card_id uuid,center_lat double precision,center_lon double precision,
      starts_at timestamptz,ends_at timestamptz,radius_km integer);
    create function ojjuda_note_internal.card_visual_for(uuid) returns jsonb language sql stable as $$select '{}'::jsonb$$;
    create function ojjuda_note_internal.effective_archive_due(uuid) returns timestamptz language sql stable as $$select null::timestamptz$$;
    create function ojjuda_note_internal.distance_m(double precision,double precision,double precision,double precision)
      returns double precision language sql immutable as $$select abs($1-$3)*100000$$;
    create function ojjuda_note_internal.park_has_member_tag(text[],text) returns boolean language sql immutable as
      $$select $1 @> array['회원']$$;
    create view ojjuda_note.public_cards as
      select c.id,c.kind,c.parent_id,c.body,'익명'::text display_name,c.tags,c.background_key,c.created_at,c.edited_at,
        (select count(*) from ojjuda_note.reactions r where r.card_id=c.id and r.kind='like') like_count,
        0::bigint reply_count,false is_mine,false is_liked,false is_bookmarked,c.identity_mode
      from ojjuda_note.cards c where c.archived_at is null;
    create table ojjuda_note_internal.push_subscriptions(user_id uuid,app text);
    create table ojjuda_note_internal.notifications(recipient_id uuid,actor_id uuid,kind text,card_id uuid);
    create table public.push_requests(body jsonb);
    create function ojjuda_note_internal.push_webhook_secret() returns text language sql as $$select 'local-test-secret'$$;
    create function net.http_post(url text,headers jsonb,body jsonb) returns bigint language plpgsql as $$
      begin
        if current_setting('test.push_fail',true)='yes' then raise exception 'mock offline'; end if;
        insert into public.push_requests values(body); return 1;
      end;
    $$;
  `);
  await db.exec(read('20261122191000_park_feed_recent_fast_path.sql'));
  await db.exec(definition(read('20261129015825_park_member_tag_search_replies_and_age_tags.sql'), 'ojjuda_note.guest_card_feed'));
  await db.exec(definition(read('20261206204000_ojjuda_web_push.sql'), 'ojjuda_note_internal.dispatch_web_push'));
  await db.exec(`
    revoke all on function ojjuda_note.list_cards(text,double precision,double precision,integer,integer,jsonb) from public;
    grant execute on function ojjuda_note.list_cards(text,double precision,double precision,integer,integer,jsonb) to anon,authenticated,park_junior;
    revoke all on function ojjuda_note.guest_card_feed(text,integer,jsonb) from public;
    grant execute on function ojjuda_note.guest_card_feed(text,integer,jsonb) to anon,authenticated;
  `);
  await db.exec(migration('_park_feed_snapshot_and_push_card_links.sql'));
  await db.exec(`create trigger push_notification after insert on ojjuda_note_internal.notifications
    for each row execute function ojjuda_note_internal.trg_push_on_notification()`);
  const value = async (sql,args=[]) => (await db.query(sql,args)).rows[0]?.value;
  return {db,value};
}

test('server snapshot retains newer less popular and more distant cards on following pages', async t => {
  const {db,value} = await fixture(t);
  await db.exec(`
    insert into ojjuda_note.cards(id,created_at) values
      ('${id(1)}',statement_timestamp()-interval '2 days'),
      ('${id(2)}',statement_timestamp()-interval '1 day'),
      ('${id(3)}',statement_timestamp()-interval '1 hour'),
      ('${id(4)}',statement_timestamp()-interval '8 days');
    insert into ojjuda_note.reactions values('${id(1)}','${id(100)}','like'),('${id(2)}','${id(100)}','like');
    insert into ojjuda_note_internal.card_locations values
      ('${id(1)}',37.5001,127),('${id(2)}',37.5002,127),('${id(3)}',37.501,127),('${id(4)}',38.5,127);
  `);
  for (const sort of ['popular','nearby']) {
    const args = [sort,sort==='nearby'?37.5:null,sort==='nearby'?127:null,2,null];
    const page = () => value('select ojjuda_note.list_cards_page($1,$2,$3,30000,$4,$5) as value',args);
    const first = await page();
    assert.equal(first.length,2);
    assert.ok(first.every(row => row.feed_snapshot===first[0].feed_snapshot));
    assert.ok(new Date(first[0].feed_snapshot)>new Date(first[0].created_at));
    const original = await value('select jsonb_agg(to_jsonb(item)) as value from ojjuda_note.list_cards($1,$2,$3,30000,$4,$5) item',
      [...args.slice(0,4),{snapshot:first[0].feed_snapshot}]);
    assert.deepEqual(first.map(({feed_snapshot,...row})=>row),original);
    args[4] = {offset:2,snapshot:first[0].feed_snapshot};
    const next = await page();
    assert.deepEqual(next.map(row=>row.id),[id(3)],sort+' must retain the newer low-ranked card');
    assert.equal(next[0].feed_snapshot,first[0].feed_snapshot);
    args[4] = {offset:2,snapshot:first.reduce((a,row)=>a>row.created_at?a:row.created_at,'')};
    assert.ok(!(await page()).some(row=>row.id===id(3)),'the old newest-card cursor reproduces the missing card');
  }
  const guest = await value("select ojjuda_note.guest_card_feed_page('popular',2,null) as value");
  assert.ok(guest[0].feed_snapshot);
  assert.deepEqual((await value("select ojjuda_note.guest_card_feed_page('popular',2,$1) as value",
    [{offset:2,snapshot:guest[0].feed_snapshot}])).map(row=>row.id),[id(3)]);
  await db.exec("set role anon");
  assert.ok((await value("select ojjuda_note.list_cards_page('recent') as value")).length);
  await db.exec("reset role; set role park_junior");
  assert.ok((await value("select ojjuda_note.list_cards_page('recent') as value")).length);
  await assert.rejects(value("select ojjuda_note.guest_card_feed_page('recent',2,null) as value"),e=>e.code==='42501');
  await db.exec('reset role');
});

test('feed wrappers retain validation, empty arrays and invoker privileges', async t => {
  const {db,value} = await fixture(t);
  assert.deepEqual(await value('select ojjuda_note.list_cards_page() as value'),[]);
  assert.deepEqual(await value("select ojjuda_note.guest_card_feed_page('recent',20,null) as value"),[]);
  for (const sql of ["select ojjuda_note.list_cards_page(p_cursor:='[]')", "select ojjuda_note.guest_card_feed_page('recent',20,'[]')",
    "select ojjuda_note.list_cards_page(p_limit:=31)", "select ojjuda_note.list_cards_page(p_cursor:='{\"offset\":5001}')",
    "select ojjuda_note.list_cards_page(p_sort:='nearby')"])
    await assert.rejects(db.query(sql),e=>e.code==='22023');
  const metadata = (await db.query("select proname,prosecdef from pg_proc where proname in ('list_cards_page','guest_card_feed_page')")).rows;
  assert.ok(metadata.length===2 && metadata.every(row=>row.prosecdef===false));
  assert.equal(await value("select has_function_privilege('authenticated','ojjuda_note_internal.dispatch_web_push(uuid,text,text,uuid)','execute') as value"),false);
});

test('notification trigger forwards only card events and keeps existing unrelated dispatches', async t => {
  const {db,value} = await fixture(t);
  await db.query('insert into ojjuda_note_internal.push_subscriptions values($1,$2)',[id(10),'park']);
  const notify = (kind,card=id(1),recipient=id(10),actor=id(20)) => db.query(
    'insert into ojjuda_note_internal.notifications values($1,$2,$3,$4)',[recipient,actor,kind,card]);
  await notify('reply'); await notify('like'); await notify('inquiry_reply'); await notify('reply',id(2),id(30));
  await notify('like',id(2),id(10),id(10));
  const rows = (await db.query('select body from public.push_requests')).rows.map(row=>row.body);
  assert.equal(rows.length,3);
  assert.deepEqual(rows.slice(0,2).map(row=>row.card_id),[id(1),id(1)]);
  assert.ok(rows.slice(0,2).every(row=>row.action==='notifyUser' && row.user_id===id(10) && row.app===null));
  assert.equal(Object.hasOwn(rows[2],'card_id'),false);
  assert.ok(rows.every(row=>Object.keys(row).every(key=>['action','user_id','kind','app','card_id'].includes(key))));
  await db.exec("select set_config('test.push_fail','yes',false)");
  await notify('reply');
  assert.equal(await value('select count(*)::int as value from ojjuda_note_internal.notifications'),6,'push failure must not abort the notification');
});
