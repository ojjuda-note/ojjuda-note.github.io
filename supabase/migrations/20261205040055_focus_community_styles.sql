-- Public clients receive grouped numeric style recipes. Individual installation snapshots
-- and consent capabilities stay in an unexposed schema owned by a dedicated NOLOGIN role.
create role focus_style_worker nologin noinherit;
grant focus_style_worker to postgres;
create schema focus_learning authorization focus_style_worker;
revoke all on schema focus_learning from public, anon, authenticated, service_role;
set local role focus_style_worker;
alter default privileges in schema focus_learning revoke execute on functions from public;

create table focus_learning.installations (
    owner_hash bytea primary key check (octet_length(owner_hash) = 32),
    revision bigint not null default 0,
    cohort integer not null default 0,
    withdrawn boolean not null default false,
    expires_at timestamptz not null default (now() + interval '90 days'),
    rate_window timestamptz not null default now(),
    rate_count smallint not null default 0
);
create index focus_installations_expiry on focus_learning.installations(expires_at);
create table focus_learning.votes (
    owner_hash bytea not null references focus_learning.installations on delete cascade,
    k smallint not null, band smallint not null,
    l smallint not null, r smallint not null, w smallint not null, t smallint not null,
    s smallint not null, x smallint not null, y smallint not null, z smallint not null,
    primary key(owner_hash, k, band),
    check(k between 0 and 4 and band between 0 and 2 and l between 0 and 8 and r between 0 and 8
       and w between -4 and 4 and t between -4 and 4 and s between 0 and 8
       and x between 0 and 4 and y between 0 and 4 and z between 0 and 4)
);
-- Anonymous admission budget. No IP addresses, profiles or cross-service identifiers.
create table focus_learning.admissions (minute timestamptz primary key, registrations integer not null);
-- Optional, server-provisioned QA cohorts. Public clients can neither select a cohort nor add a capability.
create table focus_learning.verification_readers (
    key_hash bytea primary key, cohort integer not null check(cohort > 0), expires_at timestamptz not null
);
alter table focus_learning.installations enable row level security;
alter table focus_learning.votes enable row level security;
alter table focus_learning.admissions enable row level security;
alter table focus_learning.verification_readers enable row level security;
revoke all on all tables in schema focus_learning from public, anon, authenticated, service_role;

create function focus_learning.register_capability(p_token uuid) returns void
language plpgsql set search_path = '' as $$
begin
    insert into focus_learning.admissions as a(minute, registrations)
    values(date_trunc('minute',statement_timestamp()), 1)
    on conflict(minute) do update set registrations = a.registrations + 1 where a.registrations < 240;
    if not found then raise sqlstate 'PT429' using message = 'registration budget reached'; end if;
    insert into focus_learning.installations(owner_hash) values(sha256(uuid_send(p_token)));
end;
$$;

create function focus_learning.lock_owner(p_token uuid) returns bytea
language plpgsql set search_path = '' as $$
begin
    if p_token is null or p_token::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
        raise sqlstate '22023' using message = 'expected a random installation capability';
    end if;
    perform pg_advisory_xact_lock(hashtextextended('focus-style:' || p_token::text, 0));
    return sha256(uuid_send(p_token));
end;
$$;

