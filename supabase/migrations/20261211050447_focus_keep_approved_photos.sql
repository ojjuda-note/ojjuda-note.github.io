-- Preserve review media on approval while accepting older approvals without photos.
alter table focus_reference.submissions
    drop constraint submissions_check,
    add constraint focus_reference_status_photo_check check (
        status='approved' or (status='pending') = (photo is not null)
    );

alter table focus_detail.submissions
    drop constraint submissions_check,
    drop constraint submissions_check1,
    add constraint focus_detail_status_photos_check check (
        status='approved' or (
            (status='pending') = (photo is not null)
            and (status='pending') = (before_photo is not null)
        )
    );

create or replace function focus_reference.decide(p_request uuid,p_action text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare current_status text; submitted timestamptz; next_status text;
begin
    perform focus_reference.assert_admin();
    if p_action is null or p_action not in ('approve','reject') then raise sqlstate '22023' using message='invalid decision'; end if;
    next_status:=case p_action when 'approve' then 'approved' else 'rejected' end;
    select status,created_at into current_status,submitted from focus_reference.submissions where id=p_request for update;
    if not found then raise sqlstate 'PT404' using message='review unavailable'; end if;
    if current_status=next_status then return jsonb_build_object('id',p_request,'status',next_status); end if;
    if current_status<>'pending' or submitted<=now()-interval '30 days' then raise sqlstate 'PT409' using message='review already closed'; end if;
    if p_action='approve' then
        update focus_reference.submissions set status=next_status,decided_at=now() where id=p_request;
    else
        update focus_reference.submissions set status=next_status,photo=null,decided_at=now() where id=p_request;
    end if;
    return jsonb_build_object('id',p_request,'status',next_status);
end;
$$;

create or replace function focus_detail.decide(p_request uuid,p_action text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare current_status text; submitted timestamptz; next_status text;
begin
    perform focus_detail.assert_admin();
    if p_action not in ('approve','reject') or p_action is null then raise sqlstate '22023' using message='invalid decision'; end if;
    next_status:=case p_action when 'approve' then 'approved' else 'rejected' end;
    select status,created_at into current_status,submitted from focus_detail.submissions where id=p_request for update;
    if not found then raise sqlstate 'PT404' using message='review unavailable'; end if;
    if current_status=next_status then return jsonb_build_object('id',p_request,'status',next_status); end if;
    if current_status<>'pending' or submitted<=now()-interval '30 days' then raise sqlstate 'PT409' using message='review already closed'; end if;
    if p_action='approve' then
        update focus_detail.submissions set status=next_status,decided_at=now() where id=p_request;
    else
        update focus_detail.submissions
            set status=next_status,photo=null,before_photo=null,decided_at=now(),settings='{}'::jsonb
            where id=p_request;
    end if;
    return jsonb_build_object('id',p_request,'status',next_status);
end;
$$;

create function focus_reference.approved() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
    perform focus_reference.assert_admin();
    return coalesce((
        select jsonb_agg(jsonb_build_object(
            'id', id, 'scene', scene, 'look', look, 'luma', luma,
            'created_at', created_at, 'decided_at', decided_at, 'has_photo', photo is not null
        ) order by decided_at desc, id)
        from focus_reference.submissions where status='approved'
    ), '[]'::jsonb);
end;
$$;

create function focus_detail.approved() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
    perform focus_detail.assert_admin();
    return coalesce((
        select jsonb_agg(jsonb_build_object(
            'id', id, 'scene', scene, 'settings', settings, 'lighting', lighting,
            'created_at', created_at, 'decided_at', decided_at,
            'has_photo', photo is not null, 'has_before', before_photo is not null
        ) order by decided_at desc, id)
        from focus_detail.submissions where status='approved'
    ), '[]'::jsonb);
end;
$$;

create function focus_reference.approved_photo(p_request uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
    perform focus_reference.assert_admin();
    select jsonb_build_object('photo', replace(encode(photo,'base64'),chr(10),''))
        into result from focus_reference.submissions where id=p_request and status='approved';
    if not found then raise sqlstate 'PT404' using message='approved review unavailable'; end if;
    return result;
end;
$$;

create function focus_detail.approved_photo(p_request uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
    perform focus_detail.assert_admin();
    select jsonb_build_object('photo', replace(encode(photo,'base64'),chr(10),''),
        'before', replace(encode(before_photo,'base64'),chr(10),''))
        into result from focus_detail.submissions where id=p_request and status='approved';
    if not found then raise sqlstate 'PT404' using message='approved review unavailable'; end if;
    return result;
end;
$$;

create function public.focus_reference_approved() returns jsonb
language sql stable set search_path='' as $$select focus_reference.approved()$$;
create function public.focus_reference_approved_photo(p_request uuid) returns jsonb
language sql stable set search_path='' as $$select focus_reference.approved_photo(p_request)$$;
create function public.focus_detail_approved() returns jsonb
language sql stable set search_path='' as $$select focus_detail.approved()$$;
create function public.focus_detail_approved_photo(p_request uuid) returns jsonb
language sql stable set search_path='' as $$select focus_detail.approved_photo(p_request)$$;

revoke all on function
    focus_reference.approved(), focus_reference.approved_photo(uuid),
    focus_detail.approved(), focus_detail.approved_photo(uuid),
    public.focus_reference_approved(), public.focus_reference_approved_photo(uuid),
    public.focus_detail_approved(), public.focus_detail_approved_photo(uuid)
from public, anon, authenticated, service_role;

grant execute on function
    focus_reference.approved(), focus_reference.approved_photo(uuid),
    focus_detail.approved(), focus_detail.approved_photo(uuid),
    public.focus_reference_approved(), public.focus_reference_approved_photo(uuid),
    public.focus_detail_approved(), public.focus_detail_approved_photo(uuid)
to authenticated;

-- The existing focus-reference-retention and focus-detail-retention cron jobs
-- call these functions daily. Photo expiry leaves the approved recipe intact.
create or replace function focus_reference.purge() returns void language sql set search_path='' as $$
    delete from focus_reference.submissions where (status='pending' and created_at<=now()-interval '30 days')
        or (status='approved' and decided_at<=now()-interval '365 days')
        or (status in ('rejected','withdrawn') and decided_at<=now()-interval '30 days');

    update focus_reference.submissions set photo=null
        where status='approved' and decided_at<=now()-interval '90 days' and photo is not null;
$$;

create or replace function focus_detail.purge() returns void language sql set search_path='' as $$
    delete from focus_detail.submissions where (status='pending' and created_at<=now()-interval '30 days')
        or (status='approved' and decided_at<=now()-interval '365 days')
        or (status in ('rejected','withdrawn') and decided_at<=now()-interval '30 days');

    update focus_detail.submissions set photo=null,before_photo=null
        where status='approved' and decided_at<=now()-interval '90 days'
            and (photo is not null or before_photo is not null);
$$;

notify pgrst, 'reload schema';
