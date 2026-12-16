'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {createHash} = require('node:crypto');
const M = require('../../features/date-guide/model.js');
const ROOT = path.resolve(__dirname,'../..');
const CHECKED = '2026-12-03';
const validator = import(pathToFileURL(path.join(ROOT,'features/date-guide/validate.mjs')).href);
const clone = value => JSON.parse(JSON.stringify(value));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function place(id = 'cafe-one', extra = {}) {
  return {id,name:'새카페',category:'cafe',region:'서울',city:'종로구',address:'서울특별시 종로구 율곡로 10',
    lat:37.58,lng:126.99,summary:'창가에서 책을 읽을 수 있는 카페',tags:['책','창가'],indoor:true,
    reservation:'unknown',bookingNote:'',priceNote:'',accessNote:'',parkingNote:'',
    sourceUrl:'https://tour.example.org/place/' + id,sourceName:'공식 안내',sourceCheckedAt:CHECKED,status:'active',...extra};
}
function fixtureData() {
  const first = {name:'강변전망대',address:'서울 종로구 강변길 20',lat:37.59,lng:127.01,sourceUrl:'https://tour.example.org/river'};
  const last = {name:'해안공원',address:'서울 종로구 해안길 30',lat:37.60,lng:127.03,sourceUrl:'https://tour.example.org/coast'};
  const drive = place('drive-one',{name:'강변 풍경 드라이브',category:'drive',indoor:false,
    address:first.address,lat:first.lat,lng:first.lng,route:[first,last],routeNote:'방문 순서이며 실제 도로 형상이 아니에요.'});
  const walk = place('walk-one',{name:'산책공원',kind:'walk',category:'park',indoor:false,
    address:'서울 종로구 공원로 40',lat:37.61,lng:127.04,suggestedStayMinutes:30});
  delete walk.status;
  return {
    places:{version:1,updatedAt:CHECKED,coverageNote:'일부 카페',places:[place()]},
    drives:{version:1,updatedAt:CHECKED,coverageNote:'일부 드라이브',drives:[drive]},
    walks:{schemaVersion:1,updatedAt:CHECKED,sourceCheckedAt:CHECKED,coverageNote:'일부 산책 장소',walks:[walk]},
    restaurants:{restaurants:[{id:'restaurant-one',name:'새카페',region:'서울',address:'서울 종로구 율곡로 10',lat:37.58,lng:126.99}]},
    events:{events:[{id:'festival-one',title:'2026 공원축제',venue:'산책공원 일원',region:'서울',address:'서울특별시 종로구 공원로 40',lat:37.61,lng:127.04}]}
  };
}
async function repositoryFixture(t) {
  const V = await validator;
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(),'ojjuda-date-guide-test-'));
  t.after(() => fs.rmSync(rootDir,{recursive:true,force:true}));
  const write = (name,value) => {
    const target = path.join(rootDir,V.INPUT_FILES[name].path);
    fs.mkdirSync(path.dirname(target),{recursive:true}); fs.writeFileSync(target,JSON.stringify(value,null,2) + '\n');
  };
  const data = fixtureData();
  for (const name of Object.keys(V.INPUT_FILES)) write(name,data[name]);
  fs.copyFileSync(path.join(ROOT,V.MODEL_FILE),path.join(rootDir,V.MODEL_FILE));
  const check = (extra = {}) => V.validateRepository({rootDir,checkedAt:CHECKED,...extra});
  const manifestPath = path.join(rootDir,V.EXCLUSIONS_FILE);
  return {V,rootDir,data,write,check,manifestPath};
}

test('only safe public link protocols are retained, without executing or accepting credentials',() => {
  for (const url of ['javascript:alert(1)','data:text/html,<script>x</script>','file:///tmp/secret','blob:https://example.org/id',
    'https://user:password@example.org/','https://user@example.org/','//example.org/path','/local/path','not a url']) {
    assert.equal(M.safeUrl(url),'',url);
    assert.equal(M.normalizeRecord(place('unsafe',{sourceUrl:url}),'cafe',CHECKED),null,url);
  }
  assert.equal(M.safeUrl('https://example.org/guide?q=hello#map'),'https://example.org/guide?q=hello#map');
  assert.equal(M.safeUrl('http://example.org/guide'),'http://example.org/guide');
  const normalized = M.normalizeRecord(place('safe',{website:'javascript:alert(1)'}),'cafe',CHECKED);
  assert.equal(normalized.website,'');
  assert.equal(normalized.sourceUrl,'https://tour.example.org/place/safe');
});

