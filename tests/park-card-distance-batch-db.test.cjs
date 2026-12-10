const test = require('node:test');
const assert = require('node:assert/strict');
const {PGlite} = require('@electric-sql/pglite');
const {definition, id, migration} = require('./fixtures/notification-app-isolation-fixture.cjs');

// The existing get_card visible-memo branch before the detail-distance migration.
// Every identity and coordinate below is synthetic and exists only in this test.
const previousDetail = `CREATE OR REPLACE FUNCTION ojjuda_note.get_card(
  p_id uuid, p_lat double precision DEFAULT NULL, p_lon double precision DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_card ojjuda_note.public_cards%ROWTYPE; v_visual jsonb; v_distance double precision;
BEGIN
  IF (p_lat IS NOT NULL OR p_lon IS NOT NULL) AND auth.uid() IS NOT NULL
     AND NOT public.park_guardian_location_allowed() THEN
    RAISE EXCEPTION 'park_guardian_location_required' USING ERRCODE = '42501';
  END IF;
  IF p_id IS NULL OR (p_lat IS NULL) <> (p_lon IS NULL)
     OR (p_lat IS NOT NULL AND (p_lat NOT BETWEEN -90 AND 90 OR p_lon NOT BETWEEN -180 AND 180)) THEN
    RAISE EXCEPTION 'Invalid card detail request' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_card FROM ojjuda_note_internal.visible_cards_feed pc WHERE pc.id=p_id;
  IF FOUND THEN
    v_visual := ojjuda_note_internal.card_visual_for(p_id);
    RETURN to_jsonb(v_card)||jsonb_build_object(
      'style', v_visual->'style', 'photo_key', v_visual->>'photo_key');
  END IF;
  RETURN NULL;
END;
$function$;`;

test('Park batch distances preserve detail visibility, location OFF and guardian checks', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role park_junior;
    create schema auth; create schema ojjuda_note;
    create schema ojjuda_note_internal; create schema ojjuda_account_internal;
    grant usage on schema ojjuda_note to anon, authenticated, park_junior;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.viewer', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$
      select jsonb_build_object('is_anonymous', current_setting('test.guest', true) = 'yes') $$;
    create function public.park_guardian_location_allowed() returns boolean language sql stable as $$
      select current_setting('test.guardian', true) is distinct from 'no' $$;
    create table ojjuda_note.public_cards(id uuid primary key, kind text, body text default 'private fixture content');
    create view ojjuda_note_internal.visible_cards_feed as
      select * from ojjuda_note.public_cards where id <> '${id(4)}';
    create table ojjuda_account_internal.park_location_preferences(user_id uuid primary key, enabled boolean);
    create table ojjuda_account_internal.location_preferences(user_id uuid primary key, enabled boolean);
    create table ojjuda_note_internal.card_locations(card_id uuid primary key, coarse_lat float8, coarse_lon float8);
    create function ojjuda_note_internal.card_visual_for(uuid) returns jsonb language sql stable as $$
      select '{"style":{"font":"default"},"photo_key":"fixture"}'::jsonb $$;
    create function ojjuda_note_internal.distance_m(float8, float8, float8, float8)
      returns float8 language sql immutable as $$ select abs($1 - $3) * 1000 $$;
    insert into ojjuda_note.public_cards(id, kind) values
      ('${id(1)}', 'memo'), ('${id(2)}', 'memo'), ('${id(3)}', 'memo'),
      ('${id(4)}', 'memo'), ('${id(5)}', 'comment');
    insert into ojjuda_note_internal.card_locations values
      ('${id(1)}', 1, 0), ('${id(2)}', 2.5, 0), ('${id(4)}', 1, 0), ('${id(5)}', 1, 0);
    insert into ojjuda_account_internal.location_preferences values ('${id(10)}', false);
    ${definition(migration('_park_member_tag_search_replies_and_age_tags.sql'), 'ojjuda_note_internal.park_member_session')}
    ${previousDetail}
    revoke all on function ojjuda_note.get_card(uuid, float8, float8) from public;
    grant execute on function ojjuda_note.get_card(uuid, float8, float8) to anon, authenticated, park_junior;
    ${migration('_park_memo_detail_distance.sql')}
    ${migration('_park_card_distance_batch.sql')}
    set test.viewer = '${id(10)}';
    set role authenticated;
  `);
  const batch = async (ids, lat = 0, lon = 0) => (await db.query(
    'select ojjuda_note.get_card_distances($1::uuid[], $2::float8, $3::float8) as distances',
    [ids, lat, lon])).rows[0].distances;
  const expected = [
    {id: id(2), distance_band: '3km'},
    {id: id(1), distance_band: '근처'}
  ];
  // Only two permitted memo bands survive. Hidden/missing/no-location cards and
  // unrelated app preferences cannot add content or affect Park's own result.
  assert.deepEqual(await batch([id(2), id(4), id(3), id(1), id(5), id(99), id(2), null]), expected);
  assert.deepEqual(await batch([id(1)], null, null), []);
  assert.deepEqual(await batch([]), []);
  assert.deepEqual(await batch(null), []);
  assert.deepEqual(await batch(Array(100).fill(id(1))), [expected[1]]);
  assert.deepEqual(await batch(Array.from({length: 60}, (_, i) => id(i + 100))), []);
  await assert.rejects(batch(Array.from({length: 61}, (_, i) => id(i + 100))), e => e.code === '22023');
  for (const [lat, lon] of [[null, 0], [0, null], [91, 0], [0, -181], ['NaN', 0], [0, 'Infinity']]) {
    await assert.rejects(batch([id(1)], lat, lon), e => e.code === '22023');
  }
  await db.exec("set test.guest = 'yes'");
  assert.deepEqual(await batch([id(1)]), []);
  await db.exec("set test.guest = 'no'; reset role; set role park_junior; set test.guardian = 'no'");
  await assert.rejects(batch([id(1)]), e => e.code === '42501');
  assert.deepEqual(await batch([id(1)], null, null), []);
  await db.exec("set test.guardian = 'yes'");
  assert.deepEqual(await batch([id(1)]), [expected[1]]);
  await db.exec(`reset role;
    insert into ojjuda_account_internal.park_location_preferences values ('${id(10)}', false);
    set role authenticated`);
  assert.deepEqual(await batch([id(1), id(2)]), []);
  await db.exec("reset role; set test.viewer = ''; set role anon");
  assert.deepEqual(await batch([id(1)]), []);
  const {rows: [metadata]} = await db.query(`select prosecdef, provolatile, proconfig
    from pg_proc where oid = 'ojjuda_note.get_card_distances(uuid[], float8, float8)'::regprocedure`);
  assert.equal(metadata.prosecdef, false);
  assert.equal(metadata.provolatile, 's');
  assert.deepEqual(metadata.proconfig, ['search_path=""']);
});
