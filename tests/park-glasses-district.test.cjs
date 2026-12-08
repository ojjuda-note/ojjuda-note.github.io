const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync,readdirSync,statSync}=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const tilesDir=path.join(root,'park/adm-tiles');

// Stands in for the published tile files, so the lookups below run offline.
function serveTiles(calls=[]) {
  return async url => {
    const name=String(url).split('/').pop();
    calls.push(name);
    try {
      return {ok:true,status:200,json:async()=>JSON.parse(readFileSync(path.join(tilesDir,name),'utf8'))};
    } catch {
      return {ok:false,status:404,json:async()=>({})};
    }
  };
}

test('the published district tiles stay small enough to fetch over a phone',()=>{
  const files=readdirSync(tilesDir).filter(name=>name.endsWith('.json')&&name!=='index.json');
  assert.ok(files.length>300,'every tile of the country is published');
  let total=0,largest=0,largestName='';
  for(const name of files) {
    assert.match(name,/^-?\d+_-?\d+\.json$/,'a tile is named by its coordinate key');
    const size=statSync(path.join(tilesDir,name)).size;
    total+=size;
    if(size>largest){largest=size;largestName=name;}
  }
  assert.ok(total<8*1024*1024,`the tiles total ${Math.round(total/1024)} KiB`);
  assert.ok(largest<120*1024,`the largest tile ${largestName} is ${largest} bytes`);
  const index=JSON.parse(readFileSync(path.join(tilesDir,'index.json'),'utf8'));
  assert.equal(index.tileDegrees,0.2);
  assert.equal(index.version,1);
  assert.equal(Object.keys(index.tiles).length,files.length);
  assert.ok(index.districts>3000,'every 읍·면·동 of the source is present');
  assert.match(readFileSync(path.join(tilesDir,'CREDITS.txt'),'utf8'),/통계청 SGIS.*vuski\/admdongkor/);
});

test('districtAt names the 구·읍·면·동 under the city for real coordinates',async()=>{
  const {districtAt,cityAt,tileKeyAt}=await import('../note/glasses-city.mjs');
  globalThis.fetch=serveTiles();
  const samples=[
    [35.872081,128.648779,'대구','수성구 만촌1동','179_643'],
    [36.060211,128.346748,'칠곡군','북삼읍','180_641'],
    [36.10031,128.233529,'김천시','남면','180_641'],
    [37.573362,126.970888,'서울','종로구 사직동','187_634'],
  ];
  for(const [lat,lon,city,district,key] of samples) {
    assert.equal(cityAt(lat,lon),city,'the offline city stays the first line');
    assert.equal(tileKeyAt(lat,lon),key);
    assert.equal(await districtAt(lat,lon),district);
  }
  assert.equal(await districtAt(NaN,127),'' );
  assert.equal(await districtAt(0,0),'','a point outside the country has no district');
});

test('a tile is fetched once, shared by simultaneous fixes and remembered',async()=>{
  const {districtAt}=await import('../note/glasses-city.mjs');
  const calls=[];
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  globalThis.fetch=async url=>{calls.push(String(url)); await gate; return serveTiles()(url);};
  const first=districtAt(33.4996,126.5312), second=districtAt(33.505,126.535);
  assert.equal(calls.length,1,'two fixes inside one tile share a single request');
  release();
  const [a,b]=await Promise.all([first,second]);
  assert.ok(a.length>0&&b.length>0);
  await districtAt(33.4996,126.5312);
  assert.equal(calls.length,1,'the answered tile is kept');
  assert.match(calls[0],/^https:\/\/ojjuda\.kr\/park\/adm-tiles\/167_632\.json$/);
});

test('a dropped tile keeps the city alone and is asked again on the next fix',async()=>{
  const {districtAt}=await import('../note/glasses-city.mjs');
  const calls=[];
  let drop=true;
  globalThis.fetch=async url=>{calls.push(String(url)); if(drop) throw Error('network'); return serveTiles()(url);};
  assert.equal(await districtAt(35.16,129.16),'');
  assert.equal(calls.length,1);
  drop=false;
  assert.ok((await districtAt(35.16,129.16)).length>0,'a failed tile is not remembered as empty');
  assert.equal(calls.length,2);
});

test('a response that is not a district tile is left alone',async()=>{
  const {districtAt}=await import('../note/glasses-city.mjs');
  let asked=0;
  globalThis.fetch=async()=>{asked++;return {ok:true,status:200,json:async()=>({source:'kma',temperature:-2,label:'눈'})};};
  assert.equal(await districtAt(36.35,127.42),'');
  assert.equal(asked,1);
});