test('photos require secure media, attribution, license and source; malformed photos remain hidden',async () => {
  const photo={url:'https://images.example.org/one.jpg',thumbnailUrl:'https://images.example.org/thumb.jpg',alt:'장소 전경',
    credit:'사진가',license:'CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',
    sourceUrl:'https://commons.wikimedia.org/wiki/File:Example.jpg',sourceName:'Wikimedia Commons',sourceCheckedAt:CHECKED};
  assert.equal(M.normalizePhotos([photo,photo]).length,1);
  for (const value of [null,{}, {...photo,url:'javascript:alert(1)'}, {...photo,url:'http://images.example.org/p.jpg'},
    {...photo,url:'https://user:pass@images.example.org/p.jpg'}, {...photo,license:''}, {...photo,credit:''}, {...photo,sourceUrl:'data:text/html,x'}])
    assert.deepEqual(M.normalizePhotos([value]),[]);
  assert.equal(M.normalizePhotos([{...photo,thumbnailUrl:'javascript:x'}])[0].thumbnailUrl,'');
  const p=place('with-photo',{photos:[photo]});
  assert.equal(M.normalizeRecord(p,'cafe',CHECKED).photos[0].url,photo.url);
  const V=await validator,data=fixtureData();data.places.places[0].photos=[{...photo,credit:''}];
  assert.ok(V.inspectData(data,{checkedAt:CHECKED}).errors.some(error=>error.includes('.photos[0]')));
});

test('closed and unreviewed records stay hidden; malformed rows cannot break the catalog',() => {
  const rows = [null,[],{},place('active'),...['closed','temporarily_closed','unverified','removed'].map(status => place(status,{status})),
    place('excluded',{excludeFromDateGuide:true})];
  const data = M.normalizeCatalog({places:rows,updatedAt:CHECKED},{drives:[null]},{walks:[null]});
  assert.deepEqual(data.places.map(p => p.id),['active']);
  const route = M.normalizeRecord(place('bad-route',{category:'drive',route:[null,{},
    {name:'유효 지점',lat:37.5,lng:127,address:'서울',sourceUrl:'https://example.org/'}]}),'drive',CHECKED);
  assert.equal(route.route.length,1);
  assert.equal(route.route[0].name,'유효 지점');
});

test('missing or invalid coordinates remain unavailable instead of becoming a routable location',() => {
  for (const coords of [{lat:null,lng:null},{lat:37.5,lng:null},{lat:'37.5',lng:'127'},{lat:0,lng:0},{lat:Infinity,lng:127}]) {
    assert.equal(M.point(coords),null);
    const normalized = M.normalizeRecord(place('unknown',coords),'cafe',CHECKED);
    assert.deepEqual([normalized.lat,normalized.lng],[null,null]);
    assert.equal(M.routeUrl([normalized]),'');
  }
  assert.deepEqual(M.point({lat:33.45,lng:126.55}),{lat:33.45,lng:126.55});
});

test('duplicate detection recognizes one location with an address alias or venue suffix',() => {
  const candidates = [place('cafe'),place('park',{name:'바다공원',address:'부산 해운대구 해변로 20',region:'부산',lat:null,lng:null})];
  const restaurants = {restaurants:[{id:'r',name:'새 카페',address:'서울 종로구 율곡로 10, 2층',region:'서울'}]};
  const events = {events:[{id:'e',title:'2026 해변 축제',venue:'바다공원 일원 / 해변광장',address:'부산광역시 해운대구 해변로 20',region:'부산'}]};
  assert.deepEqual(M.crossCatalogMatches(candidates,restaurants,events).map(m => [m.id,m.catalog,m.matchedId]),
    [['cafe','restaurants','r'],['park','festivals','e']]);
});

