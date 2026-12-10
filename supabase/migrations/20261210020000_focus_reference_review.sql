-- Reference-photo review media. Kept apart from the numeric community statistics
-- (focus_community) and from the manual detail-review pairs (focus_detail).
-- 선행 조건 확인
do $$
begin
    if to_regprocedure('focus_detail.preview_size(bytea)') is null then
        raise exception 'focus_detail 마이그레이션(20261205054234_focus_detail_review.sql)을 먼저 적용해 주세요';
    end if;
end
$$;

create schema focus_reference;
revoke all on schema focus_reference from public, anon, authenticated;

create table focus_reference.submissions (
    id uuid primary key,
    owner_hash bytea not null,
    scene text not null check (scene in ('color','portrait','full','horizon','layout')),
    look jsonb not null,
    luma integer check (luma between 0 and 255),
    photo bytea,
    status text not null default 'pending' check (status in ('pending','approved','rejected','withdrawn')),
    created_at timestamptz not null default now(),
    decided_at timestamptz,
    check ((status='pending') = (photo is not null)),
    check ((status='pending') = (decided_at is null))
);
create index focus_reference_pending_idx on focus_reference.submissions(created_at,id) where status='pending';
create index focus_reference_created_idx on focus_reference.submissions(created_at);
create index focus_reference_owner_idx on focus_reference.submissions(owner_hash,created_at);
alter table focus_reference.submissions enable row level security;
revoke all on focus_reference.submissions from public, anon, authenticated, service_role;

-- The app sends one small, non-identifying description of light, colour and framing.
create function focus_reference.valid_look(p_look jsonb,p_scene text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
    keys text[] := array['kind','x','y','size','light','range','warm','tint','saturation','shutter_rate','f_number'];
    named text[] := array['x','y','size','light','range','warm','tint','saturation','f_number'];
    minimum numeric[] := array[0,0,0,0,0,-1,-1,0,0];
    maximum numeric[] := array[1,1,1,1,1,1,1,1,64];
    v numeric;
    i integer;
begin
    if jsonb_typeof(p_look) is distinct from 'object' or pg_column_size(p_look) > 2048 then return false; end if;
    if p_scene not in ('color','portrait','full','horizon','layout') then return false; end if;
    if exists (select 1 from jsonb_object_keys(p_look) k where k <> all(keys)) then return false; end if;
    if p_look->>'kind' is distinct from p_scene then return false; end if;
    for i in 1..array_length(named,1) loop
        if jsonb_typeof(p_look -> (named[i])) is distinct from 'number' then return false; end if;
        v := (p_look->>named[i])::numeric;
        if v < minimum[i] or v > maximum[i] then return false; end if;
    end loop;
    if jsonb_typeof(p_look->'shutter_rate') is distinct from 'number' then return false; end if;
    v := (p_look->>'shutter_rate')::numeric;
    if v <> trunc(v) or v < 0 or v > 32000 then return false; end if;
    return true;
end;
$$;

create function focus_reference.submit(p_request uuid,p_install text,p_photo text,p_look jsonb,p_scene text,p_consent boolean,p_luma integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id bytea;
    item focus_reference.submissions%rowtype;
    jpg bytea;
begin
    if p_consent is not true or p_request is null or p_install is null
        or p_install !~ '^[0-9a-f]{32,128}$' or p_scene is null
        or (p_luma is not null and p_luma not between 0 and 255) then
        raise sqlstate '22023' using message='invalid consent, capability or scene';
    end if;
    if not focus_reference.valid_look(p_look,p_scene) then
        raise sqlstate '22023' using message='invalid reference look';
    end if;
    if p_photo is null or octet_length(p_photo) not between 172 and 524288 then
        raise sqlstate '22023' using message='invalid review photo';
    end if;
    jpg := decode(p_photo,'base64');
    -- Same bounded baseline/progressive JPEG check as the manual detail review.
    if focus_detail.preview_size(jpg) is null then
        raise sqlstate '22023' using message='invalid JPEG';
    end if;
    owner_id := sha256(convert_to(p_install,'UTF8'));
    -- Serialize duplicate and quota checks.
    perform pg_advisory_xact_lock(hashtextextended('focus-reference-admission',0));
    select id,status,owner_hash into item.id,item.status,item.owner_hash from focus_reference.submissions where id=p_request;
    if found then
        if item.owner_hash<>owner_id then raise sqlstate 'PT409' using message='request unavailable'; end if;
        return jsonb_build_object('id',item.id,'status',item.status);
    end if;
    if (select count(*) from focus_reference.submissions where owner_hash=owner_id and created_at>now()-interval '1 day')>=30
        or (select count(*) from focus_reference.submissions where created_at>now()-interval '1 day')>=500
        or (select count(*) from focus_reference.submissions where status='pending')>=3000 then
        raise sqlstate 'PT429' using message='review queue temporarily full';
    end if;
    insert into focus_reference.submissions(id,owner_hash,scene,look,luma,photo)
        values(p_request,owner_id,p_scene,p_look,p_luma,jpg);
    return jsonb_build_object('id',p_request,'status','pending');
end;
$$;

create function focus_reference.assert_admin() returns void language plpgsql set search_path='' as $$
begin
    if public.is_admin() is not true then raise sqlstate '42501' using message='administrator required'; end if;
end;
$$;

create function focus_reference.queue() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
    perform focus_reference.assert_admin();
    return coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at,r.id) from (
        select id,scene,luma,created_at from focus_reference.submissions
        where status='pending' and created_at>now()-interval '30 days' order by created_at,id limit 40) r),'[]'::jsonb);
