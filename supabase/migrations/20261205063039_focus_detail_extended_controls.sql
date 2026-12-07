-- Keep existing moderation rows, consent, retention and public RPC signatures.
-- Take the same lock order as the status trigger before seeding the eight totals rows.
lock table focus_detail.submissions in share row exclusive mode;

create function focus_detail.legacy_keys(p_group text) returns text[]
language sql immutable set search_path = '' as $$
    select case when p_group = 'face'
      then array['eye_size','eye_spacing','nose_width','lip_size','jaw_width','skin_tone','face_size']
      else array['shoulder_width','chest_size','waist_width','hip_width','leg_width','leg_length'] end
$$;
revoke all on function focus_detail.legacy_keys(text) from public, anon, authenticated, service_role;

create or replace function focus_detail.keys(p_group text) returns text[]
language sql immutable set search_path = '' as $$
    select focus_detail.legacy_keys(p_group) || case when p_group='face'
        then array['eye_tilt','nose_length','mouth_width','mouth_corners','chin_length','skin_warmth','lip_vibrance','under_eye_light']
        else array['upper_arm_width','forearm_width','thigh_width','calf_width','shoulder_slope'] end
$$;

alter table focus_detail.totals add column observations jsonb not null default '{}';
update focus_detail.totals t set observations=(
    select jsonb_object_agg(k,t.n) from unnest(focus_detail.legacy_keys(t.scene)) k
);

create or replace function focus_detail.submit(p_request uuid,p_install text,p_photo text,p_settings jsonb,p_scene text,p_consent boolean,p_before text,p_source text,p_luma integer default null) returns jsonb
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
    legacy text[] := focus_detail.legacy_keys('face') || focus_detail.legacy_keys('body');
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
        -- Older apps always contributed zero for an untouched original control. An
        -- absent extended control means this editor could not judge it at all.
        if p_settings ? k or k = any(legacy) then
            norm:=norm||jsonb_build_object(k,v);
        end if;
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

create or replace function focus_detail.update_totals(p_scene text,p_settings jsonb,p_sign integer,p_lighting text)
returns void language plpgsql set search_path = '' as $$
declare grp text;
begin
    foreach grp in array array['face','body'] loop
        if p_scene in (grp,'mixed') then
            update focus_detail.totals t set n=t.n+p_sign,
                (sums,observations)=(
                    select jsonb_object_agg(k, coalesce((t.sums->>k)::bigint,0)+p_sign*coalesce((p_settings->>k)::int,0)),
                           jsonb_object_agg(k, coalesce((t.observations->>k)::bigint,0)
                                                + case when p_settings ? k then p_sign else 0 end)
                    from unnest(focus_detail.keys(grp)) k
                )
            where t.scene=grp and t.band in ('all',p_lighting);
        end if;
    end loop;
end;
$$;

create or replace function focus_detail.model() returns jsonb
language sql stable security definer set search_path = '' as $$
    with per_feature as (
        select t.band,t.scene,t.n,k,
               coalesce((t.observations->>k)::bigint,0) as observed,
               coalesce((t.sums->>k)::bigint,0) as amount
        from focus_detail.totals t cross join lateral unnest(focus_detail.keys(t.scene)) k
    ), per_group as (
        select band,scene,jsonb_build_object(
            'count',max(n),
            'settings',jsonb_object_agg(k,coalesce(round(amount::numeric/nullif(observed,0)),0)::integer),
            'observations',jsonb_object_agg(k,observed)
        ) as profile
        from per_feature group by band,scene
    ), bands as (
        select band,jsonb_object_agg(scene,profile) as groups from per_group group by band
    )
    select jsonb_build_object('version',1,'groups',(select groups from bands where band='all'),
        'lighting',(select jsonb_object_agg(band,groups) from bands where band<>'all'))
$$;