test('different building numbers and nearby branches are not hidden as the same place',() => {
  const current = place('branch',{address:'서울 강남구 강남대로 10',lat:37.5,lng:127.03});
  for (const other of [
    {address:'서울 강남구 강남대로 100',lat:null,lng:null},
    {address:'서울 강남구 강남대로 12',lat:37.5004,lng:127.0304},
    {address:'부산 해운대구 강남대로 10',region:'부산',lat:37.5,lng:127.03}
  ]) assert.deepEqual(M.crossCatalogMatches([current],{restaurants:[{id:'r',name:current.name,region:'서울',...other}]},{}),[]);
});

test('walking descriptions do not conceal an existing festival venue at the same address',() => {
  const walks = [
    place('gwangalli',{category:'walk',name:'광안리 해변 테마거리',region:'부산',address:'부산광역시 수영구 광안해변로 219'}),
    place('hamdeok',{category:'walk',name:'함덕해수욕장 해변 산책',region:'제주',address:'제주특별자치도 제주시 조천읍 조함해안로 525'})
  ];
  const events = {events:[
    {id:'beach-show',title:'광안리 공연',venue:'광안리 해변',region:'부산',address:'부산 수영구 광안해변로 219'},
    {id:'beach-festival',title:'함덕 겨울 행사',venue:'함덕해수욕장 일원',region:'제주',address:'제주특별자치도 제주시 조천읍 조함해안로 525'}
  ]};
  assert.deepEqual(M.crossCatalogMatches(walks,{},events).map(match => match.id),['gwangalli','hamdeok']);
  assert.deepEqual(M.crossCatalogMatches(walks.map(walk => ({...walk,category:'cafe'})),{},events),[]);
  assert.equal(walks[0].name,'광안리 해변 테마거리');
});

test('coordinates can match a named venue when an address is absent, but not a distant namesake',() => {
  const current = place('coordinate-match',{address:''});
  const near = {id:'near',name:current.name,region:'서울',lat:current.lat + .0001,lng:current.lng,address:'서울 종로구'};
  assert.equal(M.crossCatalogMatches([current],{restaurants:[near]},{}).length,1);
  assert.deepEqual(M.crossCatalogMatches([current],{restaurants:[{...near,lat:35.2,lng:129.1}]},{}),[]);
});

test('exclusion IDs hide both new places and shared walks without deleting source rows',() => {
  const input = fixtureData(), before = clone(input);
  const catalog = M.normalizeCatalog(input.places,input.drives,input.walks,{exclusions:[{id:'cafe-one'},'walk-one']});
  assert.deepEqual(catalog.places.map(p => p.id),['drive-one']);
  assert.equal(catalog.hiddenCount,2);
  assert.deepEqual(input,before);
});

test('region, indoor, category, text terms and favorites filters combine correctly',() => {
  const rows = [
    M.normalizeRecord(place('seoul-cafe'),'cafe',CHECKED),
    M.normalizeRecord(place('busan-cafe',{region:'부산',city:'해운대구'}),'cafe',CHECKED),
    M.normalizeRecord(place('unknown-indoor',{indoor:null}),'unique',CHECKED),
    M.normalizeRecord(place('walk',{name:'강변공원',indoor:true,summary:'바다를 보는 산책',tags:['전망']}),'walk',CHECKED)
  ];
  const saved = new Set(['seoul-cafe','walk']);
  assert.deepEqual(M.filterPlaces(rows,{category:'cafe',region:'서울',environment:'indoor',query:'창가 책',savedOnly:true},saved).map(p => p.id),['seoul-cafe']);
  assert.deepEqual(M.filterPlaces(rows,{environment:'outdoor',query:'바다 전망',savedOnly:true},saved).map(p => p.id),['walk']);
  assert.deepEqual(M.filterPlaces(rows,{query:'없는단어'},saved),[]);
  assert.equal(M.filterPlaces(rows,{environment:'indoor'}).some(p => p.id === 'unknown-indoor'),false);
  assert.equal(M.filterPlaces(rows,{environment:'outdoor'}).some(p => p.id === 'unknown-indoor'),false);
  assert.equal(rows[3].indoor,false);
});

