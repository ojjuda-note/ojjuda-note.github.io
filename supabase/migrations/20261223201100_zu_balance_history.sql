begin;
-- No speculative backfill. Record actual balance movements from activation.
create table public.zu_balance_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  delta bigint not null check (delta <> 0),
  balance_after integer not null,
  created_at timestamptz not null default now()
);
create index zu_balance_history_owner_recent on public.zu_balance_history(user_id, id desc);
alter table public.zu_balance_history enable row level security;
revoke all on public.zu_balance_history from public, anon, authenticated;
grant select on public.zu_balance_history to authenticated;
create policy zu_balance_history_self on public.zu_balance_history
  for select to authenticated using (user_id = (select auth.uid()));

create function public.zu_record_balance_movement()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  before_balance bigint;
begin
  before_balance := case when TG_OP = 'INSERT' then 0 else OLD.coins::bigint end;
  if NEW.coins::bigint <> before_balance then
    insert into public.zu_balance_history(user_id, delta, balance_after)
    values(NEW.user_id, NEW.coins::bigint - before_balance, NEW.coins);
  end if;
  return NEW;
end;
$$;
revoke all on function public.zu_record_balance_movement() from public, anon, authenticated;
create trigger zu_record_balance_movement
after insert or update of coins on public.user_private
for each row execute function public.zu_record_balance_movement();
notify pgrst, 'reload schema';
commit;
