-- Private moderation media, independent of the opt-in reference-photo statistics.
create schema focus_detail;
revoke all on schema focus_detail from public, anon, authenticated;
create table focus_detail.submissions (
    id uuid primary key,
    owner_hash bytea not null,
    scene text not null check (scene in ('face','body','mixed')),
    settings jsonb not null,
    photo bytea,
    before_photo bytea,
    lighting text check(lighting in ('low','normal','bright')),
    status text not null default 'pending' check (status in ('pending','approved','rejected','withdrawn')),
    created_at timestamptz not null default now(),
    decided_at timestamptz,
    check ((status='pending') = (photo is not null)),
    check ((status='pending') = (before_photo is not null)),
    check ((status='pending') = (decided_at is null))
);
create index focus_detail_pending_idx on focus_detail.submissions(created_at,id) where status='pending';
create index focus_detail_created_idx on focus_detail.submissions(created_at);
create index focus_detail_owner_idx on focus_detail.submissions(owner_hash,created_at);
alter table focus_detail.submissions enable row level security;
revoke all on focus_detail.submissions from public, anon, authenticated, service_role;

create function focus_detail.keys(p_group text) returns text[]
language sql immutable set search_path = '' as $$
    select case when p_group = 'face'
      then array['eye_size','eye_spacing','nose_width','lip_size','jaw_width','skin_tone','face_size']
      else array['shoulder_width','chest_size','waist_width','hip_width','leg_width','leg_length'] end
$$;

-- Accept only small, bounded, baseline/progressive JPEG previews. Reject containers
-- with identifying APP/COM metadata or extraneous data after the end of the image.
create function focus_detail.preview_size(p_image bytea) returns integer[]
language plpgsql immutable set search_path = '' as $$
declare
    total integer := octet_length(p_image);
    pos integer := 2;
    marker integer;
    seg integer;
    w integer;
    h integer;
    in_scan boolean := false;
    saw_scan boolean := false;
begin
    if total is null or total not between 128 and 393216 or substring(p_image from 1 for 2) <> decode('ffd8','hex') then return null; end if;
    while pos < total loop
        if in_scan then
            while pos < total and get_byte(p_image,pos) <> 255 loop pos:=pos+1; end loop;
        elsif get_byte(p_image,pos) <> 255 then return null;
        end if;
        while pos < total and get_byte(p_image,pos)=255 loop pos:=pos+1; end loop;
        if pos>=total then return null; end if;
        marker:=get_byte(p_image,pos);
        pos:=pos+1;
        if in_scan and (marker=0 or marker between 208 and 215) then continue; end if;
        in_scan:=false;
        if marker=217 then
            if pos=total and saw_scan and w is not null then return array[w,h]; end if;
            return null;
        end if;
        if marker not in (192,194,196,218,219,221,224) or pos+2>total then return null; end if;
        seg:=get_byte(p_image,pos)*256+get_byte(p_image,pos+1);
        if seg<2 or pos+seg>total then return null; end if;
        if marker=224 then
            if seg<>16 or substring(p_image from pos+3 for 5) <> decode('4a46494600','hex')
                or get_byte(p_image,pos+14)<>0 or get_byte(p_image,pos+15)<>0 then return null; end if;
        elsif marker in (192,194) then
            if w is not null or seg<11 then return null; end if;
            h:=get_byte(p_image,pos+3)*256+get_byte(p_image,pos+4);
            w:=get_byte(p_image,pos+5)*256+get_byte(p_image,pos+6);
            if w not between 1 and 1280 or h not between 1 and 1280 then return null; end if;
        elsif marker=218 then
            if w is null then return null; end if;
            saw_scan:=true; in_scan:=true;
        end if;
        pos:=pos+seg;
    end loop;
    return null;
end;
$$;