test('straight-line distance uses haversine geometry and accepts valid positions outside Korea',() => {
  const target = place('known',{lat:37,lng:127});
  assert.equal(M.distanceKm(target,{lat:37,lng:127}),0);
  assert.ok(Math.abs(M.distanceKm(target,{lat:38,lng:127}) - 111.1950802335) < 0.000001);
  assert.ok(M.distanceKm(target,{lat:37,lng:128}) < 90);
  assert.ok(M.distanceKm(target,{lat:37,lng:128}) > 88);
  for (const position of [{lat:0,lng:0},{lat:90,lng:180},{lat:-90,lng:-180},{lat:40.7128,lng:-74.006}]) {
    const distance = M.distanceKm(target,position);
    assert.ok(Number.isFinite(distance) && distance > 0,JSON.stringify(position));
  }
  const antipode = M.distanceKm(target,{lat:-37,lng:-53});
  assert.ok(Number.isFinite(antipode));assert.ok(Math.abs(antipode - Math.PI * 6371.0088) < 0.001);
});

test('nationwide cafe browsing includes every region before photo-rich regions repeat',() => {
  const rows = [
    ...Array.from({length:40},(_,i) => place('seoul-'+i,{photos:[{}]})),
    ...M.REGIONS.filter(region => region !== '서울').map(region => place(region,{region,city:'대표 지역',photos:[]}))
  ];
  const before = clone(rows);
  rows.forEach(Object.freeze);Object.freeze(rows);
  const result = M.filterPlaces(rows,{category:'cafe',sort:'balanced'});
  assert.equal(new Set(result.slice(0,17).map(row => row.region)).size,17);
  assert.ok(result.slice(0,30).some(row => row.region === '대전'));
  assert.equal(new Set(result.map(row => row.id)).size,rows.length);
  assert.deepEqual(rows,before);
});

test('regional cafe browsing includes all districts even when only one has photos',() => {
  const districts = ['유성구','동구','중구','대덕구','서구'];
  const rows = [
    ...Array.from({length:35},(_,i) => place('yuseong-'+i,{region:'대전',city:'유성구',photos:[{}]})),
    ...districts.slice(1).map(city => place(city,{region:'대전',city,photos:[]})),
    place('another-region',{region:'서울',photos:[{}]})
  ];
  const result = M.filterPlaces(rows,{category:'cafe',region:'대전',sort:'balanced'});
  assert.deepEqual(new Set(result.slice(0,5).map(row => row.city)),new Set(districts));
  assert.equal(result.length,39);
  assert.equal(result.some(row => row.region !== '대전'),false);
  const photos = M.filterPlaces(rows,{category:'cafe',region:'대전',sort:'balanced',photosOnly:true});
  assert.equal(photos.length,35);
  assert.ok(photos.every(row => row.photos.length > 0));
});

test('invalid coordinates never become zero distance or a sortable nearby position',() => {
  const target = place(),position = {lat:37.58,lng:126.99};
  const invalid = [null,undefined,{},[],{lat:null,lng:null},{lat:37.58,lng:null},{lat:'37.58',lng:126.99},
    {lat:37.58,lng:'126.99'},{lat:NaN,lng:126.99},{lat:37.58,lng:Infinity},{lat:91,lng:126.99},
    {lat:-91,lng:126.99},{lat:37.58,lng:181},{lat:37.58,lng:-181}];
  for (const coordinate of invalid) {
    assert.equal(M.distanceKm(target,coordinate),Infinity);
    assert.equal(M.distanceKm(coordinate,position),Infinity);
  }
  assert.equal(M.distanceKm(place('outside',{lat:0,lng:0}),position),Infinity,'places retain the existing Korean coordinate bounds');
  assert.equal(M.distanceKm(target,{lat:0,lng:0}) < Infinity,true,'the user position is not restricted to Korea');
  for (const value of [null,undefined,'0',NaN,Infinity,-Infinity,-1]) assert.equal(M.formatDistance(value),'');
});

