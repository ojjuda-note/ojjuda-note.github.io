-- One exposure per member and Korean calendar day. No answer, peer or message content is recorded.
CREATE TABLE pajang_private.answer_read_days (
  day date NOT NULL,
  person uuid NOT NULL REFERENCES pajang_private.people(id) ON DELETE CASCADE,
  first_at bigint NOT NULL,
  PRIMARY KEY(day,person)
);
ALTER TABLE pajang_private.answer_read_days ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pajang_private.answer_read_days FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.pajang_record_answer_view(p_expected_person uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  account uuid := pajang_private.require_signal_member();
  headers jsonb := coalesce(nullif(current_setting('request.headers', true),''),'{}')::jsonb;
  stamp timestamptz := statement_timestamp();
BEGIN
  IF headers->>'dnt'='1' OR headers->>'sec-gpc'='1' THEN RETURN; END IF;
  INSERT INTO pajang_private.answer_read_days(day,person,first_at)
    SELECT (stamp AT TIME ZONE 'Asia/Seoul')::date,p.id,floor(extract(epoch FROM stamp)*1000)::bigint
    FROM pajang_private.people p WHERE p.owner_id=account AND p.id=p_expected_person
    ON CONFLICT (day,person) DO NOTHING;
END; $$;
REVOKE ALL ON FUNCTION public.pajang_record_answer_view(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pajang_record_answer_view(uuid) TO authenticated;

CREATE FUNCTION public.admin_pajang_answer_conversion()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE
  today date := (statement_timestamp() AT TIME ZONE 'Asia/Seoul')::date;
  result jsonb;
BEGIN
  IF NOT coalesce(public.is_admin(),false) THEN
    RAISE EXCEPTION '관리자 전용입니다.' USING ERRCODE='42501';
  END IF;
  WITH readers AS (
    SELECT person,min(first_at) AS viewed FROM pajang_private.answer_read_days
    WHERE day BETWEEN today-6 AND today GROUP BY person
  ), sent AS (
    SELECT s.src,s.dst,s.at FROM readers r JOIN pajang_private.signals s
      ON s.src=r.person AND s.at>=r.viewed AND s.src<>s.dst
  ), matched AS (
    SELECT s.src,s.dst,greatest(s.at,back.at) AS matched_at
    FROM sent s JOIN pajang_private.signals back ON back.src=s.dst AND back.dst=s.src
  ), chatting AS (
    SELECT m.src FROM matched m WHERE m.matched_at<=least(
      (SELECT min(msg.at) FROM pajang_private.messages msg WHERE msg.src=m.src AND msg.dst=m.dst),
      (SELECT min(msg.at) FROM pajang_private.messages msg WHERE msg.src=m.dst AND msg.dst=m.src)
    )
  )
  SELECT jsonb_build_object('from',today-6,'through',today,
    'readers',(SELECT count(*) FROM readers),'senders',(SELECT count(DISTINCT src) FROM sent),
    'matched',(SELECT count(DISTINCT src) FROM matched),'chatted',(SELECT count(DISTINCT src) FROM chatting))
  INTO result;
  RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.admin_pajang_answer_conversion() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_pajang_answer_conversion() TO authenticated;

-- Midnight Seoul. Account deletion also clears exposure rows via the foreign key.
SELECT cron.schedule('pajang_expire_answer_read_days','0 15 * * *',
  $job$DELETE FROM pajang_private.answer_read_days WHERE day<(now() AT TIME ZONE 'Asia/Seoul')::date-6$job$);
