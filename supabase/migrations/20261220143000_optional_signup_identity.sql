begin;

-- Existing rows, indexes, ACLs and policies remain untouched. Unknown is NULL,
-- not a fabricated DOB/phone or an affirmative adult entitlement.
alter table ojjuda_account_internal.member_identity
  alter column birth_date drop not null,
  alter column gender drop not null,
  alter column phone_number drop not null,
  alter column age_at_signup drop not null;

-- Parse the same birth/gender format without requiring an unrelated phone.
-- Both digits are necessary to resolve the century; optional phone is independent.
create function ojjuda_account_internal.parse_deferred_identity(
  p_birth_six text,p_gender_code text,p_phone text,p_day date)
returns jsonb language plpgsql immutable set search_path=pg_catalog as $$
declare v_birth date; v_age integer; v_gender text; v_phone text;
begin
  if p_birth_six is not null or p_gender_code is not null then
    if p_birth_six is null or p_birth_six !~ '^[0-9]{6}$'
       or p_gender_code is null or p_gender_code !~ '^[1-4]$' then
      raise exception 'invalid_birth_or_gender_code' using errcode='22023';
    end if;
    begin
      v_birth:=make_date((case when p_gender_code in ('1','2') then 1900 else 2000 end)
        +substring(p_birth_six,1,2)::integer,substring(p_birth_six,3,2)::integer,substring(p_birth_six,5,2)::integer);
    exception when datetime_field_overflow then
      raise exception 'invalid_birth_date' using errcode='22023';
    end;
    if p_day is null or v_birth>p_day then raise exception 'invalid_birth_date' using errcode='22023'; end if;
    v_age:=ojjuda_account_internal.age_on(v_birth,p_day);
    v_gender:=case when p_gender_code in ('1','3') then 'male' else 'female' end;
  end if;
  if p_phone is not null then
    v_phone:=ojjuda_account_internal.normalize_phone(p_phone);
  end if;
  return jsonb_build_object('birth_date',v_birth,'age',v_age,'gender',v_gender,'phone_number',v_phone);
end $$;
revoke all on function ojjuda_account_internal.parse_deferred_identity(text,text,text,date) from public,anon,authenticated;

-- Preserve the 72-hour email check even when there's no phone at registration.
create or replace function ojjuda_account_internal.enforce_rejoin_wait()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare v_phone text; v_now timestamptz:=clock_timestamp();
begin
  if new.raw_user_meta_data->>'phone_number' is not null then
    v_phone:=ojjuda_account_internal.normalize_phone(new.raw_user_meta_data->>'phone_number');
  end if;
  if exists(select 1 from ojjuda_account_internal.withdrawn_member_accounts
    where withdrawn_at>v_now-interval '72 hours' and expires_at>v_now
    and (email=lower(btrim(new.email)) or phone_number=v_phone)) then
    raise exception 'rejoin_wait_3_days' using errcode='22023';
  end if;
  return new;
end $$;

create or replace function ojjuda_account_internal.enforce_unique_member_phone()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
  if new.phone_number is null then
    if tg_op='UPDATE' and old.phone_number is not null then
      raise exception 'invalid_phone_number' using errcode='22023';
    end if;
    return new;
  end if;
  new.phone_number:=ojjuda_account_internal.normalize_phone(new.phone_number);
  if tg_op='INSERT' or new.phone_number is distinct from old.phone_number then
    if exists(select from ojjuda_account_internal.withdrawn_member_accounts
      where phone_number=new.phone_number and withdrawn_at>clock_timestamp()-interval '72 hours'
        and expires_at>clock_timestamp()) then
      raise exception 'rejoin_wait_3_days' using errcode='22023';
    end if;
  end if;
  if exists(select 1 from ojjuda_account_internal.member_identity m
    where m.phone_number=new.phone_number and m.user_id<>new.user_id) then
    raise exception 'phone_already_registered' using errcode='22023';
  end if;
  return new;
end $$;

-- Only filling unknown fields is permitted; changing an existing value still
-- requires the existing audited admin workflow. No table write grants added.
create or replace function ojjuda_account_internal.lock_member_identity()
returns trigger language plpgsql set search_path=pg_catalog as $$
begin
  if new.user_id is distinct from old.user_id or new.recorded_at is distinct from old.recorded_at
     or new.source is distinct from old.source then
    raise exception 'member_identity_locked' using errcode='42501';
  end if;
  if ((old.birth_date is not null and new.birth_date is distinct from old.birth_date)
    or (old.gender is not null and new.gender is distinct from old.gender)
    or (old.age_at_signup is not null and new.age_at_signup is distinct from old.age_at_signup))
    and not coalesce(public.is_admin(),false) then
    raise exception 'member_identity_locked' using errcode='42501';
  end if;
  return new;
