const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createFixture, definition, id, migration} = require('./notification-app-isolation-fixture.cjs');

const root = path.join(__dirname, '../..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const core = read('supabase/scripts/rewards/rewards_core.sql');
const delivery = read('supabase/scripts/rewards/rewards_message_delivery.sql');
const ranking = read('supabase/migrations/20261031085535_monthly_game_rankings_archive.sql');
const table = (source, schema, name) => {
  const sql = source.match(new RegExp('create table ' + schema + '\\.' + name + ' \\([\\s\\S]*?\\n\\);'))?.[0];
  assert.ok(sql, 'real schema for ' + schema + '.' + name);
  return sql;
};
const winners = {
  archery:['쥬아',21], bang:['쥬아',2], billiards:['쥬아',2], breakout:['ojjuda',2740],
  chacha_rush:['쥬아',58619], chess:['짭잘한 바다',1], janggi:['민준이바보',9], matgo:['ojjuda',44800],
  mines:['쥬아',1750088487], mole:['쥬아',1500004223], onecard:['ojjuda',1], photo_ttang:['짭잘한 바다',20],
  poker:['smile',13062], roulette:['ojjuda',29700], runner:['쥬아',12997], sacheonseong:['smile',1999335417],
  saetbyeol:['밤빵',65244], screw_box:['lje218',13073], screw_flat:['쥬아',6510], solitaire:['쥬아',299999790],
  spot:['smile',152], stacker:['쥬아',49], tank:['밤빵',19], tour:['밤빵',2], ttang:['ojjuda',2], yut:['lje218',7]
};

// Local synthetic identities and coupon paths only. The historical game/score
// shape reproduces the two wrong links and the five remaining unissued prizes.
async function createRewardFixture(t) {
  const f = await createFixture();
  const {db, value, member, viewer, peer, outsider, admin} = f;
  t.after(() => db.close());
  await db.exec(migration('_notification_app_isolation.sql'));
  const users = {'쥬아':viewer,'한글':peer,'민준이바보':outsider,'ojjuda':admin,
    '짭잘한 바다':id(5),'smile':id(6),'lje218':id(7),'밤빵':id(8),'나야':id(9)};
  await db.exec(`
    create schema ojjuda_account_internal; create schema ojjuda_account_deletion;
    create schema ojjuda_ranking_internal; create schema storage;
    alter table auth.users add column email_confirmed_at timestamptz default '2026-01-01T00:00Z';
    alter table auth.users add column is_anonymous boolean default false;
    create table public.app_admins(user_id uuid primary key);
    create table public.user_private(user_id uuid primary key,banned_until timestamptz);
    create table ojjuda_account_internal.member_identity(user_id uuid primary key,phone_number text);
    create table ojjuda_account_deletion.requests(user_id uuid primary key,requested_at timestamptz default now());
    create function ojjuda_account_deletion.pending() returns boolean language sql stable security definer set search_path='' as $$
      select exists(select 1 from ojjuda_account_deletion.requests where user_id=auth.uid())$$;
    ${table(core, 'ojjuda_rewards_internal', 'policy')}
    ${table(core, 'ojjuda_rewards_internal', 'excluded_users')}
    ${table(core, 'ojjuda_rewards_internal', 'excluded_phones')}
    ${table(core, 'ojjuda_rewards_internal', 'awards')}
    ${table(core, 'ojjuda_rewards_internal', 'monthly_results')}
    insert into ojjuda_rewards_internal.policy(starts_at) values('2026-10-22T07:48:23Z');
    ${definition(core, 'ojjuda_rewards_internal.phone_hash')}
    ${read('supabase/migrations/20261031161559_reward_coupon_recipient_eligibility.sql')}
    ${definition(ranking, 'ojjuda_ranking_internal.month_key')}
    ${definition(ranking, 'ojjuda_ranking_internal.month_start')}
    create function ojjuda_ranking_internal.catalog() returns text[] language sql immutable as $$
      select array[${Object.keys(winners).map(x => "'" + x + "'").join(',')}]::text[]$$;
    ${table(ranking, 'ojjuda_ranking_internal', 'archives')}
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text,owner_id text,
      metadata jsonb default '{"size":100,"mimetype":"image/png"}');
    create function storage.allow_any_operation(text[]) returns boolean language sql stable as $$
      select coalesce(current_setting('fixture.storage_operation',true),'object.get_authenticated')=any($1)$$;
    alter table storage.objects enable row level security;
    grant usage on schema storage,ojjuda_rewards_internal to authenticated;
    grant select on storage.objects to authenticated;
  `);
  await db.exec(delivery.slice(0, delivery.indexOf('create function ojjuda_rewards_internal.active_admin()')));
  for (const name of ['active_admin','coupon_upload_allowed','coupon_read_allowed','coupon_delete_allowed','guard_award','get_coupon']) {
    await db.exec(definition(delivery, 'ojjuda_rewards_internal.' + name));
  }
  await db.exec(definition(delivery, 'public.my_reward_coupon'));
  await db.exec(delivery.slice(delivery.indexOf('insert into storage.buckets'), delivery.indexOf('create or replace function ojjuda_rewards_internal.guard_award')));
  await db.exec(`
    create trigger reward_send_guard before insert or update on ojjuda_rewards_internal.awards
      for each row execute function ojjuda_rewards_internal.guard_award();
    alter table ojjuda_rewards_internal.awards enable row level security;
    alter table ojjuda_rewards_internal.monthly_results enable row level security;
    revoke all on ojjuda_rewards_internal.awards,ojjuda_rewards_internal.monthly_results from public,anon,authenticated,service_role;
    revoke all on function ojjuda_rewards_internal.exclusion_reason(uuid),ojjuda_rewards_internal.phone_hash(text),
      ojjuda_rewards_internal.guard_award() from public,anon,authenticated,service_role;
    revoke all on function public.my_reward_coupon(uuid),ojjuda_rewards_internal.get_coupon(uuid),
      ojjuda_rewards_internal.coupon_read_allowed(text) from public,anon;
    grant execute on function public.my_reward_coupon(uuid),ojjuda_rewards_internal.get_coupon(uuid),
      ojjuda_rewards_internal.coupon_read_allowed(text) to authenticated;
  `);
  for (const [index,[name,user]] of Object.entries(users).entries()) {
    await db.query('insert into auth.users(id) values($1) on conflict do nothing',[user]);
    await db.query('insert into public.profiles(id,nickname) values($1,$2) on conflict(id) do update set nickname=excluded.nickname',[user,name]);
    await db.query('insert into ojjuda_account_internal.member_identity values($1,$2)',[user,'010'+String(index+1).padStart(8,'0')]);
  }
  await db.query('insert into public.app_admins values($1)',[admin]);
  await db.query("insert into ojjuda_rewards_internal.excluded_users values($1,'owner_account_excluded_by_request',now()),($2,'owner_account_excluded_by_request',now())",[users['짭잘한 바다'],users['나야']]);
  const frozen = Object.fromEntries(Object.entries(winners).map(([game,[nick,score]]) => [game,{nick,score,_userId:users[nick],source:'original_archive'}]));
  await db.query(`insert into ojjuda_ranking_internal.archives
    (month_start,starts_at,ends_at,captured_at,winners,has_records) values
    ('2026-11-01','2026-10-31T16:00Z','2026-11-30T16:00Z','2026-11-30T16:00:01.974993Z',$1,true),
    ('2026-10-01','2026-09-30T16:00Z','2026-10-31T16:00Z','2026-10-31T16:00:01Z',$1,true)`,[frozen]);
  const awards = {}, messages = {}, paths = {};
  let next = 100;
  async function seed(month,game,nick,score,status) {
    const recipient = users[nick] || null, award = status ? id(next++) : null;
    const message = status === 'sent' ? id(next++) : null;
    const at = month === '2026-11-01' ? (game === 'photo_ttang' ? '2026-11-30T16:06:22.591901Z' : '2026-11-30T16:06:21.287403Z') : '2026-10-31T16:06:00Z';
    if (award) {
      await db.query(`insert into ojjuda_rewards_internal.awards
        (id,award_key,kind,recipient_id,recipient_phone_hash,amount,game,month_start,status)
        select $1,'monthly:'||$2||':'||$3,'monthly_game',$4,ojjuda_rewards_internal.phone_hash(phone_number),5000,$3,$2::date,$5
        from ojjuda_account_internal.member_identity where user_id=$4`,[award,month,game,recipient,status === 'sent' ? 'awaiting_coupon' : status]);
      if (message) {
        const object = admin+'/'+award+'/'+id(999)+'.png';
        await db.query(`insert into ojjuda_note_internal.friend_messages(id,sender_id,recipient_id,body,request_id,created_at,app)
          values($1,$2,$3,$4,$5,$6,'legacy')`,[message,admin,recipient,'2026년 11월 게임 순위 1위를 축하합니다!\n기프티콘 확인: https://ojjuda.kr/gift.html?id='+award,award,at]);
        await db.query(`insert into ojjuda_rewards_internal.coupon_deliveries
          (award_id,sender_id,storage_path,coupon_fingerprint,title,expires_on,message_id,delivered_at)
          values($1,$2,$3,$4,'편의점 상품권 5,000원','2027-12-02',$5,$6)`,[award,admin,object,'synthetic-fingerprint-'+award,message,at]);
        await db.query("insert into storage.objects(bucket_id,name,owner_id) values('reward-coupons',$1,$2)",[object,admin]);
        await db.query(`update ojjuda_rewards_internal.awards set status='sent',delivery_channel='private_message',sent_at=$2,
          provider_receipt='message:'||$3::text,status_reason='coupon_delivered' where id=$1`,[award,at,message]);
        if(month === '2026-11-01') { awards[game]=award; messages[game]=message; paths[game]=object; }
      }
    }
    await db.query(`insert into ojjuda_rewards_internal.monthly_results values($1,$2,$3,$4,$5,$6,$7,$8)`,[
      month,game,recipient,nick,score,month === '2026-11-01' ? '2026-11-30T14:59:00Z' : '2026-10-31T14:59:00Z',award,
      status === 'sent' ? 'sent' : nick === '손님' ? 'not_a_member' : 'admin_excluded']);
  }
  const missing = new Set(['archery','bang','chacha_rush','onecard','roulette','sacheonseong','solitaire','yut']);
  for (const [game,[nick,score]] of Object.entries(winners)) {
    if(missing.has(game)) continue;
    const excluded = ['ojjuda','짭잘한 바다'].includes(nick) && game !== 'photo_ttang';
    await seed('2026-11-01',game,game === 'janggi' ? '한글' : game === 'photo_ttang' ? '쥬아' : nick,
      game === 'janggi' ? 1 : game === 'photo_ttang' ? 18 : score, excluded ? null : 'sent');
  }
  const october = [
    ['billiards','나야',1,'blocked'],['breakout','밤빵',2610,'sent'],['chess','ojjuda',1,null],
    ['janggi','민준이바보',1,'sent'],['matgo','ojjuda',104000,null],['mines','ojjuda',39976,null],
    ['mole','나야',73,'blocked'],['photo_ttang','ojjuda',20,null],['poker','ojjuda',6770,null],
    ['runner','ojjuda',3821,null],['saetbyeol','ojjuda',12280,null],['screw_box','손님',2094,null],
    ['screw_flat','ojjuda',290,null],['spot','smile',27,'sent'],['stacker','ojjuda',33,null]
  ];
  for(const row of october) await seed('2026-10-01',...row);
  await db.query(`insert into ojjuda_note_internal.world_notification_reads(user_id,event_id,event_created_at,read_at)
    select recipient_id,'world:message:'||id::text,created_at,'2026-12-01T01:48:28.179Z'
    from ojjuda_note_internal.friend_messages where id=$1`,[messages.photo_ttang]);
  const snapshot = () => value(`select jsonb_build_object(
    'awards',(select jsonb_agg(to_jsonb(x) order by award_key) from ojjuda_rewards_internal.awards x),
    'results',(select jsonb_agg(to_jsonb(x) order by month_start,game) from ojjuda_rewards_internal.monthly_results x),
    'deliveries',(select jsonb_agg(to_jsonb(x) order by award_id) from ojjuda_rewards_internal.coupon_deliveries x),
    'messages',(select jsonb_agg(to_jsonb(x) order by id) from ojjuda_note_internal.friend_messages x),
    'reads',(select coalesce(jsonb_agg(to_jsonb(x) order by user_id,event_id),'[]'::jsonb) from ojjuda_note_internal.world_notification_reads x),
    'archives',(select jsonb_agg(to_jsonb(x) order by month_start) from ojjuda_ranking_internal.archives x)
    ) as value`);
  assert.equal(await value('select count(*)::int value from ojjuda_rewards_internal.monthly_results'),33);
  assert.equal(await value('select count(*)::int value from ojjuda_rewards_internal.awards'),19);
  assert.equal(await value('select count(*)::int value from ojjuda_rewards_internal.coupon_deliveries'),17);
  const inbox = (who,app) => member(who,'select public.list_app_notifications($1::text,100,null,null) value',[app]);
  return {...f,users,awards,messages,paths,frozen,snapshot,inbox,winners};
}

module.exports = {createRewardFixture,definition,id,read};
