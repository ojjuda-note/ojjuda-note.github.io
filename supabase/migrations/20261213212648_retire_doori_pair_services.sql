-- The public outing map uses the shared account preference only.
-- No member data is removed by replaying this migration.
revoke execute on function
  public.doori_couple(text,jsonb),
  public.doori_cycle(text,jsonb),
  public.doori_location(text,jsonb),
  public.doori_location_background(text,jsonb),
  public.doori_members(text,jsonb),
  public.doori_push_device(text,uuid,uuid,jsonb),
  public.doori_push_keys(jsonb),
  public.doori_ready(),
  public.doori_spaces(text,jsonb),
  public.doori_spaces_ready()
from public, anon, authenticated, service_role;
revoke execute on function
  doori_private.cycle_dispatch(text,jsonb),
  doori_private.dispatch(text,jsonb),
  doori_private.location_background_dispatch(text,jsonb),
  doori_private.location_dispatch(text,jsonb),
  doori_private.members_dispatch(text,jsonb),
  doori_private.spaces_dispatch(text,jsonb)
from public, anon, authenticated, service_role;
do $retire$
begin
  if to_regclass('cron.job') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname='doori-location-today-cleanup';
  end if;
end
$retire$;
notify pgrst, 'reload schema';
