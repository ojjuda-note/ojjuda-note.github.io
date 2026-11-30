-- ROLLBACK ONLY: generated local identities with no passwords, email or outgoing messages.
begin;
do $verify$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
  invite text; p uuid; s jsonb; t jsonb; receipt jsonb; loc_a text; loc_b text;
  joint jsonb; expense jsonb; diary jsonb; token text; bad boolean; ms numeric;
begin
  if has_function_privilege('anon','public.doori_couple(text,jsonb)','execute') or
    not has_function_privilege('authenticated','public.doori_couple(text,jsonb)','execute') or
    has_table_privilege('authenticated','doori_private.records','select') or
    has_function_privilege('authenticated','doori_private.snapshot(uuid,boolean)','execute')
    then raise exception 'FAIL privileges'; end if;
  insert into auth.users(id,aud,role,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
    select uid,'authenticated','authenticated','{}'::jsonb,jsonb_build_object('name',nick),now(),now()
    from (values (a,'테스트A'),(b,'테스트B'),(outsider,'테스트C')) x(uid,nick);
  perform set_config('request.jwt.claim.sub', a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  s:=public.doori_couple('state'); if s#>>'{user,id}'<>a::text or s->>'pair_id' is not null then raise exception 'FAIL initial'; end if;
  invite:=public.doori_couple('invite')->>'code';
  if length(invite)<>32 then raise exception 'FAIL invite'; end if;

  perform set_config('request.jwt.claim.sub', b::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  s:=public.doori_couple('join',jsonb_build_object('code',invite));
  p:=(s->>'pair_id')::uuid;
  if p is null or s#>>'{pair,partner,id}'<>a::text or jsonb_array_length(s->'records')<>2 then raise exception 'FAIL join'; end if;
  s:=public.doori_couple('status'); if s->>'pair_id'<>p::text or s->>'version' is null then raise exception 'FAIL status'; end if;
  joint:=jsonb_build_object('pair_id',p);
  receipt:=public.doori_couple('heart',joint||'{"id":"heart-b","kind":"love"}'::jsonb);
  receipt:=public.doori_couple('heart',joint||'{"id":"heart-b","kind":"love"}'::jsonb);
  if jsonb_array_length(receipt->'hearts')<>1 then raise exception 'FAIL duplicate heart'; end if;
  loc_b:=public.doori_couple('location',joint||'{"mode":"on"}'::jsonb)->>'lease';
  ms:=extract(epoch from clock_timestamp())*1000;
  s:=public.doori_couple('location',joint||jsonb_build_object('mode','point','lease',loc_b,'lat',37,'lng',127,'accuracy',12,'sampled_at',ms));
  if jsonb_array_length(s#>'{location,points}')<>0 or exists(select 1 from doori_private.live_locations where pair_id=p and sampled is not null)
    then raise exception 'FAIL one-sided location'; end if;

  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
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
    '{"kind":"budget","id":"2026-12","rev":0,"data":{"amount":120000}}'::jsonb,
    '{"kind":"settlement","id":"2026-12","rev":0,"data":{"ratio":60}}'::jsonb)));
  if jsonb_array_length(s->'records')<>6 then raise exception 'FAIL create records'; end if;

  perform set_config('request.jwt.claim.sub',b::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  s:=public.doori_couple('state');
  if jsonb_array_length(s->'records')<>5 or exists(select 1 from jsonb_array_elements(s->'records') x where x->>'id'='private-a')
    then raise exception 'FAIL personal privacy'; end if;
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
  perform set_config('request.jwt.claims',jsonb_build_object('sub',outsider,'role','authenticated')::text,true);
  bad:=false;
  begin perform public.doori_couple('join',jsonb_build_object('code',invite)); exception when raise_exception then bad:=true; end;
  if not bad then raise exception 'FAIL reused invite'; end if;
  bad:=false;
  begin perform public.doori_couple('unpair',joint); exception when insufficient_privilege then bad:=true; end;
  if not bad then raise exception 'FAIL pair isolation'; end if;
  s:=public.doori_couple('state'); if s->>'pair_id' is not null or jsonb_array_length(s->'records')<>0 then raise exception 'FAIL outsider read'; end if;

  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  s:=public.doori_couple('unpair',joint); if s->>'pair_id' is not null then raise exception 'FAIL unlink'; end if;
  if exists(select 1 from doori_private.records where pair_id=p) or exists(select 1 from doori_private.hearts where pair_id=p)
    or exists(select 1 from doori_private.live_locations where pair_id=p) or exists(select 1 from doori_private.people where pair_id=p) then
    raise exception 'FAIL cascade'; end if;
end $verify$;
select 'passed: 3 synthetic accounts, invitation lifecycle, privacy, revisions, heart reply, location consent/expiry, unlink' as result;
rollback;
