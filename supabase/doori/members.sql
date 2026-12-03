-- Member discovery and mutually accepted partner requests for the existing 1:1 spaces.
-- Requires the multiple-spaces, cycle and archive-on-disconnect migrations.
set local lock_timeout='5s';

do $guard$
begin
  if not exists(select from pg_catalog.pg_attribute
    where attrelid='doori_private.pairs'::regclass and attname='archived_at' and not attisdropped) then
    raise exception 'Apply doori_archive_on_disconnect before doori_member_connections.';
  end if;
end $guard$;

create table doori_private.member_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check(status in ('pending','accepted','declined','cancelled','expired')),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default (clock_timestamp()+interval '7 days'),
  responded_at timestamptz,
  pair_id uuid references doori_private.pairs(id) on delete set null,
  check(sender_id<>recipient_id),
  check(expires_at>created_at)
);
-- One invitation in either direction. Crossing requests never imply acceptance.
create unique index doori_member_request_pending_pair on doori_private.member_requests
  (least(sender_id,recipient_id),greatest(sender_id,recipient_id)) where status='pending';
create index doori_member_request_sender on doori_private.member_requests(sender_id,created_at desc);
create index doori_member_request_recipient on doori_private.member_requests(recipient_id,created_at desc) where status='pending';
create index doori_member_request_space on doori_private.member_requests(pair_id) where pair_id is not null;
alter table doori_private.member_requests enable row level security;
revoke all on doori_private.member_requests from public,anon,authenticated;

create function doori_private.member_account_available(member_id uuid)
returns boolean language sql stable set search_path='' as $$
  select member_id is not null and exists(
    select from auth.users u join public.profiles p on p.id=u.id
    where u.id=member_id and not coalesce(u.is_anonymous,false) and u.deleted_at is null
      and (u.banned_until is null or u.banned_until<=statement_timestamp())
      and not exists(select from public.user_private v where v.user_id=u.id and v.banned_until>statement_timestamp())
      and not exists(select from ojjuda_account_deletion.requests d where d.user_id=u.id)
  )
$$;
create function doori_private.member_peer_available(peer uuid)
returns boolean language sql stable set search_path='' as $$
  select auth.uid() is not null and peer is not null and peer<>auth.uid()
    and doori_private.member_account_available(peer)
    and not ojjuda_note_internal.friend_message_blocked(peer)
$$;
revoke all on function doori_private.member_account_available(uuid),doori_private.member_peer_available(uuid)
  from public,anon,authenticated;

create function doori_private.member_request_snapshot(actor uuid)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object(
    'incoming',coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc,r.id) from (
      select q.id,q.sender_id as user_id,p.nickname as name,q.created_at,q.expires_at
      from doori_private.member_requests q join public.profiles p on p.id=q.sender_id
      where q.recipient_id=actor and q.status='pending' and q.expires_at>statement_timestamp()
        and doori_private.member_peer_available(q.sender_id)
      order by q.created_at desc,q.id limit 50
    ) r),'[]'::jsonb),
    'outgoing',coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc,r.id) from (
      select q.id,q.recipient_id as user_id,p.nickname as name,q.created_at,q.expires_at
      from doori_private.member_requests q join public.profiles p on p.id=q.recipient_id
      where q.sender_id=actor and q.status='pending' and q.expires_at>statement_timestamp()
        and doori_private.member_peer_available(q.recipient_id)
      order by q.created_at desc,q.id limit 50
    ) r),'[]'::jsonb)
  )
$$;
revoke all on function doori_private.member_request_snapshot(uuid) from public,anon,authenticated;

