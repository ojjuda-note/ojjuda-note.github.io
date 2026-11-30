-- The public entrance shows today's real question before login and nothing else.
-- Only the published prompt and its sample answers leave the private schema:
-- no member, answer, location or catalog data is read or returned.
set local lock_timeout = '5s';

create or replace function public.pajang_public_question()
returns jsonb language plpgsql stable security definer set search_path = '' as $function$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
  this_slot text := case when extract(hour from (now() at time zone 'Asia/Seoul')) < 12 then 'am' else 'pm' end;
  current_question jsonb;
  earlier_question jsonb;
  payload jsonb;
begin
  -- Same Seoul clock and publication calendar the member entry uses, so the
  -- guest preview and the question a member sees after login are identical.
  -- Only the window that is open now is read; a question that has not opened
  -- yet never leaves the private schema.
  current_question := pajang_private.question_for_window(today, this_slot);
  payload := jsonb_build_object('day', today, 'slot', this_slot);
  if current_question is not null then
    payload := payload || jsonb_build_object(this_slot, jsonb_build_object(
      'q', current_question->'q',
      'answers', coalesce(current_question->'answers', '[]'::jsonb)));
  end if;
  -- In the afternoon the already closed morning question rides along.
  if this_slot = 'pm' then
    earlier_question := pajang_private.question_for_window(today, 'am');
    if earlier_question is not null then
      payload := payload || jsonb_build_object('am', jsonb_build_object(
        'q', earlier_question->'q',
        'answers', coalesce(earlier_question->'answers', '[]'::jsonb)));
    end if;
  end if;
  return payload;
end;
$function$;

revoke all on function public.pajang_public_question() from public, anon, authenticated, service_role;
grant execute on function public.pajang_public_question() to anon, authenticated;

comment on function public.pajang_public_question() is
  'Guests read the open question window for the Seoul day (plus the closed morning question in the afternoon): day, slot, prompt and sample answers. A question that has not opened yet is never returned. No member, answer, location or catalog data. Read-only; never writes.';
