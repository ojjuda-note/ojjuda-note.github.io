-- Keep one authenticated room for every round of a Yut match. The game and
-- round history remain signed by the host; the directory persists the chosen
-- rules and each member's own character without exposing signing identities
-- in public room cards.
alter table ojjuda_yut_internal.rooms add column revision bigint not null default 0;
alter table ojjuda_yut_internal.members add column animal integer check (animal between 0 and 23);

create function ojjuda_yut_internal.normalize_setup(settings jsonb, cap integer)
returns jsonb language plpgsql immutable set search_path = pg_catalog as $$
declare
  counts jsonb; animals jsonb; offset_value integer; mode_value text;
  team_mode text; match_format text; board_theme text;
begin
  if cap is null or cap not between 2 and 8 then raise exception 'invalid_capacity'; end if;
  if settings is null or jsonb_typeof(settings) is distinct from 'object' then raise exception 'invalid_options'; end if;
  if settings ? 'count' and (jsonb_typeof(settings->'count') is distinct from 'number' or settings->>'count' <> cap::text) then raise exception 'invalid_options'; end if;
  if exists(select 1 from unnest(array['mode','teamMode','matchFormat','boardTheme']) k
    where settings ? k and jsonb_typeof(settings->k) is distinct from 'string') then raise exception 'invalid_options'; end if;
  mode_value := coalesce(settings->>'mode', 'island');
  team_mode := coalesce(settings->>'teamMode', 'individual');
  match_format := coalesce(settings->>'matchFormat', 'single');
  board_theme := coalesce(settings->>'boardTheme', 'storybook');
  if mode_value not in ('island','easy') or team_mode not in ('individual','pairs')
    or match_format not in ('single','best3')
    or board_theme not in ('storybook','forest','moonlight','winter','seaside','wood')
    or coalesce(settings->>'offset','2') !~ '^([0-9]|1[0-9]|2[0-3])$' then raise exception 'invalid_options'; end if;
  if team_mode = 'pairs' and cap <> 4 then raise exception 'invalid_options'; end if;
  if match_format = 'best3' and team_mode = 'individual' and cap <> 2 then raise exception 'invalid_options'; end if;
  offset_value := coalesce(settings->>'offset','2')::integer;
  counts := coalesce(settings->'counts', (select jsonb_agg(4) from generate_series(1, cap)));
  animals := coalesce(settings->'animals', (
    select jsonb_agg((offset_value + x) % (case when offset_value < 12 then 12 else 24 end) order by i)
    from unnest(array[0,3,6,9,1,4,7,10]) with ordinality a(x,i) where i <= cap));
  if jsonb_typeof(counts) is distinct from 'array' or jsonb_typeof(animals) is distinct from 'array' then raise exception 'invalid_options'; end if;
  if team_mode = 'pairs' and jsonb_array_length(counts) = 2 then counts := counts || counts; end if;
  if jsonb_array_length(counts) <> cap or jsonb_array_length(animals) <> cap
    or exists(select 1 from jsonb_array_elements(counts) v where jsonb_typeof(v) <> 'number' or v::text !~ '^[2-4]$')
    or exists(select 1 from jsonb_array_elements(animals) v where jsonb_typeof(v) <> 'number' or v::text !~ '^([0-9]|1[0-9]|2[0-3])$') then raise exception 'invalid_options'; end if;
  if team_mode = 'pairs' and (counts->0 <> counts->2 or counts->1 <> counts->3) then raise exception 'invalid_options'; end if;
  return jsonb_build_object('count', cap, 'mode', mode_value, 'offset', offset_value,
    'counts', counts, 'animals', animals, 'teamMode', team_mode, 'matchFormat', match_format, 'boardTheme', board_theme);
end;
$$;

-- Missing fields in pre-upgrade rooms resolve to their original individual,
-- single-game behavior. A character preference follows its member when a
-- waiting seat before that member is released.
create function ojjuda_yut_internal.room_setup(r ojjuda_yut_internal.rooms)
returns jsonb language sql stable set search_path = pg_catalog as $$
  with settings as (select ojjuda_yut_internal.normalize_setup(r.setup, r.capacity) value),
  people as (
    select animal, row_number() over(order by case when user_id = r.host_id then 0 else 1 end, joined_at, user_id) ordinal
    from ojjuda_yut_internal.members where room_no = r.room_no
  )
  select value || jsonb_build_object('animals', (
    select jsonb_agg(coalesce(to_jsonb(p.animal), a.animal) order by a.ordinal)
    from jsonb_array_elements(value->'animals') with ordinality a(animal, ordinal)
    left join people p on p.ordinal = a.ordinal
  )) from settings;
$$;