test('drive distances always use the first route point and never skip an unknown departure',() => {
  const position = {lat:37.58,lng:126.99};
  const drive = place('drive',{category:'drive',lat:35.1,lng:129.1,route:[{name:'출발',...position},{name:'도착',lat:35.1,lng:129.1}]});
  const before = clone(drive);
  assert.equal(M.distanceKm(drive,position),0);assert.deepEqual(drive,before);
  assert.equal(M.distanceKm({...drive,lat:null,lng:null},position),0);
  for (const route of [undefined,[],{},[null,drive.route[0]],[{lat:null,lng:null},drive.route[0]],
    [{lat:String(position.lat),lng:position.lng},drive.route[0]]]) {
    assert.equal(M.distanceKm({...drive,lat:position.lat,lng:position.lng,route},position),Infinity);
  }
});

test('nearby sorting keeps filters, saved places and source records unchanged',() => {
  const rows = [
    M.normalizeRecord(place('far',{lat:37.8}),'cafe',CHECKED),
    M.normalizeRecord(place('nearest',{lat:37.58}),'cafe',CHECKED),
    M.normalizeRecord(place('unsaved',{lat:37.58001}),'cafe',CHECKED),
    M.normalizeRecord(place('outdoor',{lat:37.58002,indoor:false}),'cafe',CHECKED),
    M.normalizeRecord(place('busan',{region:'부산',lat:35.1,lng:129.1}),'cafe',CHECKED),
    M.normalizeRecord(place('walk',{lat:37.58003}),'walk',CHECKED),
    M.normalizeRecord(place('no-position',{lat:null,lng:null}),'cafe',CHECKED)
  ];
  const before = clone(rows),saved = new Set(['far','nearest','outdoor','busan','walk','no-position']);
  const savedBefore = [...saved],position = Object.freeze({lat:37.58,lng:126.99});
  rows.forEach(Object.freeze);Object.freeze(rows);
  const result = M.filterPlaces(rows,{sort:'distance',position,region:'서울',environment:'indoor',category:'cafe',query:'창가 책',savedOnly:true},saved);
  assert.deepEqual(result.map(row => row.id),['nearest','far','no-position']);
  assert.deepEqual(rows,before);assert.deepEqual([...saved],savedBefore);
  assert.equal(result[0],rows[1]);assert.equal(Object.hasOwn(result[0],'distanceKm'),false);
});

test('equal and unknown distances sort by name then ID independently of incoming order',() => {
  const position = {lat:37.58,lng:126.99};
  const rows = [
    place('c',{name:'나카페'}),place('b',{name:'가카페'}),place('a',{name:'가카페'}),
    place('unknown-b',{name:'나미확인',lat:null,lng:null}),
    place('unknown-a2',{name:'가미확인',lat:null,lng:null}),place('unknown-a1',{name:'가미확인',lat:null,lng:null})
  ];
  const expected = ['a','b','c','unknown-a1','unknown-a2','unknown-b'];
  assert.deepEqual(M.filterPlaces(rows,{sort:'distance',position}).map(row => row.id),expected);
  assert.deepEqual(M.filterPlaces([...rows].reverse(),{sort:'distance',position}).map(row => row.id),expected);
  const drive = {...rows[0],id:'drive',category:'drive',lat:33.5,lng:126.5,route:[{...position}]};
  assert.equal(M.filterPlaces([place('far',{lat:37.7}),drive],{sort:'distance',position})[0],drive);
});

test('missing position preserves balanced ordering and distance labels switch cleanly from meters to kilometers',() => {
  const rows = [place('cafe-1'),place('cafe-2'),place('walk',{category:'walk'}),place('drive',{category:'drive'}),place('unique',{category:'unique'})];
  const expected = M.filterPlaces(rows,{sort:'balanced'}).map(row => row.id);
  for (const position of [undefined,null,{},[],{lat:null,lng:null},{lat:'37.58',lng:126.99},{lat:37.58,lng:181}]) {
    assert.deepEqual(M.filterPlaces(rows,{sort:'distance',position}).map(row => row.id),expected);
  }
  for (const [distance,label] of [[0,'0m'],[0.001,'1m'],[0.35,'350m'],[0.999,'999m'],[0.9996,'1km'],[1,'1km'],[1.23,'1.2km'],[1.28,'1.3km'],[12,'12km']]) {
    assert.equal(M.formatDistance(distance),label);
  }
});

