-- Park and Pajang keep separate location choices.
-- Until now one account preference (ojjuda_account_internal.location_preferences)
-- answered for both services, so turning the Pajang radar off also stopped Park
-- card locations and refused them from guard_park_location().
-- Park's switch lives in the member's browser; this migration gives it its own
-- account row so the trigger no longer reads Pajang's choice, and offers the
-- small RPC a Park screen can use to keep the row in step.
create table if not exists ojjuda_account_internal.park_location_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default true,
  version bigint not null default 0 check (version >= 0)
);
alter table ojjuda_account_internal.park_location_preferences enable row level security;
revoke all on ojjuda_account_internal.park_location_preferences from public,anon,authenticated;

create or replace function public.ojjuda_park_location_preference(
  p_enabled boolean default null,
  p_expected_version bigint default null,
  p_account_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  u uuid:=ojjuda_restaurants_internal.require_member();
  setting ojjuda_account_internal.park_location_preferences;
begin
  if coalesce((auth.jwt()->>'is_anonymous')::boolean,false) or
     (p_account_id is not null and p_account_id<>u) then
    raise exception '회원 정보를 다시 확인해 주세요.' using errcode='42501';
  end if;
  if p_enabled is not null then
    perform pg_advisory_xact_lock(hashtextextended(u::text,125));
    select * into setting from ojjuda_account_internal.park_location_preferences where user_id=u;
    setting.enabled:=coalesce(setting.enabled,true);
    setting.version:=coalesce(setting.version,0);
    if p_expected_version is not null and p_expected_version<>setting.version then
      raise exception '다른 화면에서 위치 설정이 바뀌었어요. 현재 설정을 확인해 주세요.' using errcode='PT412';
    end if;
    insert into ojjuda_account_internal.park_location_preferences(user_id,enabled,version)
    values(u,p_enabled,setting.version+1)
    on conflict(user_id) do update set enabled=excluded.enabled,version=excluded.version
    returning * into setting;
    return jsonb_build_object('enabled',setting.enabled,'version',setting.version);
  end if;
  select * into setting from ojjuda_account_internal.park_location_preferences where user_id=u;
  return jsonb_build_object('enabled',coalesce(setting.enabled,true),'version',coalesce(setting.version,0));
end; $$;
revoke all on function public.ojjuda_park_location_preference(boolean,bigint,uuid) from public,anon,authenticated;
grant execute on function public.ojjuda_park_location_preference(boolean,bigint,uuid) to authenticated;

-- Only an explicit Park turn-off may refuse a Park coordinate now. A member with
-- no Park row keeps the default on and can save cards while the Pajang radar is off.
create or replace function ojjuda_account_internal.guard_park_location() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is distinct from new.author_id then return new; end if;
  if tg_op='UPDATE' and new.exact_lat is not distinct from old.exact_lat
     and new.exact_lon is not distinct from old.exact_lon then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.author_id::text,125));
  if exists(select from ojjuda_account_internal.park_location_preferences
      where user_id=new.author_id and not enabled) then
    raise exception '공원 위치가 꺼져 있어요. 공원에서 위치를 켜 주세요.' using errcode='42501';
  end if;
  return new;
end; $$;
revoke all on function ojjuda_account_internal.guard_park_location() from public,anon,authenticated;
