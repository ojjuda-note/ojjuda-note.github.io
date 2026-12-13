begin;
set local lock_timeout='4s';
-- A web push endpoint belongs to the browser. Consent belongs to each app.
alter table ojjuda_note_internal.push_subscriptions
  add constraint push_subscriptions_app_endpoint_key unique(app,endpoint),
  drop constraint push_subscriptions_endpoint_key;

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
    on conflict (app, endpoint) do update set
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
    where (app = v_app and v_endpoint is not null and endpoint = v_endpoint)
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
      and s.app = v_app;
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

create or replace function ojjuda_note_internal.trg_push_on_notification()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare origin_app text;
begin
  if new.recipient_id is not null and (new.actor_id is null or new.actor_id <> new.recipient_id) then
    if new.kind in ('reply','like') and new.card_id is not null then
      perform ojjuda_note_internal.dispatch_web_push(new.recipient_id,new.kind,'park'::text,new.card_id);
    elsif new.kind='inquiry_reply' then
      select i.app into origin_app from ojjuda_note_internal.inquiries i
        where i.id=new.inquiry_id and i.user_id=new.recipient_id;
      if origin_app in ('agit','park','pajang') then
        perform ojjuda_note_internal.dispatch_web_push(new.recipient_id,new.kind,origin_app);
      end if;
    end if;
  end if;
  return new;
end;
$$;

create or replace function ojjuda_note_internal.trg_push_on_friendship()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.app not in ('agit','park') then return new; end if;
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform ojjuda_note_internal.dispatch_web_push(new.addressee, 'world_friend_request', new.app);
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    perform ojjuda_note_internal.dispatch_web_push(new.requester, 'world_friend_accepted', new.app);
  end if;
  return new;
end $$;
commit;
