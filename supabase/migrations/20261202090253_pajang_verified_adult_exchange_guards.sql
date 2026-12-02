-- Reuse the current verified-adult gate and the existing peer eligibility guard.
-- Function signatures, ownership, grants, stored consent and member data stay unchanged.
do $audit$
begin
  if (select md5(prosrc) from pg_proc where oid='pajang_private.balance_actor()'::regprocedure)
       is distinct from '007525573ba25f2c1021eb32fd31f344'
    or (select md5(prosrc) from pg_proc where oid='pajang_private.exchange_matched(uuid,uuid)'::regprocedure)
       is distinct from 'f4d1893b9d71de82826bf724f0b4777e'
    or (select md5(prosrc) from pg_proc where oid='pajang_assessment_internal.peer_allowed(uuid,uuid)'::regprocedure)
       is distinct from '4c758dab00ac70bcd26dfbb2d39fdfd3' then
    raise exception 'Pajang access guards changed; review the current definitions before applying this migration.';
  end if;
end;
$audit$;

CREATE OR REPLACE FUNCTION pajang_private.balance_actor()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  account uuid:=ojjuda_restaurants_internal.require_member();
  actor uuid;
begin
  if coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
    raise exception '회원 로그인이 필요해요.' using errcode='42501';
  end if;
  if public.pajang_age_group() is distinct from 'adult' then
    raise exception '가치관 밸런스는 만 19세 이상 회원만 열 수 있어요.' using errcode='42501';
  end if;
  select p.id into actor from pajang_private.people p where p.owner_id=account;
  if actor is null then
    raise exception '먼저 파장에 참여해 주세요.' using errcode='42501';
  end if;
  return actor;
end; $function$;

-- exchange_actor() already checks the requesting account. This check also
-- rejects peers with unknown age, suspension, deletion or pending withdrawal.
CREATE OR REPLACE FUNCTION pajang_private.exchange_matched(actor uuid, peer uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select pajang_assessment_internal.peer_allowed(actor,peer)
    and exists(select from pajang_private.signals s where s.src=actor and s.dst=peer)
    and exists(select from pajang_private.signals s where s.src=peer and s.dst=actor);
$function$;
