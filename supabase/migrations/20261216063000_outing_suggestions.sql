-- Member comments and their photos stay separate from the official outing catalog.
-- A request id survives deletion. No removed address, photo or reason is retained.
begin;
create schema ojjuda_outings_internal;
revoke all on schema ojjuda_outings_internal from public, anon, authenticated;
grant usage on schema ojjuda_outings_internal to authenticated;

create table ojjuda_outings_internal.requests (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  submitted_on date not null default ((now() at time zone 'Asia/Seoul')::date)
);
create index outing_rate on ojjuda_outings_internal.requests(owner_id,submitted_on);

create table ojjuda_outings_internal.suggestions (
  id uuid primary key references ojjuda_outings_internal.requests(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check(kind in ('restaurant','festival','date')),
  place_key text not null,
  name text not null,
  address text not null,
  reason text not null,
  lat double precision,
  lng double precision,
  starts date,
  ends date,
  photo bytea check(octet_length(photo) <= 102400),
  catalogued boolean not null,
  status text not null default 'pending' check(status in ('pending','approved','rejected')),
  created_at timestamptz not null default clock_timestamp(),
  reviewed_at timestamptz,
  reviewer_id uuid references auth.users(id) on delete set null,
  reward integer not null default 0 check(reward between 0 and 1000000)
);
create unique index outing_one_approved on ojjuda_outings_internal.suggestions(place_key) where status='approved';
create unique index outing_pending_per_user on ojjuda_outings_internal.suggestions(owner_id,place_key) where status='pending';
create index outing_public on ojjuda_outings_internal.suggestions(kind,status,created_at desc,id desc);
create index outing_owner on ojjuda_outings_internal.suggestions(owner_id,kind,created_at desc,id desc);
create index outing_reviewer on ojjuda_outings_internal.suggestions(reviewer_id) where reviewer_id is not null;
create table ojjuda_outings_internal.reactions (
  suggestion uuid not null references ojjuda_outings_internal.suggestions(id) on delete cascade,
  person uuid not null references auth.users(id) on delete cascade,
  reaction text not null check(reaction in ('want','visited')),
  primary key(suggestion,person)
);
create index outing_person on ojjuda_outings_internal.reactions(person);
alter table ojjuda_outings_internal.requests enable row level security;
alter table ojjuda_outings_internal.suggestions enable row level security;
alter table ojjuda_outings_internal.reactions enable row level security;
revoke all on all tables in schema ojjuda_outings_internal from public, anon, authenticated, service_role;

create function ojjuda_outings_internal.visible_author(u uuid)
returns boolean language sql stable set search_path=pg_catalog as $$
  select ojjuda_restaurants_internal.author_visible(u)
    and not exists(select 1 from auth.users where id=u and banned_until > now())
    and not exists(select 1 from public.user_private where user_id=u and banned_until > now());
$$;

create function ojjuda_outings_internal.canonical(t text)
returns text language sql immutable strict set search_path=pg_catalog as $$
  select lower(regexp_replace(normalize(t,NFKC),'[[:space:][:punct:]​‌‍﻿]+','','g'));
$$;

-- Canvas JPEG only. Reject oversized payloads, metadata-bearing APP segments
-- (including EXIF geolocation), malformed segment lengths and oversized frames.
create function ojjuda_outings_internal.jpeg(data_url text)
returns bytea language plpgsql immutable strict set search_path=pg_catalog as $$
declare b bytea; n int; pos int:=2; marker int; len int; frame boolean:=false;
begin
  if octet_length(data_url)>136559 or left(data_url,23)<>'data:image/jpeg;base64,' then
    raise exception 'invalid_photo';
  end if;
  begin
    b:=decode(substr(data_url,24),'base64');
  exception when data_exception then raise exception 'invalid_photo'; end;
  n:=octet_length(b);
  if n not between 64 and 102400 or encode(substr(b,1,2),'hex')<>'ffd8'
     or encode(substr(b,n-1,2),'hex')<>'ffd9'
     or position(decode('457869660000','hex') in b)>0
     or position(decode('ffe1','hex') in b)>0
     or position(decode('ffd9','hex') in b)<>n-1 then raise exception 'invalid_photo'; end if;
  while pos+4<n loop
    if get_byte(b,pos)<>255 then exit; end if;
    marker:=get_byte(b,pos+1);
    len:=get_byte(b,pos+2)*256+get_byte(b,pos+3);
    if len<2 or pos+2+len>n-2 or marker not in (192,194,196,218,219,221,224,226) then exit; end if;
    -- Chromium includes an APP2 ICC profile on sRGB canvas exports.
    if marker=226 and (len<16 or substr(b,pos+5,12)<>decode('4943435f50524f46494c4500','hex')) then exit; end if;
    if marker in (192,194) then
      if frame or len<11 or (get_byte(b,pos+5)*256+get_byte(b,pos+6)) not between 1 and 640
        or (get_byte(b,pos+7)*256+get_byte(b,pos+8)) not between 1 and 640 then exit; end if;
      frame:=true;
    elsif marker=218 then
      if frame and len>=8 and pos+2+len<n-2 then return b; end if;
      exit;
    end if;
    pos:=pos+2+len;
  end loop;
  raise exception 'invalid_photo';
end;
$$;

create function ojjuda_outings_internal.suggest(
 p_id uuid,p_kind text,p_name text,p_address text,p_reason text,
 p_lat double precision,p_lng double precision,p_start date,p_end date,p_photo text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  u uuid:=ojjuda_restaurants_internal.require_member();
  today date:=(now() at time zone 'Asia/Seoul')::date;
  k text; nm text; addr text; state text; listed boolean;
begin
  if p_id is null then raise exception 'invalid_place'; end if;
  perform pg_advisory_xact_lock(hashtextextended('outing:user:'||u::text,0));
  select status into state from ojjuda_outings_internal.suggestions where id=p_id and owner_id=u;
  if found then return jsonb_build_object('id',p_id,'status',state); end if;
  if exists(select 1 from ojjuda_outings_internal.requests where id=p_id) then
    raise exception 'unavailable'; end if;
  if (select count(*) from ojjuda_outings_internal.requests where owner_id=u and submitted_on=today)>=10
    then raise exception 'daily_limit'; end if;
  p_name:=btrim(p_name); p_address:=btrim(p_address); p_reason:=btrim(p_reason);
  if p_kind is null or p_kind not in ('restaurant','festival','date')
    or coalesce(char_length(p_name),0) not between 1 and 80
    or coalesce(char_length(p_address),0) not between 3 and 180
    or coalesce(char_length(p_reason),0) not between 3 and 200 or p_reason!~'[^[:space:]​‌‍﻿]'
    then raise exception 'invalid_place'; end if;
  if (p_lat is null)<>(p_lng is null) or p_lat not between 32 and 40 or p_lng not between 124 and 132
    then raise exception 'invalid_location'; end if;
  if p_kind='festival' then
    p_end:=coalesce(p_end,p_start);
    if p_start is null or not isfinite(p_start) or not isfinite(p_end) or p_end < greatest(today,p_start)
      then raise exception 'invalid_dates'; end if;
  elsif p_start is not null or p_end is not null then raise exception 'invalid_dates'; end if;
  nm:=ojjuda_outings_internal.canonical(p_name);
  addr:=ojjuda_outings_internal.canonical(p_address);
  if nm='' or addr='' then raise exception 'invalid_place'; end if;
  k:=encode(sha256(convert_to(jsonb_build_array(p_kind,nm,addr,to_char(p_start,'YYYY-MM-DD'))::text,'UTF8')),'hex');
  -- Never signal the existence of another member's private pending entry.
  if exists(select 1 from ojjuda_outings_internal.suggestions
    where place_key=k and (status='approved' or (status='pending' and owner_id=u)))
    then raise exception 'duplicate_place'; end if;
  -- Do not create or update any curated posts. An existing place can have a member tip.
  select exists(select 1 from nadeuri.posts p where p.published
    and case p_kind when 'restaurant' then p.kind='food' when 'festival' then p.kind='event'
      else p.kind in ('place','walk','drive') end
    and ojjuda_outings_internal.canonical(p.title)=nm
    and ojjuda_outings_internal.canonical(p.body->>'address')=addr
    and (p_kind<>'festival' or p.body->>'start'=to_char(p_start,'YYYY-MM-DD'))) into listed;
  insert into ojjuda_outings_internal.requests(id,owner_id) values(p_id,u) on conflict do nothing;
  if not found then raise exception 'unavailable'; end if;
  insert into ojjuda_outings_internal.suggestions(
    id,owner_id,kind,place_key,name,address,reason,lat,lng,starts,ends,photo,catalogued)
  values(p_id,u,p_kind,k,public.mask_banned(p_name),public.mask_banned(p_address),public.mask_banned(p_reason),
    round(p_lat::numeric,5),round(p_lng::numeric,5),p_start,p_end,ojjuda_outings_internal.jpeg(p_photo),listed);
  return jsonb_build_object('id',p_id,'status','pending');
end;
$$;

create function ojjuda_outings_internal.list_items(p_kind text,p_scope text,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare
  u uuid:=ojjuda_restaurants_internal.require_member();
  today date:=(now() at time zone 'Asia/Seoul')::date;
begin
  if p_scope in ('review','moderate') and public.is_admin() is not true then
    raise exception 'admin_required' using errcode='42501'; end if;
  if p_offset is null or p_offset<0 then raise exception 'invalid_page'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'id',s.id,'kind',s.kind,'name',s.name,'address',s.address,'reason',s.reason,
    'lat',s.lat,'lng',s.lng,'start',s.starts,'end',s.ends,'has_photo',s.photo is not null,
    'catalogued',s.catalogued,'mine',s.owner_id=u,'status',s.status,'created_at',s.created_at,
    'reward',case when s.owner_id=u or p_scope in ('review','moderate') then s.reward end,
    'want',a.want,'visited',a.visited,'reaction',a.reaction
    ) order by s.created_at desc,s.id desc),'[]'::jsonb)
    from (
      select * from ojjuda_outings_internal.suggestions t
       where t.kind=p_kind and case p_scope
         when 'mine' then t.owner_id=u
         when 'review' then t.status='pending' and ojjuda_outings_internal.visible_author(t.owner_id)
         when 'moderate' then t.status='approved'
         when 'public' then t.status='approved' and (t.ends is null or t.ends>=today)
           and ojjuda_outings_internal.visible_author(t.owner_id)
         else false end
       order by t.created_at desc,t.id desc limit 20 offset p_offset
    ) s cross join lateral (
      select count(*) filter(where r.reaction='want') want,count(*) filter(where r.reaction='visited') visited,
        max(r.reaction) filter(where r.person=u) reaction
      from ojjuda_outings_internal.reactions r where r.suggestion=s.id
    ) a);
