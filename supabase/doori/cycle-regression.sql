-- Synthetic fixtures only. No usable credentials, Auth API, mail or HTTP calls.
-- Production account hooks were reviewed read-only on 2026-12-01; the guard below
-- refuses changed hooks/helpers before creating any fixture. Existing member IDs
-- are never used. Phone collisions abort; do not reuse real users.
-- All changes roll back inside a subtransaction and again at the outer boundary.
begin;
set local lock_timeout='2s';
do $test$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); d uuid:=gen_random_uuid();
 sa uuid:=gen_random_uuid(); sb uuid:=gen_random_uuid(); sc uuid:=gen_random_uuid(); sd uuid:=gen_random_uuid();
 ab uuid:=gen_random_uuid(); ac uuid:=gen_random_uuid(); ab_new uuid;
 b_period_id uuid:=gen_random_uuid();
 period_id uuid:=gen_random_uuid(); second_id uuid:=gen_random_uuid(); sex_id uuid:=gen_random_uuid(); c_sex_id uuid:=gen_random_uuid();
 s jsonb; before_private jsonb; ordinary_before jsonb; bad boolean; invite text;
 member uuid; fixture_index integer:=0; phone_base integer:=1+floor(random()*9996)::integer;
 trigger_checksum text; helper_checksum text;
