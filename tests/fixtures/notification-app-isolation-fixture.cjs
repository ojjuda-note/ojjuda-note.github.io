const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {PGlite} = require('@electric-sql/pglite');

const migrations = path.join(__dirname, '../../supabase/migrations');
const read = name => fs.readFileSync(path.join(migrations, name), 'utf8');
const migration = suffix => {
  const names = fs.readdirSync(migrations).filter(name => name.endsWith(suffix));
  assert.equal(names.length, 1, `one migration ending in ${suffix}`);
  return read(names[0]);
};
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const definition = (source, name) => {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const start = source.search(new RegExp('create(?: or replace)? function ' + escaped + '\\(', 'i'));
  assert.ok(start >= 0, `real function ${name}`);
  const text = source.slice(start), tag = text.match(/\bas\s+(\$[a-z_]*\$)/i)?.[1];
  assert.ok(tag, `function delimiter ${name}`);
  const end = text.indexOf(tag, text.indexOf(tag) + tag.length);
  assert.ok(end >= 0, `complete function ${name}`);
  return text.slice(0, end + tag.length) + ';';
};

// This fixture runs only in local WASM Postgres. Notification visibility,
// enrichment, read ledgers and app filters come from the real migrations.
// The unrelated game/group eligibility helpers use synthetic local answers.
async function createFixture() {
  const db = new PGlite();
  const [viewer, peer, outsider, admin] = [1, 2, 3, 4].map(id);
  const value = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.value;
  const member = async (who, sql, args = []) => {
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [who || '']);
    await db.exec('set role authenticated');
    try { return await value(sql, args); } finally { await db.exec('reset role'); }
  };
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema ojjuda_note; create schema ojjuda_note_internal;
    create schema ojjuda_arcade_internal; create schema ojjuda_rewards_internal;
    create schema ojjuda_groups_internal; create schema ojjuda_updates_internal;
    create table auth.users(id uuid primary key);
    create table public.profiles(id uuid primary key,nickname text);
    create table public.friendships(id text primary key default gen_random_uuid()::text,
      requester uuid not null,addressee uuid not null,status text not null default 'pending',
      created_at timestamptz not null default clock_timestamp(),accepted_at timestamptz);
    create unique index friendships_pair on public.friendships(least(requester,addressee),greatest(requester,addressee));
    create table public.blocks(blocker uuid,blocked uuid);
    create table ojjuda_note_internal.blocks(blocker_id uuid,blocked_id uuid);
    create table public.guestbook(id text,owner_id uuid,author_id uuid,hidden boolean,is_read boolean,created_at timestamptz);
    create table public.media(id text,user_id uuid);
    create table public.media_comments(id text,media_id text,author_id uuid,created_at timestamptz);
    create table ojjuda_note.cards(id uuid primary key,parent_id uuid,author_id uuid,kind text);
    create table ojjuda_note.reactions(card_id uuid,user_id uuid,kind text);
    create table ojjuda_note_internal.inquiries(id uuid primary key default gen_random_uuid(),user_id uuid,
      request_id uuid,body text,reply text default '',status text default 'open',created_at timestamptz default now(),
      updated_at timestamptz default now(),replied_by uuid,unique(user_id,request_id),
      constraint inquiries_body_check check(char_length(btrim(body)) between 1 and 2000),
      constraint inquiries_reply_check check(char_length(reply)<=2000));
    create table ojjuda_note_internal.notifications(id uuid primary key default gen_random_uuid(),
      recipient_id uuid,actor_id uuid,event_key text,kind text,card_id uuid,inquiry_id uuid,
      created_at timestamptz default clock_timestamp(),read_at timestamptz,unique(recipient_id,event_key));
    create table ojjuda_note_internal.moderation_actions(moderator_id uuid,subject_user_id uuid,action text,reason text,detail jsonb);
    create table public.arcade_friend_invites(id uuid,room_code text,sender_id uuid,recipient_id uuid,
      kind text,status text,created_at timestamptz,expires_at timestamptz);
    create table ojjuda_arcade_internal.drinking_rooms(code text,title text);
    create table ojjuda_rewards_internal.visit_gifts(user_id uuid,first_visit_ju integer,launch_ju integer,
      offered_at timestamptz,claimed_at timestamptz);
    create table ojjuda_groups_internal.invitations(id uuid,room_id uuid,sender_id uuid,recipient_id uuid,
      status text,created_at timestamptz);
    create table ojjuda_groups_internal.rooms(id uuid,name text,deleting boolean,owner_id uuid);
    create table ojjuda_groups_internal.members(room_id uuid,user_id uuid);
    create table ojjuda_updates_internal.daily_notices(report_date date primary key,items jsonb,available_at timestamptz);
    create table ojjuda_updates_internal.notice_reads(user_id uuid,report_date date,
      read_at timestamptz default clock_timestamp(),primary key(user_id,report_date));
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function public.is_admin() returns boolean language sql stable as $$select auth.uid()='${admin}'$$;
    create function public.is_banned(uuid) returns boolean language sql stable as $$select false$$;
    create function public.blocked_between(uuid,uuid) returns boolean language sql stable security definer set search_path='' as $$
      select exists(select from public.blocks b where (b.blocker=$1 and b.blocked=$2) or (b.blocker=$2 and b.blocked=$1))$$;
    create function public.is_friend(uuid,uuid) returns boolean language sql stable as $$
      select exists(select from public.friendships f where f.status='accepted'
        and least(f.requester,f.addressee)=least($1,$2) and greatest(f.requester,f.addressee)=greatest($1,$2))$$;
    create function public.mask_banned(text) returns text language sql immutable as $$select replace($1,'금칙어','❤️❤️')$$;
    create function ojjuda_note_internal.is_world_member() returns boolean language sql stable as
      $$select exists(select from auth.users where id=auth.uid())$$;
    create function ojjuda_note_internal.is_note_moderator() returns boolean language sql stable as $$select public.is_admin()$$;
    create function ojjuda_note_internal.notification_card_visible(uuid) returns boolean language sql stable as
      $$select exists(select from ojjuda_note.cards where id=$1)$$;
    create function ojjuda_arcade_internal.drinking_invitable_room(text,uuid,uuid) returns boolean language sql stable as $$select true$$;
    create function ojjuda_groups_internal.allowed() returns boolean language sql stable as $$select true$$;
    create function ojjuda_groups_internal.invitable_peer(uuid) returns boolean language sql stable as $$select true$$;
    create function ojjuda_note.list_retention_alerts()
      returns table(id uuid,card_id uuid,created_at timestamptz,archive_due_at timestamptz,read_at timestamptz)
      language sql stable as $$select null::uuid,null::uuid,null::timestamptz,null::timestamptz,null::timestamptz where false$$;
    grant usage on schema auth,ojjuda_note,ojjuda_note_internal to authenticated;
    insert into auth.users values('${viewer}'),('${peer}'),('${outsider}'),('${admin}');
    insert into public.profiles values('${viewer}','회원'),('${peer}','친구'),('${outsider}','다른 회원'),('${admin}','관리자');
  `);
  await db.exec(definition(read('20261116140954_park_guest_cards_and_calligraphy.sql'), 'ojjuda_note_internal.visible_notifications'));
  await db.exec('revoke all on function ojjuda_note_internal.visible_notifications(boolean) from public,anon,authenticated');
  const originals = JSON.parse(fs.readFileSync(path.join(__dirname, 'all-service-word-masking-legacy-functions.json'), 'utf8'));
  for (const name of ['submit_inquiry', 'admin_reply_inquiry']) {
    await db.exec(originals.find(row => row.name === name).definition);
  }
  for (const name of ['20260928065241_shared_app_notifications.sql', '20261020222420_friend_messages.sql',
    '20261031053059_notification_summary_and_retired_reads.sql', '20261106225332_app_daily_update_inbox.sql']) {
    await db.exec(read(name));
  }
  const gifts = read('20261113033650_configurable_first_visit_ju.sql');
  for (const name of ['ojjuda_note_internal.visible_app_notifications', 'ojjuda_note_internal.list_app_notifications']) {
    await db.exec(definition(gifts, name));
  }
  await db.exec(read('20261115025215_drinking_friend_invite_inbox.sql'));
  await db.exec(read('20261127010333_app_scoped_notifications.sql'));

  const masking = read('20261119051724_all_service_word_rules.sql');
  const triggerStart = masking.indexOf('-- BEGIN changed member text trigger');
  await db.exec(masking.slice(triggerStart, masking.indexOf('create trigger shared_word_mask', triggerStart)));
  for (const table of ['friend_messages', 'inquiries']) await db.exec(
    `create trigger shared_word_mask before insert or update of ${table === 'inquiries' ? 'body,reply' : 'body'}
      on ojjuda_note_internal.${table} for each row execute function ojjuda_note_internal.mask_member_text('',${table === 'inquiries' ? "'body','reply'" : "'body'"});`
  );
  for (const name of ['send_friend_message', 'submit_inquiry', 'admin_reply_inquiry']) {
    const start = masking.indexOf('-- BEGIN patch ojjuda_note_internal.' + name);
    await db.exec(masking.slice(start, masking.indexOf('-- END patch ojjuda_note_internal.' + name, start)));
  }
  for (const table of ['friend_messages', 'inquiries']) {
    for (const sql of [...masking.matchAll(/do \$constraint\$[\s\S]*?\$constraint\$;/gi)].map(match => match[0])) {
      if (sql.includes(`conrelid='ojjuda_note_internal.${table}'::regclass`)) await db.exec(sql);
    }
  }
  await db.exec(migration('_friend_message_app_isolation.sql'));
  const snapshot = JSON.parse(fs.readFileSync(path.join(__dirname, 'notification-app-isolation-legacy-functions.json'), 'utf8'));
  for (const row of snapshot.functions.filter(row => row.schema !== 'ojjuda_note')) await db.exec(row.definition);
  for (const row of snapshot.functions.filter(row => row.schema === 'ojjuda_note')) await db.exec(row.definition);
  await db.exec(`
    create trigger note_inquiry_notification after update of reply on ojjuda_note_internal.inquiries
      for each row execute function ojjuda_note_internal.notify_inquiry_reply();
    alter table public.friendships enable row level security;
    grant select,insert,delete on public.friendships to authenticated;
    alter table ojjuda_note_internal.inquiries enable row level security;
    alter table ojjuda_note_internal.notifications enable row level security;
    revoke all on ojjuda_note_internal.inquiries,ojjuda_note_internal.notifications from public,anon,authenticated;
  `);
  for (const policy of snapshot.friendship_policies) {
    await db.exec(`create policy ${policy.policyname} on public.friendships for ${policy.cmd} to authenticated
      ${policy.qual ? 'using (' + policy.qual + ')' : ''} ${policy.with_check ? 'with check (' + policy.with_check + ')' : ''}`);
  }
  for (const row of snapshot.functions) {
    const signature = `${row.schema}.${row.name}(${row.args})`;
    await db.exec(`revoke all on function ${signature} from public,anon,authenticated;`);
    if (row.name !== 'notify_inquiry_reply') await db.exec(`grant execute on function ${signature} to authenticated;`);
  }
  return {db, value, member, viewer, peer, outsider, admin};
}

module.exports = {createFixture, definition, id, migration, read};
