'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const data=JSON.parse(read('games/certified-restaurants/restaurants.json'));
const src=JSON.parse(read('games/certified-restaurants/sources.json'));
const audit=JSON.parse(read('ops/restaurant-region-audit.json'));
const coords=[
['blue-regional-gosan-tteokgalbi-uijeongbu','고산떡갈비',37.7423098068151,127.047799543838,'smi.purpleo.kr/article/6759'],
['local-kto-c2s16-jinmiok','진미옥설렁탕',37.9090852,127.0529322,'qbh.purpleo.kr/article/162698']];
for(const [id,name,lat,lng,url] of coords){
 const row=data.restaurants.find(x=>x.id===id);
 assert.ok(row,id);assert.equal(row.name,name);assert.equal(row.lat,lat);assert.equal(row.lng,lng);
 assert.ok(row.coordinateSource.url.includes(url));
 assert.ok(row.coordinateSource.crosscheckUrl.startsWith('https://'));
 assert.equal(row.coordinateSource.checkedAt,'2026-11-09');assert.ok(row.guides.length>0);
}
const entries=audit.entries.filter(x=>x.cycle===2&&x.slot===16);
assert.equal(entries.length,1);assert.equal(entries[0].additions,7);assert.equal(entries[0].modifications,3);
assert.equal(entries[0].coordinateAdded,2);assert.equal(entries[0].locationHidden,0);
assert.equal(entries[0].locationPending,29);assert.equal(entries[0].locationRechecks.length,31);
assert.equal(entries[0].locationRechecks.filter(x=>x.resolved).length,2);
assert.equal(src.gyeonggiCycle2Slot16.coordinateAdded,2);
assert.equal(src.gyeonggiCycle2Slot16.locationPending,29);
assert.equal(src.coverage.coordinatesAvailable+src.coverage.coordinatesMissing,src.coverage.uniqueRestaurants);
assert.deepEqual(src.coverage,src.coverageAuditHistory.at(-1).currentCoverage,'current totals follow the latest recorded data change, including separate broadcast updates');
const slot16History=src.coverageAuditHistory.find(x=>x.cycle===2&&x.slot===16&&x.coordinateAddedCount===2);
assert.ok(slot16History,'16회차 감사는 최신 집계와 별개로 보존해야 합니다');
assert.equal(slot16History.currentCoverage.coordinatesAvailable,1093);
const revision=JSON.parse(read('game-release.json')).revision;
assert.ok(read('world.html').includes('world-game-assets.js?v='+revision));
assert.ok(read('shared/games/world-game-assets.js').includes("const revision='"+revision+"'"));
const restaurantRevision=read('shared/games/world-game-assets.js').match(/world-restaurant-guide\.js\?v=([\w-]+)/)?.[1];
assert.ok(restaurantRevision,'restaurant cache revision is present');
// The unchanged map app has its own cache revision, independent of other game releases.
assert.match(read('games/certified-restaurants/index.html'), /src=["']\.\/app\.js\?v=\d{8}-[a-z0-9-]+["']/, 'map app retains a versioned script URL');
// The unchanged base dataset keeps its own cache when a sidecar updates the app.
const restaurantApp = read('games/certified-restaurants/app.js');
assert.match(restaurantApp, /fetch\('\.\/restaurants\.json\?v=\d{8}-restaurants-[a-z0-9-]+'\s*,\s*requestOptions\)/, 'base restaurant data retains its own version and receives the shared request options');
assert.match(restaurantApp, /cache:\s*revalidate\s*\?\s*'no-cache'\s*:\s*'default'/, 'an explicit refresh revalidates those files');
assert.ok(read('games/certified-restaurants/world-restaurant-guide.js').includes('index.html?v='+restaurantRevision));
console.log('2순환16회차 2곳 좌표·집계·리비전 검증 통과');
