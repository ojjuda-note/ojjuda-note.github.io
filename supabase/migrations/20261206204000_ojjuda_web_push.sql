-- Web Push subscriptions and automatic push dispatch for Agit, Park, Pajang, Lifetime, and Star.
create table if not exists ojjuda_note_internal.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  app text not null check (app in ('agit', 'park', 'pajang', 'lifetime', 'star')),
  user_id uuid references auth.users(id) on delete cascade,
  device_token text not null check (octet_length(device_token) between 8 and 128),
  endpoint text not null unique check (octet_length(endpoint) between 20 and 2048),
  p256dh text not null check (octet_length(p256dh) between 20 and 256),
  auth text not null check (octet_length(auth) between 8 and 128),
  prefs jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

create index if not exists ojjuda_push_subs_user_idx
  on ojjuda_note_internal.push_subscriptions(user_id, app)
  where user_id is not null;

create index if not exists ojjuda_push_subs_app_idx
  on ojjuda_note_internal.push_subscriptions(app);

alter table ojjuda_note_internal.push_subscriptions enable row level security;
revoke all on ojjuda_note_internal.push_subscriptions from public, anon, authenticated;

create or replace function public.ojjuda_push_keys(candidate jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  value jsonb;
begin
  select decrypted_secret::jsonb into value
  from vault.decrypted_secrets
  where name = 'ojjuda_vapid_pair_v1';

  if value is null and candidate is not null then
    perform pg_advisory_xact_lock(hashtextextended('ojjuda_vapid_pair_v1', 0));
    select decrypted_secret::jsonb into value
    from vault.decrypted_secrets
    where name = 'ojjuda_vapid_pair_v1';

    if value is null then
      if candidate->>'publicKey' is null
        or candidate->>'publicKey' !~ '^[A-Za-z0-9_-]{87}$'
        or candidate #>> '{jwk,kty}' is distinct from 'EC'
        or candidate #>> '{jwk,crv}' is distinct from 'P-256'
        or candidate #>> '{jwk,d}' is null then
        raise exception 'Invalid application key';
      end if;
      perform vault.create_secret(candidate::text, 'ojjuda_vapid_pair_v1', 'Ojjuda Web Push VAPID key pair');
      value := candidate;
    end if;
  end if;
  return value;
end $$;

revoke all on function public.ojjuda_push_keys(jsonb) from public, anon, authenticated;
grant execute on function public.ojjuda_push_keys(jsonb) to service_role;

create or replace function ojjuda_note_internal.push_webhook_secret()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  secret_val text;
begin
  select decrypted_secret into secret_val
  from vault.decrypted_secrets
  where name = 'ojjuda_push_webhook_secret_v1';

  if secret_val is null then
    perform pg_advisory_xact_lock(hashtextextended('ojjuda_push_webhook_secret_v1', 0));
    select decrypted_secret into secret_val
    from vault.decrypted_secrets
    where name = 'ojjuda_push_webhook_secret_v1';
    if secret_val is null then
      secret_val := encode(extensions.gen_random_bytes(32), 'hex');
      perform vault.create_secret(secret_val, 'ojjuda_push_webhook_secret_v1', 'Internal secret for ojjuda-push webhook');
    end if;
  end if;
  return secret_val;
end $$;

revoke all on function ojjuda_note_internal.push_webhook_secret() from public, anon, authenticated;

create or replace function public.ojjuda_push_verify_webhook(candidate text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select candidate is not null
    and length(candidate) = 64
    and candidate = ojjuda_note_internal.push_webhook_secret();
$$;

revoke all on function public.ojjuda_push_verify_webhook(text) from public, anon, authenticated;
grant execute on function public.ojjuda_push_verify_webhook(text) to service_role;

create or replace function public.ojjuda_push_device(
  operation text,
  actor uuid,
  payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app text := payload->>'app';
  v_endpoint text := payload->>'endpoint';
  v_p256dh text := payload->>'p256dh';
  v_auth text := payload->>'auth';
  v_device text := payload->>'device_token';
  v_prefs jsonb := coalesce(payload->'prefs', '{}'::jsonb);
  v_target_user uuid := nullif(payload->>'user_id', '')::uuid;
  v_rows jsonb;
begin
  if operation = 'subscribe' then
    if v_app not in ('agit', 'park', 'pajang', 'lifetime', 'star') then
      raise exception 'Invalid app';
    end if;
    if v_endpoint is null or v_endpoint !~ '^https://' or octet_length(v_endpoint) > 2048 then
      raise exception 'Invalid endpoint';
    end if;
    if v_p256dh is null or v_auth is null or v_device is null then
      raise exception 'Missing subscription keys';
    end if;

    insert into ojjuda_note_internal.push_subscriptions (
      app, user_id, device_token, endpoint, p256dh, auth, prefs, updated_at
    ) values (
      v_app, actor, v_device, v_endpoint, v_p256dh, v_auth, v_prefs, clock_timestamp()
    )
    on conflict (endpoint) do update set
      app = excluded.app,
      user_id = coalesce(excluded.user_id, ojjuda_note_internal.push_subscriptions.user_id),
      device_token = excluded.device_token,
      p256dh = excluded.p256dh,
      auth = excluded.auth,
      prefs = case when payload ? 'prefs' then excluded.prefs else ojjuda_note_internal.push_subscriptions.prefs end,
      updated_at = clock_timestamp();

    return jsonb_build_object('ok', true);
  end if;

  if operation = 'unsubscribe' then
    delete from ojjuda_note_internal.push_subscriptions
    where (v_endpoint is not null and endpoint = v_endpoint)
       or (v_app is not null and v_device is not null and app = v_app and device_token = v_device);
    return jsonb_build_object('ok', true);
  end if;

  if operation = 'gone' then
    delete from ojjuda_note_internal.push_subscriptions where endpoint = v_endpoint;
    return jsonb_build_object('ok', true);
  end if;

  if operation = 'targets' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'endpoint', s.endpoint,
      'p256dh', s.p256dh,
      'auth', s.auth,
      'app', s.app
    )), '[]'::jsonb) into v_rows
    from ojjuda_note_internal.push_subscriptions s
    where s.user_id = v_target_user
      and (v_app is null or s.app = v_app);
    return v_rows;
  end if;

  if operation = 'broadcast_app' then
    if v_app not in ('agit', 'park', 'pajang', 'lifetime', 'star') then
      raise exception 'Invalid app';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object(
      'endpoint', s.endpoint,
      'p256dh', s.p256dh,
      'auth', s.auth,
      'app', s.app
    )), '[]'::jsonb) into v_rows
    from ojjuda_note_internal.push_subscriptions s
    where s.app = v_app;
    return v_rows;
  end if;

  raise exception 'Invalid operation';