test('route links preserve ordered named coordinates and respect Kakao navigation limits',() => {
  const stops = [
    {name:'출발/전망? A',lat:37.51,lng:127.01},
    {name:'중간 쉼터',lat:37.52,lng:127.02},
    {name:'도착&해변',lat:37.53,lng:127.03}
  ];
  const route = new URL(M.routeUrl(stops,'car'));
  assert.equal(route.origin,'https://map.kakao.com');
  assert.deepEqual(route.pathname.slice('/link/by/car/'.length).split('/').map(decodeURIComponent),stops.map(p => `${p.name},${p.lat},${p.lng}`));
  assert.equal(M.routeUrl(stops,'traffic'),'');
  assert.match(M.routeUrl(stops.slice(0,2),'traffic'),/\/link\/by\/traffic\//);
  assert.match(M.routeUrl(stops,'walk'),/\/link\/by\/walk\//);
  assert.match(M.routeUrl(stops.slice(0,1),'car'),/\/link\/to\//);
  assert.equal(M.routeUrl([]),'');
  assert.equal(M.routeUrl([...stops,{name:'unknown',lat:null,lng:null}]),'');
  assert.equal(M.routeUrl(Array.from({length:8},(_,i) => ({...stops[0],name:String(i)}))),'');
  assert.ok(M.routeUrl(Array.from({length:7},(_,i) => ({...stops[0],name:String(i)}))));
  assert.equal(M.routeUrl(stops,'plane'),'');
});

test('individual places open in the map without a planning link',() => {
  assert.equal(M.plannerUrl,undefined);
  const spot = M.normalizeRecord(place('cafe:한 곳'),'cafe',CHECKED);
  const search = new URL(M.mapSearchUrl(spot));
  assert.equal(search.origin,'https://map.kakao.com');
  assert.equal(decodeURIComponent(search.pathname.slice('/link/search/'.length)),spot.name + ' ' + spot.address);
});

test('validator generates a complete exclusion manifest and preserves shared source files',async t => {
  const f = await repositoryFixture(t);
  const before = Object.fromEntries(Object.values(f.V.INPUT_FILES).map(spec => [spec.path,hash(fs.readFileSync(path.join(f.rootDir,spec.path)))]));
  assert.equal(f.check().ok,false);
  const result = f.check({writeExclusions:true});
  assert.equal(result.ok,true,result.errors.join('\n'));
  assert.equal(result.excludedCount,2); assert.equal(result.visibleCount,1); assert.equal(result.routeReadyCount,1);
  const manifest = JSON.parse(fs.readFileSync(f.manifestPath,'utf8'));
  assert.deepEqual(manifest.exclusions.map(x => x.id),['cafe-one','walk-one']);
  assert.equal(manifest.files.length,5); assert.equal(manifest.checkedAt,CHECKED);
  assert.match(manifest.note,/검증/);
  for (const file of manifest.files) {
    assert.match(file.sha256,/^[0-9a-f]{64}$/); assert.equal(file.count,1); assert.equal(file.checkedAt,CHECKED);
    assert.equal(hash(fs.readFileSync(path.join(f.rootDir,file.path))),before[file.path]);
  }
  assert.equal(f.check().ok,true);
});

test('validator also excludes a drive whose visiting point repeats an existing location',async t => {
  const f = await repositoryFixture(t), stop = f.data.drives.drives[0].route[1];
  f.data.restaurants.restaurants.push({id:'route-duplicate',name:stop.name,address:stop.address,region:'서울'});
  f.write('restaurants',f.data.restaurants);
  const result = f.check({writeExclusions:true});
  assert.equal(result.ok,true,result.errors.join('\n')); assert.equal(result.excludedCount,3);
  const drive = JSON.parse(fs.readFileSync(f.manifestPath,'utf8')).exclusions.find(x => x.id === 'drive-one');
  assert.equal(drive.matchedRoutePoint,stop.name);
});

test('documented subsidiary venues are excluded from both date and shared map catalogs',async t => {
  const f = await repositoryFixture(t);
  const row = place('inside-event',{name:'이름이 다른 부속 빙상장',category:'unique',excludeFromDateGuide:true,
    exclusionSource:{catalog:'festivals',matchedId:'festival-one',sourceUrl:'https://tour.example.org/festival',
      checkedAt:CHECKED,reason:'공식 행사 소개에 빙상장이 같은 행사장으로 명시되어 있어요.'}});
  f.data.places.places.push(row); f.write('places',f.data.places);
  const result = f.check({writeExclusions:true});
  assert.equal(result.ok,true,result.errors.join('\n'));
  const manifest = JSON.parse(fs.readFileSync(f.manifestPath,'utf8'));
  assert.equal(result.excludedCount,3);
  assert.equal(manifest.exclusions.find(item => item.id === row.id).matchedId,'festival-one');
  assert.equal(f.check().ok,true);
  assert.equal(M.normalizeCatalog(f.data.places,f.data.drives,f.data.walks,manifest).places.some(p => p.id === row.id),false);
  const shared = require('../../features/doori/date-model.js').normalizeData(f.data.restaurants,f.data.events,f.data.walks,
    {...f.data.places,drives:f.data.drives.drives,exclusions:manifest.exclusions});
  assert.equal(shared.some(p => p.publicId === row.id),false);
  assert.equal(row.status,'active');
});

test('manual cross-catalog exclusions require a source, real check date and existing target',async () => {
  const V = await validator;
  const source = {catalog:'festivals',matchedId:'festival-one',sourceUrl:'https://tour.example.org/festival',
    checkedAt:CHECKED,reason:'공식 행사에 포함된 부속 시설'};
  for (const invalid of [null,{}, {...source,catalog:'unknown'}, {...source,matchedId:'missing'},
    {...source,sourceUrl:'javascript:alert(1)'}, {...source,checkedAt:'2027-01-01'}, {...source,reason:''}]) {
    const data = fixtureData();
    Object.assign(data.places.places[0],{excludeFromDateGuide:true,exclusionSource:invalid});
    assert.ok(V.inspectData(data,{checkedAt:CHECKED}).errors.some(error => error.includes('.exclusionSource')));
  }
});

test('validator rejects each stale data hash and the stale deduplication-model hash',async t => {
  const f = await repositoryFixture(t);
  assert.equal(f.check({writeExclusions:true}).ok,true);
  for (const name of Object.keys(f.V.INPUT_FILES)) {
    f.data[name].revision = 'changed-' + name; f.write(name,f.data[name]);
    const stale = f.check(); assert.equal(stale.ok,false,name);
    assert.ok(stale.errors.some(error => error.includes(f.V.INPUT_FILES[name].path) && error.includes('stale')),stale.errors.join('\n'));
    assert.equal(f.check({writeExclusions:true}).ok,true);
  }
  fs.appendFileSync(path.join(f.rootDir,f.V.MODEL_FILE),'\n// changed rule revision\n');
  assert.ok(f.check().errors.some(error => error.includes('stale model hash')));
});

test('validator detects altered exclusions, omitted file metadata and invalid check dates',async t => {
  const f = await repositoryFixture(t);
  for (const tamper of [
    manifest => {manifest.exclusions = [];},
    manifest => {manifest.files.pop();},
    manifest => {manifest.files[0].count += 1;},
    manifest => {manifest.checkedAt = '2026-02-30';},
    manifest => {manifest.files[0].checkedAt = '2027-01-01';}
  ]) {
    assert.equal(f.check({writeExclusions:true}).ok,true);
    const manifest = JSON.parse(fs.readFileSync(f.manifestPath,'utf8')); tamper(manifest);
    fs.writeFileSync(f.manifestPath,JSON.stringify(manifest)); assert.equal(f.check().ok,false);
  }
  fs.writeFileSync(f.manifestPath,'null'); assert.equal(f.check().ok,false);
});

test('validator rejects malformed records, impossible dates, duplicate IDs and invalid coordinates',async () => {
  const V = await validator;
  const invalid = [
    d => {delete d.places.places[0].name;},
    d => {d.places.places[0].category = 'food';},
    d => {d.places.places[0].sourceCheckedAt = '2026-02-30';},
    d => {d.places.places[0].sourceUrl = 'https://name:password@example.org';},
    d => {d.places.places[0].lat = '37.5';},
    d => {d.places.places[0].lng = null;},
    d => {d.places.places[0].lat = 0;},
    d => {d.walks.walks[0].id = d.places.places[0].id;},
    d => {d.drives.drives[0].route = [d.drives.drives[0].route[0]];},
    d => {d.drives.drives[0].route = Array(8).fill(d.drives.drives[0].route[0]);},
    d => {d.drives.drives[0].route[1] = null;},
    d => {d.drives.drives[0].lat += .1;},
    d => {d.drives.drives[0].address = '다른 출발지';},
    d => {d.drives.drives[0].route[1].sourceUrl = 'javascript:alert(1)';}
  ];
  for (const mutate of invalid) {
    const data = fixtureData(); mutate(data);
    assert.ok(V.inspectData(data,{checkedAt:CHECKED}).errors.length,mutate.toString());
  }
  const unknown = fixtureData(); unknown.places.places[0].lat = null; unknown.places.places[0].lng = null;
  assert.deepEqual(V.inspectData(unknown,{checkedAt:CHECKED}).errors,[]);
});

test('validator accepts future closure dates and last weekdays but rejects malformed closure rules',async () => {
  const V=await validator,data=fixtureData();
  data.places.places[0].closedDates=['2027-01-05','2027-01-06','2028-02-29'];
  data.walks.walks[0].closedWeekdays=[{day:1,weeks:[1,3,'last']}];
  assert.deepEqual(V.inspectData(data,{checkedAt:CHECKED}).errors,[]);
  for(const closedDates of ['2027-01-05',['2027-02-29'],['2027-02-30'],['2027-1-5'],[null],
    ['2027-01-05','2027-01-05']]) {
    const invalid=fixtureData();invalid.places.places[0].closedDates=closedDates;
    assert.ok(V.inspectData(invalid,{checkedAt:CHECKED}).errors.some(error=>error.includes('.closedDates')),
      JSON.stringify(closedDates));
  }
  for(const weeks of [[],[0],[6],['1'],['LAST'],[null]]) {
    const invalid=fixtureData();invalid.walks.walks[0].closedWeekdays=[{day:1,weeks}];
    assert.ok(V.inspectData(invalid,{checkedAt:CHECKED}).errors.some(error=>error.includes('.closedWeekdays')),
      JSON.stringify(weeks));
  }
});

test('invalid data cannot overwrite a previous exclusion manifest',async t => {
  const f = await repositoryFixture(t); assert.equal(f.check({writeExclusions:true}).ok,true);
  const before = fs.readFileSync(f.manifestPath,'utf8');
  f.data.drives.drives[0].route[0].lat = null; f.write('drives',f.data.drives);
  assert.equal(f.check({writeExclusions:true}).ok,false);
  assert.equal(fs.readFileSync(f.manifestPath,'utf8'),before);
  fs.unlinkSync(path.join(f.rootDir,f.V.INPUT_FILES.walks.path));
  assert.ok(f.check().errors.some(error => error.includes('missing input file')));
});

test('production catalogs pass full validation and all complete routes preserve published visiting order',async () => {
  const V = await validator, result = V.validateRepository({rootDir:ROOT});
  assert.equal(result.ok,true,result.errors.join('\n'));
  const data = Object.fromEntries(Object.entries(V.INPUT_FILES).map(([name,spec]) => [name,JSON.parse(fs.readFileSync(path.join(ROOT,spec.path),'utf8'))]));
  const exclusions = JSON.parse(fs.readFileSync(path.join(ROOT,V.EXCLUSIONS_FILE),'utf8'));
  const visible = M.normalizeCatalog(data.places,data.drives,data.walks,exclusions).places;
  assert.deepEqual(M.crossCatalogMatches(visible,data.restaurants,data.events),[]);
  let ready = 0;
  for (const raw of data.drives.drives) {
    const route = M.routeUrl(raw.route,'car');
    if (!raw.route.every(M.point)) { assert.equal(route,''); continue; }
    ready++;
    const url = new URL(route);
    assert.deepEqual(url.pathname.slice('/link/by/car/'.length).split('/').map(decodeURIComponent),raw.route.map(p => `${p.name},${p.lat},${p.lng}`));
    assert.deepEqual([raw.lat,raw.lng,raw.address],[raw.route[0].lat,raw.route[0].lng,raw.route[0].address]);
  }
  assert.ok(ready >= 6,'at least six published drives have complete navigation coordinates');
});
