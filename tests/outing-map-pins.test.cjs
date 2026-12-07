'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {hasPoint, groupsAtZoom} = require('../shared/brand/outing-map-pins.js');

test('only finite, ordered Korean venue coordinates can enter the map', () => {
  for (const point of [null, {}, {lat:null,lng:127}, {lat:0,lng:0}, {lat:127,lng:37},
    {lat:37,lng:Infinity}, {lat:37,lng:'127'}]) assert.equal(hasPoint(point), false);
  for (const point of [{lat:33.25,lng:126.51},{lat:37.24,lng:131.87}]) assert.equal(hasPoint(point),true);
});

test('the whole filtered catalogue is conserved as geography groups at every zoom', () => {
  const venues = Array.from({length:1200}, (_,i) => ({
    id:'venue-'+i, lat:33.4+(i%82)*.057, lng:125.6+(i%79)*.069
  }));
  for (const zoom of [5,7,12,17,19]) {
    const groups = groupsAtZoom(venues, zoom);
    assert.deepEqual(groups.flatMap(group=>group.items.map(item=>item.id)).sort(), venues.map(item=>item.id).sort());
    for (const group of groups) assert.ok(group.items.includes(group.anchor));
    const reversed = groupsAtZoom([...venues].reverse(),zoom);
    assert.deepEqual(groups.map(g=>g.anchor.id),reversed.map(g=>g.anchor.id));
  }
  assert.ok(groupsAtZoom(venues,5).length < groupsAtZoom(venues,17).length);
});

test('co-located venues stay individually selectable even at maximum zoom', () => {
  const places = Array.from({length:35},(_,i)=>({id:String(i),lat:37.51,lng:127.05}));
  const [group] = groupsAtZoom(places,19);
  assert.deepEqual(group.items,places);
});