create or replace function ojjuda_yut_internal.room_view(r ojjuda_yut_internal.rooms, actor uuid)
returns jsonb language sql stable set search_path = pg_catalog as $$
  select jsonb_build_object(
    'room_no', r.room_no, 'title', r.title, 'capacity', r.capacity, 'revision', r.revision,
    'status', r.status, 'host', r.host_key, 'is_host', r.host_id = actor,
    'setup', settings, 'players', coalesce((
      select jsonb_agg(jsonb_build_object('key', key, 'name', name, 'seat', seat,
        'animal', settings->'animals'->seat,
        'is_host', user_id = r.host_id, 'departed', departed) order by seat)
      from (select m.*, (row_number() over(order by case when user_id = r.host_id then 0 else 1 end, joined_at, user_id) - 1)::integer seat
        from ojjuda_yut_internal.members m where room_no = r.room_no) people
    ), '[]'::jsonb))
  from (select ojjuda_yut_internal.room_setup(r) settings) current_settings;
$$;

create or replace function ojjuda_yut_internal.directory()
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare actor uuid := auth.uid(); result jsonb;
begin
  if actor is null or not exists (select 1 from auth.users u join public.profiles p on p.id = u.id
    where u.id = actor and not coalesce(u.is_anonymous, false)) then raise exception 'not_signed_in'; end if;
  if public.is_banned(actor) then raise exception 'banned'; end if;
  select coalesce(jsonb_agg(card order by created_at desc), '[]'::jsonb) into result from (
    select r.created_at, jsonb_build_object(
      'room_no', r.room_no, 'kind', 'yut', 'native', true, 'title', r.title,
      'status', r.status, 'host_name', host.name,
      'players', (select count(*) from ojjuda_yut_internal.members m where m.room_no = r.room_no
        and not m.departed and (r.status = 'playing' or m.expires_at > clock_timestamp())),
      'capacity', r.capacity, 'is_host', r.host_id = actor,
      'teamMode', coalesce(r.setup->>'teamMode','individual'),
      'matchFormat', coalesce(r.setup->>'matchFormat','single'),
      'boardTheme', coalesce(r.setup->>'boardTheme','storybook'),
      'setup', jsonb_build_object('count', r.capacity, 'mode', coalesce(r.setup->>'mode','island'),
        'teamMode', coalesce(r.setup->>'teamMode','individual'),
        'matchFormat', coalesce(r.setup->>'matchFormat','single'),
        'boardTheme', coalesce(r.setup->>'boardTheme','storybook')),
      'is_member', exists(select 1 from ojjuda_yut_internal.members m where m.room_no = r.room_no
        and m.user_id = actor and not m.departed and (r.status = 'playing' or m.expires_at > clock_timestamp())),
      'match_id', r.room_no::text, 'code', r.room_no::text, 'created_at', r.created_at
    ) card
    from ojjuda_yut_internal.rooms r
    join ojjuda_yut_internal.members host on host.room_no = r.room_no and host.user_id = r.host_id
    where r.status <> 'closed' and r.expires_at > clock_timestamp()
      and not exists(select 1 from ojjuda_yut_internal.members m where m.room_no = r.room_no
        and not m.departed and (public.blocked_between(actor, m.user_id) or public.is_banned(m.user_id)))
    order by r.created_at desc limit 100
  ) listed;
  return jsonb_build_object('ok', true, 'rooms', result,
    'mine', (select card from jsonb_array_elements(result) card where (card->>'is_member')::boolean limit 1));
end;
$$;

