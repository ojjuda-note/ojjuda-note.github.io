-- Owner-authorized November corrections: use the original 01:00 archive,
-- transfer the existing janggi coupon, and reclassify photo's coupon as archery.
-- No coupon is purchased, replaced or duplicated. Original rows stay in a
-- private reconciliation journal; ordinary sent awards remain immutable.
begin;
set local lock_timeout='5s';

create table if not exists ojjuda_rewards_internal.monthly_prize_reconciliations (
 reconciliation_key text primary key check(reconciliation_key='2026-11-one-am'),
 month_start date not null check(month_start=date '2026-11-01'),
 source_archive_digest text not null,
 reason text not null,
 before_state jsonb not null,
 after_state jsonb,
 reconciled_at timestamptz not null
);
create table if not exists ojjuda_rewards_internal.award_assignment_corrections (
 correction_key text primary key check(correction_key in('2026-11-janggi-recipient','2026-11-photo-to-archery')),
 reconciliation_key text not null references ojjuda_rewards_internal.monthly_prize_reconciliations(reconciliation_key),
 award_id uuid not null unique references ojjuda_rewards_internal.awards(id),
 authorized_transaction bigint not null,
 authorized_by name not null check(authorized_by='postgres'),
 source_archive_digest text not null,
 award_before jsonb not null,
 award_after jsonb not null,
 message_before jsonb not null,
 message_after jsonb not null,
 delivery_before jsonb not null,
 delivery_after jsonb not null,
 read_markers jsonb not null,
 corrected_at timestamptz not null,
 check(award_before->>'id'=award_id::text and award_after->>'id'=award_id::text)
);
alter table ojjuda_rewards_internal.monthly_prize_reconciliations enable row level security;
alter table ojjuda_rewards_internal.award_assignment_corrections enable row level security;
revoke all on ojjuda_rewards_internal.monthly_prize_reconciliations,
 ojjuda_rewards_internal.award_assignment_corrections from public,anon,authenticated,service_role;

create or replace function ojjuda_rewards_internal.protect_prize_correction_journal()
returns trigger language plpgsql set search_path=pg_catalog as $$
begin
 if tg_op='UPDATE' and tg_table_name='monthly_prize_reconciliations' then
  if current_user='postgres' and old.after_state is null and new.after_state is not null
   and (to_jsonb(new)-'after_state')=(to_jsonb(old)-'after_state') then return new;end if;
 end if;
 raise exception 'prize_correction_journal_is_immutable';
end;$$;
revoke all on function ojjuda_rewards_internal.protect_prize_correction_journal() from public,anon,authenticated,service_role;
create or replace trigger protect_monthly_prize_reconciliation
 before update or delete on ojjuda_rewards_internal.monthly_prize_reconciliations
 for each row execute function ojjuda_rewards_internal.protect_prize_correction_journal();
create or replace trigger protect_award_assignment_correction
 before update or delete on ojjuda_rewards_internal.award_assignment_corrections
 for each row execute function ojjuda_rewards_internal.protect_prize_correction_journal();

