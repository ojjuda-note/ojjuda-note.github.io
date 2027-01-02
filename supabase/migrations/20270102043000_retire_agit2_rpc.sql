-- The rooftop screen has been retired; close its old Data API entry point too.
-- Keep the function and all legacy records for audit/maintenance, and preserve
-- the existing service-role grant. No active service uses this function.
begin;
revoke execute on function public.agit_v2_call(text,uuid,uuid,jsonb)
  from public, anon, authenticated;
do $$
begin
  if has_function_privilege('anon','public.agit_v2_call(text,uuid,uuid,jsonb)','EXECUTE')
     or has_function_privilege('authenticated','public.agit_v2_call(text,uuid,uuid,jsonb)','EXECUTE') then
    raise exception 'retired rooftop RPC still has client execute privileges';
  end if;
end $$;
commit;