begin
 -- Read-only catalog validation, plus compatible row-exclusive locks to prevent
 -- concurrent trigger DDL. Ordinary signups and member writes remain possible.
 if to_regclass('ojjuda_account_internal.member_identity') is not null then
   lock table auth.users,auth.sessions,ojjuda_account_internal.member_identity,
     ojjuda_account_internal.withdrawn_member_accounts,doori_private.people,doori_private.pairs,
     doori_private.memberships,doori_private.cycle_settings,doori_private.cycle_periods,
     doori_private.cycle_intimacy,doori_private.cycle_sharing in row exclusive mode;
   select md5(string_agg(t.tgrelid::regclass::text||'|'||t.tgname||'|'||t.tgenabled::text||'|'||
     pg_get_triggerdef(t.oid)||'|'||pg_get_functiondef(t.tgfoid),chr(10) order by t.tgrelid::regclass::text,t.tgname))
     into trigger_checksum
   from pg_trigger t join pg_class cl on cl.oid=t.tgrelid join pg_namespace n on n.oid=cl.relnamespace
   where not t.tgisinternal and (t.tgrelid in ('auth.users'::regclass,'auth.sessions'::regclass,
     'ojjuda_account_internal.member_identity'::regclass,'ojjuda_account_internal.withdrawn_member_accounts'::regclass,
     'doori_private.people'::regclass,'doori_private.pairs'::regclass,'doori_private.memberships'::regclass)
     or(n.nspname='doori_private' and cl.relname like 'cycle_%'));
   select md5(string_agg(p.oid::regprocedure::text||'|'||pg_get_functiondef(p.oid),chr(10) order by p.oid::regprocedure::text))
     into helper_checksum from pg_proc p where p.oid in (
       'ojjuda_account_internal.normalize_phone(text)'::regprocedure,
       'ojjuda_account_internal.parse_identity(text,text,text,date,boolean)'::regprocedure,
       'ojjuda_account_internal.age_on(date,date)'::regprocedure,
       'ojjuda_account_internal.signup_email_valid(text)'::regprocedure,
       'ojjuda_account_internal.signup_phone_valid(text)'::regprocedure,
       'pajang_private.avatar_for_collection(jsonb,text)'::regprocedure,
       'pajang_private.can_equip_character(uuid,integer)'::regprocedure);
   if trigger_checksum is distinct from '9fd5e30ea9135d376945eba41c063d3f'
     or helper_checksum is distinct from '2982f47eb7aa6b6d35d632b74d0936a6' then
     raise exception 'Review changed account/session/space hooks before running cycle QA.';
   end if;
   -- Even a zero-row cascading DELETE can run statement triggers. None existed
   -- in the reviewed graph, so refuse any newly added ones rather than invoking them.
   if exists(with recursive affected(oid) as (
     select 'auth.users'::regclass::oid
     union select con.conrelid from pg_constraint con join affected af on con.confrelid=af.oid
       where con.contype='f' and con.confdeltype in ('c','n','d'))
     select from pg_trigger t join affected af on af.oid=t.tgrelid where not t.tgisinternal
       and (t.tgtype & 1)=0 and ((t.tgtype & 8)<>0 or (t.tgtype & 16)<>0)) then
     raise exception 'Review new statement triggers in the account deletion graph before cycle QA.';
   end if;
 elsif exists(select from pg_trigger where not tgisinternal and tgrelid in ('auth.users'::regclass,'auth.sessions'::regclass)) then
   raise exception 'Unknown Auth fixture environment; use the isolated PostgreSQL harness.';
 end if;
 if has_function_privilege('anon','public.doori_cycle(text,jsonb)','execute')
   or not has_function_privilege('authenticated','public.doori_cycle(text,jsonb)','execute')
   or has_function_privilege('authenticated','doori_private.cycle_snapshot(uuid,uuid)','execute')
   or exists(select from pg_tables where schemaname='doori_private' and tablename like 'cycle_%' and not rowsecurity)
   or has_table_privilege('authenticated','doori_private.cycle_periods','select')
   or has_table_privilege('authenticated','doori_private.cycle_intimacy','select')
   or has_table_privilege('authenticated','doori_private.cycle_settings','select')
   or has_table_privilege('authenticated','doori_private.cycle_sharing','select') then raise exception 'FAIL access grants'; end if;
 begin
 foreach member in array array[a,b,c,d] loop
   -- Adult synthetic identity metadata satisfies the real signup capture hook.
   -- No campaign/referral/guardian fields, email confirmation or sign-in timestamp.
   insert into auth.users(id,aud,role,email,encrypted_password,raw_app_meta_data,raw_user_meta_data,
     is_anonymous,created_at,updated_at)
   values(member,'authenticated','authenticated',member::text||'@doori-qa.ojjuda.kr','*','{}'::jsonb,
     jsonb_build_object('nickname','CycleQA'||fixture_index,'birth_yymmdd','000101','gender_code','3',
       'phone_number','0100000'||lpad((phone_base+fixture_index)::text,4,'0'),
       'age_14_or_older',true,'terms_version','doori-cycle-rollback-fixture'),false,clock_timestamp(),clock_timestamp());
   fixture_index:=fixture_index+1;
 end loop;
 insert into auth.sessions(id,user_id,not_after) values(sa,a,now()+interval '1 hour'),(sb,b,now()+interval '1 hour'),
   (sc,c,now()+interval '1 hour'),(sd,d,now()+interval '1 hour');
 insert into doori_private.people(user_id,name) values(a,'A'),(b,'B'),(c,'C'),(d,'D');
 insert into doori_private.pairs(id) values(ab),(ac);
 insert into doori_private.memberships(pair_id,user_id,slot) values(ab,a,1),(ab,b,2),(ac,a,1),(ac,c,2);
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','session_id',sa)::text,true);
 set local role authenticated;
 s:=public.doori_cycle('state',jsonb_build_object('pair_id',ab));
 if s#>'{mine,periods}'<>'[]'::jsonb or s#>'{mine,intimacy}'<>'[]'::jsonb
   or s#>'{mine,sharing}'<>'{"periods":false,"intimacy":false,"rev":0}'::jsonb
   or s#>'{mine,settings}'<>'{"cycle_days":28,"period_days":5,"prediction_enabled":false,"rev":0}'::jsonb
   or s#>'{partner,settings}'<>'null'::jsonb then raise exception 'FAIL default privacy'; end if;
 ordinary_before:=public.doori_spaces('state',jsonb_build_object('pair_id',ab));
 s:=public.doori_cycle('settings',jsonb_build_object('pair_id',ab,'rev',0,'cycle_days',29,'period_days',6,'prediction_enabled',true));
 if s#>>'{mine,settings,rev}'<>'1' then raise exception 'FAIL settings save'; end if;
 s:=public.doori_cycle('period_save',jsonb_build_object('pair_id',ab,'id',period_id,'rev',0,'start','2026-11-01','end','2026-11-05'));
 s:=public.doori_cycle('intimacy_save',jsonb_build_object('pair_id',ab,'id',sex_id,'rev',0,'date','2026-11-13'));
 before_private:=s;
 if s#>>'{mine,periods,0,rev}'<>'1' or s#>>'{mine,intimacy,0,rev}'<>'1' then raise exception 'FAIL new records'; end if;
 if public.doori_spaces('state',jsonb_build_object('pair_id',ab))<>ordinary_before then raise exception 'FAIL ordinary notebook signal/data leak'; end if;
 reset role;
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated','session_id',sb)::text,true);
 s:=public.doori_cycle('state',jsonb_build_object('pair_id',ab));
 if s#>'{partner,settings}'<>'null'::jsonb or s#>'{partner,periods}'<>'[]'::jsonb
   or s#>'{partner,intimacy}'<>'[]'::jsonb then raise exception 'FAIL private partner leak'; end if;
 bad:=false;
 begin perform public.doori_cycle('period_save',jsonb_build_object('pair_id',ab,'id',period_id,'rev',1,'start','2026-11-02'));
 exception when raise_exception then bad:=true; end;
 if not bad then raise exception 'FAIL partner period edit'; end if;
 bad:=false;
 begin perform public.doori_cycle('intimacy_delete',jsonb_build_object('pair_id',ab,'id',sex_id,'rev',1));
 exception when raise_exception then bad:=true; end;
 if not bad then raise exception 'FAIL partner intimacy delete'; end if;
 bad:=false;
 begin perform public.doori_cycle('sharing',jsonb_build_object('pair_id',ab,'owner_id',a,'rev',0,'periods',true,'intimacy',true));
 exception when raise_exception then bad:=true; end;
 if not bad then raise exception 'FAIL forged owner sharing'; end if;
 s:=public.doori_cycle('period_save',jsonb_build_object('pair_id',ab,'id',b_period_id,'rev',0,'start','2025-06-01'));

 perform set_config('request.jwt.claim.sub',a::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','session_id',sa)::text,true);
 s:=public.doori_cycle('sharing',jsonb_build_object('pair_id',ab,'rev',0,'periods',true,'intimacy',false));
 if s#>>'{mine,sharing,rev}'<>'1' then raise exception 'FAIL share periods'; end if;
 s:=public.doori_cycle('state',jsonb_build_object('pair_id',ac));
 if s#>'{mine,periods}'<>before_private#>'{mine,periods}' or s#>'{mine,intimacy}'<>'[]'::jsonb
   or s#>'{mine,sharing}'<>'{"periods":false,"intimacy":false,"rev":0}'::jsonb then raise exception 'FAIL period reuse / intimacy room isolation'; end if;
 s:=public.doori_cycle('intimacy_save',jsonb_build_object('pair_id',ac,'id',c_sex_id,'rev',0,'date','2026-11-20'));
 s:=public.doori_cycle('sharing',jsonb_build_object('pair_id',ac,'rev',0,'periods',false,'intimacy',true));
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated','session_id',sb)::text,true);
 s:=public.doori_cycle('state',jsonb_build_object('pair_id',ab));
 if s#>'{partner,periods}'<>'[{"start":"2026-11-01","end":"2026-11-05"}]'::jsonb
   or s#>>'{partner,settings,cycle_days}'<>'29' or s#>'{partner,intimacy}'<>'[]'::jsonb
   or (s#>'{partner,settings}')?'rev' then raise exception 'FAIL authorized period-only response'; end if;
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated','session_id',sc)::text,true);
 s:=public.doori_cycle('state',jsonb_build_object('pair_id',ac));
 if s#>'{partner,intimacy}'<>'[{"date":"2026-11-20"}]'::jsonb or s#>'{partner,periods}'<>'[]'::jsonb
   or s#>'{partner,settings}'<>'null'::jsonb then raise exception 'FAIL independent intimacy-only response'; end if;
 bad:=false;
 begin perform public.doori_cycle('state',jsonb_build_object('pair_id',ab)); exception when insufficient_privilege then bad:=true; end;
 if not bad then raise exception 'FAIL other-room read'; end if;
 perform set_config('request.jwt.claim.sub',d::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',d,'role','authenticated','session_id',sd)::text,true);
 bad:=false;
 begin perform public.doori_cycle('state',jsonb_build_object('pair_id',ab)); exception when insufficient_privilege then bad:=true; end;
 if not bad then raise exception 'FAIL stranger read'; end if;
 bad:=false;
 begin perform public.doori_cycle('settings',jsonb_build_object('pair_id',ab,'rev',0,'cycle_days',28,'period_days',5,'prediction_enabled',true));
 exception when insufficient_privilege then bad:=true; end;
 if not bad then raise exception 'FAIL stranger write'; end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','session_id',sa)::text,true);
 s:=public.doori_cycle('sharing',jsonb_build_object('pair_id',ab,'rev',1,'periods',false,'intimacy',false));
 bad:=false;
 begin perform public.doori_cycle('sharing',jsonb_build_object('pair_id',ab,'rev',1,'periods',true,'intimacy',true));
 exception when raise_exception then bad:=true; end;
 if not bad then raise exception 'FAIL stale share reenable'; end if;
 bad:=false;
 begin perform public.doori_cycle('settings',jsonb_build_object('pair_id',ac,'rev',0,'cycle_days',30,'period_days',5,'prediction_enabled',true));
 exception when raise_exception then bad:=true; end;
 if not bad then raise exception 'FAIL stale settings across rooms'; end if;
 bad:=false;
 begin perform public.doori_cycle('period_save',jsonb_build_object('pair_id',ac,'id',period_id,'rev',0,'start','2026-11-02'));
 exception when raise_exception then bad:=true; end;
 if not bad then raise exception 'FAIL stale period across rooms'; end if;
 bad:=false;
 begin perform public.doori_cycle('intimacy_save',jsonb_build_object('pair_id',ac,'id',sex_id,'rev',1,'date','2026-11-14'));
 exception when raise_exception then bad:=true; end;
 if not bad then raise exception 'FAIL moving intimacy across rooms'; end if;
 bad:=false;
 begin perform public.doori_cycle('period_save',jsonb_build_object('pair_id',ab,'id',second_id,'rev',0,'start','2025-02-29'));
 exception when raise_exception then bad:=true; end;
 if not bad then raise exception 'FAIL invalid date'; end if;
 bad:=false;
 begin perform public.doori_cycle('period_save',jsonb_build_object('pair_id',ab,'id',second_id,'rev',0,'start','2026-12-01','end','2026-11-29'));
 exception when raise_exception then bad:=true; end;
 if not bad then raise exception 'FAIL reversed dates'; end if;
 bad:=false;
 begin perform public.doori_cycle('period_save',jsonb_build_object('pair_id',ab,'id',second_id,'rev',0,'start','2026-11-01'));
 exception when raise_exception then bad:=true; end;
 if not bad then raise exception 'FAIL duplicate period'; end if;
 bad:=false;
 begin perform public.doori_cycle('intimacy_save',jsonb_build_object('pair_id',ab,'id',second_id,'rev',0,'date','2026-11-13'));
 exception when raise_exception then bad:=true; end;
 if not bad then raise exception 'FAIL duplicate intimacy'; end if;
 bad:=false;
 begin perform public.doori_cycle('settings',jsonb_build_object('pair_id',ab,'rev',1,'cycle_days',14,'period_days',5,'prediction_enabled',true));
 exception when raise_exception then bad:=true; end;
 if not bad then raise exception 'FAIL setting minimum'; end if;
 bad:=false;
 begin perform public.doori_cycle('settings',jsonb_build_object('pair_id',ab,'rev',1,'cycle_days',28,'period_days',31,'prediction_enabled',true));
 exception when raise_exception then bad:=true; end;
 if not bad then raise exception 'FAIL setting maximum'; end if;
 bad:=false;
 begin perform public.doori_cycle('period_save',jsonb_build_object('pair_id',ab,'id',second_id,'rev',0,
   'start',((clock_timestamp() at time zone 'Asia/Seoul')::date+1)::text));
 exception when raise_exception then bad:=true; end;
 if not bad then raise exception 'FAIL future period'; end if;
 bad:=false;
 begin perform public.doori_cycle('period_save',jsonb_build_object('pair_id',ab,'id',second_id,'rev',0,'start','2026-10-01',
   'end',((clock_timestamp() at time zone 'Asia/Seoul')::date+1)::text));
 exception when raise_exception then bad:=true; end;
 if not bad then raise exception 'FAIL future end'; end if;
 bad:=false;
 begin perform public.doori_cycle('intimacy_save',jsonb_build_object('pair_id',ab,'id',second_id,'rev',0,
   'date',((clock_timestamp() at time zone 'Asia/Seoul')::date+1)::text));
 exception when raise_exception then bad:=true; end;
 if not bad then raise exception 'FAIL future intimacy'; end if;
 s:=public.doori_cycle('period_save',jsonb_build_object('pair_id',ab,'id',second_id,'rev',0,'start','2026-10-01','end',null));
 s:=public.doori_cycle('period_save',jsonb_build_object('pair_id',ab,'id',second_id,'rev',1,'start','2026-10-01','end','2026-10-06'));
 s:=public.doori_cycle('period_delete',jsonb_build_object('pair_id',ab,'id',second_id,'rev',2));
 if exists(select from doori_private.cycle_periods where owner_id=a and id=second_id and (not deleted or start_date is not null or end_date is not null))
   then raise exception 'FAIL deleted period retains dates'; end if;
 bad:=false;
 begin perform public.doori_cycle('period_save',jsonb_build_object('pair_id',ab,'id',second_id,'rev',3,'start','2026-10-01'));
 exception when raise_exception then bad:=true; end;
 if not bad then raise exception 'FAIL tombstone revival'; end if;
 s:=public.doori_cycle('intimacy_delete',jsonb_build_object('pair_id',ac,'id',c_sex_id,'rev',1));
 if exists(select from doori_private.cycle_intimacy where pair_id=ac and id=c_sex_id and (not deleted or on_date is not null))
   then raise exception 'FAIL deleted intimacy retains date'; end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated','session_id',sb)::text,true);
 s:=public.doori_cycle('state',jsonb_build_object('pair_id',ab));
 if s#>'{partner,settings}'<>'null'::jsonb or s#>'{partner,periods}'<>'[]'::jsonb then raise exception 'FAIL revocation'; end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','session_id',sa)::text,true);
 s:=public.doori_spaces('unpair',jsonb_build_object('pair_id',ab));
 if exists(select from doori_private.cycle_intimacy where pair_id=ab) or exists(select from doori_private.cycle_sharing where pair_id=ab)
   or not exists(select from doori_private.cycle_periods where owner_id=a and id=period_id and not deleted)
   or not exists(select from doori_private.cycle_settings where owner_id=a) then raise exception 'FAIL unpair retention'; end if;
 bad:=false;
 begin perform public.doori_cycle('state',jsonb_build_object('pair_id',ab)); exception when insufficient_privilege then bad:=true; end;
 if not bad then raise exception 'FAIL removed room access'; end if;
 s:=public.doori_cycle('state',jsonb_build_object('pair_id',ac));
 if jsonb_array_length(s#>'{mine,periods}')<>1 then raise exception 'FAIL retained personal history'; end if;
 invite:=public.doori_spaces('invite')->>'code';
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated','session_id',sb)::text,true);
 s:=public.doori_spaces('join',jsonb_build_object('code',invite)); ab_new:=(s->>'pair_id')::uuid;
 s:=public.doori_cycle('state',jsonb_build_object('pair_id',ab_new));
 if s#>'{partner,periods}'<>'[]'::jsonb or s#>'{partner,intimacy}'<>'[]'::jsonb
   or s#>'{partner,sharing}'<>'{"periods":false,"intimacy":false}'::jsonb then raise exception 'FAIL reconnect privacy'; end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','session_id',sa)::text,true);
 update auth.sessions set not_after=now()-interval '1 hour' where id=sa;
 bad:=false;
 begin perform public.doori_cycle('state',jsonb_build_object('pair_id',ac)); exception when insufficient_privilege then bad:=true; end;
 if not bad then raise exception 'FAIL expired session'; end if;
 update auth.sessions set not_after=now()+interval '1 hour' where id=sa;
 update auth.users set banned_until=now()+interval '1 hour' where id=a;
 bad:=false;
 begin perform public.doori_cycle('state',jsonb_build_object('pair_id',ac)); exception when insufficient_privilege then bad:=true; end;
 if not bad then raise exception 'FAIL banned account'; end if;
 update auth.users set banned_until=null where id=a;
 update auth.users set deleted_at=clock_timestamp() where id=a;
 bad:=false;
 begin perform public.doori_cycle('state',jsonb_build_object('pair_id',ac)); exception when insufficient_privilege then bad:=true; end;
 if not bad then raise exception 'FAIL soft-deleted account'; end if;
 update auth.users set deleted_at=null where id=a;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 bad:=false;
 begin perform public.doori_cycle('state',jsonb_build_object('pair_id',ac)); exception when insufficient_privilege then bad:=true; end;
 if not bad then raise exception 'FAIL missing session'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','session_id',sb)::text,true);
 bad:=false;
 begin perform public.doori_cycle('state',jsonb_build_object('pair_id',ac)); exception when insufficient_privilege then bad:=true; end;
 if not bad then raise exception 'FAIL another account session'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','session_id',sa)::text,true);
 delete from auth.users where id=a;
 if exists(select from doori_private.cycle_periods where owner_id=a) or exists(select from doori_private.cycle_settings where owner_id=a)
   or exists(select from doori_private.cycle_sharing where owner_id=a) or exists(select from doori_private.cycle_intimacy where owner_id=a)
   then raise exception 'FAIL account deletion'; end if;
 if not exists(select from doori_private.cycle_periods where owner_id=b and id=b_period_id and not deleted) then
   raise exception 'FAIL account deletion removed partner personal history'; end if;
 raise exception using errcode='ZX902',message='rollback successful cycle fixtures';
 exception when sqlstate 'ZX902' then null;
 end;
 if exists(select from auth.users where id in(a,b,c,d)) or exists(select from auth.sessions where id in(sa,sb,sc,sd))
   or exists(select from doori_private.people where user_id in(a,b,c,d))
   or exists(select from doori_private.pairs where id in(ab,ac,ab_new))
   then raise exception 'FAIL rollback cleanup'; end if;
 if to_regclass('ojjuda_account_internal.member_identity') is not null then
   if exists(select from ojjuda_account_internal.member_identity where user_id in(a,b,c,d))
     or exists(select from ojjuda_account_internal.withdrawn_member_accounts where user_id in(a,b,c,d)) then
     raise exception 'FAIL account capture/archive rollback';
   end if;
 end if;
end $test$;
rollback;
select 'PASS: private defaults, account-owned periods, room-owned intimacy, opt-in by room/category, owner-only edits, sanitized sharing, revocation, stale writes/deletes, validation, unpair/reconnect/account deletion, session and role boundaries' as result;