create or replace function ojjuda_yut_internal.room_service(p_action text, p_room bigint default null, p_options jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  actor uuid := auth.uid(); r ojjuda_yut_internal.rooms%rowtype;
  member ojjuda_yut_internal.members%rowtype;
  key_value text; nick text; title_value text; request_value uuid;
  cap integer; settings jsonb; animal_value integer;
  room_keys jsonb; present_count integer; changed_count integer; new_member boolean := false;
begin
  if actor is null or not exists(select 1 from auth.users u join public.profiles p on p.id = u.id
    where u.id = actor and not coalesce(u.is_anonymous, false)) then raise exception 'not_signed_in'; end if;
  if public.is_banned(actor) then raise exception 'banned'; end if;
  if p_action is null or p_action not in ('list','create','join','heartbeat','start','preference','leave') then raise exception 'invalid_action'; end if;
  if jsonb_typeof(p_options) is distinct from 'object' or octet_length(p_options::text) > 4096 then raise exception 'invalid_options'; end if;
  if p_action = 'list' then return ojjuda_yut_internal.directory(); end if;
  -- Serialize an actor's simultaneous tabs before locking their selected room.
  perform pg_advisory_xact_lock(hashtextextended('yut-room:' || actor::text, 0));
  if p_action in ('create','join') then
    key_value := p_options->>'key';
    if key_value is null or key_value !~ '^B[A-Za-z0-9_-]{86}$' then raise exception 'invalid_identity'; end if;
    select left(regexp_replace(public.mask_banned(coalesce(nullif(btrim(nickname), ''), '회원')),
      '[[:cntrl:]<>]', '', 'g'), 16) into nick from public.profiles where id = actor;
  end if;
  if p_action = 'create' then
    begin request_value := (p_options->>'request_id')::uuid; exception when invalid_text_representation then raise exception 'invalid_request'; end;
    if request_value is null then raise exception 'invalid_request'; end if;
    select * into r from ojjuda_yut_internal.rooms where host_id = actor and request_id = request_value for update;
    if found then
      if r.status = 'closed' or r.expires_at <= clock_timestamp() then raise exception 'room_unavailable'; end if;
      if r.host_key <> key_value then raise exception 'room_identity_mismatch'; end if;
      return jsonb_build_object('ok', true, 'created', false, 'room', ojjuda_yut_internal.room_view(r, actor));
    end if;
    if exists(select 1 from ojjuda_yut_internal.rooms a join ojjuda_yut_internal.members m using(room_no)
      where m.user_id = actor and not m.departed and a.status <> 'closed' and a.expires_at > clock_timestamp()
        and (a.status = 'playing' or m.expires_at > clock_timestamp())) then raise exception 'room_in_progress'; end if;
    if (select count(*) from ojjuda_yut_internal.rooms where host_id = actor and created_at > clock_timestamp() - interval '1 minute') >= 5 then raise exception 'room_rate_limit'; end if;
    if jsonb_typeof(p_options->'title') is distinct from 'string' then raise exception 'invalid_title'; end if;
    title_value := public.mask_banned(btrim(regexp_replace(p_options->>'title', '[[:space:]]+', ' ', 'g')));
    if char_length(replace(title_value, '❤️❤️', 'x')) not between 1 and 40 or title_value ~ '[[:cntrl:]]' then raise exception 'invalid_title'; end if;
    if coalesce(p_options->>'capacity','') !~ '^[2-8]$' then raise exception 'invalid_capacity'; end if;
    cap := (p_options->>'capacity')::integer;
    settings := ojjuda_yut_internal.normalize_setup(coalesce(p_options->'setup', '{}'::jsonb), cap);
    insert into ojjuda_yut_internal.rooms(host_id,host_key,request_id,title,capacity,setup)
      values(actor,key_value,request_value,title_value,cap,settings) returning * into r;
    insert into ojjuda_yut_internal.members(room_no,user_id,key,name,animal)
      values(r.room_no,actor,key_value,nick,(settings->'animals'->>0)::integer);
    return jsonb_build_object('ok', true, 'created', true, 'room', ojjuda_yut_internal.room_view(r, actor));
  end if;

  select * into r from ojjuda_yut_internal.rooms where room_no = p_room for update;
  if not found then raise exception 'room_unavailable'; end if;
  select * into member from ojjuda_yut_internal.members where room_no = r.room_no and user_id = actor;
  if p_action = 'leave' then
    if member.user_id is null then raise exception 'not_room_member'; end if;
    if actor = r.host_id then
      update ojjuda_yut_internal.rooms set status = 'closed', revision = revision + 1 where room_no = r.room_no and status <> 'closed';
    elsif r.status = 'waiting' then
      delete from ojjuda_yut_internal.members where room_no = r.room_no and user_id = actor;
      if found then update ojjuda_yut_internal.rooms set revision = revision + 1 where room_no = r.room_no; end if;
    else
      update ojjuda_yut_internal.members set departed = true where room_no = r.room_no and user_id = actor and not departed;
      if found then update ojjuda_yut_internal.rooms set revision = revision + 1 where room_no = r.room_no; end if;
    end if;
    return jsonb_build_object('ok', true);
  end if;
  if r.status = 'closed' or r.expires_at <= clock_timestamp() then raise exception 'room_unavailable'; end if;
  if exists(select 1 from ojjuda_yut_internal.members m where m.room_no = r.room_no and not m.departed
    and (public.blocked_between(actor,m.user_id) or public.is_banned(m.user_id))) then raise exception 'room_unavailable'; end if;
  if r.status = 'waiting' then
    delete from ojjuda_yut_internal.members where room_no = r.room_no and user_id <> r.host_id and expires_at <= clock_timestamp();
    get diagnostics changed_count = row_count;
    if changed_count > 0 then update ojjuda_yut_internal.rooms set revision = revision + 1 where room_no = r.room_no returning * into r; end if;
    select * into member from ojjuda_yut_internal.members where room_no = r.room_no and user_id = actor;
  else
    -- A disconnected human cannot hold the remaining players' turns forever.
    -- Keep its frozen seat; the signed host converts departed seats to computers.
    update ojjuda_yut_internal.members set departed = true where room_no = r.room_no
      and user_id <> r.host_id and not departed and expires_at <= clock_timestamp();
    get diagnostics changed_count = row_count;
    if changed_count > 0 then update ojjuda_yut_internal.rooms set revision = revision + 1 where room_no = r.room_no returning * into r; end if;
    select * into member from ojjuda_yut_internal.members where room_no = r.room_no and user_id = actor;
  end if;
  if p_action = 'join' then
    if member.user_id is not null then
      if member.departed then raise exception 'room_unavailable'; end if;
      -- A live signing identity is never silently replaced by another browser.
      if member.key <> key_value then raise exception 'room_identity_mismatch'; end if;
    else
      if r.status <> 'waiting' then raise exception 'room_already_started'; end if;
      if exists(select 1 from ojjuda_yut_internal.rooms a join ojjuda_yut_internal.members m using(room_no)
        where m.user_id = actor and not m.departed and a.status <> 'closed' and a.expires_at > clock_timestamp()
          and (a.status = 'playing' or m.expires_at > clock_timestamp())) then raise exception 'room_in_progress'; end if;
      if (select count(*) from ojjuda_yut_internal.members where room_no = r.room_no) >= r.capacity then raise exception 'room_full'; end if;
      select count(*) into present_count from ojjuda_yut_internal.members where room_no = r.room_no;
      settings := ojjuda_yut_internal.normalize_setup(r.setup, r.capacity);
      insert into ojjuda_yut_internal.members(room_no,user_id,key,name,animal)
        values(r.room_no,actor,key_value,nick,(settings->'animals'->>present_count)::integer);
      new_member := true;
      update ojjuda_yut_internal.rooms set revision = revision + 1 where room_no = r.room_no returning * into r;
    end if;
  elsif member.user_id is null or member.departed then raise exception 'not_room_member'; end if;
  if p_action = 'preference' then
    if r.status <> 'waiting' then raise exception 'room_already_started'; end if;
    if p_options->>'key' is distinct from member.key then raise exception 'room_identity_mismatch'; end if;
    if jsonb_typeof(p_options->'animal') is distinct from 'number' or coalesce(p_options->>'animal','') !~ '^([0-9]|1[0-9]|2[0-3])$' then raise exception 'invalid_character'; end if;
    animal_value := (p_options->>'animal')::integer;
    if member.animal is distinct from animal_value then
      update ojjuda_yut_internal.members set animal = animal_value where room_no = r.room_no and user_id = actor;
      update ojjuda_yut_internal.rooms set revision = revision + 1 where room_no = r.room_no returning * into r;
    end if;
  end if;
  if p_action = 'start' then
    if actor <> r.host_id then raise exception 'not_room_owner'; end if;
    select jsonb_agg(key order by case when user_id = r.host_id then 0 else 1 end,joined_at,user_id), count(*) into room_keys,present_count from ojjuda_yut_internal.members where room_no = r.room_no;
    if p_options->'keys' is distinct from room_keys then raise exception 'state_conflict'; end if;
    if p_options ? 'fill_bots' and jsonb_typeof(p_options->'fill_bots') is distinct from 'boolean' then raise exception 'invalid_options'; end if;
    if coalesce((p_options->>'fill_bots')::boolean,false) = false and present_count < r.capacity then raise exception 'need_players'; end if;
    if r.status = 'waiting' then
      settings := ojjuda_yut_internal.room_setup(r);
      update ojjuda_yut_internal.rooms set status = 'playing', setup = settings, revision = revision + 1 where room_no = r.room_no returning * into r;
    end if;
  end if;
  update ojjuda_yut_internal.members set expires_at = clock_timestamp() + interval '90 seconds' where room_no = r.room_no and user_id = actor;
  if actor = r.host_id then
    update ojjuda_yut_internal.rooms set expires_at = clock_timestamp() + interval '90 seconds' where room_no = r.room_no returning * into r;
  end if;
  return jsonb_build_object('ok', true, 'joined', new_member, 'room', ojjuda_yut_internal.room_view(r, actor));
end;
$$;

revoke all on function ojjuda_yut_internal.normalize_setup(jsonb,integer) from public, anon, authenticated;
revoke all on function ojjuda_yut_internal.room_setup(ojjuda_yut_internal.rooms) from public, anon, authenticated;
revoke all on function ojjuda_yut_internal.room_view(ojjuda_yut_internal.rooms,uuid) from public, anon, authenticated;
revoke all on function ojjuda_yut_internal.directory() from public, anon;
revoke all on function ojjuda_yut_internal.room_service(text,bigint,jsonb) from public, anon;
grant execute on function ojjuda_yut_internal.directory() to authenticated;
grant execute on function ojjuda_yut_internal.room_service(text,bigint,jsonb) to authenticated;
notify pgrst, 'reload schema';
