const assert = require('node:assert/strict');
const test = require('node:test');
const {createFixture, definition, id, migration, read} = require('./fixtures/notification-app-isolation-fixture.cjs');

test('notification card visibility follows only its ancestors and preserves feed privacy', async t => {
  const fixture = await createFixture();
  const {db, value, member, viewer, peer, outsider} = fixture;
  t.after(() => db.close());
  await db.exec(migration('_notification_app_isolation.sql'));

  // Use the production feed, its restricted reader and the current adult gate.
  // The existing notification fixture otherwise substitutes a card-exists stub.
  await db.exec(`
    create role park_junior;
    create schema ojjuda_account_internal;
    create function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb
    $$;
    create table ojjuda_account_internal.member_identity(user_id uuid primary key,birth_date date);
    create function ojjuda_account_internal.age_on(p_birth date,p_today date)
      returns integer language sql immutable strict set search_path=pg_catalog as $$
      select extract(year from p_today)::integer-extract(year from p_birth)::integer
        -case when to_char(p_today,'MMDD')<to_char(p_birth,'MMDD') then 1 else 0 end
    $$;
    alter table ojjuda_note.cards
      add body text not null default '일반 카드',add tags text[] not null default '{}',
      add background_key text not null default '10',add created_at timestamptz not null default now(),
      add edited_at timestamptz,add identity_mode text not null default 'anonymous',
      add archive_due_at timestamptz,add permanent boolean not null default false,add archived_at timestamptz;
    create table ojjuda_note_internal.card_moderation(card_id uuid primary key,hidden boolean not null);
    create table ojjuda_note_internal.thread_aliases(thread_id uuid,author_id uuid,display_name text,
      established_at timestamptz,primary key(thread_id,author_id));
    create table ojjuda_note_internal.card_visuals(card_id uuid primary key,style jsonb,style_until timestamptz,
      photo_key text,photo_until timestamptz);
    alter table ojjuda_note.cards enable row level security;
    alter table ojjuda_note.reactions enable row level security;
    alter table ojjuda_note_internal.blocks enable row level security;
    alter table ojjuda_note_internal.card_moderation enable row level security;
    alter table ojjuda_note_internal.thread_aliases enable row level security;
    alter table ojjuda_note_internal.card_visuals enable row level security;
    alter table public.profiles enable row level security;
    insert into ojjuda_account_internal.member_identity values
      ('${viewer}',((now() at time zone 'Asia/Seoul')::date-interval '25 years')::date),
      ('${peer}',((now() at time zone 'Asia/Seoul')::date-interval '20 years')::date),
      ('${outsider}',((now() at time zone 'Asia/Seoul')::date-interval '18 years')::date);
  `);
  const feed = read('20261117034831_restrict_public_card_feed_reader.sql');
  await db.exec(feed.slice(0, feed.indexOf('-- Compare both projections')));
  await db.exec(feed.slice(feed.indexOf('CREATE OR REPLACE VIEW ojjuda_note.public_cards')));
  const tags = read('20261129015825_park_member_tag_search_replies_and_age_tags.sql');
  await db.exec(tags.slice(0, tags.indexOf('DO $change$\nDECLARE src text; before text; a text; b text;')));
  await db.exec(read('20261201073150_park_member_tags_require_adult_identity.sql'));

  // These are the live pre-fix helpers, including the second-direction block
  // check that is deliberately stricter than the public feed itself.
  await db.exec(`
    create function ojjuda_note_internal.is_card_visible(p_card_id uuid) returns boolean
      language sql stable security definer set search_path='' as $$
      select (select auth.uid()) is not null and exists(
        select 1 from ojjuda_note.public_cards c where c.id=p_card_id)
    $$;
    create or replace function ojjuda_note_internal.notification_card_visible(p_card_id uuid)
      returns boolean language sql stable security definer set search_path='' as $$
      select (select auth.uid()) is not null
        and ojjuda_note_internal.is_card_visible(p_card_id)
        and not exists (
          with recursive ancestors as (
            select c.id,c.parent_id,c.author_id,array[c.id] as path
            from ojjuda_note.cards c where c.id=p_card_id
            union all
            select c.id,c.parent_id,c.author_id,a.path||c.id
            from ojjuda_note.cards c join ancestors a on c.id=a.parent_id
            where not c.id=any(a.path)
          )
          select 1 from ancestors a join ojjuda_note_internal.blocks b
            on b.blocker_id=a.author_id and b.blocked_id=(select auth.uid())
        )
    $$;
    revoke all on function ojjuda_note_internal.notification_card_visible(uuid)
      from public,anon,authenticated,service_role,park_junior;
  `);

  const cards = [
    [1000,null,viewer,'memo'],[1001,1000,peer,'comment'],[1002,1001,outsider,'comment'],
    [1003,null,null,'memo'],[1004,1000,null,'comment'],
    [1100,null,viewer,'memo'],[1101,1100,peer,'comment'],
    [1200,null,viewer,'memo'],[1201,1200,peer,'comment'],
    [1300,null,viewer,'event'],[1301,1300,peer,'comment'],
    [1400,null,viewer,'memo'],[1401,1400,peer,'comment'],
    [1410,null,viewer,'memo'],[1411,1410,peer,'comment'],
    [1500,null,peer,'memo'],[1501,1500,viewer,'comment'],
    [1601,1600,viewer,'comment'],[1700,1701,peer,'comment'],[1701,1700,viewer,'comment'],
    [1800,1800,viewer,'comment'],[1901,1000,peer,'comment'],[1902,1901,viewer,'comment'],
    [2001,1000,peer,'comment'],[2002,2001,viewer,'comment'],
    [2101,1000,peer,'event'],[2102,2101,viewer,'comment'],
    [2201,1000,peer,'comment'],[2202,2201,viewer,'comment']
  ];
  for (const [key,parent,author,kind] of cards) await db.query(
    'insert into ojjuda_note.cards(id,parent_id,author_id,kind) values($1,$2,$3,$4)',
    [id(key),parent===null?null:id(parent),author,kind]);
  await db.exec(`
    update ojjuda_note.cards set archived_at=now() where id in ('${id(1200)}','${id(2001)}');
    update ojjuda_note.cards set tags=array['19금'] where id='${id(1400)}';
    update ojjuda_note.cards set body='일반 글 ＃성인' where id in ('${id(1410)}','${id(2201)}');
    insert into ojjuda_note_internal.card_moderation values('${id(1100)}',true),('${id(1901)}',true);
    insert into ojjuda_note.reactions values('${id(1000)}','${peer}','like');
    insert into ojjuda_note_internal.notifications(id,recipient_id,actor_id,event_key,kind,card_id) values
      ('${id(3000)}','${viewer}','${peer}','fixture-like','like','${id(1000)}'),
      ('${id(3001)}','${viewer}','${peer}','fixture-reply','reply','${id(1001)}'),
      ('${id(3002)}','${viewer}',null,'fixture-guest-reply','reply','${id(1004)}'),
      ('${id(3003)}','${viewer}','${peer}','fixture-hidden-reply','reply','${id(1101)}'),
      ('${id(3004)}','${viewer}','${peer}','fixture-archived-reply','reply','${id(1201)}'),
      ('${id(3005)}','${viewer}','${peer}','fixture-adult-reply','reply','${id(1401)}');
  `);
  const targets = [...cards.map(row=>id(row[0])),id(9999)];
  const contexts = [
    {name:'adult',who:viewer,claims:{}},
    {name:'minor',who:outsider,claims:{}},
    {name:'missing-age',who:fixture.admin,claims:{}},
    {name:'anonymous-auth',who:viewer,claims:{is_anonymous:true}},
    {name:'junior',who:viewer,claims:{role:'park_junior'}},
    {name:'guardian',who:viewer,claims:{app_metadata:{park_guardian_account:true}}},
    {name:'no-session',who:null,claims:{}}
  ];
  const actor = async context => {
    await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
      [context.who||'',JSON.stringify({role:'authenticated',sub:context.who,...context.claims})]);
  };
  const matrix = async () => {
    const results = {};
    for (const context of contexts) {
      await actor(context);
      for (const direction of ['none','viewer-blocks','author-blocks']) {
        await db.exec('delete from ojjuda_note_internal.blocks');
        if (direction!=='none' && context.who) await db.query(
          'insert into ojjuda_note_internal.blocks(blocker_id,blocked_id) values($1,$2)',
          direction==='viewer-blocks'?[context.who,peer]:[peer,context.who]);
        results[context.name+':'+direction]=(await db.query(
          `select target,ojjuda_note_internal.notification_card_visible(target) as visible
           from unnest($1::uuid[]) target order by target`,[targets])).rows;
      }
    }
    await db.exec('delete from ojjuda_note_internal.blocks');
    await actor(contexts[0]);
    return results;
  };
  const before = await matrix();
  const visible = (results,context,key) => results[context].find(row=>row.target===id(key)).visible;
  for (const key of [1000,1001,1002,1003,1004,1400,1401,1410,1411])
    assert.equal(visible(before,'adult:none',key),true,'visible member or guest card');
  for (const key of [1100,1101,1200,1201,1300,1301,1601,1700,1701,1800,1901,1902,2001,2002,2101,2102,9999])
    assert.equal(visible(before,'adult:none',key),false,'hidden, archived, event, missing or cyclic ancestry');
  for (const context of contexts.filter(item=>item.name!=='adult'))
    for (const key of [1400,1401,1410,1411,2201,2202])
      assert.equal(visible(before,context.name+':none',key),false,'adult label restrictions include every ancestor');
  for (const direction of ['viewer-blocks','author-blocks'])
    for (const key of [1001,1002,1500,1501])
      assert.equal(visible(before,'adult:'+direction,key),false,'either direction of an ancestor block hides the card');
  assert.ok(before['no-session:none'].every(row=>row.visible===false));

  const inbox = () => member(viewer,"select public.list_app_notifications('park') as value");
  const summary = () => member(viewer,"select public.app_notification_summary('park') as value");
  const originalInbox=await inbox(), originalSummary=await summary();
  assert.equal(originalSummary.notifications,4,'visible like, two replies and an adult reply');
  const metadataSql = `select jsonb_build_object('owner',proowner,'acl',proacl,'definer',prosecdef,
    'volatility',provolatile,'config',proconfig) as value from pg_proc
    where oid='ojjuda_note_internal.notification_card_visible(uuid)'::regprocedure`;
  const metadata=await value(metadataSql);
  const fix=migration('_park_notification_card_visibility.sql');
  await db.exec(fix);
  assert.deepEqual(await matrix(),before,'all 630 visibility outcomes match the production predecessor');
  assert.deepEqual(await value(metadataSql),metadata,'owner, private execute ACL and function security are unchanged');
  assert.deepEqual((await inbox()).items,originalInbox.items,'inbox content and order stay identical');
  assert.deepEqual(await summary(),originalSummary,'badge counts stay identical');
  for (const app of ['agit','pajang']) assert.equal((await member(viewer,
    'select public.list_app_notifications($1::text) as value',[app])).items.length,0,'Park reactions stay in Park');
  await member(viewer,`select public.mark_app_notifications_read_state('park',array[$1],$2::timestamptz,null) as value`,
    [originalInbox.items[0].id,originalInbox.items[0].created_at]);
  assert.equal((await summary()).notifications,originalSummary.notifications-1,'read receipts keep working');
  for (const role of ['anon','authenticated','service_role','park_junior']) assert.equal(await value(
    'select has_function_privilege($1,$2,$3) as value',[role,'ojjuda_note_internal.notification_card_visible(uuid)','execute']),false);

  // A structural performance check avoids flaky wall-clock limits. Unrelated
  // cards must not be read just to decide whether a three-card thread is visible.
  await db.exec(`insert into ojjuda_note.cards(id,author_id,kind)
    select ('10000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'${peer}','memo'
    from generate_series(1,3000) n; analyze ojjuda_note.cards;`);
  const body=definition(fix,'ojjuda_note_internal.notification_card_visible')
    .split('$function$')[1].replaceAll('p_card_id','$1::uuid');
  const plan=async sql=>(await db.query('explain (analyze,format json) '+sql,[id(1002)])).rows[0]['QUERY PLAN'][0].Plan;
  const cardReads=node=>(node['Relation Name']==='cards'
    ?((node['Actual Rows']||0)+(node['Rows Removed by Filter']||0))*(node['Actual Loops']||0):0)
    +(node.Plans||[]).reduce((sum,child)=>sum+cardReads(child),0);
  const previousReads=cardReads(await plan('select exists(select 1 from ojjuda_note.public_cards where id=$1::uuid)'));
  const currentReads=cardReads(await plan(body));
  assert.ok(previousReads>=3000,'the predecessor still rebuilds the full eligible feed');
  // EXPLAIN rounds per-loop averages, so 2 / 3 * 3 can be reported as 2.01.
  assert.ok(Math.round(currentReads)<=3,`the replacement reads only the target and two ancestors (read ${currentReads})`);
  t.diagnostic(`visibility matrix: ${Object.values(before).flat().length} comparisons; card rows read: ${Math.round(previousReads)} -> ${Math.round(currentReads)}`);
});
