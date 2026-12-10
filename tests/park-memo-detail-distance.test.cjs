const test = require('node:test');
const assert = require('node:assert/strict');
const {PGlite} = require('@electric-sql/pglite');
const {definition,id,migration} = require('./fixtures/notification-app-isolation-fixture.cjs');

// Previous get_card validation and visible-card branch. The separate event
// branch is outside this migration. All identities and ranges below are local.
const previous = `CREATE OR REPLACE FUNCTION ojjuda_note.get_card(p_id uuid, p_lat double precision DEFAULT NULL::double precision, p_lon double precision DEFAULT NULL::double precision)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_card ojjuda_note.public_cards%ROWTYPE; v_event record;
        v_visual jsonb; v_distance double precision;
BEGIN
  IF (p_lat IS NOT NULL OR p_lon IS NOT NULL) AND auth.uid() IS NOT NULL AND NOT public.park_guardian_location_allowed() THEN RAISE EXCEPTION 'park_guardian_location_required' USING ERRCODE='42501'; END IF;
  IF p_id IS NULL OR (p_lat IS NULL)<>(p_lon IS NULL)
     OR (p_lat IS NOT NULL AND (p_lat NOT BETWEEN -90 AND 90
       OR p_lon NOT BETWEEN -180 AND 180)) THEN
    RAISE EXCEPTION 'Invalid card detail request' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_card FROM ojjuda_note_internal.visible_cards_feed pc WHERE pc.id=p_id;
  IF FOUND THEN
    v_visual := ojjuda_note_internal.card_visual_for(p_id);
    RETURN to_jsonb(v_card)||jsonb_build_object(
      'style',v_visual->'style','photo_key',v_visual->>'photo_key',
      'effective_archive_due_at',ojjuda_note_internal.effective_archive_due(p_id));
  END IF;
  RETURN NULL;
END;
$function$;`;

test('Park memo detail adds only a coarse band to a visible card for a permitted viewer', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role park_junior;
    create schema auth; create schema ojjuda_note;
    create schema ojjuda_note_internal; create schema ojjuda_account_internal;
    grant usage on schema ojjuda_note to anon,authenticated,park_junior;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.viewer',true),'')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$
      select jsonb_build_object('is_anonymous',current_setting('test.guest',true)='yes') $$;
    create function public.park_guardian_location_allowed() returns boolean language sql stable as $$
      select current_setting('test.guardian',true) is distinct from 'no' $$;
    create table ojjuda_note.public_cards(id uuid primary key,kind text);
    create view ojjuda_note_internal.visible_cards_feed as
      select * from ojjuda_note.public_cards where id <> '${id(4)}';
    create table ojjuda_account_internal.park_location_preferences(user_id uuid primary key,enabled boolean);
    create table ojjuda_note_internal.card_locations(card_id uuid primary key,coarse_lat float8,coarse_lon float8);
    create function ojjuda_note_internal.card_visual_for(uuid) returns jsonb language sql as $$
      select '{"style":{"font":"default"},"photo_key":"fixture"}'::jsonb $$;
    create function ojjuda_note_internal.effective_archive_due(uuid) returns timestamptz language sql as $$
      select null::timestamptz $$;
    create function ojjuda_note_internal.distance_m(float8,float8,float8,float8)
      returns float8 language sql immutable as $$ select abs($1-$3)*1000 $$;
    insert into ojjuda_note.public_cards values ('${id(1)}','memo'),('${id(2)}','memo'),
      ('${id(3)}','memo'),('${id(4)}','memo'),('${id(5)}','comment');
    insert into ojjuda_note_internal.card_locations values
      ('${id(1)}',1,0),('${id(2)}',2.5,0),('${id(4)}',1,0),('${id(5)}',1,0);
    ${definition(migration('_park_member_tag_search_replies_and_age_tags.sql'),'ojjuda_note_internal.park_member_session')}
    ${previous}
    revoke all on function ojjuda_note.get_card(uuid,float8,float8) from public;
    grant execute on function ojjuda_note.get_card(uuid,float8,float8) to anon,authenticated,park_junior;
  `);
  const detail = async (n,lat=0,lon=0) =>
    (await db.query('select ojjuda_note.get_card($1,$2,$3) as card',[id(n),lat,lon])).rows[0].card;
  const metadata = async () => (await db.query(`select oid,proacl,prosecdef,proconfig from pg_proc
    where oid='ojjuda_note.get_card(uuid,float8,float8)'::regprocedure`)).rows[0];
  const original = await metadata();
  await db.exec(`set test.viewer='${id(10)}'; set role authenticated`);
  const old = await detail(1);
  assert.equal(Object.hasOwn(old,'distance_band'),false);
  await db.exec('reset role');
  await db.exec(migration('_park_memo_detail_distance.sql'));
  assert.deepEqual(await metadata(),original);
  await db.exec('set role authenticated');
  assert.deepEqual(await detail(1),{...old,distance_band:'근처'});
  assert.equal((await detail(2)).distance_band,'3km');
  assert.deepEqual(await detail(1,null,null),old);
  assert.equal(Object.hasOwn(await detail(3),'distance_band'),false);
  assert.equal(await detail(4),null);
  assert.equal(Object.hasOwn(await detail(5),'distance_band'),false);
  await assert.rejects(detail(1,91,0),e=>e.code==='22023');
  await assert.rejects(detail(1,0,null),e=>e.code==='22023');
  await db.exec("set test.guest='yes'");
  assert.deepEqual(await detail(1),old);
  await db.exec("set test.guest='no'; reset role; set role park_junior; set test.guardian='no'");
  await assert.rejects(detail(1),e=>e.code==='42501');
  await db.exec("set test.guardian='yes'");
  assert.equal((await detail(1)).distance_band,'근처');
  await db.exec(`reset role;
    insert into ojjuda_account_internal.park_location_preferences values ('${id(10)}',false);
    set role authenticated`);
  assert.deepEqual(await detail(1),old);
  await db.exec("reset role; set test.viewer=''; set role anon");
  assert.deepEqual(await detail(1),old);
});
