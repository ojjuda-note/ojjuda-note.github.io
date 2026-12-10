const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const {PGlite} = require('@electric-sql/pglite');

test('administrator application scopes, current fortune and unified history use the database', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const admin = '00000000-0000-4000-8000-000000000001';
  const member = '00000000-0000-4000-8000-000000000002';
  const id = n => `10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
  const value = async (sql,args=[]) => (await db.query(sql,args)).rows[0]?.value;
  const as = async (actor,fn,role='authenticated') => {
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor || '']);
    await db.exec(`set role ${role}`);
    try {return await fn();} finally {await db.exec('reset role');}
  };
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; grant usage on schema auth to anon,authenticated,service_role;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    create table public.app_admins(user_id uuid primary key);
    create table public.profiles(id uuid primary key,nickname text);
    create function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$
      select case when current_setting('test.null_admin',true)='true' then null
        else exists(select from public.app_admins where user_id=auth.uid()) end
    $$;
    insert into public.app_admins values('${admin}');
    insert into public.profiles values('${admin}','운영자'),('${member}','검증100%_회원');
    create schema ojjuda_note_internal;
    create table ojjuda_note_internal.inquiries(
      id uuid primary key,user_id uuid,app text,body text,status text,reply text,
      created_at timestamptz,updated_at timestamptz
    );
    create table public.feedback(
      id bigint primary key,user_id uuid,kind text,body text,screen text,app_version text,
      user_agent text,status text,created_at timestamptz,diagnostics jsonb
    );
    create table public.feedback_ai_jobs(
      feedback_id bigint primary key,status text,summary text,result text,priority text,
      evidence_url text,updated_at timestamptz,dispatch_status text,dispatch_error text,
      lease_token uuid,dispatch_nonce uuid
    );
    create table public.admin_log(
      id bigint primary key,admin_id uuid,action text,target_user uuid,target text,detail jsonb,created_at timestamptz
    );
    create table ojjuda_note_internal.moderation_actions(
      action_id uuid primary key,moderator_id uuid,subject_user_id uuid,action text,
      card_id uuid,report_id uuid,reason text,detail jsonb,created_at timestamptz
    );
    create table ojjuda_note_internal.spend_requests(
      request_id uuid primary key,user_id uuid,kind text,coins integer,result jsonb,created_at timestamptz
    );
    create schema focus_reference; create schema focus_detail;
    create table focus_reference.submissions(
      id uuid primary key,status text,decided_at timestamptz,photo bytea,owner_hash bytea,look jsonb,scene text
    );
    create table focus_detail.submissions(
      id uuid primary key,status text,decided_at timestamptz,photo bytea,before_photo bytea,
      owner_hash bytea,settings jsonb,scene text
    );
    create schema ojjuda_note;
    create function ojjuda_note.admin_inquiries(text default 'all',integer default 50,integer default 0)
      returns jsonb language sql stable as $$select '{"legacy":"inquiries"}'::jsonb$$;
    create function public.admin_feedback(text) returns json language sql stable as $$select '[{"legacy":"feedback"}]'::json$$;
    create function public.admin_activity_list(text default 'world',text default null,integer default 30,integer default 0)
      returns jsonb language sql stable as $$select '{"legacy":"activity"}'::jsonb$$;
    alter default privileges grant execute on functions to anon,authenticated,service_role;
  `);
  const existing = await value(`select jsonb_agg(pg_get_functiondef(p.oid) order by p.oid) as value
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where (n.nspname='public' and p.proname in ('admin_feedback','admin_activity_list'))
      or (n.nspname='ojjuda_note' and p.proname='admin_inquiries')`);
  const tables = ['ojjuda_note_internal.inquiries','public.feedback','public.feedback_ai_jobs','public.admin_log',
    'ojjuda_note_internal.moderation_actions','ojjuda_note_internal.spend_requests',
    'focus_reference.submissions','focus_detail.submissions'];
  for(const table of tables) await db.exec(`alter table ${table} enable row level security; revoke all on ${table} from public,anon,authenticated,service_role;`);
  await db.exec(`revoke all on schema ojjuda_note_internal,focus_reference,focus_detail from public,anon,authenticated,service_role;
    insert into ojjuda_note_internal.inquiries
      select ('20000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'${member}','pajang','파장 문의','open',null,
        '2026-12-10T05:00:00Z'::timestamptz+n*interval '1 second','2026-12-10T05:00:00Z' from generate_series(1,140) n;
    insert into public.feedback
      select n,'${member}','idea','파장 의견','pajang:profile','1','fixture','open',
        '2026-12-10T05:00:00Z'::timestamptz+n*interval '1 second','{"secret":"not projected"}'::jsonb from generate_series(1,140) n;
  `);
  const inquiry = async (n,app,body,status='open') => db.query(`insert into ojjuda_note_internal.inquiries values($1,$2,$3,$4,$5,null,$6,$6)`,
    [id(n),member,app,body,status,'2026-12-09T03:00:00Z']);
  await inquiry(1,'agit','[파장 · 오늘의 질문 제안]\n다른 앱의 문구를 인용한 아지트 문의'); await inquiry(2,'agit','아지트 둘째 문의');
  await inquiry(3,'legacy','[파장 · 오늘의 질문 제안]\n제안 본문');
  await inquiry(4,'legacy','이전 공통 문의'); await inquiry(5,'park','[파장 · 오늘의 질문 제안]\n다른 앱의 문구를 인용한 공원 문의');
  await inquiry(6,'future-app','출처를 알 수 없는 문의'); await inquiry(7,'agit','이미 답변한 문의','resolved');
  await inquiry(8,null,'[파장 · 오늘의 질문 제안]\n앱 정보 없는 이전 제안');
  const feedback = async (n,screen,status='open') => db.query(`insert into public.feedback values($1,$2,'bug','합성 의견',$3,'1','fixture',$4,$5,'{"token":"not projected"}')`,
    [n,member,screen,status,'2026-12-09T03:00:00Z']);
  await feedback(201,'world:settings'); await feedback(202,'agit:home');
  await feedback(203,'note:card'); await feedback(204,'park:feed');
  await feedback(205,'unknown:pajang'); await feedback(206,''); await feedback(207,'life:settings');
  await feedback(208,'world:my','done');
  await db.query(`insert into public.feedback_ai_jobs(feedback_id,status,summary,result,priority,updated_at,lease_token)
    values(202,'done','검토 요약','검토 결과','normal','2026-12-09T04:00:00Z',$1)`,[id(99)]);
  const log = async (n,action,detail={},at='2026-12-10T08:00:00Z') => db.query(`insert into public.admin_log values($1,$2,$3,$4,'PRIVATE_TARGET',$5,$6)`,
    [n,admin,action,member,detail,at]);
  await log(1,'pajang_balance_question_delete',{reason:'질문 정리',private:'DO_NOT_RETURN'});
  await log(2,'park_auto_card_active',{before:true,after:false});
  await log(3,'rename',{reason:'이름 수정',private:'DO_NOT_RETURN'});
  await log(4,'unknown_operation',{private:'DO_NOT_RETURN'});
  await log(5,'group_feed_view'); await log(6,'custom_operation',{service:'star'});
  await log(7,'custom_lifetime',{app:'life'});
  const moderation = async (n,action,card=null,detail={}) => db.query(`insert into ojjuda_note_internal.moderation_actions values($1,$2,$3,$4,$5,null,'합성 처리 사유',$6,$7)`,
    [id(n),admin,member,action,card,detail,'2026-12-10T08:00:00Z']);
  await moderation(11,'archive_card',id(200));
  await moderation(12,'reply_inquiry',null,{inquiry_id:id(1)});
  await moderation(13,'reply_inquiry',null,{inquiry_id:id(3)});
  await moderation(14,'update_settings');
  await moderation(15,'reply_inquiry',null,{inquiry_id:'malformed-inquiry-id'});
  await db.query(`insert into focus_reference.submissions values($1,'approved','2026-12-10T09:00:00Z',decode('deadbeef','hex'),decode('aabb','hex'),'{"private":"DO_NOT_RETURN"}','face')`,[id(21)]);
  await db.query(`insert into focus_detail.submissions values($1,'rejected','2026-12-10T10:00:00Z',decode('deadbeef','hex'),decode('aabb','hex'),decode('ccdd','hex'),'{"private":"DO_NOT_RETURN"}','body')`,[id(22)]);
  await db.query(`insert into focus_reference.submissions(id,status,decided_at) values($1,'pending',null),($2,'withdrawn','2026-12-10T11:00:00Z')`,[id(23),id(24)]);
  const purchase = async (n,kind,coins,result,at='2026-12-10T07:00:00Z') => db.query(`insert into ojjuda_note_internal.spend_requests values($1,$2,$3,$4,$5,$6)`,
    [id(n),member,kind,coins,result,at]);
  await purchase(31,'fortune_reading_v1',10,{ok:true,day_key:'PRIVATE_DAY',reading:'PRIVATE_READING',price:9999});
  await purchase(32,'biorhythm_reading_v1',5,{ok:true,birth:'PRIVATE_BIRTH'});
  await purchase(33,'tarot_reading_v1',10,{ok:true,topic:'love',drawn:'PRIVATE_DRAW'});
  await purchase(34,'saju_reading_v1',10,{ok:true});
  await purchase(35,'saju_reading_v2',10,{ok:true,topic:'annual',year:'2026'});
  await purchase(36,'saju_compatibility_v1',20,{ok:true,private:'PRIVATE_DETAILS'});
  await purchase(37,'fortune_reading_v1',0,{ok:true,replayed:true});
  await purchase(38,'fortune_reading_v1',10,{ok:false});
  await purchase(39,'fortune_reading_v1',10,{ok:'true'});
  await purchase(40,'fortune_reading_v1',-10,{ok:true});
  await purchase(41,'saju_reading_all_v3',30,{ok:true});
  await purchase(42,'fortune_reading_v1',10,{ok:true},'2026-12-09T15:00:00Z');
  await purchase(43,'fortune_reading_v1',10,{ok:true},'2026-12-10T15:00:00Z');
  await purchase(44,'saju_reading_v2',10,{ok:true,topic:'monthly',year:'9'.repeat(100)});

  const snapshot = async () => {
    const result={};
    for(const table of tables) result[table]=await value(`select md5(coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text),'[]'::jsonb)::text) as value from ${table} r`);
    return result;
  };
  const before = await snapshot();
  await db.exec(fs.readFileSync(path.join(__dirname,'../supabase/migrations/20261210150000_admin_app_current_services.sql'),'utf8'));
  const inquiries = (service='all',status='open',limit=30,offset=0) => value('select public.admin_inquiries_scoped($1,$2,$3,$4) as value',[service,status,limit,offset]);
  const feedbacks = (service='all',status='open',limit=30,offset=0) => value('select public.admin_feedback_scoped($1,$2,$3,$4) as value',[service,status,limit,offset]);
  const history = (service='all',action=null,limit=40,offset=0) => value('select public.admin_activity_all($1,$2,$3,$4) as value',[service,action,limit,offset]);
  const fortunes = (product='current',query='',from=null,to=null,limit=30,offset=0) => value('select public.admin_fortune_purchases($1,$2,$3,$4,$5,$6) as value',[product,query,from,to,limit,offset]);
  const signatures=[
    'public.admin_inquiries_scoped(text,text,integer,integer)','ojjuda_admin_internal.inquiries_scoped(text,text,integer,integer)',
    'public.admin_feedback_scoped(text,text,integer,integer)','ojjuda_admin_internal.feedback_scoped(text,text,integer,integer)',
    'public.admin_activity_all(text,text,integer,integer)','ojjuda_admin_internal.activity_all(text,text,integer,integer)',
    'public.admin_fortune_purchases(text,text,date,date,integer,integer)','ojjuda_admin_internal.fortune_purchases(text,text,date,date,integer,integer)'
  ];

  await t.test('administrator authorization survives permissive function defaults', async () => {
    for(const signature of signatures) {
      for(const role of ['anon','service_role']) assert.equal(await value('select has_function_privilege($1,$2,\'execute\') as value',[role,signature]),false);
      assert.equal(await value('select has_function_privilege(\'authenticated\',$1,\'execute\') as value',[signature]),true);
    }
    for(const query of [inquiries,feedbacks,history,fortunes]) {
      for(const [actor,role] of [[null,'authenticated'],[member,'authenticated'],[admin,'anon'],[admin,'service_role']])
        await assert.rejects(()=>as(actor,()=>query(),role),error=>error.code==='42501');
    }
    await value("select set_config('test.null_admin','true',false) as value");
    await assert.rejects(()=>as(admin,()=>history()),error=>error.code==='42501');
    await value("select set_config('test.null_admin','false',false) as value");
    for(const table of tables) assert.equal(await value('select has_table_privilege(\'authenticated\',$1,\'select\') as value',[table]),false);
  });

  await t.test('inquiry service filter precedes limit and excludes old Pajang proposals', async () => as(admin,async()=>{
    const page=await inquiries('agit','open',1,0),next=await inquiries('agit','open',1,1);
    assert.equal(page.total_count,2); assert.equal(page.items.length,1); assert.equal(page.items[0].id,id(2));
    assert.equal(next.items[0].id,id(1)); assert.ok([...page.items,...next.items].every(r=>r.service==='agit'));
    assert.equal((await inquiries('agit','all')).total_count,3);
    const pajang=await inquiries('pajang','open',100,100);
    assert.equal(pajang.total_count,142); assert.equal(pajang.items.length,42);
    assert.ok(pajang.items.some(r=>r.id===id(3)),'old legacy proposals are classified by their exact header');
    assert.ok(pajang.items.some(r=>r.id===id(8)),'missing app metadata can use the old header');
    assert.ok(!pajang.items.some(r=>[id(1),id(5)].includes(r.id)),'quoted headers cannot override explicit apps');
    const common=await inquiries('common'); assert.equal(common.total_count,2);
    assert.ok(common.items.every(r=>!r.body.startsWith('[파장 · 오늘의 질문 제안]')));
    const park=await inquiries('park'); assert.equal(park.total_count,1); assert.equal(park.items[0].id,id(5));
    assert.ok(next.items[0].body.startsWith('[파장 · 오늘의 질문 제안]'),'explicit Agit app survives copied header');
    assert.equal((await inquiries('focus')).total_count,0);
    assert.equal((await inquiries('life')).total_count,0);
  }));

  await t.test('feedback is scoped and paginated on the server with bounded public metadata', async () => as(admin,async()=>{
    const page=await feedbacks('agit','open',1,0),next=await feedbacks('agit','open',1,1);
    assert.equal(page.total_count,2); assert.equal(page.items[0].id,202); assert.equal(next.items[0].id,201);
    assert.equal(page.items[0].ai.summary,'검토 요약');
    assert.equal((await feedbacks('agit','done')).total_count,1);
    assert.equal((await feedbacks('pajang','open',100,100)).items.length,40);
    assert.equal((await feedbacks('park')).total_count,2);
    assert.equal((await feedbacks('common')).total_count,2);
    assert.equal((await feedbacks('lifetime')).items[0].service,'lifetime');
    assert.deepEqual(await feedbacks('life'),await feedbacks('lifetime'));
    const serial=JSON.stringify(page); assert.ok(!/diagnostics|lease_token|dispatch_nonce|not projected/.test(serial));
  }));

  await t.test('history merges all applications chronologically with stable pages and Korean action labels', async () => as(admin,async()=>{
    const all=await history(),first=await history('all',null,3,0),next=await history('all',null,3,3);
    assert.equal(all.total_count,14); assert.equal(all.items[0].action,'focus_detail_reject');
    assert.equal(all.items[1].action,'focus_reference_approve');
    assert.ok(all.items.every((r,i)=>!i||new Date(all.items[i-1].created_at)>=new Date(r.created_at)));
    assert.equal(new Set([...first.items,...next.items].map(r=>r.id)).size,6);
    assert.equal((await history('agit')).total_count,2); assert.equal((await history('park')).total_count,2);
    assert.equal((await history('pajang')).total_count,2); assert.equal((await history('focus')).total_count,2);
    assert.equal((await history('star')).total_count,1); assert.equal((await history('lifetime')).total_count,1);
    assert.deepEqual(await history('life'),await history('lifetime'));
    const common=await history('common'); assert.equal(common.total_count,4);
    assert.ok(common.items.some(r=>r.action==='update_settings'));
    assert.equal(common.items.find(r=>r.action==='unknown_operation').action_label,'운영 처리');
    assert.equal((await history('park','park_auto_card_active')).items[0].action_label,'공원 자동 카드 상태 변경');
    assert.equal((await history('pajang','pajang_balance_question_delete')).items[0].action_label,'파장 선택 질문 삭제');
    assert.ok(all.items.every(r=>/[가-힣]/.test(r.action_label)));
    const serial=JSON.stringify(all);
    for(const sensitive of ['DO_NOT_RETURN','PRIVATE_TARGET','"owner_hash"','"before_photo"','"photo"','"settings"','"look"','"detail"','"target_user"'])
      assert.ok(!serial.includes(sensitive),sensitive);
    assert.ok((await history('focus')).items.every(r=>r.admin_nick===null),'do not invent a focus reviewer identity');
  }));

  await t.test('current fortune and full history are explicit while old all/default consumers remain compatible', async () => as(admin,async()=>{
    const current=await fortunes(); assert.equal(current.total_count,4); assert.equal(current.fortune_count,3);
    assert.equal(current.biorhythm_count,1); assert.equal(current.total_ju,35);
    assert.ok(current.items.every(r=>['fortune','biorhythm'].includes(r.product)));
    assert.ok(current.items.filter(r=>r.product==='fortune').every(r=>r.topic==='daily'&&r.topic_title==='오늘의 운세'&&r.coins===10));
    const legacy=await fortunes('legacy'); assert.equal(legacy.total_count,5);
    assert.equal(legacy.tarot_count,1); assert.equal(legacy.saju_count,4); assert.equal(legacy.total_ju,60);
    assert.equal(legacy.items.find(r=>r.request_id===id(44)).year,null);
    const oldAll=await fortunes('all'),allServices=await fortunes('all_services');
    assert.equal(oldAll.total_count,6); assert.equal(oldAll.total_ju,65); assert.equal(oldAll.fortune_count,0);
    assert.equal(allServices.total_count,9); assert.equal(allServices.fortune_count,3);
    // The deployed old Web/Native consumer accepts only the original products
    // and requires their three summary counts to equal total_count. Extra keys
    // are ignored, so fortune_count=0 does not invalidate an old response.
    const legacyAccepts=data=>Array.isArray(data.items)
      && ['total_count','total_ju','tarot_count','saju_count','biorhythm_count'].every(k=>Number.isSafeInteger(data[k])&&data[k]>=0)
      && data.tarot_count+data.saju_count+data.biorhythm_count===data.total_count
      && data.items.every(r=>['tarot','saju','biorhythm'].includes(r.product));
    assert.equal(legacyAccepts(oldAll),true);
    assert.equal(legacyAccepts(allServices),false,'new products must be opt-in for a new consumer');
    assert.equal((await fortunes('saju')).total_count,4); assert.equal((await fortunes('tarot')).total_count,1);
    assert.equal((await fortunes('biorhythm')).total_count,1);
    assert.deepEqual(await value('select public.admin_fortune_purchases() as value'),oldAll);
    assert.deepEqual(await value('select ojjuda_admin_internal.fortune_purchases() as value'),oldAll);
    const serial=JSON.stringify(allServices);
    assert.ok(!/PRIVATE_|day_key|birth|reading|drawn|entitlement|result/.test(serial));
  }));

  await t.test('Korean date boundaries and literal account searches do not change ledger totals', async () => as(admin,async()=>{
    const day=await fortunes('fortune','','2026-12-10','2026-12-10');
    assert.equal(day.total_count,2); assert.ok(day.items.some(r=>r.request_id===id(42)));
    assert.ok(!day.items.some(r=>r.request_id===id(43)));
    assert.equal((await fortunes('current','100%_')).total_count,4);
    assert.equal((await fortunes('current',member)).total_count,4);
    assert.equal((await fortunes('current','absent')).total_count,0);
    const page=await fortunes('all_services','',null,null,1,999); assert.equal(page.total_count,9); assert.equal(page.items.length,0);
  }));

  await t.test('bad pages are rejected, old support APIs and every source row remain unchanged', async () => {
    for(const query of [inquiries,feedbacks,history]) {
      for(const service of [null,'bad',' agit ']) await assert.rejects(()=>as(admin,()=>query(service)),error=>error.code==='22023');
      for(const limit of [null,0,101]) await assert.rejects(()=>as(admin,()=>query('all',query===history?null:'open',limit)),error=>error.code==='22023');
      await assert.rejects(()=>as(admin,()=>query('all',query===history?null:'open',30,-1)),error=>error.code==='22023');
    }
    await assert.rejects(()=>as(admin,()=>inquiries('all','done')),/invalid_inquiry_page/);
    await assert.rejects(()=>as(admin,()=>feedbacks('all','resolved')),/invalid_feedback_page/);
    await assert.rejects(()=>as(admin,()=>history('all',' spaces ')),/invalid_activity_page/);
    await assert.rejects(()=>as(admin,()=>fortunes('bad')),/invalid_fortune_page/);
    await assert.rejects(()=>as(admin,()=>fortunes('current','','2026-12-11','2026-12-10')),/invalid_fortune_page/);
    assert.deepEqual(await snapshot(),before,'read projections must not change source data or ledgers');
    assert.deepEqual(await value(`select jsonb_agg(pg_get_functiondef(p.oid) order by p.oid) as value
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where (n.nspname='public' and p.proname in ('admin_feedback','admin_activity_list'))
        or (n.nspname='ojjuda_note' and p.proname='admin_inquiries')`),existing);
  });
});
