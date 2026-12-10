-- A positive sort key need not represent a completed timed game or a positive score.
-- Keep all raw records and closed months. Validate before picking each person's best.
begin;
set local lock_timeout = '5s';

create or replace function ojjuda_ranking_internal.valid_solo_key(p_game text, p_key integer)
returns boolean language sql immutable strict parallel safe security invoker set search_path = '' as $$
 select case p_game
  -- One- and three-card draws reserve separate ranges, each timed from 1 second.
  when 'solitaire' then p_key between 100000001 and 199999999 or p_key between 200000001 and 299999999
  -- Include legacy 10,000+ second receipts, even when the exact time was unavailable.
  when 'mines' then p_key between 10000 and 2000089999
  -- A grid offset alone is zero points in either encoding.
  when 'mole' then case when p_key < 4000 then p_key > 0 and p_key % 1000 <> 0
                       else p_key <= 2000003999 and (p_key - 4000) % 500000000 <> 0 end
  else p_key > 0
 end;
$$;
revoke all on function ojjuda_ranking_internal.valid_solo_key(text,integer) from public,anon,authenticated;

-- Patch the existing filters in place so the monthly top ten, own place, archive
-- and daily list agree. Both receipt paths must still recognize saved retries
-- before rejecting any new malformed scores. A literal zero remains saveable.
do $patch$
declare
 rule record;
 src text;
begin
 for rule in select * from (values
  ('ojjuda_ranking_internal.candidates(text,timestamptz,timestamptz)'::regprocedure,
   'g.score between 1 and score_cap',2,
   'g.score between 1 and score_cap and ojjuda_ranking_internal.valid_solo_key(p_game,g.score)'),
  ('ojjuda_guest_internal.ranking(text,text,text)'::regprocedure,
   'g.score between 1 and v_limit',4,
   'g.score between 1 and v_limit and ojjuda_ranking_internal.valid_solo_key(p_game,g.score)'),
  ('ojjuda_guest_internal.submit_arcade_round(text,integer,uuid,timestamptz,text,uuid)'::regprocedure,
   'points<0 or points>cap',1,
   'points<0 or points>cap or (points>0 and not ojjuda_ranking_internal.valid_solo_key(p_game,points))'),
  ('ojjuda_game_internal.submit_score(text,integer)'::regprocedure,
   'p_score<0 OR p_score>v_limit',1,
   'p_score<0 OR p_score>v_limit OR (p_score>0 AND NOT ojjuda_ranking_internal.valid_solo_key(p_game,p_score))'),
  ('ojjuda_guest_internal.submit_score(text,integer,text,uuid)'::regprocedure,
   'if v_previous.last_submitted_at>',1,
   'if p_score>0 and not ojjuda_ranking_internal.valid_solo_key(p_game,p_score) then
      return json_build_object(''ok'',false,''reason'',''invalid'');
    end if;
    if v_previous.last_submitted_at>')
 ) as patches(target,anchor,expected,replacement) loop
  src := pg_get_functiondef(rule.target);
  if cardinality(string_to_array(src,rule.replacement)) = rule.expected + 1 then continue; end if;
  if position('ojjuda_ranking_internal.valid_solo_key(' in src) > 0
     or cardinality(string_to_array(src,rule.anchor)) <> rule.expected + 1 then
   raise exception 'Unexpected score checks in %',rule.target;
  end if;
  execute replace(src,rule.anchor,rule.replacement);
 end loop;
end;
$patch$;
commit;