end;
$$;

create function ojjuda_outings_internal.get_photo(p_id uuid)
returns text language plpgsql stable security definer set search_path=pg_catalog as $$
declare u uuid:=ojjuda_restaurants_internal.require_member();
begin
  return (select 'data:image/jpeg;base64,'||replace(encode(s.photo,'base64'),chr(10),'')
    from ojjuda_outings_internal.suggestions s where s.id=p_id and (
      s.owner_id=u or (s.status='approved' and (s.ends is null or s.ends>=(now() at time zone 'Asia/Seoul')::date)
       and ojjuda_outings_internal.visible_author(s.owner_id))
      or (s.status in ('pending','approved') and public.is_admin())));
end;
$$;

create function ojjuda_outings_internal.review(p_id uuid,p_approve boolean,p_reward integer)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=ojjuda_restaurants_internal.require_member();
  s ojjuda_outings_internal.suggestions%rowtype;
begin
  if public.is_admin() is not true then raise exception 'admin_required' using errcode='42501'; end if;
  if p_approve is null or p_reward is null or p_reward not between 0 and 1000000
    or (not p_approve and p_reward<>0) then raise exception 'bad_amount'; end if;
  select * into s from ojjuda_outings_internal.suggestions where id=p_id for update;
  if not found then raise exception 'unavailable'; end if;
  if p_approve then
    if s.owner_id=u then raise exception 'self_review'; end if;
    if s.status='approved' and s.reward=p_reward then return true; end if;
    if s.status<>'pending' or not ojjuda_outings_internal.visible_author(s.owner_id)
      then raise exception 'unavailable'; end if;
    if s.ends<(now() at time zone 'Asia/Seoul')::date then raise exception 'invalid_dates'; end if;
    begin
      update ojjuda_outings_internal.suggestions set status='approved',reviewed_at=clock_timestamp(),
        reviewer_id=u, reward=p_reward where id=p_id;
    exception when unique_violation then raise exception 'duplicate_place'; end;
    -- Only an administrator-selected positive amount uses the existing audited wallet RPC.
    -- Row lock + state transition + credit commit together; retries cannot credit a second time.
    if p_reward>0 then
      perform public.admin_adjust_coins(s.owner_id,p_reward,'나들이 추천 승인 '||p_id::text);
    end if;
  else
    if s.status='rejected' then return true; end if;
    update ojjuda_outings_internal.suggestions set status='rejected',reviewed_at=clock_timestamp(),
      reviewer_id=u, photo=null where id=p_id;
  end if;
  return true;