end;
$$;

create function focus_reference.preview(p_request uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
    perform focus_reference.assert_admin();
    select jsonb_build_object('id',id,'scene',scene,'luma',luma,'created_at',created_at,'look',look,
        'photo',replace(encode(photo,'base64'),chr(10),''))
        into result from focus_reference.submissions
        where id=p_request and status='pending' and created_at>now()-interval '30 days';
    if result is null then raise sqlstate 'PT404' using message='review no longer pending'; end if;
    return result;
end;
$$;

create function focus_reference.decide(p_request uuid,p_action text) returns jsonb language plpgsql security definer set search_path='' as $$
declare current_status text; submitted timestamptz; next_status text;
begin
    perform focus_reference.assert_admin();
    if p_action is null or p_action not in ('approve','reject') then raise sqlstate '22023' using message='invalid decision'; end if;
    next_status:=case p_action when 'approve' then 'approved' else 'rejected' end;
    select status,created_at into current_status,submitted from focus_reference.submissions where id=p_request for update;
    if not found then raise sqlstate 'PT404' using message='review unavailable'; end if;
    if current_status=next_status then return jsonb_build_object('id',p_request,'status',next_status); end if;
    if current_status<>'pending' or submitted<=now()-interval '30 days' then raise sqlstate 'PT409' using message='review already closed'; end if;
    update focus_reference.submissions
        set status=next_status,photo=null,decided_at=now()
        where id=p_request;
    return jsonb_build_object('id',p_request,'status',next_status);
end;
$$;

create function focus_reference.withdraw(p_request uuid,p_install text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
    if p_request is null or p_install is null or p_install !~ '^[0-9a-f]{32,128}$' then
        raise sqlstate '22023' using message='invalid capability';
    end if;
    -- A withdrawn photo keeps no framing recipe either.
    update focus_reference.submissions
        set status='withdrawn',decided_at=now(),photo=null,look='{}'::jsonb
        where id=p_request and owner_hash=sha256(convert_to(p_install,'UTF8')) and status in ('pending','approved');
    return jsonb_build_object('id',p_request,'status','withdrawn');
end;
$$;

create function focus_reference.purge() returns void language sql set search_path='' as $$
    delete from focus_reference.submissions where (status='pending' and created_at<=now()-interval '30 days')
        or (status='approved' and decided_at<=now()-interval '365 days')
        or (status in ('rejected','withdrawn') and decided_at<=now()-interval '30 days')
$$;

revoke all on all functions in schema focus_reference from public,anon,authenticated,service_role;
grant usage on schema focus_reference to anon,authenticated;
grant execute on function focus_reference.submit(uuid,text,text,jsonb,text,boolean,integer),focus_reference.withdraw(uuid,text) to anon,authenticated;
grant execute on function focus_reference.queue(),focus_reference.preview(uuid),focus_reference.decide(uuid,text) to authenticated;

create function public.focus_reference_submit(p_request uuid,p_install text,p_photo text,p_look jsonb,p_scene text,p_consent boolean,p_luma integer default null)
returns jsonb language sql set search_path='' as $$select focus_reference.submit(p_request,p_install,p_photo,p_look,p_scene,p_consent,p_luma)$$;
create function public.focus_reference_withdraw(p_request uuid,p_install text) returns jsonb language sql set search_path='' as $$select focus_reference.withdraw(p_request,p_install)$$;
create function public.focus_reference_queue() returns jsonb language sql stable set search_path='' as $$select focus_reference.queue()$$;
create function public.focus_reference_preview(p_request uuid) returns jsonb language sql stable set search_path='' as $$select focus_reference.preview(p_request)$$;
create function public.focus_reference_decide(p_request uuid,p_action text) returns jsonb language sql set search_path='' as $$select focus_reference.decide(p_request,p_action)$$;
revoke all on function public.focus_reference_submit(uuid,text,text,jsonb,text,boolean,integer),public.focus_reference_withdraw(uuid,text),
    public.focus_reference_queue(),public.focus_reference_preview(uuid),public.focus_reference_decide(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.focus_reference_submit(uuid,text,text,jsonb,text,boolean,integer),public.focus_reference_withdraw(uuid,text) to anon,authenticated;
grant execute on function public.focus_reference_queue(),public.focus_reference_preview(uuid),public.focus_reference_decide(uuid,text) to authenticated;

select cron.schedule('focus-reference-retention','33 18 * * *','select focus_reference.purge()');