create or replace function ojjuda_rewards_internal.guard_award()
returns trigger language plpgsql set search_path=pg_catalog as $$
declare reason text; current_phone text;
begin
 if tg_op='UPDATE' and old.status='sent' then
  if new.recipient_id is null and old.recipient_id is not null
    and (to_jsonb(new)-'recipient_id')=(to_jsonb(old)-'recipient_id') then return new; end if;
  if new is distinct from old and not (
   current_user='postgres'
   and old.kind='monthly_game' and old.month_start=date '2026-11-01'
   and old.delivery_channel='private_message' and new.status='sent'
   and exists(
    select 1 from ojjuda_rewards_internal.award_assignment_corrections c
    join ojjuda_ranking_internal.archives ar on ar.month_start=old.month_start
    where c.award_id=old.id and c.authorized_transaction=txid_current()
     and c.authorized_by=current_user and c.award_before=to_jsonb(old) and c.award_after=to_jsonb(new)
     and c.source_archive_digest=md5(to_jsonb(ar)::text)
     and (ar.winners->new.game->>'_userId')::uuid=new.recipient_id
     and (
      (c.correction_key='2026-11-janggi-recipient' and old.game='janggi' and new.game='janggi'
       and old.recipient_id<>new.recipient_id
       and (to_jsonb(new)-array['recipient_id','recipient_phone_hash','sent_at','status_reason'])
         =(to_jsonb(old)-array['recipient_id','recipient_phone_hash','sent_at','status_reason']))
      or (c.correction_key='2026-11-photo-to-archery' and old.game='photo_ttang' and new.game='archery'
       and old.recipient_id=new.recipient_id and new.award_key='monthly:2026-11-01:archery'
       and (to_jsonb(new)-array['game','award_key','status_reason'])
         =(to_jsonb(old)-array['game','award_key','status_reason']))
     )
   )
  ) then raise exception 'sent_award_is_immutable'; end if;
 end if;
 -- The existing recipient, phone and delivered-message checks still apply to
 -- the narrowly journaled correction. No caller-controlled bypass flag exists.
 if new.status in('ready','sending','sent') then
  reason:=ojjuda_rewards_internal.exclusion_reason(new.recipient_id);
  if reason is not null then raise exception 'reward_recipient_excluded: %',reason; end if;
  select ojjuda_rewards_internal.phone_hash(phone_number) into current_phone
   from ojjuda_account_internal.member_identity where user_id=new.recipient_id;
  if current_phone is distinct from new.recipient_phone_hash then raise exception 'reward_phone_changed'; end if;
  if new.delivery_channel='private_message' then
   if new.kind<>'monthly_game' or new.status<>'sent' or not exists(
    select 1 from ojjuda_rewards_internal.coupon_deliveries c
     join ojjuda_note_internal.friend_messages m on m.id=c.message_id
     where c.award_id=new.id and m.recipient_id=new.recipient_id and m.sender_id=c.sender_id
      and new.provider_receipt='message:'||m.id::text
   ) then raise exception 'reward_coupon_receipt_required'; end if;
  elsif not exists(select 1 from ojjuda_rewards_internal.policy where dispatch_enabled and provider_status='connected') then
   raise exception 'reward_provider_not_connected';
  end if;
 end if;
 return new;
end;$$;

do $reconcile$
declare
 v_month constant date:=date '2026-11-01';
 v_key constant text:='2026-11-one-am';
 v_at timestamptz:=clock_timestamp();
 v_archive ojjuda_ranking_internal.archives%rowtype;
 v_cfg ojjuda_rewards_internal.policy%rowtype;
 v_old ojjuda_rewards_internal.awards%rowtype;
 v_new ojjuda_rewards_internal.awards%rowtype;
 v_message ojjuda_note_internal.friend_messages%rowtype;
 v_next_message ojjuda_note_internal.friend_messages%rowtype;
 v_delivery ojjuda_rewards_internal.coupon_deliveries%rowtype;
 v_next_delivery ojjuda_rewards_internal.coupon_deliveries%rowtype;
 v_winner record;v_change record;v_target uuid;v_award uuid;v_phone text;v_why text;
 v_before jsonb;v_after jsonb;v_digest text;v_reads jsonb;v_existing_status text;
