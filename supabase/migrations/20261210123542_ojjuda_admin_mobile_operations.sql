-- History contains decision metadata only. Existing submit/decide RPCs own all photo bytes.
create function public.focus_admin_review_history(p_status text, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if public.is_admin() is not true then raise insufficient_privilege; end if;
  if p_status is null or p_status not in ('approved','rejected') or p_offset is null or p_offset < 0 then
    raise invalid_parameter_value;
  end if;
  select coalesce(jsonb_agg(to_jsonb(r) order by decided_at desc,kind,id),'[]'::jsonb)
    into result from (
      select kind,id,scene,decided_at from (
        select 'reference'::text kind,id,scene,decided_at from focus_reference.submissions where status=p_status
        union all
        select 'detail',id,scene,decided_at from focus_detail.submissions where status=p_status
      ) rows order by decided_at desc, kind, id offset p_offset limit 40
    ) r;
  return result;
end; $$;

create function public.ojjuda_admin_auto_cards(p_after bigint default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if public.is_admin() is not true then raise insufficient_privilege; end if;
  return (select coalesce(jsonb_agg(to_jsonb(r) order by seq),'[]'::jsonb) from (
    select id as seq,id::text as id,theme,body,active,posted_count from ojjuda_note_internal.park_post_v2_contents
    where id>p_after order by id limit 40
  ) r);
end; $$;

create function public.ojjuda_admin_set_auto_card(p_id bigint,p_active boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare was_active boolean;
begin
  if public.is_admin() is not true or auth.uid() is null then raise insufficient_privilege; end if;
  if p_active is null then raise invalid_parameter_value; end if;
  select active into strict was_active from ojjuda_note_internal.park_post_v2_contents where id=p_id for update;
  if was_active is distinct from p_active then
    update ojjuda_note_internal.park_post_v2_contents set active=p_active where id=p_id;
    insert into public.admin_log(admin_id,action,target,detail) values
      (auth.uid(),'park_auto_card_active',p_id::text,jsonb_build_object('before',was_active,'after',p_active));
  end if;
  return p_active;
end; $$;

revoke all on function public.focus_admin_review_history(text,integer), public.ojjuda_admin_auto_cards(bigint),
 public.ojjuda_admin_set_auto_card(bigint,boolean) from public, anon;
grant execute on function public.focus_admin_review_history(text,integer), public.ojjuda_admin_auto_cards(bigint),
 public.ojjuda_admin_set_auto_card(bigint,boolean) to authenticated;
