-- Functional regression for the migrated schema. Use only a disposable PostgreSQL
-- instance unless the production account trigger fixture preflight is also supplied.
-- No network requests, real identities, or durable changes.
begin;
do $test$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); d uuid:=gen_random_uuid();
  sa uuid:=gen_random_uuid(); sb uuid:=gen_random_uuid(); sc uuid:=gen_random_uuid(); sd uuid:=gen_random_uuid();
  ab uuid:=gen_random_uuid(); ac uuid; cd uuid; invite text;
  s jsonb; t jsonb; before_a jsonb; before_b jsonb; before_c jsonb; bad boolean;
  token text; partner_token text; lease_a text; lease_b text; lease_c text; ms numeric;
  device uuid; old_device uuid; devices jsonb;
  push_url text:='https://no-delivery.invalid/'||gen_random_uuid()::text;
  legacy_endpoint text:='https://no-delivery.invalid/'||gen_random_uuid()::text;
  data jsonb; receipt jsonb;
begin
  if has_function_privilege('anon','public.doori_spaces(text,jsonb)','execute') or
     not has_function_privilege('authenticated','public.doori_spaces(text,jsonb)','execute') or
     has_table_privilege('authenticated','doori_private.memberships','select') or
     has_function_privilege('authenticated','doori_private.spaces_snapshot(uuid,uuid,boolean)','execute') or
     public.doori_spaces_ready()<>1 or public.doori_ready()<>5 then raise exception 'FAIL grants/readiness'; end if;
  begin
  insert into auth.users(id,aud,role,email,encrypted_password,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
    select uid,'authenticated','authenticated',uid::text||'@doori-qa.ojjuda.kr','*','{}'::jsonb,
      jsonb_build_object('nickname',nick,'birth_yymmdd','000101','gender_code','3',
        'phone_number',phone,'age_14_or_older',true,'terms_version','doori-local-rollback-fixture'),now(),now()
    from (values(a,'A','01000000001'),(b,'B','01000000002'),(c,'C','01000000003'),(d,'D','01000000004')) x(uid,nick,phone);
  insert into auth.sessions(id,user_id,created_at,updated_at,not_after)
    select sid,uid,now(),now(),now()+interval '1 hour' from (values(sa,a),(sb,b),(sc,c),(sd,d)) x(sid,uid);
  insert into doori_private.people(user_id,name) values(a,'A'),(b,'B'),(c,'C'),(d,'D');
  -- A pre-existing migrated room keeps its id, original records and legacy pointer.
  insert into doori_private.pairs(id,version) values(ab,29);
  update doori_private.people set pair_id=ab where user_id in(a,b);
  insert into doori_private.memberships(pair_id,user_id,slot,relation,private_version)
    select ab,user_id,row_number() over(order by user_id)::smallint,'연인',private_version
    from doori_private.people where user_id in(a,b);
  insert into doori_private.records(pair_id,kind,id,rev,data) values
    (ab,'settings','settings',42,'{"start":"2024-02-29","motto":"기존 기록"}'::jsonb),
    (ab,'goal','goal',7,'{"title":"기존 목표","target":500000,"saved":100000}'::jsonb),
    (ab,'albums','old-photo',12,'{"title":"기존 사진","date":"2025-01-01","category":"일상","photo":"data:image/png;base64,AAAA"}'::jsonb);
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','session_id',sa)::text,true);
  set local role authenticated;
  s:=public.doori_spaces('state');
  if s->>'pair_id' is not null or s->'pair'<>'null'::jsonb or s->'records'<>'[]'::jsonb
    or jsonb_array_length(s->'spaces')<>1 or s#>>'{spaces,0,id}'<>ab::text then raise exception 'FAIL space list default'; end if;
  s:=public.doori_couple('state');
  if s->>'pair_id'<>ab::text or jsonb_array_length(s->'records')<>3 then raise exception 'FAIL legacy room'; end if;
  s:=public.doori_spaces('state',jsonb_build_object('pair_id',ab));
  before_a:=s;
  t:=public.doori_spaces('invite');
  invite:=t->>'code';
  if t->>'invite_version' is distinct from encode(sha256(convert_to(invite,'UTF8')),'hex') then raise exception 'FAIL invitation fingerprint'; end if;
  s:=public.doori_spaces('status',jsonb_build_object('pair_id',ab));
  if s->>'invite_version' is distinct from t->>'invite_version' then raise exception 'FAIL invitation status'; end if;
  reset role;
  perform set_config('request.jwt.claim.sub',c::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated','session_id',sc)::text,true);
  s:=public.doori_spaces('join',jsonb_build_object('code',invite));
  ac:=(s->>'pair_id')::uuid;
  if ac is null or ac=ab or s#>>'{pair,partner,id}'<>a::text or s->>'reused'<>'false'
    or s#>>'{spaces,0,relation}' is not null then raise exception 'FAIL second room'; end if;
  t:=public.doori_spaces('state',jsonb_build_object('pair_id',ab));
  if t->>'pair_id' is not null or t->'records'<>'[]'::jsonb or t->'hearts'<>'[]'::jsonb then raise exception 'FAIL outsider read'; end if;
  bad:=false;
  begin perform public.doori_spaces('heart',jsonb_build_object('pair_id',ab,'id','intrusion','kind','love'));
    exception when insufficient_privilege then bad:=true; end;
  if not bad then raise exception 'FAIL outsider write'; end if;
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','session_id',sa)::text,true);
  s:=public.doori_spaces('state',jsonb_build_object('pair_id',ab));
  if s->'records'<>before_a->'records' or s->>'pair_id'<>ab::text or jsonb_array_length(s->'spaces')<>2
    or s->>'invite_version' is not null then raise exception 'FAIL existing records / invite consumed'; end if;
  t:=public.doori_spaces('invite'); invite:=t->>'code';
  perform set_config('request.jwt.claim.sub',c::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated','session_id',sc)::text,true);
  s:=public.doori_spaces('join',jsonb_build_object('code',invite));
  if s->>'pair_id'<>ac::text or s->>'reused'<>'true' or (select count(*) from doori_private.pairs where id in(ab,ac))<>2
    then raise exception 'FAIL duplicate partner reuse'; end if;
  bad:=false;
  begin perform public.doori_spaces('join',jsonb_build_object('code',invite)); exception when raise_exception then bad:=true; end;
  if not bad then raise exception 'FAIL consumed code'; end if;
  before_c:=public.doori_spaces('status',jsonb_build_object('pair_id',ac));
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated','session_id',sb)::text,true);
  before_b:=public.doori_spaces('status',jsonb_build_object('pair_id',ab));
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','session_id',sa)::text,true);
  s:=public.doori_spaces('relation',jsonb_build_object('pair_id',ac,'relation','친구'));
  if not exists(select from jsonb_array_elements(s->'spaces') x where x->>'id'=ac::text and x->>'relation'='친구') then raise exception 'FAIL own relation'; end if;
  t:=public.doori_spaces('relation',jsonb_build_object('pair_id',ac,'relation',null));
  if exists(select from jsonb_array_elements(t->'spaces') x where x->>'id'=ac::text and x->>'relation' is not null) then raise exception 'FAIL optional relation'; end if;
  s:=public.doori_spaces('relation',jsonb_build_object('pair_id',ac,'relation','친구'));
  bad:=false;
  begin perform public.doori_spaces('relation',jsonb_build_object('pair_id',ac,'relation','owner')); exception when raise_exception then bad:=true; end;
  if not bad then raise exception 'FAIL relation enum'; end if;
  -- Identical record ids in different rooms must remain independent.
  data:=jsonb_build_object('title','AB 기록','text','AB 비공개 내용','date','2026-12-01','comments','[]'::jsonb);
  s:=public.doori_spaces('sync',jsonb_build_object('pair_id',ab,'ops',jsonb_build_array(
    jsonb_build_object('kind','diaries','id','same-id','rev',0,'data',data))));
  data:=data||'{"title":"AC 기록","text":"AC 비공개 내용"}'::jsonb;
  s:=public.doori_spaces('sync',jsonb_build_object('pair_id',ac,'ops',jsonb_build_array(
    jsonb_build_object('kind','diaries','id','same-id','rev',0,'data',data))));
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated','session_id',sb)::text,true);
  s:=public.doori_spaces('state',jsonb_build_object('pair_id',ab));
  if not exists(select from jsonb_array_elements(s->'records') x where x->>'id'='same-id' and x#>>'{data,text}'='AB 비공개 내용')
    or exists(select from jsonb_array_elements(s->'spaces') x where x->>'id'=ac::text)
    or s#>>'{spaces,0,relation}'<>'연인' then raise exception 'FAIL room/relationship isolation B'; end if;
  before_b:=public.doori_spaces('status',jsonb_build_object('pair_id',ab));
  perform set_config('request.jwt.claim.sub',c::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated','session_id',sc)::text,true);
  s:=public.doori_spaces('state',jsonb_build_object('pair_id',ac));
  if not exists(select from jsonb_array_elements(s->'records') x where x->>'id'='same-id' and x#>>'{data,text}'='AC 비공개 내용')
    or exists(select from jsonb_array_elements(s->'spaces') x where x->>'id'=ab::text or x->>'relation'='친구') then
    raise exception 'FAIL room/relationship isolation C'; end if;
  before_c:=public.doori_spaces('status',jsonb_build_object('pair_id',ac));
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','session_id',sa)::text,true);
  before_a:=public.doori_spaces('status',jsonb_build_object('pair_id',ac));
  data:=jsonb_build_object('title','개인','date','2026-12-01','category','기타','amount',900,'payer',a,'kind','개인');
  s:=public.doori_spaces('sync',jsonb_build_object('pair_id',ab,'ops',jsonb_build_array(
    jsonb_build_object('kind','expenses','id','private-a','rev',0,'data',data))));
  t:=public.doori_spaces('status',jsonb_build_object('pair_id',ac));
  if t->>'records_version' is distinct from before_a->>'records_version' then raise exception 'FAIL private update contaminates other room'; end if;
  bad:=false;
  begin perform public.doori_couple('heart',jsonb_build_object('pair_id',ac,'id','legacy-wrong-room','kind','love'));
    exception when insufficient_privilege then bad:=true; end;
  if not bad then raise exception 'FAIL legacy write boundary'; end if;
  t:=public.doori_couple('state');
  if t->>'pair_id'<>ab::text or not exists(select from jsonb_array_elements(t->'records') x where x->>'id'='private-a') then
    raise exception 'FAIL legacy first room preservation'; end if;
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated','session_id',sb)::text,true);
  t:=public.doori_spaces('status',jsonb_build_object('pair_id',ab));
  if t->>'version' is distinct from before_b->>'version' then raise exception 'FAIL personal expense version privacy'; end if;
  s:=public.doori_spaces('state',jsonb_build_object('pair_id',ab));
  if exists(select from jsonb_array_elements(s->'records') x where x->>'id'='private-a') then raise exception 'FAIL private expense read'; end if;
  lease_b:=public.doori_spaces('location',jsonb_build_object('pair_id',ab,'mode','on'))->>'lease';
  perform set_config('request.jwt.claim.sub',c::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated','session_id',sc)::text,true);
  lease_c:=public.doori_spaces('location',jsonb_build_object('pair_id',ac,'mode','on'))->>'lease';
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','session_id',sa)::text,true);
  lease_a:=public.doori_spaces('location',jsonb_build_object('pair_id',ab,'mode','on'))->>'lease';
  ms:=extract(epoch from clock_timestamp())*1000;
  t:=public.doori_spaces('location',jsonb_build_object('pair_id',ab,'mode','point','lease',lease_a,
    'lat',37,'lng',127,'accuracy',10,'sampled_at',ms));
  if jsonb_array_length(t#>'{location,points}')<>1 then raise exception 'FAIL room location sharing'; end if;
  s:=public.doori_spaces('state',jsonb_build_object('pair_id',ac));
  if (s#>>'{location,mine}')::boolean or s#>'{location,points}'<>'[]'::jsonb then raise exception 'FAIL location isolation'; end if;
  bad:=false;
  begin perform public.doori_spaces('location',jsonb_build_object('pair_id',ac,'mode','point','lease',lease_a,
    'lat',37,'lng',127,'accuracy',10,'sampled_at',ms)); exception when raise_exception then bad:=true; end;
  if not bad then raise exception 'FAIL lease cross room'; end if;
  t:=public.doori_spaces('location',jsonb_build_object('pair_id',ab,'mode','off','lease',lease_a));
  if exists(select from doori_private.live_locations where pair_id=ab and sampled is not null) then raise exception 'FAIL location off'; end if;
  -- One account-wide device is eligible for hearts from either room.
  t:=public.doori_push_device('subscribe',a,sa,jsonb_build_object('pair_id',ab,'endpoint',push_url));
  select id into device from doori_private.push_devices pdev where pdev.endpoint=push_url and pdev.user_id=a;
  if device is null or exists(select from doori_private.push_devices where id=device and pair_id is not null) then raise exception 'FAIL account push scope'; end if;
  insert into doori_private.push_devices(user_id,pair_id,session_id,endpoint) values(a,ab,sa,legacy_endpoint) returning id into old_device;
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated','session_id',sb)::text,true);
  s:=public.doori_spaces('heart',jsonb_build_object('pair_id',ab,'id','heart-shared-id','kind','love'));
  t:=public.doori_push_device('plan',b,sb,jsonb_build_object('pair_id',ab,'heart_id','heart-shared-id'));
  if jsonb_array_length(t)<>2 then raise exception 'FAIL push existing and account devices'; end if;
  t:=public.doori_push_device('take',b,sb,jsonb_build_object('pair_id',ab,'heart_id','heart-shared-id','device_id',device));
  if t is distinct from to_jsonb(push_url) then raise exception 'FAIL push AB'; end if;
  t:=public.doori_push_device('take',b,sb,jsonb_build_object('pair_id',ab,'heart_id','heart-shared-id','device_id',device));
  if t is distinct from 'null'::jsonb then raise exception 'FAIL push duplicate'; end if;
  perform set_config('request.jwt.claim.sub',c::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated','session_id',sc)::text,true);
  s:=public.doori_spaces('heart',jsonb_build_object('pair_id',ac,'id','heart-shared-id','kind','miss'));
  t:=public.doori_push_device('plan',c,sc,jsonb_build_object('pair_id',ac,'heart_id','heart-shared-id'));
  if jsonb_array_length(t)<>1 or (t->>0)::uuid<>device then raise exception 'FAIL push old scope isolation'; end if;
  t:=public.doori_push_device('take',c,sc,jsonb_build_object('pair_id',ac,'heart_id','heart-shared-id','device_id',old_device));
  if t is distinct from 'null'::jsonb then raise exception 'FAIL old push scope claim'; end if;
  t:=public.doori_push_device('take',c,sc,jsonb_build_object('pair_id',ac,'heart_id','heart-shared-id','device_id',device));
  if t is distinct from to_jsonb(push_url) then raise exception 'FAIL push AC'; end if;
  perform set_config('request.jwt.claim.sub',d::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',d,'role','authenticated','session_id',sd)::text,true);
  bad:=false;
  begin perform public.doori_push_device('plan',d,sd,jsonb_build_object('pair_id',ac,'heart_id','heart-shared-id'));
    exception when insufficient_privilege then bad:=true; end;
  if not bad then raise exception 'FAIL push outsider'; end if;
  bad:=false;
  begin perform public.doori_push_device('subscribe',d,sd,jsonb_build_object('endpoint',push_url));
    exception when raise_exception then bad:=true; end;
  if not bad then raise exception 'FAIL endpoint account takeover'; end if;
  invite:=public.doori_spaces('invite')->>'code';
  perform set_config('request.jwt.claim.sub',c::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated','session_id',sc)::text,true);
  s:=public.doori_spaces('join',jsonb_build_object('code',invite)); cd:=(s->>'pair_id')::uuid;
  if cd in(ab,ac) or cd is null then raise exception 'FAIL independent room'; end if;
  s:=public.doori_spaces('sync',jsonb_build_object('pair_id',cd,'ops',jsonb_build_array(
    '{"kind":"events","id":"keep","rev":0,"data":{"title":"보존","date":"2027-01-01","category":"약속"}}'::jsonb)));
  before_c:=public.doori_spaces('state',jsonb_build_object('pair_id',cd));
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','session_id',sa)::text,true);
  s:=public.doori_spaces('unpair',jsonb_build_object('pair_id',ac));
  if s->>'pair_id' is not null or jsonb_array_length(s->'spaces')<>1 or s#>>'{spaces,0,id}'<>ab::text
    or exists(select from doori_private.pairs where id=ac) or not exists(select from doori_private.push_devices where id=device) then
    raise exception 'FAIL delete one room'; end if;
  s:=public.doori_spaces('state',jsonb_build_object('pair_id',ac));
  if s->>'pair_id' is not null or s->'records'<>'[]'::jsonb then raise exception 'FAIL deleted selected room'; end if;
  -- Reconnect to exercise deletion of a member with both legacy and new memberships.
  invite:=public.doori_spaces('invite')->>'code';
  perform set_config('request.jwt.claim.sub',c::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated','session_id',sc)::text,true);
  s:=public.doori_spaces('join',jsonb_build_object('code',invite)); ac:=(s->>'pair_id')::uuid;
  s:=public.doori_spaces('state',jsonb_build_object('pair_id',cd));
  if s->'records' is distinct from before_c->'records' then raise exception 'FAIL unrelated content changed'; end if;
  -- Simulate the real account cascade, including the non-null legacy people.pair_id.
  delete from auth.users where id=a;
  if exists(select from doori_private.pairs where id in(ab,ac))
     or exists(select from doori_private.memberships where user_id=a)
     or exists(select from doori_private.push_devices where user_id=a)
     or exists(select from doori_private.records where pair_id in(ab,ac))
     or exists(select from doori_private.hearts where pair_id in(ab,ac))
     or exists(select from doori_private.live_locations where pair_id in(ab,ac)) then raise exception 'FAIL account cleanup'; end if;
  s:=public.doori_spaces('state',jsonb_build_object('pair_id',cd));
  if s->'records' is distinct from before_c->'records' or s->>'pair_id'<>cd::text then raise exception 'FAIL account cleanup unrelated room'; end if;
  raise exception using errcode='ZX901',message='rollback successful DoorI space fixtures';
  exception when sqlstate 'ZX901' then null;
  end;
  if exists(select from auth.users where id in(a,b,c,d)) or exists(select from auth.sessions where id in(sa,sb,sc,sd))
    or exists(select from doori_private.pairs where id in(ab,ac,cd)) then raise exception 'FAIL fixture rollback'; end if;
end $test$;
rollback;
select 'PASS: memberships, legacy records, duplicate join, private tags, per-room data/versions/location/heart/push, single-room deletion, account cascade with legacy pointer' as result;
