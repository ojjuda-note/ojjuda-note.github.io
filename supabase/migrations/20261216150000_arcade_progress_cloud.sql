-- Arcade progress follows the account, not one device.
-- Until now every arcade game kept its level, stage, upgrades and unlocks in
-- this device's localStorage. The Agit app moved to an app-private WebView, so
-- a member saw a fresh first level there and on any other device.
-- This table stores each member's own arcade save as the exact localStorage
-- strings the game wrote, together with a monotonic progress rank. The rank is
-- what protects a real save: a blank or older client can never replace progress
-- that is further along, so an empty first level cannot overwrite it.
create schema if not exists arcade_private;
revoke all on schema arcade_private from public, anon, authenticated;
-- The member reaches the schema only through the two checked functions below;
-- the table itself is not readable or writable by any client role.
grant usage on schema arcade_private to authenticated;

create table arcade_private.progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  game text not null,
  rank bigint not null default 0,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint progress_game_key check (game ~ '^[a-z][a-z0-9_]{0,31}$'),
  constraint progress_rank_range check (rank >= 0 and rank <= 4000000000000000),
  constraint progress_payload_object check (jsonb_typeof(payload) = 'object'),
  primary key (user_id, game)
);
alter table arcade_private.progress enable row level security;
revoke all on arcade_private.progress from public, anon, authenticated;

-- The payload is one game's own localStorage keys: { "storage key": "stored value" }.
-- Its size stays small enough for one save to travel in a single request.
create function arcade_private.entry_view(r arcade_private.progress)
returns jsonb language sql immutable set search_path = pg_catalog as $$
  select jsonb_build_object('game', r.game, 'rank', r.rank, 'payload', r.payload,
    'updated_at', r.updated_at)
$$;

create or replace function arcade_private.member_id()
returns uuid language sql stable security definer set search_path = pg_catalog as $$
  -- Anonymous sessions are the guest trial: they keep the temporary in-memory
  -- save and never write account progress.
  select u.id from auth.users u
  where u.id = auth.uid() and u.is_anonymous is not true
$$;

create or replace function arcade_private.list(p_game text default null)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  actor uuid := arcade_private.member_id();
  result jsonb;
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  select jsonb_agg(arcade_private.entry_view(p) order by p.game) into result
  from arcade_private.progress p
  where p.user_id = actor and (p_game is null or p.game = p_game);
  return coalesce(result, '[]'::jsonb);
end;
$$;

create or replace function arcade_private.save(p_game text, p_rank bigint, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  actor uuid := arcade_private.member_id();
  stored arcade_private.progress;
  written arcade_private.progress;
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  if p_game is null or p_game !~ '^[a-z][a-z0-9_]{0,31}$' then raise exception 'invalid_game'; end if;
  if p_rank is null or p_rank < 0 or p_rank > 4000000000000000 then raise exception 'invalid_rank'; end if;
  if p_payload is null or jsonb_typeof(p_payload) is distinct from 'object' then raise exception 'invalid_payload'; end if;
  if octet_length(p_payload::text) > 65536 then raise exception 'payload_too_large'; end if;
  if exists (
    select 1 from jsonb_each(p_payload) item
    where length(item.key) > 200
      or jsonb_typeof(item.value) is distinct from 'string'
      or octet_length(item.value #>> '{}') > 40000
  ) then raise exception 'invalid_payload'; end if;

  insert into arcade_private.progress as kept (user_id, game, rank, payload, updated_at)
  values (actor, p_game, p_rank, p_payload, clock_timestamp())
  on conflict (user_id, game) do update
    set rank = excluded.rank, payload = excluded.payload, updated_at = excluded.updated_at
    where kept.rank <= excluded.rank
  returning * into written;

  if written.user_id is not null then
    return jsonb_build_object('ok', true, 'status', 'saved', 'progress', arcade_private.entry_view(written));
  end if;
  -- A save that is behind what the account already reached keeps the stored one
  -- and returns it, so the client can show the progress instead of losing it.
  select * into stored from arcade_private.progress where user_id = actor and game = p_game;
  return jsonb_build_object('ok', true, 'status', 'stale', 'progress', arcade_private.entry_view(stored));
end;
$$;

revoke all on function arcade_private.entry_view(arcade_private.progress) from public, anon, authenticated;
revoke all on function arcade_private.member_id() from public, anon, authenticated;
-- Each function checks the caller itself: the account is the signed-in member
-- and never the anonymous guest trial.
revoke all on function arcade_private.list(text) from public, anon;
revoke all on function arcade_private.save(text, bigint, jsonb) from public, anon;
grant execute on function arcade_private.list(text) to authenticated;
grant execute on function arcade_private.save(text, bigint, jsonb) to authenticated;

create or replace function public.arcade_progress_list()
returns jsonb language sql security invoker set search_path = '' as $$
  select arcade_private.list(null)
$$;

create or replace function public.arcade_progress_save(p_game text, p_rank bigint, p_payload jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select arcade_private.save(p_game, p_rank, p_payload)
$$;

revoke all on function public.arcade_progress_list() from public, anon, authenticated;
revoke all on function public.arcade_progress_save(text, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.arcade_progress_list() to authenticated;
grant execute on function public.arcade_progress_save(text, bigint, jsonb) to authenticated;

notify pgrst, 'reload schema';
