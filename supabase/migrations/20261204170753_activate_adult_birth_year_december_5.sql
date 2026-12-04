-- The product's new admission rule applies from the Seoul date 2026-12-05.
-- Rankings and rewards that use an earlier cutoff keep their original age rule.
create or replace function ojjuda_account_internal.adult_eligible_on(p_birth date, p_day date)
returns boolean language sql immutable set search_path = pg_catalog as $function$
  select case
    when p_birth is null or p_day is null or not isfinite(p_birth) or not isfinite(p_day) or p_birth > p_day then false
    when p_day < date '2026-12-05' then ojjuda_account_internal.age_on(p_birth, p_day) >= 19
    else extract(year from p_day) - extract(year from p_birth) >= 19
  end;
$function$;