end;
$$;

create function ojjuda_outings_internal.react(p_id uuid,p_reaction text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=ojjuda_restaurants_internal.require_member(); author uuid;
begin
  select owner_id into author from ojjuda_outings_internal.suggestions
    where id=p_id and status='approved' and (ends is null or ends>=(now() at time zone 'Asia/Seoul')::date)
      and ojjuda_outings_internal.visible_author(owner_id) for share;
  if not found then raise exception 'unavailable'; end if;
  if author=u then raise exception 'own_reaction'; end if;
  if p_reaction is null then
    delete from ojjuda_outings_internal.reactions where suggestion=p_id and person=u;
  elsif p_reaction in ('want','visited') then
    insert into ojjuda_outings_internal.reactions(suggestion,person,reaction)
      values(p_id,u,p_reaction) on conflict(suggestion,person) do update set reaction=excluded.reaction;
  else raise exception 'invalid_reaction'; end if;
  return (select jsonb_build_object('want',count(*) filter(where reaction='want'),
     'visited',count(*) filter(where reaction='visited'),'reaction',p_reaction)
   from ojjuda_outings_internal.reactions where suggestion=p_id);
end;
$$;

create function ojjuda_outings_internal.remove_item(p_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=ojjuda_restaurants_internal.require_member();
begin
  perform pg_advisory_xact_lock(hashtextextended('outing:user:'||u::text,0));
  delete from ojjuda_outings_internal.suggestions where id=p_id and owner_id=u;
  return exists(select 1 from ojjuda_outings_internal.requests where id=p_id and owner_id=u);
end;
$$;

revoke all on all functions in schema ojjuda_outings_internal from public, anon, authenticated, service_role;
grant execute on function
  ojjuda_outings_internal.suggest(uuid,text,text,text,text,double precision,double precision,date,date,text),
  ojjuda_outings_internal.list_items(text,text,integer),ojjuda_outings_internal.get_photo(uuid),
  ojjuda_outings_internal.review(uuid,boolean,integer),ojjuda_outings_internal.react(uuid,text),
  ojjuda_outings_internal.remove_item(uuid) to authenticated;

create function public.outing_suggest(p_id uuid,p_kind text,p_name text,p_address text,p_reason text,
 p_lat double precision default null,p_lng double precision default null,
 p_start date default null,p_end date default null,p_photo text default null)
returns jsonb language sql security invoker set search_path=pg_catalog as $$
  select ojjuda_outings_internal.suggest(p_id,p_kind,p_name,p_address,p_reason,p_lat,p_lng,p_start,p_end,p_photo);
$$;
create function public.outing_suggestions(p_kind text,p_scope text default 'public',p_offset integer default 0)
returns jsonb language sql stable security invoker set search_path=pg_catalog as $$
  select ojjuda_outings_internal.list_items(p_kind,p_scope,p_offset);
$$;
create function public.outing_suggestion_photo(p_id uuid)
returns text language sql stable security invoker set search_path=pg_catalog as $$
  select ojjuda_outings_internal.get_photo(p_id);
$$;
create function public.outing_review(p_id uuid,p_approve boolean,p_reward integer default 0)
returns boolean language sql security invoker set search_path=pg_catalog as $$
  select ojjuda_outings_internal.review(p_id,p_approve,p_reward);
$$;
create function public.outing_react(p_id uuid,p_reaction text)
returns jsonb language sql security invoker set search_path=pg_catalog as $$
  select ojjuda_outings_internal.react(p_id,p_reaction);
$$;
create function public.outing_suggestion_delete(p_id uuid)
returns boolean language sql security invoker set search_path=pg_catalog as $$
  select ojjuda_outings_internal.remove_item(p_id);
$$;
revoke all on function
  public.outing_suggest(uuid,text,text,text,text,double precision,double precision,date,date,text),
  public.outing_suggestions(text,text,integer),public.outing_suggestion_photo(uuid),
  public.outing_review(uuid,boolean,integer),public.outing_react(uuid,text),
  public.outing_suggestion_delete(uuid) from public, anon, authenticated, service_role;
grant execute on function
  public.outing_suggest(uuid,text,text,text,text,double precision,double precision,date,date,text),
  public.outing_suggestions(text,text,integer),public.outing_suggestion_photo(uuid),
  public.outing_review(uuid,boolean,integer),public.outing_react(uuid,text),
  public.outing_suggestion_delete(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
