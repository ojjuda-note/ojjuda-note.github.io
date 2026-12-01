-- Adult-labelled Park cards require the signed-in member's registered age.
-- This private helper returns only a boolean for auth.uid(); it never accepts
-- another member's ID or exposes their identity record to a caller.
create or replace function ojjuda_note_internal.park_adult_member()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and coalesce(auth.jwt()->>'is_anonymous', 'false') <> 'true'
    and exists (
      select 1
      from ojjuda_account_internal.member_identity as identity
      where identity.user_id = auth.uid()
        and identity.birth_date <= (now() at time zone 'Asia/Seoul')::date
        and ojjuda_account_internal.age_on(
          identity.birth_date, (now() at time zone 'Asia/Seoul')::date
        ) >= 19
    );
$$;

revoke all on function ojjuda_note_internal.park_adult_member() from public;
grant execute on function ojjuda_note_internal.park_adult_member()
  to anon, authenticated, park_junior, service_role, ojjuda_note_feed_reader;

-- Preserve the existing guest, junior and guardian restrictions. Existing
-- feed, search, nested-reply and write guards already call this function.
create or replace function ojjuda_note_internal.park_member_tags_allowed()
returns boolean
language sql stable
set search_path = ''
as $$
  select ojjuda_note_internal.park_member_session()
    and coalesce(auth.jwt()->>'role', '') <> 'park_junior'
    and coalesce(auth.jwt()->'app_metadata'->>'park_guardian_account', 'false') <> 'true'
    and ojjuda_note_internal.park_adult_member();
$$;

comment on function ojjuda_note_internal.park_adult_member() is
  'Own registered age is at least 19 in Asia/Seoul; no identity details are returned.';
