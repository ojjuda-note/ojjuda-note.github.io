-- Filter the leaderboard inside this RPC. The public moderation helper only checks its caller.
create or replace function public.agit_stack_week(p_owner uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  monday date := date_trunc('week',now() at time zone 'Asia/Seoul')::date;
  starts timestamptz := monday::timestamp at time zone 'Asia/Seoul';
begin
  if actor is null or actor is distinct from p_owner or public.is_banned(actor)
     or coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
     or not exists(select from auth.users where id=actor and is_anonymous is not true)
     or not exists(select from public.profiles where id=actor)
  then return null; end if;
  return (
    with best as (
      select p.id,max(r.submitted_score) as floors
      from ojjuda_guest_internal.arcade_round_receipts r
      join public.profiles p on r.actor_key='member:'||p.id::text
      join auth.users u on u.id=p.id and u.is_anonymous is not true
      where r.game='stacker' and r.received_at>=starts and r.finished_at>=starts
        and r.received_at<=now() and r.submitted_score>0
        and r.receipt->>'ok'='true'
        and not exists (
          select 1 from public.user_private moderation
          where moderation.user_id=p.id and moderation.banned_until>now()
        )
      group by p.id
    ), ranked as (
      select id,floors,rank() over(order by floors desc) as place from best
    )
    select jsonb_build_object('week',monday,'players',count(*),'top',coalesce(max(floors),0),
      'best',coalesce(max(floors) filter(where id=actor),0),'place',max(place) filter(where id=actor))
    from ranked
  );
end $$;
revoke all on function public.agit_stack_week(uuid) from public,anon;
grant execute on function public.agit_stack_week(uuid) to authenticated;