create function focus_learning.save_snapshot(p_token uuid, p_revision bigint, p_samples jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    owner_id bytea;
    installation focus_learning.installations%rowtype;
    sample jsonb;
    item record;
    value_int integer;
    now_at timestamptz := statement_timestamp();
    fields constant text[] := array['k','l','r','w','t','s','x','y','z'];
begin
    if p_revision is null or p_revision < 1 or p_revision > 9007199254740991
        or jsonb_typeof(p_samples) is distinct from 'array' then
        raise sqlstate '22023' using message = 'invalid snapshot';
    end if;
    if jsonb_array_length(p_samples) > 16 or pg_column_size(p_samples) > 16384 then
        raise sqlstate '22023' using message = 'snapshot too large';
    end if;
    for sample in select value from jsonb_array_elements(p_samples) loop
        if jsonb_typeof(sample) <> 'object' or not (sample ?& fields) or sample - fields <> '{}'::jsonb then
            raise sqlstate '22023' using message = 'invalid style fields';
        end if;
        for item in select key,value from jsonb_each(sample) loop
            if jsonb_typeof(item.value) <> 'number' or item.value::text !~ '^-?[0-9]{1,2}$' then
                raise sqlstate '22023' using message = 'expected an integer style bin';
            end if;
            value_int := item.value::text::integer;
            if not (case when item.key in ('w','t') then value_int between -4 and 4
                         when item.key in ('l','r','s') then value_int between 0 and 8
                         else value_int between 0 and 4 end) then
                raise sqlstate '22023' using message = 'style bin out of range';
            end if;
        end loop;
    end loop;
    owner_id := focus_learning.lock_owner(p_token);
    select * into installation from focus_learning.installations where owner_hash = owner_id for update;
    if not found then
        perform focus_learning.register_capability(p_token);
        select * into strict installation from focus_learning.installations where owner_hash = owner_id;
    end if;
    if installation.withdrawn then raise sqlstate 'PT410' using message = 'consent has ended'; end if;
    if installation.revision >= p_revision then
        return jsonb_build_object('v',1,'revision',installation.revision);
    end if;
    if installation.rate_window + interval '1 minute' <= now_at then
        installation.rate_count := 0; installation.rate_window := now_at;
    end if;
    if installation.rate_count >= 12 then raise sqlstate 'PT429' using message = 'retry later'; end if;
    delete from focus_learning.votes where owner_hash = owner_id;
    -- Each installation has at most one equally weighted vote per kind/lighting group.
    insert into focus_learning.votes(owner_hash,k,band,l,r,w,t,s,x,y,z)
    select owner_id,m.k,m.l/3, round(avg(m.l)),round(avg(m.r)),round(avg(m.w)),round(avg(m.t)),
           round(avg(m.s)),round(avg(m.x)),round(avg(m.y)),round(avg(m.z))
    from jsonb_to_recordset(p_samples) as m(k int,l int,r int,w int,t int,s int,x int,y int,z int)
    group by m.k,m.l/3;
    update focus_learning.installations set revision=p_revision, expires_at=now_at+interval '90 days',
           rate_window=installation.rate_window, rate_count=installation.rate_count+1 where owner_hash=owner_id;
    return jsonb_build_object('v',1,'revision',p_revision);
end;
$$;

create function focus_learning.withdraw(p_token uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare owner_id bytea; ended boolean;
begin
    owner_id := focus_learning.lock_owner(p_token);
    select withdrawn into ended from focus_learning.installations where owner_hash=owner_id for update;
    if not found then perform focus_learning.register_capability(p_token); end if;
    if ended is not true then
        delete from focus_learning.votes where owner_hash=owner_id;
        -- Keep only an expiring, non-reversible replay marker. Never refresh its TTL on a retry.
        update focus_learning.installations set withdrawn=true,revision=0,cohort=0,rate_count=0,
            rate_window='epoch',expires_at=statement_timestamp()+interval '30 days' where owner_hash=owner_id;
    end if;
    return jsonb_build_object('v',1,'withdrawn',true);
end;
$$;

create function focus_learning.grouped_recipes(p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
    with requested as (
        select case when p_token is null then 0 else (select cohort from focus_learning.verification_readers
            where key_hash=sha256(uuid_send(p_token)) and expires_at>statement_timestamp()) end as cohort
    ), grouped as (
        select v.k,v.band, round(avg(v.l))::integer l,round(avg(v.r))::integer r,
            round(avg(v.w))::integer w,round(avg(v.t))::integer t,round(avg(v.s))::integer s,
            round(avg(v.x))::integer x,round(avg(v.y))::integer y,round(avg(v.z))::integer z
        from focus_learning.votes v join focus_learning.installations i using(owner_hash)
        where i.cohort=(select cohort from requested) and not i.withdrawn and i.expires_at>statement_timestamp()
        group by v.k,v.band having count(*)>=3
    ) select jsonb_build_object('v',1,'recipes',coalesce(jsonb_agg(to_jsonb(g)-'band' order by g.k,g.band),'[]'::jsonb))
      from grouped g;
$$;

create function focus_learning.purge_expired() returns void language sql set search_path='' as $$
    delete from focus_learning.installations where expires_at<=statement_timestamp();
    delete from focus_learning.admissions where minute<statement_timestamp()-interval '1 day';
    delete from focus_learning.verification_readers where expires_at<=statement_timestamp();
$$;
revoke all on all functions in schema focus_learning from public, anon, authenticated, service_role;
grant usage on schema focus_learning to anon,authenticated;
grant execute on function focus_learning.save_snapshot(uuid,bigint,jsonb),focus_learning.withdraw(uuid),
                          focus_learning.grouped_recipes(uuid) to anon,authenticated;
reset role;

create function public.focus_style_sync(p_token uuid,p_revision bigint,p_samples jsonb) returns jsonb
language sql security invoker set search_path='' as $$select focus_learning.save_snapshot(p_token,p_revision,p_samples)$$;
create function public.focus_style_withdraw(p_token uuid) returns jsonb
language sql security invoker set search_path='' as $$select focus_learning.withdraw(p_token)$$;
create function public.focus_style_recipes(p_token uuid default null) returns jsonb
language sql stable security invoker set search_path='' as $$select focus_learning.grouped_recipes(p_token)$$;
revoke all on function public.focus_style_sync(uuid,bigint,jsonb),public.focus_style_withdraw(uuid),
                       public.focus_style_recipes(uuid) from public,anon,authenticated,service_role;
grant execute on function public.focus_style_sync(uuid,bigint,jsonb),public.focus_style_withdraw(uuid),
                          public.focus_style_recipes(uuid) to anon,authenticated;
select cron.schedule('focus_style_cleanup_daily','7 2 * * *','select focus_learning.purge_expired()');
notify pgrst,'reload schema';
