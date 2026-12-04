'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { loadPublicCatalog } = require('../games/certified-restaurants/app.js');
const { normalizeData } = require('../features/doori/date-model.js');
const { buildPlannerCatalog, readLocalAsset } = require('../scripts/build-certified-restaurant-catalog.cjs');

test('the planner receives every checked public restaurant, including verified location repairs', async () => {
  const [checked, enriched, snapshot] = await Promise.all([
    loadPublicCatalog(readLocalAsset),
    loadPublicCatalog(readLocalAsset, {}, source => source),
    buildPlannerCatalog()
  ]);
  const places = normalizeData(snapshot);
  assert.deepEqual(places.map(row => row.sourceId), checked.restaurants.map(row => row.id));
  assert.deepEqual(places, normalizeData(enriched.restaurants), 'snapshot preserves all fields the planner uses');
  const base = require('../games/certified-restaurants/restaurants.json');
  assert.ok(places.length > base.restaurants.length, 'supplemental published venues reach the planner');
  const baseAnmok = base.restaurants.find(row => row.id === 'anmok');
  const restaurant = places.find(row => row.sourceId === 'anmok');
  const repaired = checked.restaurants.find(row => row.id === 'anmok');
  assert.ok(restaurant.lat && restaurant.lng, 'verified Michelin coordinates reach the planner');
  assert.deepEqual([restaurant.lat, restaurant.lng], [repaired.lat, repaired.lng]);
  assert.equal(restaurant.name, baseAnmok.name);
  assert.match(restaurant.sourceUrl, /^https:\/\/guide\.michelin\.com\//);
});
