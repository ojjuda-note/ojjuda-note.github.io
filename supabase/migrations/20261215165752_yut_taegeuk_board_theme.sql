-- Extend the private Yut room normalizer for the separate Taegeuk board.
-- CREATE OR REPLACE preserves the existing owner, grants and caller boundary.
create or replace function ojjuda_yut_internal.normalize_setup(settings jsonb, cap integer)
returns jsonb language plpgsql immutable set search_path = pg_catalog as $$
declare
  counts jsonb; animals jsonb; offset_value integer; mode_value text;
  team_mode text; match_format text; board_theme text;
begin
  if cap is null or cap not between 2 and 8 then raise exception 'invalid_capacity'; end if;
  if settings is null or jsonb_typeof(settings) is distinct from 'object' then raise exception 'invalid_options'; end if;
  if settings ? 'count' and (jsonb_typeof(settings->'count') is distinct from 'number' or settings->>'count' <> cap::text) then raise exception 'invalid_options'; end if;
  if exists(select 1 from unnest(array['mode','teamMode','matchFormat','boardTheme']) k
    where settings ? k and jsonb_typeof(settings->k) is distinct from 'string') then raise exception 'invalid_options'; end if;
  mode_value := coalesce(settings->>'mode', 'island');
  team_mode := coalesce(settings->>'teamMode', 'individual');
  match_format := coalesce(settings->>'matchFormat', 'single');
  board_theme := coalesce(settings->>'boardTheme', 'storybook');
  if mode_value not in ('island','easy') or team_mode not in ('individual','pairs')
    or match_format not in ('single','best3')
    or board_theme not in ('storybook','forest','moonlight','winter','seaside','wood','taegeuk')
    or coalesce(settings->>'offset','2') !~ '^([0-9]|1[0-9]|2[0-3])$' then raise exception 'invalid_options'; end if;
  if team_mode = 'pairs' and cap <> 4 then raise exception 'invalid_options'; end if;
  if match_format = 'best3' and team_mode = 'individual' and cap <> 2 then raise exception 'invalid_options'; end if;
  offset_value := coalesce(settings->>'offset','2')::integer;
  counts := coalesce(settings->'counts', (select jsonb_agg(4) from generate_series(1, cap)));
  animals := coalesce(settings->'animals', (
    select jsonb_agg((offset_value + x) % (case when offset_value < 12 then 12 else 24 end) order by i)
    from unnest(array[0,3,6,9,1,4,7,10]) with ordinality a(x,i) where i <= cap));
  if jsonb_typeof(counts) is distinct from 'array' or jsonb_typeof(animals) is distinct from 'array' then raise exception 'invalid_options'; end if;
  if team_mode = 'pairs' and jsonb_array_length(counts) = 2 then counts := counts || counts; end if;
  if jsonb_array_length(counts) <> cap or jsonb_array_length(animals) <> cap
    or exists(select 1 from jsonb_array_elements(counts) v where jsonb_typeof(v) <> 'number' or v::text !~ '^[2-4]$')
    or exists(select 1 from jsonb_array_elements(animals) v where jsonb_typeof(v) <> 'number' or v::text !~ '^([0-9]|1[0-9]|2[0-3])$') then raise exception 'invalid_options'; end if;
  if team_mode = 'pairs' and (counts->0 <> counts->2 or counts->1 <> counts->3) then raise exception 'invalid_options'; end if;
  return jsonb_build_object('count', cap, 'mode', mode_value, 'offset', offset_value,
    'counts', counts, 'animals', animals, 'teamMode', team_mode, 'matchFormat', match_format, 'boardTheme', board_theme);
end;
$$;

