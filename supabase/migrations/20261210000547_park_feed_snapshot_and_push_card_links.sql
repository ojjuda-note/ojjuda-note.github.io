-- Additive APIs: retain every existing feed signature, filter and permission.
-- A server timestamp describes the first request, independently of its sorting.
create or replace function ojjuda_note.list_cards_page(
  p_sort text default 'recent',
  p_lat double precision default null,
  p_lon double precision default null,
  p_radius_m integer default 30000,
  p_limit integer default 20,
  p_cursor jsonb default null
) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  v_snapshot timestamptz := statement_timestamp();
  v_cursor jsonb;
  v_rows jsonb;
begin
  if p_cursor is not null and jsonb_typeof(p_cursor) <> 'object' then
    raise exception 'Invalid card cursor' using errcode = '22023';
  end if;
  v_snapshot := least(coalesce((p_cursor->>'snapshot')::timestamptz, v_snapshot), v_snapshot);
  v_cursor := coalesce(p_cursor, '{}'::jsonb) || jsonb_build_object('snapshot', v_snapshot);
  select coalesce(jsonb_agg(
    (to_jsonb(item) - 'ordinality') || jsonb_build_object('feed_snapshot', v_snapshot)
    order by item.ordinality
  ), '[]'::jsonb) into v_rows
  from ojjuda_note.list_cards(p_sort,p_lat,p_lon,p_radius_m,p_limit,v_cursor)
    with ordinality as item;
  return v_rows;
end;
$$;
revoke all on function ojjuda_note.list_cards_page(text,double precision,double precision,integer,integer,jsonb)
  from public,anon,authenticated,park_junior;
grant execute on function ojjuda_note.list_cards_page(text,double precision,double precision,integer,integer,jsonb)
  to anon,authenticated,park_junior;

create or replace function ojjuda_note.guest_card_feed_page(
  p_sort text,
  p_limit integer,
  p_cursor jsonb
) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  v_snapshot timestamptz := statement_timestamp();
  v_cursor jsonb;
  v_rows jsonb;
begin
  if p_cursor is not null and jsonb_typeof(p_cursor) <> 'object' then
    raise exception 'Invalid card cursor' using errcode = '22023';
  end if;
  v_snapshot := least(coalesce((p_cursor->>'snapshot')::timestamptz, v_snapshot), v_snapshot);
  v_cursor := coalesce(p_cursor, '{}'::jsonb) || jsonb_build_object('snapshot', v_snapshot);
  select coalesce(jsonb_agg(
    item.value || jsonb_build_object('feed_snapshot', v_snapshot) order by item.ordinality
  ), '[]'::jsonb) into v_rows
  from jsonb_array_elements(ojjuda_note.guest_card_feed(p_sort,p_limit,v_cursor))
    with ordinality as item(value,ordinality);
  return v_rows;
end;
$$;
revoke all on function ojjuda_note.guest_card_feed_page(text,integer,jsonb)
  from public,anon,authenticated,park_junior;
grant execute on function ojjuda_note.guest_card_feed_page(text,integer,jsonb)
  to anon,authenticated;

-- Keep the original three-argument dispatcher and all its existing callers.
-- Only card notifications use the new overload, carrying an opaque UUID.
create or replace function ojjuda_note_internal.dispatch_web_push(
  p_user_id uuid,
  p_kind text,
  p_app text,
  p_card_id uuid
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_secret text;
  v_has_sub boolean;
begin
  if p_user_id is null then return; end if;
  select exists(
    select 1 from ojjuda_note_internal.push_subscriptions s
    where s.user_id = p_user_id and (p_app is null or s.app = p_app)
  ) into v_has_sub;
  if not v_has_sub then return; end if;

  v_secret := ojjuda_note_internal.push_webhook_secret();
  perform net.http_post(
    url := 'https://ziezbdjofcugznowiuda.supabase.co/functions/v1/ojjuda-push',
    headers := jsonb_build_object('Content-Type','application/json','x-ojjuda-webhook',v_secret),
    body := jsonb_build_object('action','notifyUser','user_id',p_user_id,'kind',p_kind,'app',p_app)
      || case when p_kind in ('reply','like') and p_card_id is not null
           then jsonb_build_object('card_id',p_card_id) else '{}'::jsonb end
  );
exception when others then
  -- Preserve publication even when the external push service is unavailable.
  null;
end;
$$;
revoke all on function ojjuda_note_internal.dispatch_web_push(uuid,text,text,uuid)
  from public,anon,authenticated,park_junior;

create or replace function ojjuda_note_internal.trg_push_on_notification()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.recipient_id is not null and (new.actor_id is null or new.actor_id <> new.recipient_id) then
    if new.kind in ('reply','like') and new.card_id is not null then
      perform ojjuda_note_internal.dispatch_web_push(new.recipient_id,new.kind,null::text,new.card_id);
    else
      perform ojjuda_note_internal.dispatch_web_push(new.recipient_id,new.kind,null::text);
    end if;
  end if;
  return new;
end;
$$;

notify pgrst, 'reload schema';