create function focus_detail.submit(p_request uuid,p_install text,p_photo text,p_settings jsonb,p_scene text,p_consent boolean,p_before text,p_source text,p_luma integer default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    owner_id bytea;
    item focus_detail.submissions%rowtype;
    norm jsonb := '{}'::jsonb;
    k text;
    val jsonb;
    v integer;
    face_changed boolean := false;
    body_changed boolean := false;
    jpg bytea;
    before_jpg bytea;
    dimensions integer[];
    lighting text;
    face_keys text[] := focus_detail.keys('face');
    all_keys text[] := face_keys || focus_detail.keys('body');
begin
    if p_consent is not true or p_source is distinct from 'manual' or (p_luma is not null and p_luma not between 0 and 255) or p_request is null or p_install is null or p_install !~ '^[0-9a-f]{32,128}$'
      or p_scene is null or p_scene not in ('face','body','mixed') then
        raise sqlstate '22023' using message='invalid consent, capability or scene';
    end if;
    owner_id:=sha256(convert_to(p_install,'UTF8'));
    -- Serialize duplicate and quota checks. Hold this lock only after checking inputs.
    if p_before is null or octet_length(p_before) not between 172 and 524288 or p_photo is null or octet_length(p_photo) not between 172 and 524288 or jsonb_typeof(p_settings) is distinct from 'object'
        or pg_column_size(p_settings)>2048 or p_settings-all_keys<>'{}'::jsonb then
        raise sqlstate '22023' using message='invalid review payload';
    end if;
    foreach k in array all_keys loop
        val:=coalesce(p_settings->k,'0'::jsonb);
        if jsonb_typeof(val)<>'number' or val::text !~ '^-?[0-9]{1,3}$' then raise sqlstate '22023' using message='invalid slider'; end if;
        v:=val::text::integer;
        if v not between -100 and 100 then raise sqlstate '22023' using message='slider outside range'; end if;
        norm:=norm||jsonb_build_object(k,v);
        if v<>0 then
           if k=any(face_keys) then face_changed:=true; else body_changed:=true; end if;
        end if;
    end loop;
    if p_scene is distinct from (case when face_changed and body_changed then 'mixed' when face_changed then 'face' when body_changed then 'body' end) then
        raise sqlstate '22023' using message='scene does not match edited features';
    end if;
    jpg:=decode(p_photo,'base64');
    before_jpg:=decode(p_before,'base64');
    dimensions:=focus_detail.preview_size(jpg);
    if dimensions is null or dimensions is distinct from focus_detail.preview_size(before_jpg) or jpg=before_jpg then
       raise sqlstate '22023' using message='invalid JPEG comparison';
    end if;
    lighting:=case when p_luma<80 then 'low' when p_luma>175 then 'bright' when p_luma is not null then 'normal' end;
    perform pg_advisory_xact_lock(hashtextextended('focus-detail-admission',0));
    select id,status,owner_hash into item.id,item.status,item.owner_hash from focus_detail.submissions where id=p_request;
    if found then
        if item.owner_hash<>owner_id then raise sqlstate 'PT409' using message='request unavailable'; end if;
        return jsonb_build_object('id',item.id,'status',item.status);
    end if;
    if (select count(*) from focus_detail.submissions where owner_hash=owner_id and created_at>now()-interval '1 day')>=12
      or (select count(*) from focus_detail.submissions where created_at>now()-interval '1 day')>=500
      or (select count(*) from focus_detail.submissions where status='pending')>=3000 then
        raise sqlstate 'PT429' using message='review queue temporarily full';
    end if;
    insert into focus_detail.submissions(id,owner_hash,scene,settings,photo,before_photo,lighting) values(p_request,owner_id,p_scene,norm,jpg,before_jpg,lighting);
    return jsonb_build_object('id',p_request,'status','pending');
end;
$$;

create function focus_detail.assert_admin() returns void language plpgsql set search_path='' as $$
begin
    if public.is_admin() is not true then raise sqlstate '42501' using message='administrator required'; end if;
end;
$$;

create function focus_detail.queue() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
    perform focus_detail.assert_admin();
    return coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at,r.id) from (
        select id,scene,created_at from focus_detail.submissions
        where status='pending' and created_at>now()-interval '30 days' order by created_at,id limit 40) r),'[]'::jsonb);
end;
$$;

