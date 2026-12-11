const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {test} = require('node:test');
const {PGlite} = require('@electric-sql/pglite');

function findMigration() {
  if (process.env.ADMIN_AUDIT_MIGRATION) return process.env.ADMIN_AUDIT_MIGRATION;
  const directory = path.join(__dirname, '../supabase/migrations');
  const matches = fs.readdirSync(directory).filter(name => name.endsWith('_admin_support_counts_and_audit.sql'));
  if (matches.length !== 1) throw new Error(`Expected exactly one administrator audit migration, found ${matches.length}`);
  return path.join(directory, matches[0]);
}
const FIX = findMigration();
const SERVICES = process.env.ADMIN_SERVICES_MIGRATION || path.join(__dirname, '../supabase/migrations/20261210150000_admin_app_current_services.sql');
const BEFORE = path.join(__dirname, 'fixtures/admin-audit-before.sql');
const signatures = [
  'public.admin_overview()', 'public.admin_set_report(bigint,text)',
  'public.admin_set_feedback(bigint,text)', 'public.photo_set_status(uuid,text)',
  'public.admin_set_config(text,jsonb)', 'ojjuda_rewards_internal.set_first_visit_ju(integer)',
  'public.admin_banned_add(text,text)', 'public.admin_banned_remove(text)',
  'public.admin_allow_add(text)', 'public.admin_allow_remove(text)',
  'public.admin_base_toggle(text,boolean)', 'ojjuda_admin_internal.activity_label(text)'
];

