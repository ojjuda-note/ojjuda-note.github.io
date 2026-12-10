-- The public privacy helper may inspect only the caller's own moderation state.
-- One Card candidates, like the other games, must apply the same ban predicate
-- inside the existing private ranking reader. Do not widen helper/table grants
-- or change any stored results, streaks, block checks, or monthly boundaries.
begin;
set local lock_timeout = '5s';

do $patch$
declare
 definition text := pg_get_functiondef('ojjuda_ranking_internal.candidates(text,timestamptz,timestamptz)'::regprocedure);
 old_check text := 'where c.score>0 and not public.is_banned(c.user_id);';
 new_check text := 'where c.score>0 and not exists(
   select 1 from public.user_private banned
   where banned.user_id=c.user_id and banned.banned_until>now());';
begin
 if position('from ojjuda_ranking_internal.onecard_participants(p_start,upper_bound) c' in definition)=0
    or (length(definition)-length(replace(definition,old_check,'')))/length(old_check)<>1 then
  raise exception 'One Card ranking visibility prerequisite changed';
 end if;
 execute replace(definition,old_check,new_check);
end;
$patch$;

notify pgrst,'reload schema';
commit;