create function focus_detail.preview(p_request uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
    perform focus_detail.assert_admin();
    select jsonb_build_object('id',id,'scene',scene,'created_at',created_at,'settings',settings,'photo',replace(encode(photo,'base64'),chr(10),''),'before',replace(encode(before_photo,'base64'),chr(10),''))
       into result from focus_detail.submissions where id=p_request and status='pending' and created_at>now()-interval '30 days';
    if result is null then raise sqlstate 'PT404' using message='review no longer pending'; end if;
    return result;
end;
$$;

-- A small group accumulator is adjusted in the same transaction as a moderation
-- decision, withdrawal or expiry. Public reads have constant cost and contain no photos.
create table focus_detail.totals (scene text not null, band text not null, n bigint not null default 0 check(n>=0), sums jsonb not null default '{}',primary key(scene,band));
insert into focus_detail.totals(scene,band) select s,b from unnest(array['face','body']) s cross join unnest(array['all','low','normal','bright']) b;
alter table focus_detail.totals enable row level security;
revoke all on focus_detail.totals from public, anon, authenticated, service_role;
create function focus_detail.update_totals(p_scene text,p_settings jsonb,p_sign integer,p_lighting text) returns void language plpgsql set search_path='' as $$
declare grp text;
begin
    foreach grp in array array['face','body'] loop
        if p_scene in (grp,'mixed') then
            update focus_detail.totals t set n=t.n+p_sign,sums=(select jsonb_object_agg(k,coalesce((t.sums->>k)::bigint,0)+p_sign*(p_settings->>k)::integer)
                from unnest(focus_detail.keys(grp)) k) where t.scene=grp and t.band in ('all',p_lighting);
        end if;
    end loop;
end;
$$;
create function focus_detail.on_status_change() returns trigger language plpgsql set search_path='' as $$
begin
    if tg_op in ('DELETE','UPDATE') and old.status='approved' then perform focus_detail.update_totals(old.scene,old.settings,-1,old.lighting); end if;
    if tg_op in ('INSERT','UPDATE') and new.status='approved' then perform focus_detail.update_totals(new.scene,new.settings,1,new.lighting); end if;
    return null;
end;
$$;
create trigger detail_aggregate after insert or update of status or delete on focus_detail.submissions for each row execute function focus_detail.on_status_change();

create function focus_detail.decide(p_request uuid,p_action text) returns jsonb language plpgsql security definer set search_path='' as $$
declare current_status text; submitted timestamptz; next_status text;
begin
    perform focus_detail.assert_admin();
    if p_action not in ('approve','reject') or p_action is null then raise sqlstate '22023' using message='invalid decision'; end if;
    next_status:=case p_action when 'approve' then 'approved' else 'rejected' end;
    select status,created_at into current_status,submitted from focus_detail.submissions where id=p_request for update;
    if not found then raise sqlstate 'PT404' using message='review unavailable'; end if;
    if current_status=next_status then return jsonb_build_object('id',p_request,'status',next_status); end if;
    if current_status<>'pending' or submitted<=now()-interval '30 days' then raise sqlstate 'PT409' using message='review already closed'; end if;
    update focus_detail.submissions set status=next_status,photo=null,before_photo=null,decided_at=now(),settings=case when p_action='approve' then settings else '{}'::jsonb end where id=p_request;
    return jsonb_build_object('id',p_request,'status',next_status);
end;
$$;

create function focus_detail.withdraw(p_request uuid,p_install text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
    if p_install is null or p_install !~ '^[0-9a-f]{32,128}$' or p_request is null then raise sqlstate '22023' using message='invalid capability'; end if;
    update focus_detail.submissions set status='withdrawn',decided_at=now(),photo=null,before_photo=null,settings='{}'::jsonb
        where id=p_request and owner_hash=sha256(convert_to(p_install,'UTF8')) and status in ('pending','approved');
    return jsonb_build_object('id',p_request,'status','withdrawn');
end;
$$;
create function focus_detail.model() returns jsonb language sql stable security definer set search_path='' as $$
    with bands as (
        select t.band,jsonb_object_agg(t.scene,jsonb_build_object('count',t.n,'settings',
          (select jsonb_object_agg(k,coalesce(round((t.sums->>k)::numeric/nullif(t.n,0)),0)::integer)
           from unnest(focus_detail.keys(t.scene)) k))) as groups
        from focus_detail.totals t group by t.band
    )
    select jsonb_build_object('version',1,'groups',(select groups from bands where band='all'),
       'lighting',(select jsonb_object_agg(band,groups) from bands where band<>'all'))
$$;
create function focus_detail.purge() returns void language sql set search_path='' as $$
    delete from focus_detail.submissions where (status='pending' and created_at<=now()-interval '30 days')
        or (status='approved' and decided_at<=now()-interval '365 days')
        or (status in ('rejected','withdrawn') and decided_at<=now()-interval '30 days')
$$;

revoke all on all functions in schema focus_detail from public,anon,authenticated,service_role;
grant usage on schema focus_detail to anon,authenticated;
grant execute on function focus_detail.submit(uuid,text,text,jsonb,text,boolean,text,text,integer),focus_detail.model(),focus_detail.withdraw(uuid,text) to anon,authenticated;
grant execute on function focus_detail.queue(),focus_detail.preview(uuid),focus_detail.decide(uuid,text) to authenticated;

create function public.focus_detail_submit(p_request uuid,p_install text,p_photo text,p_settings jsonb,p_scene text,p_consent boolean,p_before text,p_source text,p_luma integer default null)
returns jsonb language sql set search_path='' as $$select focus_detail.submit(p_request,p_install,p_photo,p_settings,p_scene,p_consent,p_before,p_source,p_luma)$$;
create function public.focus_detail_model() returns jsonb language sql stable set search_path='' as $$select focus_detail.model()$$;
create function public.focus_detail_withdraw(p_request uuid,p_install text) returns jsonb language sql set search_path='' as $$select focus_detail.withdraw(p_request,p_install)$$;
create function public.focus_detail_queue() returns jsonb language sql stable set search_path='' as $$select focus_detail.queue()$$;
create function public.focus_detail_preview(p_request uuid) returns jsonb language sql stable set search_path='' as $$select focus_detail.preview(p_request)$$;
create function public.focus_detail_decide(p_request uuid,p_action text) returns jsonb language sql set search_path='' as $$select focus_detail.decide(p_request,p_action)$$;
revoke all on function public.focus_detail_submit(uuid,text,text,jsonb,text,boolean,text,text,integer),public.focus_detail_model(),public.focus_detail_withdraw(uuid,text),
   public.focus_detail_queue(),public.focus_detail_preview(uuid),public.focus_detail_decide(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.focus_detail_submit(uuid,text,text,jsonb,text,boolean,text,text,integer),public.focus_detail_model(),public.focus_detail_withdraw(uuid,text) to anon,authenticated;
grant execute on function public.focus_detail_queue(),public.focus_detail_preview(uuid),public.focus_detail_decide(uuid,text) to authenticated;
select cron.schedule('focus-detail-retention','27 18 * * *','select focus_detail.purge()');