create function doori_private.members_dispatch(action text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid(); login_id uuid; peer uuid; requested_id uuid; pid uuid;
  request_row doori_private.member_requests; q text; reused boolean; result jsonb;
  now_at timestamptz:=clock_timestamp();
begin
  if not doori_private.member_account_available(actor) then
    raise exception using errcode='42501',message='로그인이 필요하거나 이용할 수 없는 계정이에요.';
  end if;
  begin login_id:=nullif(auth.jwt()->>'session_id','')::uuid;
  exception when invalid_text_representation then
    raise exception using errcode='42501',message='다시 로그인해 주세요.';
  end;
  if not exists(select from auth.sessions s where s.id=login_id and s.user_id=actor
    and (s.not_after is null or s.not_after>now_at)) then
    raise exception using errcode='42501',message='다시 로그인해 주세요.';
  end if;
  if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>4096
    or action is null or action not in ('search','requests','send','accept','decline','cancel') then
    raise exception using errcode='22023',message='요청을 확인해 주세요.';
  end if;

  if action='requests' then return doori_private.member_request_snapshot(actor); end if;
  if action='search' then
    if payload ? 'query' and jsonb_typeof(payload->'query')<>'string' then
      raise exception using errcode='22023',message='닉네임을 입력해 주세요.';
    end if;
    q:=btrim(coalesce(payload->>'query',''));
    if length(q) not between 1 and 40 then return jsonb_build_object('members','[]'::jsonb); end if;
    -- Literal substring matching: '%' and '_' do not expand into a member directory.
    select jsonb_build_object('members',coalesce(jsonb_agg(to_jsonb(found_member)
      order by found_member.name,found_member.id),'[]'::jsonb)) into result from (
      select p.id,p.nickname as name,room.pair_id is not null as connected,room.pair_id,
        invitation.id as request_id,
        case when invitation.sender_id=actor then 'outgoing'
             when invitation.recipient_id=actor then 'incoming' else null end as request_direction
      from public.profiles p
      left join lateral (
        select mine.pair_id from doori_private.memberships mine
        join doori_private.memberships theirs on theirs.pair_id=mine.pair_id and theirs.user_id=p.id
        join doori_private.pairs active_room on active_room.id=mine.pair_id and active_room.archived_at is null
        where mine.user_id=actor order by mine.joined_at,mine.pair_id limit 1
      ) room on true
      left join doori_private.member_requests invitation on invitation.status='pending'
        and invitation.expires_at>now_at
        and least(invitation.sender_id,invitation.recipient_id)=least(actor,p.id)
        and greatest(invitation.sender_id,invitation.recipient_id)=greatest(actor,p.id)
      where doori_private.member_peer_available(p.id)
        and case when length(q)=1 then lower(p.nickname)=lower(q)
          else strpos(lower(p.nickname),lower(q))>0 end
      order by p.nickname,p.id limit 20
    ) found_member;
    return result;
  end if;

  if action='send' then
    begin peer:=nullif(payload->>'user_id','')::uuid;
    exception when invalid_text_representation then peer:=null; end;
    if not doori_private.member_peer_available(peer) then
      raise exception using errcode='42501',message='이 회원에게는 연인 요청을 보낼 수 없어요.';
    end if;
    -- Both user locks make sender rates and the recipient inbox cap atomic even
    -- when different senders target the same recipient. UUID order avoids cycles.
    perform pg_advisory_xact_lock(hashtextextended(least(actor,peer)::text,184301));
    perform pg_advisory_xact_lock(hashtextextended(greatest(actor,peer)::text,184301));
    perform pg_advisory_xact_lock(hashtextextended(least(actor,peer)::text||':'||greatest(actor,peer)::text,184302));
    if not doori_private.member_peer_available(peer) then
      raise exception using errcode='42501',message='이 회원에게는 연인 요청을 보낼 수 없어요.';
    end if;
    select mine.pair_id into pid from doori_private.memberships mine
      join doori_private.memberships theirs on theirs.pair_id=mine.pair_id and theirs.user_id=peer
      join doori_private.pairs p on p.id=mine.pair_id and p.archived_at is null
      where mine.user_id=actor order by mine.joined_at,mine.pair_id limit 1;
    if pid is not null then return doori_private.member_request_snapshot(actor)||
      jsonb_build_object('connected',true,'pair_id',pid); end if;
    update doori_private.member_requests set status='expired',responded_at=clock_timestamp()
      where least(sender_id,recipient_id)=least(actor,peer) and greatest(sender_id,recipient_id)=greatest(actor,peer)
      and status='pending' and expires_at<=clock_timestamp();
    select * into request_row from doori_private.member_requests
      where least(sender_id,recipient_id)=least(actor,peer) and greatest(sender_id,recipient_id)=greatest(actor,peer)
      and status='pending' for update;
    if found then
      return doori_private.member_request_snapshot(actor)||jsonb_build_object('id',request_row.id,
        'sent',request_row.sender_id=actor,'received',request_row.recipient_id=actor);
    end if;
    if exists(select from doori_private.member_requests where sender_id=actor and recipient_id=peer
      and status='declined' and responded_at>clock_timestamp()-interval '1 day') then
      raise exception '이 회원에게는 내일 다시 요청할 수 있어요.';
    end if;
    if (select count(*) from doori_private.member_requests where sender_id=actor and created_at>clock_timestamp()-interval '1 minute')>=5
      or (select count(*) from doori_private.member_requests where sender_id=actor and created_at>clock_timestamp()-interval '1 day')>=30
      or (select count(*) from doori_private.member_requests where sender_id=actor and status='pending' and expires_at>clock_timestamp())>=30
      or (select count(*) from doori_private.member_requests where recipient_id=peer and status='pending' and expires_at>clock_timestamp())>=50 then
      raise exception '지금은 요청을 더 보낼 수 없어요. 잠시 뒤 다시 시도해 주세요.';
    end if;
    now_at:=clock_timestamp();
    insert into doori_private.member_requests(sender_id,recipient_id,created_at,expires_at)
      values(actor,peer,now_at,now_at+interval '7 days') returning * into request_row;
    return doori_private.member_request_snapshot(actor)||jsonb_build_object('id',request_row.id,'sent',true);
  end if;

  begin requested_id:=nullif(payload->>'id','')::uuid;
  exception when invalid_text_representation then requested_id:=null; end;
  select * into request_row from doori_private.member_requests where id=requested_id
    and case when action='cancel' then sender_id=actor else recipient_id=actor end;
  if not found then raise exception using errcode='42501',message='요청을 다시 확인해 주세요.'; end if;
  peer:=case when request_row.sender_id=actor then request_row.recipient_id else request_row.sender_id end;
  perform pg_advisory_xact_lock(hashtextextended(least(actor,peer)::text||':'||greatest(actor,peer)::text,184302));

  if action='accept' then
    if not doori_private.member_peer_available(peer) then
      raise exception using errcode='42501',message='지금은 이 요청을 수락할 수 없어요.';
    end if;
    -- Create private Doori names only at acceptance; preserve existing names and records.
    insert into doori_private.people(user_id,name)
      select p.id,coalesce(nullif(left(btrim(p.nickname),16),''),'회원')
      from public.profiles p where p.id in(actor,peer) order by p.id on conflict(user_id) do nothing;
    -- Same lock order as invitation-code joins: both people in UUID order, then the room.
    perform 1 from doori_private.people where user_id in(actor,peer) order by user_id for update;
  end if;
  select * into request_row from doori_private.member_requests where id=requested_id
    and case when action='cancel' then sender_id=actor else recipient_id=actor end for update;
  if not found then raise exception using errcode='42501',message='요청을 다시 확인해 주세요.'; end if;

  if action='accept' and request_row.status='accepted' then
    select p.id into pid from doori_private.pairs p
      join doori_private.memberships mine on mine.pair_id=p.id and mine.user_id=actor
      join doori_private.memberships theirs on theirs.pair_id=p.id and theirs.user_id=peer
      where p.id=request_row.pair_id and p.archived_at is null for update of p;
    if pid is null then raise exception '종료된 요청이에요. 새 연인 요청을 보내 주세요.'; end if;
    return doori_private.spaces_snapshot(actor,pid,false)||jsonb_build_object('reused',true);
  elsif (action='decline' and request_row.status='declined') or (action='cancel' and request_row.status='cancelled') then
    return doori_private.member_request_snapshot(actor)||jsonb_build_object('ok',true);
  end if;
  if request_row.status<>'pending' or request_row.expires_at<=clock_timestamp() then
    raise exception '이미 처리됐거나 만료된 요청이에요.';
  end if;
  if action in ('decline','cancel') then
    update doori_private.member_requests set status=case when action='decline' then 'declined' else 'cancelled' end,
      responded_at=clock_timestamp() where id=requested_id;
    return doori_private.member_request_snapshot(actor)||jsonb_build_object('ok',true);
  end if;

  -- Recheck after waiting for locks. A request itself never grants room access.
  if not doori_private.member_account_available(actor) or not doori_private.member_peer_available(peer) then
    raise exception using errcode='42501',message='지금은 이 요청을 수락할 수 없어요.';
  end if;
  select p.id into pid from doori_private.pairs p
    join doori_private.memberships mine on mine.pair_id=p.id and mine.user_id=actor
    join doori_private.memberships theirs on theirs.pair_id=p.id and theirs.user_id=peer
    where p.archived_at is null order by mine.joined_at,p.id limit 1 for update of p;
  reused:=pid is not null;
  if not reused then
    insert into doori_private.pairs default values returning id into pid;
    insert into doori_private.memberships(pair_id,user_id,slot,relation) values
      (pid,least(actor,peer),1,'연인'),(pid,greatest(actor,peer),2,'연인');
    insert into doori_private.records(pair_id,kind,id,rev,data) values
      (pid,'settings','settings',1,jsonb_build_object('start',(clock_timestamp() at time zone 'Asia/Seoul')::date::text,
        'motto','우리 둘만의 이야기 ♡')),
      (pid,'goal','goal',1,jsonb_build_object('title','우리의 목표','target',100000,'saved',0));
  else
    update doori_private.memberships set relation='연인',private_version=private_version+1
      where pair_id=pid and user_id in(actor,peer) and relation is distinct from '연인';
  end if;
  update doori_private.member_requests set status='accepted',responded_at=clock_timestamp(),pair_id=pid where id=requested_id;
  return doori_private.spaces_snapshot(actor,pid,false)||jsonb_build_object('reused',reused);
end $$;

create function public.doori_members(action text,payload jsonb default '{}')
returns jsonb language sql volatile security invoker set search_path='' as $$
  select doori_private.members_dispatch(action,payload)
$$;
revoke all on function doori_private.members_dispatch(text,jsonb),public.doori_members(text,jsonb)
  from public,anon,authenticated;
grant execute on function doori_private.members_dispatch(text,jsonb),public.doori_members(text,jsonb) to authenticated;

notify pgrst,'reload schema';
