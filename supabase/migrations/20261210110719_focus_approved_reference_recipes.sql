-- Expose only the quantized scene prototype from examples chosen by a reviewer.
create function focus_reference.learned_recipes() returns jsonb
language sql stable security definer set search_path='' as $$
    with examples as (
        select case scene when 'portrait' then 1 when 'full' then 2 when 'horizon' then 3
                   when 'layout' then 4 else 0 end as k,
               round((look->>'light')::numeric*8)::integer / 3 as band, look
        from focus_reference.submissions
        where status='approved' and decided_at>statement_timestamp()-interval '365 days'
    ), prototypes as (
        select k,band,round(avg((look->>'light')::numeric)*8)::int l,
            round(avg((look->>'range')::numeric)*8)::int r,
            round(avg((look->>'warm')::numeric)*4)::int w,
            round(avg((look->>'tint')::numeric)*4)::int t,
            round(avg((look->>'saturation')::numeric)*8)::int s,
            round(avg((look->>'x')::numeric)*4)::int x,
            round(avg((look->>'y')::numeric)*4)::int y,
            greatest(case when k in (1,2) then 1 else 0 end,round(avg((look->>'size')::numeric)*4)::int) z
        from examples group by k,band
    )
    select coalesce(jsonb_agg(to_jsonb(p)-'band' order by k,band),'[]'::jsonb) from prototypes p;
$$;
revoke all on function focus_reference.learned_recipes() from public,anon,authenticated,service_role;
grant execute on function focus_reference.learned_recipes() to anon,authenticated;

-- Keep verification cohorts isolated and the existing Android format (at most 5 scenes x 3 bands).
create or replace function public.focus_style_recipes(p_token uuid default null) returns jsonb
language sql stable security invoker set search_path='' as $$
    select case when p_token is not null then focus_learning.grouped_recipes(p_token) else (
        with sources as (
            select value as recipe, 0 as priority from jsonb_array_elements(focus_reference.learned_recipes())
            union all
            select value, 1 from jsonb_array_elements(focus_learning.grouped_recipes(null)->'recipes')
        ), ranked as (
            select recipe,(recipe->>'k')::int as kind,(recipe->>'l')::int/3 as band,priority from sources
        ), chosen as (
            select distinct on (kind,band) recipe,kind,band from ranked order by kind,band,priority
        )
        select jsonb_build_object('v',1,'recipes',coalesce(jsonb_agg(recipe order by kind,band),'[]'::jsonb)) from chosen
    ) end;
$$;