begin
 if current_user<>'postgres' then raise exception 'database_owner_required' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('ojjuda-monthly-game-rewards',0));
 perform pg_advisory_xact_lock(hashtextextended('ojjuda-game-monthly-archive',0));
 if exists(select 1 from ojjuda_rewards_internal.monthly_prize_reconciliations
   where reconciliation_key=v_key and after_state is not null) then return;end if;
 if exists(select 1 from ojjuda_rewards_internal.monthly_prize_reconciliations where reconciliation_key=v_key) then
  raise exception 'incomplete_prize_reconciliation';
 end if;
 lock table ojjuda_rewards_internal.awards,ojjuda_rewards_internal.monthly_results,
  ojjuda_rewards_internal.coupon_deliveries,ojjuda_note_internal.friend_messages,
  ojjuda_note_internal.world_notification_reads in share row exclusive mode;
 select * into strict v_archive from ojjuda_ranking_internal.archives where month_start=v_month for share;
 select * into strict v_cfg from ojjuda_rewards_internal.policy where singleton for share;
 v_digest:=md5(to_jsonb(v_archive)::text);
 if v_archive.starts_at<>timestamptz '2026-10-31 16:00Z'
   or v_archive.ends_at<>timestamptz '2026-11-30 16:00Z'
   or ojjuda_ranking_internal.month_start(v_month)<>v_archive.starts_at
   or ojjuda_ranking_internal.month_start(date '2026-12-01')<>v_archive.ends_at
   or (select count(*) from jsonb_each(v_archive.winners))<>26
   or (select array_agg(x.key order by x.key) from jsonb_each(v_archive.winners) x)
     is distinct from (select array_agg(g.game order by g.game) from unnest(ojjuda_ranking_internal.catalog()) g(game))
   or (v_archive.winners->'janggi'->>'nick') is distinct from '민준이바보'
   or (v_archive.winners->'janggi'->>'score')::bigint is distinct from 9::bigint
   or (v_archive.winners->'archery'->>'nick') is distinct from '쥬아'
   or (v_archive.winners->'archery'->>'score')::bigint is distinct from 21::bigint
   or (v_archive.winners->'photo_ttang'->>'nick') is distinct from '짭잘한 바다'
   or (v_archive.winners->'photo_ttang'->>'score')::bigint is distinct from 20::bigint then
  raise exception 'original_one_am_archive_required';
 end if;
 if (select count(*) from ojjuda_rewards_internal.monthly_results where month_start=v_month)<>18
   or (select count(*) from ojjuda_rewards_internal.awards where kind='monthly_game' and month_start=v_month)<>14
   or (select count(*) from ojjuda_rewards_internal.awards where kind='monthly_game' and month_start=v_month and status='sent' and delivery_channel='private_message')<>14
   or exists(select 1 from ojjuda_rewards_internal.awards where month_start=v_month and game in('archery','bang','chacha_rush','solitaire','sacheonseong','yut')) then
  raise exception 'november_prize_ledger_changed';
 end if;
 if exists(select 1 from (values('한글'),('민준이바보'),('쥬아')) n(nickname)
   where (select count(*) from public.profiles p where p.nickname=n.nickname)<>1) then
  raise exception 'prize_recipient_identity_ambiguous';
 end if;
 select jsonb_build_object(
  'results',(select jsonb_agg(to_jsonb(r) order by game) from ojjuda_rewards_internal.monthly_results r where month_start=v_month),
  'awards',(select jsonb_agg(to_jsonb(a) order by game) from ojjuda_rewards_internal.awards a where kind='monthly_game' and month_start=v_month),
  'deliveries',(select jsonb_agg(to_jsonb(d) order by a.game) from ojjuda_rewards_internal.coupon_deliveries d join ojjuda_rewards_internal.awards a on a.id=d.award_id where a.kind='monthly_game' and a.month_start=v_month),
  'messages',(select jsonb_agg(to_jsonb(m) order by a.game) from ojjuda_note_internal.friend_messages m join ojjuda_rewards_internal.coupon_deliveries d on d.message_id=m.id join ojjuda_rewards_internal.awards a on a.id=d.award_id where a.kind='monthly_game' and a.month_start=v_month),
  'policy_digest',md5(to_jsonb(v_cfg)::text)
 ) into v_before;
 if jsonb_array_length(v_before->'deliveries')<>14 or jsonb_array_length(v_before->'messages')<>14 then
  raise exception 'november_coupon_receipt_incomplete';
 end if;
 insert into ojjuda_rewards_internal.monthly_prize_reconciliations
  (reconciliation_key,month_start,source_archive_digest,reason,before_state,reconciled_at)
 values(v_key,v_month,v_digest,'Owner requested 01:00 rankings, janggi recipient transfer, and photo coupon reclassification',v_before,v_at);

 for v_change in select * from (values
  ('janggi','janggi','한글','민준이바보','장기','2026-11-janggi-recipient'),
  ('photo_ttang','archery','쥬아','쥬아','바람의 궁수','2026-11-photo-to-archery')
 ) x(old_game,new_game,old_nick,new_nick,game_label,correction_key)
 loop
  select * into strict v_old from ojjuda_rewards_internal.awards
   where kind='monthly_game' and month_start=v_month and game=v_change.old_game for update;
  select * into strict v_delivery from ojjuda_rewards_internal.coupon_deliveries where award_id=v_old.id for update;
  select * into strict v_message from ojjuda_note_internal.friend_messages where id=v_delivery.message_id for update;
  v_target:=(v_archive.winners->v_change.new_game->>'_userId')::uuid;
  if not exists(select 1 from public.profiles where id=v_old.recipient_id and nickname=v_change.old_nick)
   or not exists(select 1 from public.profiles where id=v_target and nickname=v_change.new_nick)
   or not exists(select 1 from ojjuda_rewards_internal.monthly_results r where r.month_start=v_month
     and r.game=v_change.old_game and r.award_id=v_old.id and r.winner_id=v_old.recipient_id and r.reason='sent')
   or v_old.award_key<>'monthly:2026-11-01:'||v_change.old_game
   or v_message.recipient_id<>v_old.recipient_id or v_message.sender_id<>v_delivery.sender_id
   or v_old.provider_receipt<>'message:'||v_message.id::text
   or v_old.amount<>v_cfg.monthly_amount or v_delivery.expires_on<(v_at at time zone 'Asia/Seoul')::date
   or ojjuda_rewards_internal.exclusion_reason(v_target) is not null
   or exists(select 1 from ojjuda_account_deletion.requests where user_id=v_target)
   or exists(select 1 from public.blocks where (blocker=v_delivery.sender_id and blocked=v_target) or (blocker=v_target and blocked=v_delivery.sender_id))
   or exists(select 1 from ojjuda_note_internal.blocks where (blocker_id=v_delivery.sender_id and blocked_id=v_target) or (blocker_id=v_target and blocked_id=v_delivery.sender_id)) then
   raise exception 'prize_reassignment_precondition_failed';
  end if;
  select ojjuda_rewards_internal.phone_hash(phone_number) into strict v_phone
   from ojjuda_account_internal.member_identity where user_id=v_target for share;
  if v_phone is null then raise exception 'reward_recipient_missing_phone';end if;
  v_new:=v_old;v_next_message:=v_message;v_next_delivery:=v_delivery;
  v_new.recipient_id:=v_target;v_new.recipient_phone_hash:=v_phone;
  v_new.game:=v_change.new_game;v_new.award_key:='monthly:2026-11-01:'||v_change.new_game;
  v_new.status_reason:='owner_authorized_assignment_correction';
  v_next_message.recipient_id:=v_target;v_next_message.app:='agit';
  v_next_message.body:=to_char(v_month,'YYYY년 MM월')||' '||v_change.game_label||' 1위를 축하합니다!'||E'\n'
   ||v_delivery.title||E'\n사용기한: '||to_char(v_delivery.expires_on,'YYYY-MM-DD')
   ||E'\n기프티콘 확인: https://ojjuda.kr/gift.html?id='||v_old.id::text;
  if v_change.old_game='janggi' then
   v_new.sent_at:=v_at;v_next_delivery.delivered_at:=v_at;v_next_message.created_at:=v_at;
  end if;
  select coalesce(jsonb_agg(to_jsonb(r) order by user_id),'[]'::jsonb) into v_reads
   from ojjuda_note_internal.world_notification_reads r where event_id='world:message:'||v_message.id::text;
  insert into ojjuda_rewards_internal.award_assignment_corrections
   (correction_key,reconciliation_key,award_id,authorized_transaction,authorized_by,source_archive_digest,
    award_before,award_after,message_before,message_after,delivery_before,delivery_after,read_markers,corrected_at)
  values(v_change.correction_key,v_key,v_old.id,txid_current(),current_user,v_digest,
   to_jsonb(v_old),to_jsonb(v_new),to_jsonb(v_message),to_jsonb(v_next_message),
   to_jsonb(v_delivery),to_jsonb(v_next_delivery),v_reads,v_at);
  update ojjuda_note_internal.friend_messages set recipient_id=v_next_message.recipient_id,
   app=v_next_message.app,body=v_next_message.body,created_at=v_next_message.created_at where id=v_message.id;
  update ojjuda_rewards_internal.coupon_deliveries set delivered_at=v_next_delivery.delivered_at where award_id=v_old.id;
  update ojjuda_rewards_internal.awards set recipient_id=v_new.recipient_id,recipient_phone_hash=v_new.recipient_phone_hash,
   game=v_new.game,award_key=v_new.award_key,status_reason=v_new.status_reason,sent_at=v_new.sent_at where id=v_old.id;
  if v_change.old_game='janggi' then
   delete from ojjuda_note_internal.world_notification_reads
    where user_id=v_old.recipient_id and event_id='world:message:'||v_message.id::text;
  end if;
  if not exists(select 1 from ojjuda_note_internal.friend_messages m where m.id=v_message.id and to_jsonb(m)=to_jsonb(v_next_message))
   or not exists(select 1 from ojjuda_rewards_internal.coupon_deliveries d where d.award_id=v_old.id and to_jsonb(d)=to_jsonb(v_next_delivery)) then
   raise exception 'corrected_coupon_message_mismatch';
  end if;
 end loop;

 -- Reconcile every result from the same original archive. Five missing prizes
 -- become awaiting_coupon only; no message, coupon or provider call is created.
 for v_winner in select x.key as game,(x.value->>'_userId')::uuid as user_id,
  x.value->>'nick' as nickname,(x.value->>'score')::bigint as score
  from jsonb_each(v_archive.winners) x order by x.key
 loop
  if v_winner.user_id is null or v_winner.score is null or v_winner.score<=0 then raise exception 'incomplete_original_winner';end if;
  v_why:=ojjuda_rewards_internal.exclusion_reason(v_winner.user_id);
  v_award:=null;v_existing_status:=null;
  select id,status into v_award,v_existing_status from ojjuda_rewards_internal.awards
   where kind='monthly_game' and month_start=v_month and game=v_winner.game;
  if v_award is not null then
   if v_why is not null or v_existing_status<>'sent' or not exists(
    select 1 from ojjuda_rewards_internal.awards where id=v_award and recipient_id=v_winner.user_id
     and amount=v_cfg.monthly_amount and delivery_channel='private_message') then
    raise exception 'sent_prize_original_winner_mismatch';
   end if;
   v_why:='sent';
  elsif v_why is null then
   if v_winner.game not in('bang','chacha_rush','solitaire','sacheonseong','yut') then
    raise exception 'unexpected_unpaid_game';
   end if;
   select ojjuda_rewards_internal.phone_hash(phone_number) into strict v_phone
    from ojjuda_account_internal.member_identity where user_id=v_winner.user_id for share;
   if v_phone is null then raise exception 'reward_recipient_missing_phone';end if;
   insert into ojjuda_rewards_internal.awards
    (award_key,kind,recipient_id,recipient_phone_hash,amount,game,month_start,status,status_reason,delivery_channel)
   values('monthly:2026-11-01:'||v_winner.game,'monthly_game',v_winner.user_id,v_phone,v_cfg.monthly_amount,
    v_winner.game,v_month,'awaiting_coupon','coupon_upload_required','private_message') returning id into v_award;
   v_why:='awaiting_coupon';
  end if;
  insert into ojjuda_rewards_internal.monthly_results
   (month_start,game,winner_id,winner_label,score,captured_at,award_id,reason)
  values(v_month,v_winner.game,v_winner.user_id,v_winner.nickname,v_winner.score,v_archive.captured_at,v_award,v_why)
  on conflict(month_start,game) do update set winner_id=excluded.winner_id,winner_label=excluded.winner_label,
   score=excluded.score,captured_at=excluded.captured_at,award_id=excluded.award_id,reason=excluded.reason;
 end loop;
 if (select count(*) from ojjuda_rewards_internal.monthly_results where month_start=v_month)<>26
  or (select count(*) from ojjuda_rewards_internal.monthly_results where month_start=v_month and reason='sent')<>14
  or (select count(*) from ojjuda_rewards_internal.monthly_results where month_start=v_month and reason='awaiting_coupon')<>5
  or (select count(*) from ojjuda_rewards_internal.monthly_results where month_start=v_month and reason='admin_excluded')<>7
  or (select count(*) from ojjuda_rewards_internal.awards where kind='monthly_game' and month_start=v_month)<>19
  or (select count(*) from ojjuda_rewards_internal.coupon_deliveries d join ojjuda_rewards_internal.awards a on a.id=d.award_id where a.kind='monthly_game' and a.month_start=v_month)<>14
  or (select md5(to_jsonb(a)::text) from ojjuda_ranking_internal.archives a where month_start=v_month)<>v_digest then
  raise exception 'november_prize_reconciliation_incomplete';
 end if;
 select jsonb_build_object(
  'results',(select jsonb_agg(to_jsonb(r) order by game) from ojjuda_rewards_internal.monthly_results r where month_start=v_month),
  'awards',(select jsonb_agg(to_jsonb(a) order by game) from ojjuda_rewards_internal.awards a where kind='monthly_game' and month_start=v_month),
  'deliveries',(select jsonb_agg(to_jsonb(d) order by a.game) from ojjuda_rewards_internal.coupon_deliveries d join ojjuda_rewards_internal.awards a on a.id=d.award_id where a.kind='monthly_game' and a.month_start=v_month),
  'messages',(select jsonb_agg(to_jsonb(m) order by a.game) from ojjuda_note_internal.friend_messages m join ojjuda_rewards_internal.coupon_deliveries d on d.message_id=m.id join ojjuda_rewards_internal.awards a on a.id=d.award_id where a.kind='monthly_game' and a.month_start=v_month),
  'policy_digest',(select md5(to_jsonb(p)::text) from ojjuda_rewards_internal.policy p where singleton)
 ) into v_after;
 if v_after->>'policy_digest'<>v_before->>'policy_digest' then raise exception 'reward_policy_changed';end if;
 update ojjuda_rewards_internal.monthly_prize_reconciliations set after_state=v_after where reconciliation_key=v_key;
end;
$reconcile$;
commit;
