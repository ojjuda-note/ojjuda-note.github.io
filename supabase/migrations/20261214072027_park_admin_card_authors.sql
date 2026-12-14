-- Only resolve authors for active cards in the moderator's current page.
create or replace function ojjuda_note_internal.admin_card_authors(p_card_ids uuid[])
returns table(card_id uuid, author_kind text, nickname text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if ojjuda_note_internal.is_note_moderator() is distinct from true then
    raise exception 'Administrator required' using errcode = '42501';
  end if;
  if cardinality(p_card_ids) > 100 then
    raise exception 'Invalid card page' using errcode = '22023';
  end if;
  return query
    select a.id, a.kind, case when a.kind = 'member' then nullif(btrim(p.nickname), '') end
    from (
      select c.id, c.author_id,
        case
          when exists (select 1 from ojjuda_note_internal.auto_card_schedule s where s.card_id = c.id) then 'auto'
          when exists (select 1 from ojjuda_note_internal.guest_publications g where g.card_id = c.id)
            or u.is_anonymous then 'guest'
          when c.author_id is null or u.deleted_at is not null
            or exists (select 1 from ojjuda_account_internal.withdrawn_member_accounts w where w.user_id = c.author_id) then 'withdrawn'
          else 'member'
        end as kind
      from ojjuda_note.cards c
      left join auth.users u on u.id = c.author_id
      where c.id = any(p_card_ids) and c.archived_at is null
    ) a
    left join public.profiles p on p.id = a.author_id;
end;
$$;

create or replace function ojjuda_note.admin_card_authors(p_card_ids uuid[])
returns table(card_id uuid, author_kind text, nickname text)
language sql stable security invoker set search_path = ''
as $$ select * from ojjuda_note_internal.admin_card_authors(p_card_ids); $$;

revoke all on function ojjuda_note_internal.admin_card_authors(uuid[]), ojjuda_note.admin_card_authors(uuid[]) from public, anon, authenticated;
grant execute on function ojjuda_note_internal.admin_card_authors(uuid[]), ojjuda_note.admin_card_authors(uuid[]) to authenticated;
notify pgrst, 'reload schema';
