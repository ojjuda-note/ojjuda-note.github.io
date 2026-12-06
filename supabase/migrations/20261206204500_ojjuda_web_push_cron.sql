create or replace function ojjuda_note_internal.dispatch_app_broadcast(
  p_app text,
  p_kind text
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
  select exists(
    select 1 from ojjuda_note_internal.push_subscriptions s where s.app = p_app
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
      'action', 'broadcastApp',
      'app', p_app,
      'kind', p_kind
    )
  );
exception when others then
  null;
end $$;

select cron.schedule(
  'ojjuda_star_daily_push',
  '0 11 * * *',
  $$select ojjuda_note_internal.dispatch_app_broadcast('star', 'star_daily');$$
);

select cron.schedule(
  'ojjuda_lifetime_daily_push',
  '0 12 * * *',
  $$select ojjuda_note_internal.dispatch_app_broadcast('lifetime', 'lifetime_daily');$$
);
