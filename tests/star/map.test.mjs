import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=name=>readFile(new URL('../../star/'+name,import.meta.url),'utf8');

test('별지도 도구 다섯 개와 위치·방향 연동이 유지되고 항공기 조회는 실행하지 않는다',async()=>{
 const [map,app,styles]=await Promise.all(['index.html','app.js','orbit.css'].map(read));
 const bar=map.match(/<nav class="mapbar"[^>]*>(.*?)<\/nav>/s)[1];
 assert.deepEqual([...bar.matchAll(/<button [^>]*id="([^"]+)"/g)].map(m=>m[1]),
  ['planetPicker','satellitePicker','picker','milkyWayPicker','openMapTools']);
 assert.match(styles,/\.mapbar \.layers\{[^}]*repeat\(5,/);
 assert.doesNotMatch(map+app+styles,/aircraft|adsb\.lol|비행기|항공편/i);
 const ids=[...map.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(new Set(ids).size,ids.length);
 for(const id of ['gpsSwitch','track','satelliteLayer','satelliteFinder'])assert.ok(ids.includes(id));
 assert.ok(!ids.includes('locate'));
 assert.match(app,/bindLocationSwitch\(/);
 assert.match(app,/satellites\.resume\(\)/);
 assert.match(app,/satellites\.pause\(\)/);
});

test('지도, 별 이야기, 수면 화면 모두 같은 새 지도 모듈과 스타일을 읽는다',async()=>{
 const [map,stories,sleep,nav]=await Promise.all(['index.html','stories.html','sleep.html','navigation.js'].map(read));
 const entry=html=>({
  navigation:html.match(/src="\.\/navigation\.js\?v=([\w-]+)"/)[1],
  orbit:html.match(/href="\.\/orbit\.css\?v=([\w-]+)"/)[1]
 });
 assert.deepEqual(entry(stories),entry(map));
 assert.deepEqual(entry(sleep),entry(map));
 assert.equal(map.match(/href="\.\/app\.js\?v=([\w-]+)"/)[1],entry(map).navigation);
 assert.equal(nav.match(/import\('\.\/app\.js\?v=([\w-]+)'\)/)[1],entry(map).navigation);
});
