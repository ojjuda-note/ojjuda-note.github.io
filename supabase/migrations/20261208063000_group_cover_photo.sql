-- Each group can carry its own cover photo. A room without one keeps the
-- shared illustration it already had, so existing groups and devices render
-- exactly as before.
--
-- The change is deliberately additive: cover reads and writes go through two
-- new RPCs instead of editing the long `ojjuda_groups_internal.service` body,
-- so the existing room, age, password, moderation and media rules stay byte
-- for byte the same. Covers share the private `group-media` bucket so account
-- withdrawal, group deletion and the storage policies keep working unchanged.
set local lock_timeout = '5s';

alter table ojjuda_groups_internal.rooms add column if not exists cover_path text;

-- A cover photo lives beside the room's other media:
--   {owner_uuid}/{room_uuid}/cover/{file_uuid}.{jpg|png|webp|avif}
-- The third segment is the literal word "cover", so cover objects can never be
-- confused with an entry's attachments (whose third segment is an entry id).
create or replace function ojjuda_groups_internal.cover_path_valid(p text)
returns boolean language sql immutable set search_path='' as $$
 select p ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/cover/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp|avif)$';
$$;
revoke all on function ojjuda_groups_internal.cover_path_valid(text) from public,anon;
grant execute on function ojjuda_groups_internal.cover_path_valid(text) to authenticated;

-- Existing attachments keep their exact shape; covers are the only addition.
create or replace function ojjuda_groups_internal.path_valid(p text)
returns boolean language sql immutable set search_path='' as $$
 select p ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f-]{36}([.](jpg|png|webp|gif|avif|mp4|webm|mov|m4v)|[.]thumb[.]webp)$'
   or ojjuda_groups_internal.cover_path_valid(p);
$$;

do $constraint$
begin
 if not exists(select 1 from pg_constraint where conname='group_room_cover_shape'
    and conrelid='ojjuda_groups_internal.rooms'::regclass) then
  alter table ojjuda_groups_internal.rooms add constraint group_room_cover_shape
   check (cover_path is null or ojjuda_groups_internal.cover_path_valid(cover_path));
 end if;
end $constraint$;

-- Cover objects are read by anyone signed in, because the group directory and
-- its cards are shown to members and non-members alike. Only the room's owner
-- uploads a cover, and only the current cover path is readable, so an older
-- replaced photo stops being reachable as soon as the room points elsewhere.
-- Everything about entries (linked attachments, admin reads, member-only
-- reads) is unchanged.
create or replace function ojjuda_groups_internal.file_access(p text, op text)
returns boolean language plpgsql stable security definer set search_path to '' as $$
declare u uuid := auth.uid(); r uuid; own boolean; linked boolean;
begin
  if u is null or not ojjuda_groups_internal.path_valid(p) then return false; end if;
  r := split_part(p, '/', 2)::uuid;
  own := split_part(p, '/', 1) = u::text;
  if split_part(p, '/', 3) = 'cover' then
    if op = 'read' then
      return ojjuda_groups_internal.allowed() and exists (
        select 1 from ojjuda_groups_internal.rooms
        where id = r and cover_path = p and not deleting
      );
    end if;
    if op = 'upload' then
      return own and exists (
        select 1 from ojjuda_groups_internal.rooms
        where id = r and owner_id = u and not deleting
      );
    end if;
    -- The uploader may always remove their own cover (this also covers the
    -- account withdrawal cleanup); a deleting room clears every cover of it.
    return own or (ojjuda_groups_internal.allowed() and exists (
      select 1 from ojjuda_groups_internal.rooms where id = r and owner_id = u and deleting
    ));
  end if;
  select exists (
    select 1 from ojjuda_groups_internal.entries e
    where e.id = split_part(p, '/', 3)::uuid and e.room_id = r
      and e.media @> jsonb_build_array(jsonb_build_object('path', p))
  ) into linked;
  if op = 'delete' then
    return (own and (not linked or ojjuda_account_deletion.pending()))
      or (ojjuda_groups_internal.allowed() and exists (
        select 1 from ojjuda_groups_internal.rooms where id = r and owner_id = u and deleting
      ));
  end if;
  if op = 'read' and linked and ojjuda_groups_internal.allowed() and public.is_admin() then
    return true;
  end if;
  if not ojjuda_groups_internal.member(r) then return false; end if;
  if op = 'upload' then return own; end if;
  return linked;
end;
$$;

-- One read for every room a list already shows. Rows only carry the path; the
-- client downloads the image through the same private bucket as other media.
create or replace function public.group_covers(p_room_ids uuid[])
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(x.id, x.cover_path), '{}'::jsonb) from (
  select r.id, r.cover_path
  from ojjuda_groups_internal.rooms r
  where r.cover_path is not null and not r.deleting
    and r.id = any ((coalesce(p_room_ids, array[]::uuid[]))[1:120])
    and exists (
      select 1 from storage.objects o
      where o.bucket_id = 'group-media' and o.name = r.cover_path
    )
 ) x
 where ojjuda_groups_internal.allowed();
$$;
revoke all on function public.group_covers(uuid[]) from public,anon;
grant execute on function public.group_covers(uuid[]) to authenticated;

-- The owner chooses, replaces or removes the room's cover. Passing an empty
-- path returns to the automatic illustration. The replaced path is returned so
-- the client can delete the unused image right away.
create or replace function public.group_cover(p_room_id uuid, p_path text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare u uuid := auth.uid(); room ojjuda_groups_internal.rooms; old_path text;
begin
  if not ojjuda_groups_internal.allowed() then
    raise exception '로그인이 필요하거나 이용할 수 없는 계정이에요.' using errcode='42501';
  end if;
  select * into room from ojjuda_groups_internal.rooms
   where id = p_room_id and not deleting for update;
  if not found then raise exception '그룹을 확인해 주세요.' using errcode='42501'; end if;
  if room.owner_id <> u then
    raise exception '방장만 대표사진을 바꿀 수 있어요.' using errcode='42501';
  end if;
  old_path := room.cover_path;
  if p_path is null or btrim(p_path) = '' then
    update ojjuda_groups_internal.rooms set cover_path = null where id = room.id;
    return jsonb_build_object('ok', true, 'cover_path', null, 'previous', old_path);
  end if;
  if not ojjuda_groups_internal.cover_path_valid(p_path)
    or split_part(p_path, '/', 1) <> u::text
    or split_part(p_path, '/', 2) <> room.id::text then
    raise exception '대표사진 경로를 확인해 주세요.' using errcode='42501';
  end if;
  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'group-media' and o.name = p_path
      and o.owner_id = u::text and (o.owner is null or o.owner = u)
      and o.metadata->>'mimetype' in ('image/jpeg', 'image/png', 'image/webp', 'image/avif')
      and coalesce((o.metadata->>'size')::bigint, 0) between 1 and 8388608
  ) then
    raise exception '대표사진 업로드를 완료해 주세요.';
  end if;
  update ojjuda_groups_internal.rooms set cover_path = p_path where id = room.id;
  return jsonb_build_object('ok', true, 'cover_path', p_path, 'previous', old_path);
end;
$$;
revoke all on function public.group_cover(uuid,text) from public,anon;
grant execute on function public.group_cover(uuid,text) to authenticated;

notify pgrst,'reload schema';
