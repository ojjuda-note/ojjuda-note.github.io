begin;

-- The visible body is checked again in the same transaction that publishes the
-- reply. Locking the parent keeps an edit/delete from racing between the check
-- and the existing publication routine. Existing publication rules remain
-- entirely in the established functions.
create function ojjuda_note.publish_reply_checked(
  p_request_id uuid, p_body text, p_tags text[], p_background_key text,
  p_identity_mode text, p_style jsonb, p_lat double precision,
  p_lon double precision, p_parent_id uuid, p_expected_parent_body text,
  p_photo_path text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parent jsonb;
begin
  if auth.uid() is null or p_parent_id is null or p_expected_parent_body is null then
    raise exception 'reply_parent_changed' using errcode = 'P0001';
  end if;
  -- Check visibility before taking any row lock; don't reveal hidden cards.
  v_parent := ojjuda_note.get_card(p_parent_id, null, null);
  if v_parent->>'id' is distinct from p_parent_id::text
     or v_parent->>'body' is distinct from p_expected_parent_body then
    raise exception 'reply_parent_changed' using errcode = 'P0001';
  end if;
  perform 1 from ojjuda_note.cards where id = p_parent_id for no key update;
  if not found then
    raise exception 'reply_parent_changed' using errcode = 'P0001';
  end if;
  v_parent := ojjuda_note.get_card(p_parent_id, null, null);
  if v_parent->>'id' is distinct from p_parent_id::text
     or v_parent->>'body' is distinct from p_expected_parent_body then
    raise exception 'reply_parent_changed' using errcode = 'P0001';
  end if;
  if p_photo_path is not null then
    return ojjuda_note.publish_card_with_photo(
      p_request_id => p_request_id, p_body => p_body, p_photo_path => p_photo_path,
      p_background_key => p_background_key, p_tags => p_tags,
      p_identity_mode => p_identity_mode, p_style => p_style,
      p_lat => p_lat, p_lon => p_lon, p_parent_id => p_parent_id);
  end if;
  return ojjuda_note.publish_card(
    p_request_id => p_request_id, p_body => p_body, p_background_key => p_background_key,
    p_tags => p_tags, p_identity_mode => p_identity_mode, p_style => p_style,
    p_lat => p_lat, p_lon => p_lon, p_parent_id => p_parent_id);
end;
$$;
revoke all on function ojjuda_note.publish_reply_checked(uuid,text,text[],text,text,jsonb,double precision,double precision,uuid,text,text) from public, anon;
grant execute on function ojjuda_note.publish_reply_checked(uuid,text,text[],text,text,jsonb,double precision,double precision,uuid,text,text) to authenticated;
notify pgrst, 'reload schema';
commit;
