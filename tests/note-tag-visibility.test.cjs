const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { PGlite } = require('@electric-sql/pglite');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

(async () => {
  const db = new PGlite();
  const viewer = '00000000-0000-4000-8000-000000000001';
  const author = '00000000-0000-4000-8000-000000000002';
  const blocked = '00000000-0000-4000-8000-000000000003';
  await db.exec(`
    create schema auth; create schema ojjuda_note; create schema ojjuda_note_internal;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    create table public.profiles(id uuid primary key,nickname text);
    create table ojjuda_note.cards(id uuid primary key default gen_random_uuid(),author_id uuid,
      kind text default 'memo',parent_id uuid,body text default 'fixture',tags text[] default '{}',
      background_key text default '10',created_at timestamptz default statement_timestamp()-interval '1 second',
      edited_at timestamptz,identity_mode text default 'anonymous',archive_due_at timestamptz,
      permanent boolean default false,archived_at timestamptz);
    create table ojjuda_note.reactions(card_id uuid,user_id uuid,kind text);
    create table ojjuda_note_internal.card_moderation(card_id uuid,hidden boolean);
    create table ojjuda_note_internal.blocks(blocker_id uuid,blocked_id uuid);
    create table ojjuda_note_internal.card_visuals(card_id uuid,style jsonb,style_until timestamptz,photo_key text,photo_until timestamptz);
    create table ojjuda_note_internal.card_locations(card_id uuid,coarse_lat double precision,coarse_lon double precision);
    create table ojjuda_note_internal.event_ads(card_id uuid,center_lat double precision,center_lon double precision,
      radius_km integer,starts_at timestamptz,ends_at timestamptz);
    create function ojjuda_note_internal.distance_m(double precision,double precision,double precision,double precision)
      returns double precision language sql immutable as $$select 0::double precision$$;
    create function ojjuda_note_internal.card_visual_for(uuid) returns jsonb language sql stable as $$select '{}'::jsonb$$;
    create function ojjuda_note_internal.effective_archive_due(uuid) returns timestamptz language sql stable as $$select null::timestamptz$$;
  `);
  await db.exec(read('supabase/migrations/20260928071915_fix_note_public_card_visual_projection.sql'));
  await db.exec(read('supabase/migrations/20260928171304_allow_note_age_label_tag.sql'));
  const wordMigration = fs.readdirSync(path.join(root,'supabase/migrations')).find(name => name.endsWith('_note_single_word_tags.sql'));
  assert.ok(wordMigration);
  await db.exec(read(`supabase/migrations/${wordMigration}`));
  const migrationName = fs.readdirSync(path.join(root,'supabase/migrations')).find(name => name.endsWith('_note_tag_search_visibility.sql'));
  assert.ok(migrationName);
  await db.exec(read(`supabase/migrations/${migrationName}`));
  const add = async (tags, extra={}) => (await db.query(`
    insert into ojjuda_note.cards(author_id,tags,kind,parent_id,archived_at)
    values($1,$2,$3,$4,$5) returning id`,
    [extra.author||author,tags,extra.kind||'memo',extra.parent||null,extra.archived||null])).rows[0].id;
  const normal = await add(['일상','산책'],{author:viewer});
  const only = await add(['19금'],{author:viewer});
  const mixed = await add(['일상','19금']);
  await db.query("insert into ojjuda_note.reactions values($1,$3,'bookmark'),($2,$3,'bookmark')",[normal,only,viewer]);
  const hidden = await add(['19금']);
  await db.query('insert into ojjuda_note_internal.card_moderation values($1,true)',[hidden]);
  const blockedCard = await add(['19금'],{author:blocked});
  await db.query('insert into ojjuda_note_internal.blocks values($1,$2)',[viewer,blocked]);
  const archived = await add(['19금'],{archived:'2026-01-01T00:00:00Z'});
  const normalReply = await add(['일상'],{kind:'comment',parent:normal});
  const taggedReply = await add(['일상','19금'],{kind:'comment',parent:normal});
  const normalEvent = await add(['모임'],{kind:'event'});
  const taggedEvent = await add(['모임','19금'],{kind:'event'});
  await db.query(`insert into ojjuda_note_internal.event_ads
    select id,37,127,5,statement_timestamp()-interval '1 hour',statement_timestamp()+interval '1 hour'
    from ojjuda_note.cards where kind='event'`);
  await db.query(`insert into ojjuda_note.cards(author_id,tags,created_at)
    select $1,ARRAY['산책'],statement_timestamp()-make_interval(mins=>g) from generate_series(1,25) g`,[author]);
  await db.exec('insert into ojjuda_note_internal.card_locations select id,37,127 from ojjuda_note.cards');
  const ids = rows => rows.map(row=>row.id);
  const list = async (sort,offset=0,withLocation=false) => (await db.query(
    'select * from ojjuda_note.list_cards($1,$2,$3,30000,20,$4)',
    [sort,withLocation?37:null,withLocation?127:null,{offset}])).rows;
  // Compare every returned field before/after the optimization, for guests and members.
  const snapshots=[];
  for(const actor of ['',viewer]){
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor]);
    for(const sort of ['recent','popular','nearby'])for(const offset of [0,20]){
      snapshots.push({actor,sort,offset,rows:await list(sort,offset,true)});
    }
  }
  await db.exec(read('supabase/migrations/20261009054959_reuse_card_feed_visuals.sql'));
  for(const sample of snapshots){
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[sample.actor]);
    assert.deepEqual(await list(sample.sort,sample.offset,true),sample.rows,'optimized feed preserves all fields, permissions and paging');
  }
  await db.query("select set_config('request.jwt.claim.sub','',false)");
  for (const sort of ['recent','popular','nearby']) {
    const rows = await list(sort,0,sort==='nearby');
    assert.equal(rows.length,20,`${sort}: filtering happens before the page limit`);
    assert.ok(rows.every(row=>!row.tags.includes('19금')));
    const next = await list(sort,20,sort==='nearby');
    assert.equal(next.length,6);
    assert.equal(new Set([...ids(rows),...ids(next)]).size,26);
  }
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[viewer]);
  const withEvents = await list('recent',0,true);
  assert.ok(ids(withEvents).includes(normalEvent));
  assert.ok(!ids(withEvents).includes(taggedEvent));
  const map = (await db.query('select * from ojjuda_note.list_event_map(37,127,100)')).rows;
  assert.deepEqual(map.map(row=>row.event_id),[normalEvent]);

  // Run the actual frontend query builders against Postgres fixture rows.
  class Query {
    constructor() { this.predicates=[]; this.parameters=[]; this.orders=[]; this.fields='*'; }
    select(fields) { this.fields=fields; return this; }
    where(field,op,value) { this.parameters.push(value); this.predicates.push(`${field} ${op} $${this.parameters.length}`); return this; }
    eq(field,value) { return this.where(field,'=',value); }
    contains(field,value) { return this.where(field,'@>',value); }
    not(field,op,value) { assert.equal(op,'cs'); this.parameters.push(value); this.predicates.push(`not (${field} @> $${this.parameters.length}::text[])`); return this; }
    gte(field,value) { return this.where(field,'>=',value); }
    lte(field,value) { return this.where(field,'<=',value); }
    order(field,{ascending}) { this.orders.push(`${field} ${ascending?'asc':'desc'}`); return this; }
    limit(value) { this.pageSize=value; return this; }
    async rows() { return (await db.query(`select ${this.fields} from ojjuda_note.public_cards
      ${this.predicates.length?'where '+this.predicates.join(' and '):''}
      ${this.orders.length?'order by '+this.orders.join(','):''}
      ${this.pageSize?'limit '+this.pageSize:''}`,this.parameters)).rows; }
  }
  const source=read('note/preview.js');
  const context=vm.createContext({query:()=>({from:()=>new Query()}),columns:'id,tags,kind,created_at',
    feedMode:'all',feedSort:'latest',feedTerm:'',feedSnapshot:null,feedCursor:null,editingId:null,kind:'memo',
    tags:{value:''},text:{value:'산책하며 찍은 사진'},manualTags:[],autoTagsNow:[],rejectedTags:new Set(),
    autoTagMode:true, composerRun:1, backdrop:{hidden:false}, document:{activeElement:null},
    updateComposer(){}, recordDraft(){}, wordTagger:()=>['산책','일상','사진','휴식','운동']});
  // The isolated VM must load the real card-length helper used by parsedTags.
  // Do not replace it with a test-only approximation: the ❤️❤️ mask counts as one.
  context.session={user:{id:viewer}};
  vm.runInContext(source.slice(source.indexOf('function parkMember()'),source.indexOf('function noteLoginHref(')),context);
  vm.runInContext(source.slice(source.indexOf('function parkJunior()'),source.indexOf('function locationIsEnabled()')),context);
  const lengthHelper = source.match(/^const maskedTextLength = [^\n]+;/m)?.[0];
  assert.ok(lengthHelper, 'maskedTextLength definition must remain present in the public composer');
  vm.runInContext(lengthHelper, context);
  vm.runInContext(source.slice(source.indexOf('const MAX_CARD_TAGS'),source.indexOf('let wordTagger,')),context);
  assert.equal(vm.runInContext("maskedTextLength('❤️❤️')", context), 1);
  vm.runInContext(source.slice(source.indexOf('const tagList ='),source.indexOf('function shownName(')),context);
  vm.runInContext(source.slice(source.indexOf('function parsedTags('),source.indexOf('function validEventBody(')),context);
  const parsed = raw => { context.raw=raw; const values=vm.runInContext('parsedTags(raw)',context); return values && Array.from(values); };
  for (const input of ['일상 산책 19금','  #일상   #산책, ##19금  ','일상\t산책\n19금','일상\u00a0산책\u300019금']) {
    assert.deepEqual(parsed(input),['일상','산책','19금']);
  }
  assert.equal(parsed('a b c d'),null);
  assert.equal(parsed('a b c d e f'),null);
  assert.equal(parsed('일상 일상'),null);
  assert.equal(parsed('a'.repeat(202)),null);
  assert.deepEqual(parsed(' , #  '),[]);
  const adminSource=read('note/admin.js');
  const adminContext=vm.createContext({tags:{input:{value:' #일상\t산책,  19금 '}}});
  vm.runInContext(adminSource.match(/const selectedTags = [^\n]+;/)[0],adminContext);
  assert.deepEqual(Array.from(vm.runInContext('selectedTags()',adminContext)),['일상','산책','19금']);

  for (const term of ['19금','#19금','일상 19금']) {
    context.feedTerm=term;
    assert.equal(vm.runInContext('initialComposerTags()',context),'19금');
    assert.equal(vm.runInContext("initialComposerTags('산책')",context),'19금, 산책');
    assert.equal(vm.runInContext("initialComposerTags('19금 산책')",context),'19금, 산책');
  }
  context.editingId=normal;
  assert.equal(vm.runInContext("initialComposerTags('산책')",context),'산책','editing must retain the existing classification');
  context.editingId=null; context.feedTerm='일상';
  assert.equal(vm.runInContext('initialComposerTags()',context),'');
  context.feedTerm='19금'; context.kind='comment';
  assert.equal(vm.runInContext('initialComposerTags()',context),'19금');
  context.kind='event';
  assert.equal(vm.runInContext('initialComposerTags()',context),'');
  context.kind='memo';
  await vm.runInContext('tags.value=initialComposerTags(); manualTags=tagList(tags.value); refreshAutoTags()',context);
  assert.deepEqual(parsed(context.tags.value),['19금','산책','일상','사진','휴식']);
  assert.equal(vm.runInContext("tagList(initialComposerTags('a b c d e')).length",context),5,'reserve a slot for the search-only tag when restoring a draft');
  await vm.runInContext("tags.value=initialComposerTags('a b c d e'); manualTags=tagList(tags.value); refreshAutoTags()",context);
  assert.equal(context.tags.value,'19금, a, b, c, d');
  assert.equal(parsed(context.tags.value).length, 5);
  context.feedTerm='';
  vm.runInContext(source.slice(source.indexOf('function filterSearchOnlyTags('),source.indexOf('async function loadFeed(')),context);
  const search = async tag => { context.feedTerm=tag; return await vm.runInContext('filteredFeed()',context).rows(); };
  assert.ok((await search('')).every(row=>!row.tags.includes('19금')));
  assert.deepEqual(ids(await search('일상')),[normal], 'a shared ordinary tag must not reveal mixed-tag cards');
  assert.deepEqual(ids(await search('일상 산책')),[normal], 'space-separated search terms are individual tags');
  assert.deepEqual(ids(await search('19금 일상')),[mixed], 'multi-tag search may show 19금 only when explicitly included');
  assert.deepEqual(new Set(ids(await search('19금'))),new Set([only,mixed]), 'explicit tag search reveals tagged cards and preserves moderation');
  assert.ok(!ids(await search('19금')).some(id=>[hidden,blockedCard,archived].includes(id)));
  const older = await add(['오래된산책']);
  const newer = await add(['오래된산책']);
  await db.query("update ojjuda_note.cards set created_at=statement_timestamp()-interval '12 days' where id=$1",[older]);
  await db.query("insert into ojjuda_note.reactions values($1,$2,'like')",[older,viewer]);
  for (const previousTab of ['latest','popular']) {
    context.feedSort=previousTab;
    assert.deepEqual(ids(await search('오래된산책')),[newer,older],
      `tag search after ${previousTab} includes older cards in newest-first order`);
  }
  const popularIds=ids(await list('popular'));
  assert.ok(popularIds.includes(newer));
  assert.ok(!popularIds.includes(older));
  context.feedSort='latest';
  for (const mode of ['saved','mine']) {
    context.feedMode=mode;
    assert.deepEqual(ids(await search('')),[normal], `${mode}: hide tagged cards without hiding ordinary cards`);
  }
  context.feedMode='all'; context.feedTerm='';
  assert.equal(vm.runInContext("canDisplayTaggedCard({tags:['일상','19금']})",context),false);
  context.feedTerm='일상';
  assert.equal(vm.runInContext("canDisplayTaggedCard({tags:['일상','19금']})",context),false);
  context.feedTerm='19금';
  assert.equal(vm.runInContext("canDisplayTaggedCard({tags:['일상','19금']})",context),true);
  context.request=new Query().select('id,tags').eq('kind','comment').eq('parent_id',normal);
  assert.deepEqual(ids(await vm.runInContext('filterSearchOnlyTags(request)',context).rows()),[normalReply]);
  context.request=new Query().select('id,tags').eq('kind','comment').eq('parent_id',normal);
  assert.deepEqual(new Set(ids(await vm.runInContext("filterSearchOnlyTags(request,'19금')",context).rows())),new Set([normalReply,taggedReply]));
  const tagsRequest = new Query().select('tags').eq('kind','memo'); context.request=tagsRequest;
  const suggested = await vm.runInContext('filterSearchOnlyTags(request)',context).rows();
  assert.ok(suggested.every(row=>!row.tags.includes('19금')));
  // Exercise the same public card projection used for nested replies and shared links.
  await db.exec(`create role anon; create role authenticated;
    create table auth.users(id uuid primary key);
    insert into auth.users select distinct author_id from ojjuda_note.cards;`);
  const threadMigration = fs.readdirSync(path.join(root,'supabase/migrations')).find(name => name.endsWith('_note_thread_aliases.sql'));
  const before = await add([], {author:viewer,kind:'comment',parent:normalReply});
  await db.exec(read(`supabase/migrations/${threadMigration}`));
  await db.query('insert into public.profiles values ($1,$2),($3,$4)',[viewer,'원글 계정 닉네임',author,'답글 계정 닉네임']);
  await db.query("update ojjuda_note.cards set identity_mode='nickname' where id=$1",[before]);
  const namedReply = async (writer,parent) => (await db.query(`insert into ojjuda_note.cards
    (author_id,kind,parent_id,identity_mode) values($1,'comment',$2,'nickname') returning id`,[writer,parent])).rows[0].id;
  const separate = (await db.query(`insert into ojjuda_note.cards(author_id,identity_mode)
    values($1,'nickname') returning id`,[viewer])).rows[0].id;
  const earlierNamed = await namedReply(author,separate);
  const firstAnonymous = await add([], {author,kind:'comment',parent:earlierNamed});
  // PGlite can assign consecutive inserts the same millisecond. This case
  // specifically checks a named comment strictly before the first anonymous one.
  await db.query(`update ojjuda_note.cards set created_at = case when id=$1
    then timestamptz '2026-11-12 10:00:00+00' else timestamptz '2026-11-12 10:01:00+00' end
    where id in ($1,$2)`,[earlierNamed,firstAnonymous]);
  const correction = fs.readdirSync(path.join(root,'supabase/migrations')).find(name => name.endsWith('_inherit_reply_alias.sql'));
  await db.exec(read(`supabase/migrations/${correction}`));
  vm.runInContext(source.slice(source.indexOf('const ANON_ALIAS_EXPANDED_AT'),source.indexOf('const GENDER_LOOK')),context);
  vm.runInContext(source.slice(source.indexOf('function shownName('),source.indexOf('function dateLabel(')),context);
  const publicCard = async id => (await db.query('select * from ojjuda_note.public_cards where id=$1',[id])).rows[0];
  const rootCard = await publicCard(normal);
  context.card = rootCard;
  const originalName = vm.runInContext('anonAlias(card.id, card.created_at).name',context);
  const visibleName = async id => {
    context.card = await publicCard(id);
    return vm.runInContext('shownName(card).name',context);
  };
  assert.equal(await visibleName(normal),originalName);
  assert.equal(await visibleName(before),originalName,'backfilled nested reply keeps original author name');
  const after = await add([], {author:viewer,kind:'comment',parent:normalReply});
  assert.equal(await visibleName(after),originalName,'new nested reply keeps original author name');
  const sibling = await add([], {author,kind:'comment',parent:after});
  assert.equal(await visibleName(sibling),await visibleName(normalReply),'returning reply author keeps their own name');
  const otherThreadReply = await add([], {author:viewer,kind:'comment',parent:only});
  assert.equal(await visibleName(otherThreadReply),await visibleName(only));
  const registry = (await db.query('select thread_id from ojjuda_note_internal.thread_aliases where author_id=$1',[viewer])).rows;
  assert.ok([normal,only].every(id=>registry.some(row=>row.thread_id===id)),'separate entries for unrelated conversations');
  await db.query("update ojjuda_note.cards set identity_mode='nickname' where id=$1",[after]);
  assert.equal(await visibleName(after),originalName,'a saved account-nickname preference cannot replace a thread alias');
  assert.equal((await publicCard(after)).identity_mode,'anonymous');
  const snailName = await visibleName(normalReply);
  const snailAgain = await namedReply(author,after);
  const dolphinAgain = await namedReply(viewer,snailAgain);
  assert.equal(await visibleName(snailAgain),snailName);
  assert.equal(await visibleName(dolphinAgain),originalName);
  assert.equal(await visibleName(separate),'원글 계정 닉네임','named root in another conversation');
  assert.equal(await visibleName(earlierNamed),'답글 계정 닉네임','a named comment before the first anonymous card stays named');
  assert.equal((await publicCard(sibling)).my_reply_alias,originalName,'the reply composer sees the current viewer’s own alias');
  await db.query("select set_config('request.jwt.claim.sub','',false)");
  assert.equal((await publicCard(sibling)).my_reply_alias,null,'a guest gets no personalized alias');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[viewer]);
  assert.equal(await visibleName(before),originalName);
  await db.query('insert into ojjuda_note_internal.card_moderation values ($1,true)',[normalReply]);
  assert.equal(await publicCard(after),undefined,'hidden parent hides its descendants');
  for (const role of ['anon','authenticated']) {
    const privileges = await db.query("select has_table_privilege($1,'ojjuda_note_internal.thread_aliases','select') as can_read",[role]);
    assert.equal(privileges.rows[0].can_read,false);
  }
  // Apply only the public view grants in this isolated fixture. Each reader
  // must see the public root, while moderation and personal blocks still hold.
  const blockedReply = await add([], {kind:'comment',parent:blockedCard});
  await db.exec('grant usage on schema auth,ojjuda_note to anon,authenticated; grant select on ojjuda_note.public_cards to anon,authenticated');
  for (const [role,actor] of [['anon',''],['authenticated',viewer],['authenticated',author]]) {
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor]);
    await db.exec('set role '+role);
    const rows = (await db.query('select id,is_mine from ojjuda_note.public_cards where id=any($1::uuid[])',
      [[normal,hidden,archived,normalEvent,normalReply,after,blockedCard,blockedReply]])).rows;
    const expected = actor===viewer ? [normal] : [normal,blockedCard,blockedReply];
    assert.deepEqual(new Set(ids(rows)),new Set(expected),'public rows match the reader and visible parent chain');
    assert.equal(rows.find(card=>card.id===normal).is_mine,actor===viewer);
    await db.exec('reset role');
  }
  // Compare every public field with the old feed for each reader, including
  // reactions, aliases and moderated descendants, under the production RLS model.
  await db.exec(`create role service_role;
    grant usage on schema ojjuda_note,ojjuda_note_internal,auth to anon,authenticated,service_role;
    grant select on ojjuda_note.public_cards to service_role;
    alter table public.profiles add column private_fixture_value text;
    alter table public.profiles enable row level security;
    alter table ojjuda_note.cards enable row level security;
    alter table ojjuda_note.reactions enable row level security;
    alter table ojjuda_note_internal.blocks enable row level security;
    alter table ojjuda_note_internal.card_moderation enable row level security;
    alter table ojjuda_note_internal.card_visuals enable row level security;`);
  await db.query("insert into ojjuda_note.reactions values ($1,$2,'like'),($1,$3,'bookmark')",[normal,author,viewer]);
  const readers=[['anon',''],['authenticated',viewer],['authenticated',author],['service_role','']];
  async function snapshot(role,actor){
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor]);
    await db.exec('set role '+role);
    try { return (await db.query('select * from ojjuda_note.public_cards order by id')).rows; }
    finally { await db.exec('reset role'); }
  }
  const expected=[];
  for(const [role,actor] of readers) expected.push(await snapshot(role,actor));
  assert.ok(expected.every(rows=>rows.length>0));
  const feedMigration=fs.readdirSync(path.join(root,'supabase/migrations')).find(name=>name.endsWith('_restrict_public_card_feed_reader.sql'));
  await db.exec(read('supabase/migrations/'+feedMigration));
  for(const [i,[role,actor]] of readers.entries()){
    assert.deepEqual(await snapshot(role,actor),expected[i],role+' exact public projection');
    assert.equal((await db.query("select pg_has_role($1,'ojjuda_note_feed_reader','member') as member",[role])).rows[0].member,false);
  }
  const permissions=(await db.query(`select r.rolcanlogin,r.rolbypassrls,r.rolsuper,
    has_column_privilege(r.oid,'public.profiles','private_fixture_value','select') as private_profile,
    has_table_privilege(r.oid,'ojjuda_note.cards','update') as writes,
    has_schema_privilege(r.oid,'ojjuda_note_internal','create') as creates
    from pg_roles r where rolname='ojjuda_note_feed_reader'`)).rows[0];
  assert.ok(Object.values(permissions).every(value=>value===false));
  assert.equal((await db.query("select 'security_invoker=true'=any(reloptions) as invoker from pg_class where oid='ojjuda_note.public_cards'::regclass")).rows[0].invoker,true);
  assert.equal((await db.query("select pg_get_userbyid(relowner) as owner from pg_class where oid='ojjuda_note_internal.visible_cards_feed'::regclass")).rows[0].owner,'ojjuda_note_feed_reader');
  await db.close();
  console.log('PASS: single-word tags, whitespace parsing, search-driven composer defaults, mixed tags, explicit search, pagination and existing moderation');
})().catch(error=>{console.error(error);process.exitCode=1;});