end $$;

-- Ordinary signup takes an early path. Keep the existing child enrollment,
-- code consumption, dates, roles, attribution and metadata cleanup untouched.
-- Abort rather than accidentally replacing a different production definition.
do $migration$
declare original text:=pg_get_functiondef('ojjuda_account_internal.capture_signup_identity()'::regprocedure);
  anchor constant text:=$old$  info:=ojjuda_account_internal.parse_identity(meta->>'birth_yymmdd',meta->>'gender_code',meta->>'phone_number',$old$;
  replacement text;
begin
  if strpos(original,anchor)=0 or strpos(original,'agit_guardian_code_valid')=0
    or strpos(original,'park_guardian_code_valid')=0 then raise exception 'Unexpected signup identity trigger'; end if;
  replacement:= $new$  if not (coalesce(meta->>'agit_signup','')='true' or meta ? 'agit_guardian_code'
      or coalesce(meta->>'park_signup','')='true' or meta ? 'park_guardian_code'
      or coalesce(meta->>'terms_version','') in ('agit-guardian-v1','park-guardian-v1')) then
    if coalesce(meta->>'age_14_or_older',case when meta->>'birth_yymmdd' is not null
             and meta->>'gender_code' is not null and meta->>'phone_number' is not null
             then meta->>'age_15_to_69' end) is distinct from 'true'
       or nullif(btrim(meta->>'terms_version'),'') is null then
      raise exception 'signup_consent_required' using errcode='22023';
    end if;
    info:=ojjuda_account_internal.parse_deferred_identity(meta->>'birth_yymmdd',meta->>'gender_code',meta->>'phone_number',
      (clock_timestamp() at time zone 'Asia/Seoul')::date);
    years:=(info->>'age')::integer; member_birth:=(info->>'birth_date')::date;
    if years is not null and years<14 then raise exception 'signup_age_14_or_older_required' using errcode='22023'; end if;
    if info->>'phone_number' is not null and not ojjuda_account_internal.signup_phone_valid(info->>'phone_number') then
      raise exception 'invalid_signup_phone' using errcode='22023'; end if;
    -- An active, reviewed guardian invitation cannot be bypassed by dropping
    -- the DOB or token and using the same child email in the ordinary flow.
    if exists(select from ojjuda_account_internal.park_guardian_consents
       where child_email=lower(btrim(new.email)) and consumed_at is null and revoked_at is null and expires_at>clock_timestamp())
       or exists(select from ojjuda_account_internal.agit_guardian_consents
       where child_email=lower(btrim(new.email)) and consumed_at is null and revoked_at is null and expires_at>clock_timestamp()) then
      raise exception 'guardian_consent_required' using errcode='42501'; end if;
    insert into ojjuda_account_internal.member_identity(user_id,birth_date,gender,phone_number,age_at_signup,consent_version)
      values(new.id,member_birth,info->>'gender',info->>'phone_number',years,meta->>'terms_version');
    update auth.users set raw_user_meta_data=raw_user_meta_data-array['birth_yymmdd','gender_code','phone_number',
      'birth_date','gender','park_guardian_code','park_signup','agit_guardian_code','agit_signup'] where id=new.id;
    return new;
  end if;
$new$ || anchor;
  execute replace(original,anchor,replacement);
end $migration$;

create or replace function ojjuda_account_internal.complete_my_member_identity(
  p_birth_six text,p_gender_code text,p_phone text,p_consent boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare v_uid uuid:=auth.uid(); v_info jsonb; v_joined date; v_age integer;
  v_old ojjuda_account_internal.member_identity%rowtype; v_birth date; v_gender text; v_phone text;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode='42501'; end if;
  if p_consent is distinct from true then raise exception 'identity_consent_required' using errcode='22023'; end if;
  if p_birth_six is null and p_gender_code is null and p_phone is null then
    raise exception 'identity_fields_required' using errcode='22023'; end if;
  -- Serialize first completion (including grandfathered users with no row).
  select (created_at at time zone 'Asia/Seoul')::date into strict v_joined from auth.users where id=v_uid for update;
  select * into v_old from ojjuda_account_internal.member_identity where user_id=v_uid for update;
  -- New feature forms may request a full ISO birth date or a gender alone.
  -- Six-digit legacy callers retain the original paired-digit validation.
  if p_birth_six ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or p_gender_code in ('male','female') then
    if p_birth_six is not null then
      if p_birth_six !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'invalid_birth_date' using errcode='22023'; end if;
      v_birth:=p_birth_six::date;
      if v_birth<date '1900-01-01' or v_birth>(clock_timestamp() at time zone 'Asia/Seoul')::date then
        raise exception 'invalid_birth_date' using errcode='22023'; end if;
    end if;
    if p_gender_code is not null and p_gender_code not in ('male','female') then
      raise exception 'invalid_gender' using errcode='22023'; end if;
    v_gender:=p_gender_code;
    if p_phone is not null then v_phone:=ojjuda_account_internal.normalize_phone(p_phone); end if;
  else
    v_info:=ojjuda_account_internal.parse_deferred_identity(p_birth_six,p_gender_code,p_phone,
      (clock_timestamp() at time zone 'Asia/Seoul')::date);
    v_birth:=(v_info->>'birth_date')::date; v_gender:=v_info->>'gender'; v_phone:=v_info->>'phone_number';
  end if;
  if v_birth is not null then
    v_age:=ojjuda_account_internal.age_on(v_birth,v_joined);
    if v_age<0 then raise exception 'invalid_birth_date' using errcode='22023'; end if;
    -- Do not grandfather new ordinary-signup accounts into child membership.
    -- Existing pre-identity accounts keep their prior completion contract.
    if v_old.user_id is not null and v_old.birth_date is null and v_age<14 then
      raise exception 'signup_age_14_or_older_required' using errcode='22023'; end if;
  end if;
  if (v_birth is not null and v_old.birth_date is not null and v_birth<>v_old.birth_date)
    or (v_gender is not null and v_old.gender is not null and v_gender<>v_old.gender)
    or (v_phone is not null and v_old.phone_number is not null and v_phone<>v_old.phone_number) then
    raise exception 'member_identity_locked' using errcode='42501'; end if;
  if v_phone is not null and v_old.phone_number is null and v_old.user_id is not null
    and not ojjuda_account_internal.signup_phone_valid(v_phone) then
    raise exception 'invalid_signup_phone' using errcode='22023'; end if;
  if v_old.user_id is not null
    and (v_birth is null or v_old.birth_date is not null) and (v_gender is null or v_old.gender is not null)
    and (v_phone is null or v_old.phone_number is not null) then
    raise exception 'member_identity_locked' using errcode='42501'; end if;
  insert into ojjuda_account_internal.member_identity as m(user_id,birth_date,gender,phone_number,age_at_signup,consent_version)
    values(v_uid,v_birth,v_gender,v_phone,v_age,'2026-09-29')
  on conflict(user_id) do update set birth_date=coalesce(m.birth_date,excluded.birth_date),
    gender=coalesce(m.gender,excluded.gender),phone_number=coalesce(m.phone_number,excluded.phone_number),
    age_at_signup=coalesce(m.age_at_signup,excluded.age_at_signup);
  return ojjuda_account_internal.get_my_member_identity();
end $$;

-- Phone editing remains available; first registration uses the signup validator.
create or replace function ojjuda_account_internal.update_my_phone_number(p_phone text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare v_uid uuid:=auth.uid(); v_phone text; v_old text;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode='42501'; end if;
  v_phone:=ojjuda_account_internal.normalize_phone(p_phone);
  select phone_number into v_old from ojjuda_account_internal.member_identity where user_id=v_uid for update;
  if not found then raise exception 'member_identity_required' using errcode='42501'; end if;
  if v_old is null and not ojjuda_account_internal.signup_phone_valid(v_phone) then
    raise exception 'invalid_signup_phone' using errcode='22023'; end if;
  update ojjuda_account_internal.member_identity set phone_number=v_phone where user_id=v_uid;
  return ojjuda_account_internal.get_my_member_identity();
end $$;

-- Admin correction may retain an unknown phone. Admin authorization, audit and
-- birth/gender validation are unchanged; a missing phone is never invented.
do $migration$
declare original text:=pg_get_functiondef('ojjuda_account_internal.admin_update_member_identity(uuid,date,text,text)'::regprocedure);
  anchor constant text:=$old$  if v_phone is null then raise exception 'invalid_phone_number' using errcode = '22023'; end if;$old$;
begin
  if strpos(original,anchor)=0 then raise exception 'Unexpected admin identity correction'; end if;
  execute replace(original,anchor,'');
end $migration$;

-- Pajang needs registered gender as well as age; the existing age and account
-- checks still decide every access. Unknown identities fail closed.
do $migration$
declare original text:=pg_get_functiondef('public.pajang_age_group()'::regprocedure);
  anchor constant text:='when i.birth_date is null';
begin
  if strpos(original,anchor)=0 then raise exception 'Unexpected Pajang age guard'; end if;
  execute replace(original,anchor,anchor||' or i.gender is null');
end $migration$;

notify pgrst,'reload schema';
commit;