test('administrator combined support counts and transactional audit records', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const admin = '00000000-0000-4000-8000-000000000001';
  const member = '00000000-0000-4000-8000-000000000002';
  const photoAdmin = '00000000-0000-4000-8000-000000000003';
  const photo1 = '10000000-0000-4000-8000-000000000001';
  const photo2 = '10000000-0000-4000-8000-000000000002';
  const absentPhoto = '10000000-0000-4000-8000-000000000999';
  const value = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.value;
  const as = async (actor, fn, role = 'authenticated') => {
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [actor || '']);
    await db.exec(`set role ${role}`);
    try { return await fn(); } finally { await db.exec('reset role'); }
  };
  const call = (sql, args = []) => value(`select ${sql} as value`, args);
  const logCount = () => value('select count(*)::integer as value from public.admin_log');
  const history = (service = 'all') => call('public.admin_activity_all($1,null,100,0)', [service]);
  const contracts = () => value(`select jsonb_agg(jsonb_build_object(
    'signature',p.oid::regprocedure::text,'returns',pg_get_function_result(p.oid),
    'definer',p.prosecdef,'acl',p.proacl::text) order by p.oid::regprocedure::text) as value
    from pg_proc p where p.oid in (${signatures.map(s => `'${s}'::regprocedure`).join(',')})`);
  const tables = [
    'auth.users','public.user_private','public.reports','public.feedback','public.client_errors',
    'public.coin_charges','public.app_config','public.photo_stages','public.banned_words',
    'public.banned_allow','public.banned_base','public.admin_log','ojjuda_note_internal.inquiries'
  ];
  const snapshot = async () => {
    const result = {};
    for (const table of tables) result[table] = await value(`select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text),'[]'::jsonb) as value from ${table} r`);
    return result;
  };

  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; grant usage on schema auth to anon,authenticated,service_role;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    create table auth.users(id uuid primary key, created_at timestamptz default now());
    create table public.user_private(user_id uuid primary key,banned_until timestamptz);
    create table public.app_admins(user_id uuid primary key);
    create table public.photo_admins(user_id uuid primary key);
    create table public.profiles(id uuid primary key,nickname text);
    create function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$
      select case when current_setting('test.null_admin',true)='true' then null
        else exists(select from public.app_admins where user_id=auth.uid()) end
    $$;
    create function public.photo_is_admin() returns boolean language sql stable set search_path=public as $$
      select public.is_admin() or exists(select from public.photo_admins where user_id=auth.uid())
    $$;
    create function public.norm_text(t text) returns text language sql immutable set search_path=pg_catalog as $$
      select regexp_replace(lower(coalesce(t,'')),'[^가-힣ㄱ-ㅎㅏ-ㅣa-z]','','g')
    $$;
    create table public.reports(id bigint primary key,status text);
    create table public.feedback(id bigint primary key,user_id uuid,kind text,body text,screen text,
      app_version text,user_agent text,status text,created_at timestamptz default now());
    create table public.feedback_ai_jobs(feedback_id bigint primary key,status text,summary text,result text,
      priority text,evidence_url text,updated_at timestamptz,dispatch_status text,dispatch_error text);
    create table public.client_errors(created_at timestamptz default now());
    create table public.coin_charges(created_at timestamptz default now());
    create table public.app_config(key text primary key,value jsonb not null,updated_at timestamptz default now());
    create table public.photo_stages(id uuid primary key,status text);
    create table public.banned_words(word text primary key,category text not null);
    create table public.banned_allow(phrase text primary key);
    create table public.banned_base(word text primary key,active boolean not null);
    create table public.admin_log(id bigint generated by default as identity primary key,admin_id uuid,action text,
      target_user uuid,target text,detail jsonb,created_at timestamptz default now());
    create function public.admin_note(p_action text,p_user uuid,p_target text,p_detail jsonb)
      returns void language sql security definer set search_path=public as $$
      insert into public.admin_log(admin_id,action,target_user,target,detail)
      values(auth.uid(),p_action,p_user,p_target,coalesce(p_detail,'{}'::jsonb))
    $$;
    revoke all on function public.admin_note(text,uuid,text,jsonb) from public,anon,authenticated;
    grant execute on function public.admin_note(text,uuid,text,jsonb) to service_role;
    create schema ojjuda_note_internal; create schema ojjuda_rewards_internal;
    create schema ojjuda_admin_internal; create schema focus_reference; create schema focus_detail;
    grant usage on schema ojjuda_rewards_internal to authenticated;
    create table ojjuda_note_internal.inquiries(id uuid primary key,user_id uuid,app text,body text,status text,
      reply text,created_at timestamptz default now(),updated_at timestamptz default now());
    create table ojjuda_note_internal.moderation_actions(action_id uuid primary key,moderator_id uuid,
      action text,card_id uuid,report_id uuid,reason text,detail jsonb,created_at timestamptz);
    create table ojjuda_note_internal.spend_requests(request_id uuid primary key,user_id uuid,kind text,
      coins integer,result jsonb,created_at timestamptz);
    create table focus_reference.submissions(id uuid primary key,status text,decided_at timestamptz);
    create table focus_detail.submissions(id uuid primary key,status text,decided_at timestamptz);
    insert into auth.users(id) values('${admin}'),('${member}'),('${photoAdmin}');
    insert into public.app_admins values('${admin}');
    insert into public.photo_admins values('${photoAdmin}');
    insert into public.profiles values('${admin}','합성 운영자'),('${member}','합성 회원'),('${photoAdmin}','합성 사진 관리자');
    insert into public.reports values(1,'open'),(2,'reviewed');
    insert into public.feedback(id,user_id,body,screen,status) values
      (201,'${member}','민감 의견 본문','pajang:profile','open'),(202,'${member}','보존할 완료 의견','world:home','done');
    insert into ojjuda_note_internal.inquiries(id,user_id,app,body,status) values
      ('20000000-0000-4000-8000-000000000001','${member}','pajang','합성 미처리1','open'),
      ('20000000-0000-4000-8000-000000000002','${member}','agit','합성 미처리2','open'),
      ('20000000-0000-4000-8000-000000000003','${member}','park','합성 답변완료','resolved');
    insert into public.app_config values('notice','"old notice"','2026-01-01T00:00:00Z'),
      ('first_visit_ju','10','2026-01-01T00:00:00Z');
    insert into public.photo_stages values('${photo1}','pending'),('${photo2}','pending');
    insert into public.banned_base values('기본금칙문구',true);
    insert into public.admin_log(admin_id,action,target,detail,created_at)
      values('${admin}','rename','old-target','{"reason":"이전 처리 기록"}','2026-01-01T00:00:00Z');
  `);
  for (const table of tables) await db.exec(`alter table ${table} enable row level security; revoke all on ${table} from public,anon,authenticated,service_role;`);
  await db.exec(fs.readFileSync(BEFORE, 'utf8'));
  await db.exec(fs.readFileSync(SERVICES, 'utf8'));
  const beforeContract = await contracts(), beforeRows = await snapshot();
  const oldOverview = await as(admin, () => call('public.admin_overview()'));
  const source = fs.readFileSync(FIX);
  await db.exec(source.toString('utf8'));

  await t.test('approved migration preserves RPC contracts, ACLs and every pre-existing row', async () => {
    assert.equal(crypto.createHash('sha256').update(source).digest('hex'),'2bf956e005b82a46a536e9ee7a9e9ea252d14ebbead8f5d7c9d9186be461ff2f');
    assert.deepEqual(await contracts(), beforeContract);
    assert.deepEqual(await snapshot(), beforeRows);
    assert.equal(await value("select has_function_privilege('authenticated','public.admin_note(text,uuid,text,jsonb)','execute') as value"),false);
  });

  await t.test('overview counts open inquiries plus feedback and preserves the old feedback-only field', async () => as(admin, async () => {
    const overview = await call('public.admin_overview()');
    assert.equal(overview.support_open,3);
    assert.equal(overview.feedback_open,1);
    const {support_open,...oldFields} = overview;
    assert.deepEqual(oldFields,oldOverview);
  }));

  const mutations = [
    () => call('public.admin_set_report(1,\'reviewed\')'),
    () => call('public.admin_set_feedback(201,\'done\')'),
    () => call('public.photo_set_status($1,\'approved\')',[photo1]),
    () => call('public.admin_set_config(\'notice\',\'"민감 공지 원문"\')'),
    () => call('ojjuda_rewards_internal.set_first_visit_ju(11)'),
    () => call('public.admin_banned_add(\'민감금칙어\',\'spam\')'),
    () => call('public.admin_banned_remove(\'민감금칙어\')'),
    () => call('public.admin_allow_add(\'비공개허용구문\')'),
    () => call('public.admin_allow_remove(\'비공개허용구문\')'),
    () => call('public.admin_base_toggle(\'기본금칙문구\',false)')
  ];
  await t.test('anonymous, non-admin and NULL admin verdicts cannot mutate or expose the overview', async () => {
    const before = await snapshot();
    for (const [actor,role] of [[null,'authenticated'],[member,'authenticated'],[admin,'anon'],[null,'service_role']]) {
      for (const fn of [...mutations,()=>call('public.admin_overview()')])
        await assert.rejects(() => as(actor,fn,role),error=>error.code==='42501');
    }
    await value("select set_config('test.null_admin','true',false) as value");
    for (const fn of [...mutations,()=>call('public.admin_overview()')])
      await assert.rejects(() => as(admin,fn),error=>error.code==='42501');
    await value("select set_config('test.null_admin','false',false) as value");
    assert.deepEqual(await snapshot(),before);
  });

  await t.test('successful changes create one audit row while retries and no-op updates create none', async () => {
    for (const fn of mutations) {
      const count = await logCount();
      await as(admin,fn);
      assert.equal(await logCount(),count+1);
      const after = await snapshot();
      await as(admin,fn);
      assert.deepEqual(await snapshot(),after,'retry must preserve rows and updated_at');
    }
    await as(admin,() => call('public.admin_banned_add(\'분류검증문구\',\'first\')'));
    const count = await logCount();
    await as(admin,() => call('public.admin_banned_add(\'분류검증문구\',\'second\')'));
    assert.equal(await logCount(),count+1);
    assert.equal(await value("select category as value from public.banned_words where word='분류검증문구'"),'second');
    const after = await snapshot();
    await as(admin,() => call('public.admin_banned_add(\'분류검증문구\',\'second\')'));
    assert.deepEqual(await snapshot(),after);
  });

  await t.test('existing photo-only administrators retain approval access without generic admin rights', async () => {
    assert.equal(await as(photoAdmin,()=>call('public.is_admin()')),false);
    await assert.rejects(()=>as(photoAdmin,()=>call('public.admin_set_report(1,\'actioned\')')),error=>error.code==='42501');
    const count=await logCount();
    await as(photoAdmin,()=>call('public.photo_set_status($1,\'approved\')',[photo2]));
    assert.equal(await logCount(),count+1);
    assert.equal(await value('select status as value from public.photo_stages where id=$1',[photo2]),'approved');
    assert.equal(await value("select admin_id::text as value from public.admin_log where action='agit_photo_status' order by id desc limit 1"),photoAdmin);
  });

  await t.test('invalid inputs and missing targets never produce successful-change audit records', async () => {
    const before = await snapshot();
    await as(admin,async()=>{
      for (const fn of [
        () => call('public.admin_set_report(999,\'reviewed\')'),
        () => call('public.admin_set_report(1,\'invalid\')'),
        () => call('public.admin_set_report(1,null)'),
        () => call('public.admin_set_feedback(999,\'done\')'),
        () => call('public.admin_set_feedback(201,\'invalid\')'),
        () => call('public.photo_set_status($1,\'approved\')',[absentPhoto]),
        () => call('public.admin_banned_remove(\'없는문구\')'),
        () => call('public.admin_allow_remove(\'없는문구\')')
      ]) await fn();
      assert.deepEqual(await call('public.admin_banned_add(\'  \',\'etc\')'),{ok:false,reason:'empty'});
      assert.deepEqual(await call('public.admin_base_toggle(\'없는문구\',true)'),{ok:false,reason:'unknown'});
      for (const fn of [
        () => call('public.photo_set_status($1,\'invalid\')',[photo1]),
        () => call('public.photo_set_status($1,null)',[photo1]),
        () => call('public.admin_set_config(\'unknown\',\'1\')'),
        () => call('public.admin_set_config(null,\'1\')'),
        () => call('public.admin_set_config(\'note_url\',\'"javascript:alert(1)"\')'),
        () => call('ojjuda_rewards_internal.set_first_visit_ju(-1)'),
        () => call('ojjuda_rewards_internal.set_first_visit_ju(1000001)'),
        () => call('ojjuda_rewards_internal.set_first_visit_ju(null)')
      ]) await assert.rejects(fn);
    });
    assert.deepEqual(await snapshot(),before);
  });

  await t.test('combined history uses the correct service and Korean label without sensitive audit payloads', async () => {
    const labels = {
      report_status:'신고 상태 변경',feedback_status:'의견 상태 변경',agit_photo_status:'포토땅따먹기 상태 변경',
      config_update:'운영 설정 변경',banned_word_save:'금칙어 추가·분류 변경',banned_word_remove:'금칙어 삭제',
      allow_phrase_add:'예외 단어 추가',allow_phrase_remove:'예외 단어 삭제',banned_base_toggle:'기본 금칙어 상태 변경'
    };
    const rows = (await db.query('select * from public.admin_log where id>1 order by id')).rows;
    const seen = new Set();
    for (const row of rows) {
      seen.add(row.action);
      assert.deepEqual(Object.keys(row.detail).sort(), row.action==='report_status' || row.action==='feedback_status' || row.action==='agit_photo_status'
        ? ['service','status'] : row.action==='banned_base_toggle' ? ['active','service'] : ['service']);
      assert.equal(row.target_user,null);
      assert.equal(await call('ojjuda_admin_internal.activity_label($1)',[row.action]),labels[row.action]);
    }
    assert.deepEqual([...seen].sort(),Object.keys(labels).sort());
    const serialized=JSON.stringify(rows);
    for(const term of ['민감 공지 원문','민감금칙어','비공개허용구문','기본금칙문구','분류검증문구','민감 의견 본문'])
      assert.equal(serialized.includes(term),false);
    await as(admin,async()=>{
      const pajang=await history('pajang'), agit=await history('agit'), common=await history('common');
      assert.equal(pajang.total_count,1); assert.equal(pajang.items[0].action,'feedback_status');
      assert.equal(agit.total_count,2); assert.ok(agit.items.every(row=>row.action==='agit_photo_status'));
      assert.ok(common.items.some(row=>row.action==='report_status'));
      for(const row of (await history()).items) {
        assert.equal(Object.hasOwn(row,'detail'),false); assert.equal(Object.hasOwn(row,'target'),false);
        if(labels[row.action]) assert.equal(row.action_label,labels[row.action]);
      }
    });
  });

  await t.test('explicit rollback and audit insertion failure roll back each mutation atomically', async () => {
    let before=await snapshot();
    await as(admin,async()=>{
      await db.exec('begin');
      try { await call('public.admin_set_report(1,\'actioned\')'); }
      finally { await db.exec('rollback'); }
    });
    assert.deepEqual(await snapshot(),before);
    await db.exec(`
      insert into public.banned_words values('회수실패검증','etc');
      insert into public.banned_allow values('회수실패검증');
      create function public.test_fail_audit() returns trigger language plpgsql as $$
        begin raise exception 'forced_audit_failure'; end;
      $$;
      create trigger test_fail_audit before insert on public.admin_log for each row execute function public.test_fail_audit();
    `);
    before=await snapshot();
    for(const fn of [
      () => call('public.admin_set_report(1,\'actioned\')'),
      () => call('public.admin_set_feedback(201,\'open\')'),
      () => call('public.photo_set_status($1,\'hidden\')',[photo1]),
      () => call('public.admin_set_config(\'notice\',\'"rollback notice"\')'),
      () => call('ojjuda_rewards_internal.set_first_visit_ju(12)'),
      () => call('public.admin_banned_add(\'새실패검증\',\'etc\')'),
      () => call('public.admin_banned_add(\'분류검증문구\',\'third\')'),
      () => call('public.admin_banned_remove(\'회수실패검증\')'),
      () => call('public.admin_allow_add(\'새실패검증\')'),
      () => call('public.admin_allow_remove(\'회수실패검증\')'),
      () => call('public.admin_base_toggle(\'기본금칙문구\',true)')
    ]) {
      await assert.rejects(()=>as(admin,fn),/forced_audit_failure/);
      assert.deepEqual(await snapshot(),before);
    }
    await as(admin,()=>call('public.admin_set_report(1,\'reviewed\')'));
    assert.deepEqual(await snapshot(),before,'no-op must not attempt audit insertion');
  });
});
