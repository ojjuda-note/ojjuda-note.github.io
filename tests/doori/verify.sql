-- Direct database calls only. No email, password, auth token, or HTTP requests are generated.
begin;
set local lock_timeout='2s';
-- Row-exclusive locks are compatible with ordinary concurrent signups while keeping the
-- verified trigger list stable. All three locks expire when this short transaction ends.
lock table auth.users,auth.sessions,ojjuda_account_internal.member_identity in row exclusive mode;
do $verify$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
  sa uuid:=gen_random_uuid(); sb uuid:=gen_random_uuid(); sc uuid:=gen_random_uuid();
  member uuid; fake_phone text; trig_checksum text;
  push_endpoint text:='https://no-delivery.invalid/'||gen_random_uuid()::text; device uuid;
  invite text; p uuid; s jsonb; t jsonb; receipt jsonb; loc_a text; loc_b text;
  joint jsonb; expense jsonb; diary jsonb; token text; bad boolean; ms numeric;
begin
  if has_function_privilege('anon','public.doori_couple(text,jsonb)','execute') or
    not has_function_privilege('authenticated','public.doori_couple(text,jsonb)','execute') or
    has_table_privilege('authenticated','doori_private.records','select') or
    has_function_privilege('authenticated','doori_private.snapshot(uuid,boolean)','execute')
    then raise exception 'FAIL privileges'; end if;
  -- A subtransaction guarantees no test identity survives even if a caller commits.
  begin
  select md5(string_agg(t.tgrelid::regclass::text||'|'||t.tgname||'|'||t.tgenabled::text||'|'||
    pg_get_triggerdef(t.oid)||'|'||p.prosrc,chr(10) order by t.tgrelid::regclass::text,t.tgname))
  into trig_checksum from pg_trigger t join pg_proc p on p.oid=t.tgfoid
  where t.tgrelid in ('auth.users'::regclass,'auth.sessions'::regclass,'ojjuda_account_internal.member_identity'::regclass)
    and not t.tgisinternal;
  if trig_checksum is distinct from 'a21a745c358a957a2513882dca2000d4' then
    raise exception 'Review modified account/session triggers before running QA.';
  end if;
  foreach member in array array[a,b,outsider] loop
    -- Unused synthetic 010-0000-XXXX numbers. No contact, Auth API or mail delivery.
    select '0100000'||lpad(n::text,4,'0') into strict fake_phone from generate_series(1,9999) n
    where not exists (select from ojjuda_account_internal.member_identity m where m.phone_number='0100000'||lpad(n::text,4,'0'))
      and not exists(select from ojjuda_account_internal.withdrawn_member_accounts w where w.phone_number='0100000'||lpad(n::text,4,'0'))
    order by n limit 1;
    insert into auth.users(id,aud,role,email,encrypted_password,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
      values(member,'authenticated','authenticated',member::text||'@doori-qa.ojjuda.kr','*',
        '{}'::jsonb,jsonb_build_object('nickname',case when member=a then '테스트A' when member=b then '테스트B' else '테스트C' end,
          'birth_yymmdd','000101','gender_code','3','phone_number',fake_phone,'age_14_or_older',true,
          'terms_version','doori-rollback-fixture'),clock_timestamp(),clock_timestamp());
  end loop;
  insert into auth.sessions(id,user_id,created_at,updated_at,not_after)
    select sid,uid,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 hour'
    from (values(sa,a),(sb,b),(sc,outsider)) fixture(sid,uid);
  perform set_config('request.jwt.claim.sub', a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','session_id',sa)::text,true);
  set local role authenticated;
  s:=public.doori_couple('state');
  if current_user<>'authenticated' or s#>>'{user,id}' is distinct from a::text or s#>>'{user,name}' is distinct from '테스트A'
    or s->>'pair_id' is not null then raise exception 'FAIL initial user/nickname/role'; end if;
  reset role;
  invite:=public.doori_couple('invite')->>'code';
  if length(invite)<>32 then raise exception 'FAIL invite'; end if;

  perform set_config('request.jwt.claim.sub', b::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated','session_id',sb)::text,true);
  s:=public.doori_couple('join',jsonb_build_object('code',invite));
  p:=(s->>'pair_id')::uuid;
  if p is null or s#>>'{pair,partner,id}'<>a::text or jsonb_array_length(s->'records')<>2 then raise exception 'FAIL join'; end if;
  s:=public.doori_couple('status'); if s->>'pair_id'<>p::text or s->>'version' is null then raise exception 'FAIL status'; end if;
  joint:=jsonb_build_object('pair_id',p);
  set local role service_role;
  t:=public.doori_push_device('subscribe',a,sa,joint||jsonb_build_object('endpoint',push_endpoint));
  if t->>'ok' is distinct from 'true' then raise exception 'FAIL push register'; end if;
  reset role;
  receipt:=public.doori_couple('heart',joint||'{"id":"heart-b","kind":"love"}'::jsonb);
  receipt:=public.doori_couple('heart',joint||'{"id":"heart-b","kind":"love"}'::jsonb);
  if jsonb_array_length(receipt->'hearts')<>1 then raise exception 'FAIL duplicate heart'; end if;
  set local role service_role;
  t:=public.doori_push_device('plan',b,sb,joint||'{"heart_id":"heart-b"}'::jsonb);
  if jsonb_array_length(t) is distinct from 1 then raise exception 'FAIL push recipient'; end if;
  device:=(t->>0)::uuid;
  reset role;
  update auth.users set deleted_at=clock_timestamp() where id=a;
  set local role service_role;
  t:=public.doori_push_device('plan',b,sb,joint||'{"heart_id":"heart-b"}'::jsonb);
  if jsonb_array_length(t) is distinct from 0 then raise exception 'FAIL soft-deleted push recipient plan'; end if;
  t:=public.doori_push_device('take',b,sb,joint||jsonb_build_object('heart_id','heart-b','device_id',device));
  if t is distinct from 'null'::jsonb then raise exception 'FAIL soft-deleted push recipient claim'; end if;
  bad:=false;
  begin perform public.doori_push_device('subscribe',a,sa,joint||jsonb_build_object('endpoint',push_endpoint));
    exception when insufficient_privilege then bad:=true; end;
  if not bad then raise exception 'FAIL soft-deleted push actor'; end if;
  reset role;
  update auth.users set deleted_at=null where id=a;
  set local role service_role;
  t:=public.doori_push_device('take',b,sb,joint||jsonb_build_object('heart_id','heart-b','device_id',device));
  if t is distinct from to_jsonb(push_endpoint) then raise exception 'FAIL push claim'; end if;
  t:=public.doori_push_device('take',b,sb,joint||jsonb_build_object('heart_id','heart-b','device_id',device));
  if t is distinct from 'null'::jsonb then raise exception 'FAIL duplicate push'; end if;
  t:=public.doori_push_device('unsubscribe',a,sa,jsonb_build_object('endpoint',push_endpoint));
  t:=public.doori_push_device('plan',b,sb,joint||'{"heart_id":"heart-b"}'::jsonb);
  if jsonb_array_length(t) is distinct from 0 then raise exception 'FAIL push revocation'; end if;
  reset role;
  loc_b:=public.doori_couple('location',joint||'{"mode":"on"}'::jsonb)->>'lease';
  ms:=extract(epoch from clock_timestamp())*1000;
  s:=public.doori_couple('location',joint||jsonb_build_object('mode','point','lease',loc_b,'lat',37,'lng',127,'accuracy',12,'sampled_at',ms));
  if jsonb_array_length(s#>'{location,points}')<>0 or exists(select 1 from doori_private.live_locations where pair_id=p and sampled is not null)
    then raise exception 'FAIL one-sided location'; end if;

  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','session_id',sa)::text,true);
  s:=public.doori_couple('state');
  if s#>>'{hearts,0,user_id}'<>b::text then raise exception 'FAIL received heart'; end if;
  s:=public.doori_couple('heart',joint||'{"id":"heart-a","kind":"custom","text":"답장","reply_to":"heart-b"}'::jsonb);
  loc_a:=public.doori_couple('location',joint||'{"mode":"on"}'::jsonb)->>'lease';
  ms:=extract(epoch from clock_timestamp())*1000;
  s:=public.doori_couple('location',joint||jsonb_build_object('mode','point','lease',loc_a,'lat',37,'lng',127,'accuracy',10,'sampled_at',ms));
  if jsonb_array_length(s#>'{location,points}')<>1 then raise exception 'FAIL reciprocal location'; end if;
  s:=public.doori_couple('location',joint||jsonb_build_object('mode','off','lease',loc_a));
  if exists(select 1 from doori_private.live_locations where pair_id=p and sampled is not null) then raise exception 'FAIL revoked location'; end if;
  bad:=false;
  begin perform public.doori_couple('location',joint||jsonb_build_object('mode','point','lease',loc_a,'lat',37,'lng',127,'accuracy',10,'sampled_at',ms));
    exception when raise_exception then bad:=true; end;
  if not bad then raise exception 'FAIL retired lease'; end if;

  expense:=jsonb_build_object('title','개인 교통비','date','2026-12-01','payer',a,'kind','개인','category','교통','amount',1500);
  diary:=jsonb_build_object('title','공유','text','기록','date','2026-12-01','moods',jsonb_build_object(a::text,'행복'),'comments','[]'::jsonb);
  s:=public.doori_couple('sync',joint||jsonb_build_object('ops',jsonb_build_array(
    jsonb_build_object('kind','expenses','id','private-a','rev',0,'data',expense),
    jsonb_build_object('kind','diaries','id','shared','rev',0,'data',diary),
    jsonb_build_object('kind','expenses','id','joint-a','rev',0,'data',expense||'{"kind":"공동","amount":4000}'::jsonb),
    '{"kind":"albums","id":"photo-a","rev":0,"data":{"title":"사진","date":"2026-12-01","category":"일상",
      "photo":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg=="}}'::jsonb,
    '{"kind":"events","id":"event-a","rev":0,"data":{"title":"기념일","date":"2027-12-01","category":"기념일","repeat":true,"time":"18:30"}}'::jsonb,
    '{"kind":"goal","id":"goal","rev":1,"data":{"title":"여행","target":500000,"saved":87000}}'::jsonb,
    '{"kind":"budget","id":"2026-12","rev":0,"data":{"amount":120000}}'::jsonb,
    '{"kind":"settlement","id":"2026-12","rev":0,"data":{"ratio":60}}'::jsonb)));
  if jsonb_array_length(s->'records')<>9 then raise exception 'FAIL create records'; end if;

  perform set_config('request.jwt.claim.sub',b::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated','session_id',sb)::text,true);
  s:=public.doori_couple('state');
  if jsonb_array_length(s->'records')<>8 or exists(select 1 from jsonb_array_elements(s->'records') x where x->>'id'='private-a')
    then raise exception 'FAIL personal privacy'; end if;
  if (select count(*) from jsonb_array_elements(s->'records') x where
        (x->>'kind'='albums' and x->>'id'='photo-a' and x#>>'{data,photo}' like 'data:image/png;base64,%') or
        (x->>'kind'='events' and x#>>'{data,time}'='18:30' and x#>>'{data,repeat}'='true') or
        (x->>'kind'='expenses' and x->>'id'='joint-a' and x#>>'{data,amount}'='4000') or
        (x->>'kind'='goal' and x#>>'{data,saved}'='87000') or
        (x->>'kind'='budget' and x#>>'{data,amount}'='120000') or
        (x->>'kind'='settlement' and x#>>'{data,ratio}'='60'))<>6 then raise exception 'FAIL partner shared features'; end if;
  bad:=false;
  begin perform public.doori_couple('sync',joint||'{"ops":[{"kind":"expenses","id":"private-a","rev":1,"delete":true}]}'::jsonb);
    exception when raise_exception then bad:=true; end;
  if not bad then raise exception 'FAIL personal write'; end if;
  bad:=false;
  begin perform public.doori_couple('sync',joint||jsonb_build_object('ops',jsonb_build_array(
    jsonb_build_object('kind','diaries','id','shared','rev',1,'data',diary||jsonb_build_object('moods','{}'::jsonb)))));
    exception when raise_exception then bad:=true; end;
  if not bad then raise exception 'FAIL forged mood'; end if;
  diary:=diary||jsonb_build_object('comments',jsonb_build_array(jsonb_build_object('user',b,'text','내 댓글')));
  s:=public.doori_couple('sync',joint||jsonb_build_object('ops',jsonb_build_array(
    jsonb_build_object('kind','diaries','id','shared','rev',1,'data',diary))));
  bad:=false;
  begin perform public.doori_couple('sync',joint||jsonb_build_object('ops',jsonb_build_array(
    jsonb_build_object('kind','diaries','id','shared','rev',1,'data',diary))));
    exception when raise_exception then bad:=true; end;
  if not bad then raise exception 'FAIL stale rev'; end if;
  update doori_private.live_locations set consent_until=clock_timestamp()-interval '3 minutes' where pair_id=p and user_id=b;
  s:=public.doori_couple('state'); if (s#>>'{location,mine}')::boolean then raise exception 'FAIL expired consent'; end if;

  perform set_config('request.jwt.claim.sub',outsider::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',outsider,'role','authenticated','session_id',sc)::text,true);
  bad:=false;
  begin perform public.doori_couple('join',jsonb_build_object('code',invite)); exception when raise_exception then bad:=true; end;
  if not bad then raise exception 'FAIL reused invite'; end if;
  bad:=false;
  begin perform public.doori_couple('unpair',joint); exception when insufficient_privilege then bad:=true; end;
  if not bad then raise exception 'FAIL pair isolation'; end if;
  s:=public.doori_couple('state'); if s->>'pair_id' is not null or jsonb_array_length(s->'records')<>0 then raise exception 'FAIL outsider read'; end if;

  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','session_id',sa)::text,true);
  s:=public.doori_couple('unpair',joint); if s->>'pair_id' is not null then raise exception 'FAIL unlink'; end if;
  if exists(select 1 from doori_private.records where pair_id=p) or exists(select 1 from doori_private.hearts where pair_id=p)
    or exists(select 1 from doori_private.live_locations where pair_id=p) or exists(select 1 from doori_private.people where pair_id=p) then
    raise exception 'FAIL cascade'; end if;

  -- Rejected sessions cannot obtain even lightweight status or state.
  update auth.sessions set not_after=clock_timestamp()-interval '1 minute' where id=sa;
  bad:=false;
  begin perform public.doori_couple('state'); exception when insufficient_privilege then bad:=true; end;
  if not bad then raise exception 'FAIL expired session'; end if;
  update auth.sessions set not_after=clock_timestamp()+interval '1 hour' where id=sa;
  update auth.users set banned_until=clock_timestamp()+interval '1 hour' where id=a;
  bad:=false;
  begin perform public.doori_couple('status'); exception when insufficient_privilege then bad:=true; end;
  if not bad then raise exception 'FAIL banned account'; end if;
  update auth.users set banned_until=null,deleted_at=clock_timestamp() where id=a;
  bad:=false;
  begin perform public.doori_couple('status'); exception when insufficient_privilege then bad:=true; end;
  if not bad then raise exception 'FAIL deleted account'; end if;
  update auth.users set deleted_at=null where id=a;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  bad:=false;
  begin perform public.doori_couple('status'); exception when insufficient_privilege then bad:=true; end;
  if not bad then raise exception 'FAIL missing session'; end if;

  raise exception using errcode='ZX901',message='rollback successful DoorI fixtures';
  exception when sqlstate 'ZX901' then null;
  end;
  if exists(select from auth.users where id in(a,b,outsider))
     or exists(select from auth.sessions where id in(sa,sb,sc)) then raise exception 'FAIL fixture cleanup'; end if;
end $verify$;
rollback;
select 'PASS: actual production RPC as authenticated, nickname, invite, private expenses, diary, album, events, budget, settlement, goal, optimistic updates, hearts, push register/plan/take/revocation and deleted senders/recipients (no HTTP), bilateral location, unlink, banned/deleted/expired/missing-session denial, rollback verified' as verification;