test('the G2 page shows the city, the 구·동 and the weather without overlapping boxes',async()=>{
  const file=readFileSync(path.join(root,'note/glasses-even-g2.mjs'),'utf8').replace(/^import [^;]+;/,'');
  const {g2Page}=await import('data:text/javascript;base64,'+Buffer.from(file).toString('base64'));
  const view={time:'10:05',clockText:'12월 8일 (화) · 10:05',battery:72,charging:false,speed:4.2,
    city:'김천시',district:'남면',weatherText:'2°C · 맑음',weather:'김천시 · 2°C · 맑음',
    cards:[{oneLine:'첫째',distance:'1km 이내'},{oneLine:'둘째',distance:'2km 이내'}]};
  const nested=new Set(['firstdist','seconddist','fulldist','reader']);
  for(const reader of [null,{title:'답카드 1/1',body:'답',distance:'3km 이내'}]) {
    const page=g2Page({...view,reader});
    const boxes=page.textObject;
    assert.equal(page.containerTotalNum,boxes.length);
    assert.ok(boxes.length<=8,'the glasses page holds at most eight text boxes');
    assert.equal(new Set(boxes.map(box=>box.containerID)).size,boxes.length,'container IDs stay unique');
    assert.equal(new Set(boxes.map(box=>box.containerName)).size,boxes.length);
    assert.equal(boxes.filter(box=>box.isEventCapture===1).length,1);
    for(const box of boxes) {
      assert.ok(box.xPosition>=0&&box.yPosition>=0&&box.xPosition+box.width<=576&&box.yPosition+box.height<=288,
        box.containerName+' stays inside the frame');
      assert.ok(box.width>0&&box.height>0);
    }
    for(const a of boxes) for(const b of boxes) {
      if(a===b||nested.has(a.containerName)||nested.has(b.containerName)) continue;
      const overlap=a.xPosition<b.xPosition+b.width&&b.xPosition<a.xPosition+a.width&&
        a.yPosition<b.yPosition+b.height&&b.yPosition<a.yPosition+a.height;
      assert.equal(overlap,false,a.containerName+' overlaps '+b.containerName);
    }
    const inside=(inner,outer)=>inner.xPosition>=outer.xPosition&&inner.yPosition>=outer.yPosition&&
      inner.xPosition+inner.width<=outer.xPosition+outer.width&&inner.yPosition+inner.height<=outer.yPosition+outer.height;
    const box=name=>boxes.find(item=>item.containerName===name);
    const place=box('weather');
    assert.ok(place.xPosition+place.width<=348,'the place box keeps clear of the cards');
    if(reader) {
      assert.equal(place.content,'남면 · 2°C · 맑음');
      assert.ok(place.yPosition>=228,'the merged line stays under the opened card');
      inside(box('reader'),box('full'));inside(box('fulldist'),box('full'));
    } else {
      assert.equal(place.content,'김천시\n남면\n2°C · 맑음');
      assert.ok(place.yPosition+place.height<=288);
      inside(box('firstdist'),box('first'));inside(box('seconddist'),box('second'));
    }
  }
  // A long district name is shortened inside the box instead of running over it.
  const long=g2Page({...view,district:'종로구 종로1·2·3·4가동 종로5·6가동 '.repeat(2).trim()});
  const line=long.textObject.find(box=>box.containerName==='weather').content.split('\n')[1];
  assert.match(line,/…$/);
  assert.ok(Array.from(line).filter(char=>char.codePointAt(0)>=128).length<=26,'the shortened name fits the box width');
  // Without a district the box keeps the city and the weather only.
  assert.equal(g2Page({...view,district:''}).textObject.find(box=>box.containerName==='weather').content,'김천시\n2°C · 맑음');
  // The merged line of an opened card is shortened as one line, not per part.
  const wide=g2Page({...view,district:'종로구 종로1·2·3·4가동 종로5·6가동 '.repeat(2).trim(),
    reader:{title:'답카드 1/1',body:'답',distance:'1km 이내'}});
  const merged=wide.textObject.find(box=>box.containerName==='weather').content;
  assert.match(merged,/…$/);
  assert.ok(Array.from(merged).filter(char=>char.codePointAt(0)>=128).length<=26,'the merged line stays on one line of the box');
});