end $$;

revoke all on function public.ojjuda_push_device(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.ojjuda_push_device(text, uuid, jsonb) to service_role;

-- Internal dispatcher via pg_net
create or replace function ojjuda_note_internal.dispatch_web_push(
  p_user_id uuid,
  p_kind text,
  p_app text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
  v_has_sub boolean;
begin
  if p_user_id is null then return; end if;
  select exists(
    select 1 from ojjuda_note_internal.push_subscriptions s
    where s.user_id = p_user_id
      and (p_app is null or s.app = p_app)
  ) into v_has_sub;
  if not v_has_sub then return; end if;

  v_secret := ojjuda_note_internal.push_webhook_secret();
  perform net.http_post(
    url := 'https://ziezbdjofcugznowiuda.supabase.co/functions/v1/ojjuda-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-ojjuda-webhook', v_secret
    ),
    body := jsonb_build_object(
      'action', 'notifyUser',
      'user_id', p_user_id,
      'kind', p_kind,
      'app', p_app
    )
  );
exception when others then
  -- Never block primary app writes if push dispatch fails.
  null;
end $$;

create or replace function ojjuda_note_internal.trg_push_on_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.recipient_id is not null and (new.actor_id is null or new.actor_id <> new.recipient_id) then
    perform ojjuda_note_internal.dispatch_web_push(new.recipient_id, new.kind, null);
  end if;
  return new;
end $$;

drop trigger if exists trg_ojjuda_push_notification on ojjuda_note_internal.notifications;
create trigger trg_ojjuda_push_notification
  after insert on ojjuda_note_internal.notifications
  for each row execute function ojjuda_note_internal.trg_push_on_notification();

create or replace function ojjuda_note_internal.trg_push_on_guestbook()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.owner_id <> new.author_id and not coalesce(new.hidden, false) then
    perform ojjuda_note_internal.dispatch_web_push(new.owner_id, 'world_guestbook', 'agit');
  end if;
  return new;
end $$;

drop trigger if exists trg_ojjuda_push_guestbook on public.guestbook;
create trigger trg_ojjuda_push_guestbook
  after insert on public.guestbook
  for each row execute function ojjuda_note_internal.trg_push_on_guestbook();

create or replace function ojjuda_note_internal.trg_push_on_friendship()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform ojjuda_note_internal.dispatch_web_push(new.addressee, 'world_friend_request', 'agit');
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    perform ojjuda_note_internal.dispatch_web_push(new.requester, 'world_friend_accepted', 'agit');
  end if;
  return new;
end $$;

drop trigger if exists trg_ojjuda_push_friendship on public.friendships;
create trigger trg_ojjuda_push_friendship
  after insert or update on public.friendships
  for each row execute function ojjuda_note_internal.trg_push_on_friendship();

create or replace function ojjuda_note_internal.trg_push_on_media_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  select m.user_id into v_owner from public.media m where m.id = new.media_id;
  if v_owner is not null and v_owner <> new.author_id then
    perform ojjuda_note_internal.dispatch_web_push(v_owner, 'world_comment', 'agit');
  end if;
  return new;
end $$;

drop trigger if exists trg_ojjuda_push_media_comment on public.media_comments;
create trigger trg_ojjuda_push_media_comment
  after insert on public.media_comments
  for each row execute function ojjuda_note_internal.trg_push_on_media_comment();
