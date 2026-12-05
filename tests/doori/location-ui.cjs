'use strict';
// Real Doori modules with synthetic locations, fake Leaflet and fully mocked HTTP.
// No production accounts, map tiles, GPS hardware or real movement records are used.
// Node 20+, jsdom 26.x; DOORI_TEST_NODE_MODULES may point to its node_modules directory.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
function requireJsdom(){
  for(const candidate of ['jsdom',process.env.DOORI_TEST_NODE_MODULES&&path.join(process.env.DOORI_TEST_NODE_MODULES,'jsdom'),
    process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES&&path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'jsdom'),
    '/tmp/doori-members-qa/node_modules/jsdom'].filter(Boolean)){
    try{return require(candidate);}catch(error){if(error.code!=='MODULE_NOT_FOUND')throw error;}
  }
  throw Error('Install jsdom@26.1.0 and set DOORI_TEST_NODE_MODULES.');
}
const {JSDOM,VirtualConsole}=requireJsdom();
const root=process.argv[2]?path.resolve(process.argv[2]):path.resolve(__dirname,'../..');
const html=fs.readFileSync(path.join(root,'doori/index.html'),'utf8');
const handoffCode='a'.repeat(64);
const user={id:'00000000-0000-4000-8000-000000000001',name:'위치회원QA'};
const other={id:'00000000-0000-4000-8000-000000000004',name:'다른계정QA'};
const rooms=[
  {id:'10000000-0000-4000-8000-000000000001',partner:{id:'00000000-0000-4000-8000-000000000002',name:'상대A QA'},relation:'연인',archived_at:null},
  {id:'10000000-0000-4000-8000-000000000002',partner:{id:'00000000-0000-4000-8000-000000000003',name:'상대B QA'},relation:'연인',archived_at:null}
];
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function settle(){for(let index=0;index<6;index++)await flush();}
function todayKST(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
function sample(lat=37.50123,lng=127.02123,extra={}){return {lat,lng,accuracy:12,updated:Date.now()/1000,segment:'qa-segment',...extra};}

function fakeLeaflet(w){
  const state={maps:[],markers:[],lines:[],circles:[]};
  function layer(kind,options={}){return {kind,options:{...options},handlers:{},removed:0,
    addTo(map){this.map=map;map.layers.add(this);return this;},
    on(type,fn){this.handlers[type]=fn;return this;},off(){this.handlers={};return this;},
    remove(){this.removed++;this.map?.layers.delete(this);return this;}};}
  const L={
    map(element){const map={element,layers:new Set(),moves:[],removed:0,zoom:11,center:[36.35,127.85],handlers:{},
      setView(point,zoom){this.center=Array.from(point);this.zoom=zoom;this.moves.push({kind:'setView',point:this.center});return this;},
      panTo(point){this.center=Array.from(point);this.moves.push({kind:'panTo',point:this.center});return this;},
      fitBounds(points){const list=points.points||points;this.moves.push({kind:'fitBounds',points:structuredClone(list)});if(list.length)this.center=Array.from(list[0]);return this;},
      getZoom(){return this.zoom;},getCenter(){return {lat:this.center[0],lng:this.center[1]};},
      on(type,fn){this.handlers[type]=fn;return this;},off(){this.handlers={};return this;},invalidateSize(){},
      removeLayer(item){item.remove();return this;},remove(){this.removed++;for(const item of [...this.layers])item.remove();}};
      state.maps.push(map);return map;},
    control:{zoom:()=>({addTo(){}})},tileLayer:()=>layer('tile'),divIcon:options=>options,
    latLngBounds(points){return {points:Array.from(points),isValid(){return this.points.length>0;},pad(){return this;},extend(point){this.points.push(point);return this;}};},
    marker(point,options){const marker=Object.assign(layer('marker',options),{point:Array.from(point),icon:w.document.createElement('div'),positionUpdates:0,
      setLatLng(next){this.point=Array.from(next);this.positionUpdates++;return this;},setIcon(icon){this.options.icon=icon;return this;},
      bindPopup(content){this.popup=content;return this;},setPopupContent(content){this.popup=content;return this;},openPopup(){this.popupOpen=true;return this;},closePopup(){this.popupOpen=false;return this;},
      bindTooltip(content){this.tooltip=content;return this;},setTooltipContent(content){this.tooltip=content;return this;},
      getElement(){return this.icon;},setOpacity(value){this.opacity=value;return this;},setZIndexOffset(value){this.zIndexOffset=value;return this;}});
      state.markers.push(marker);return marker;},
    circle(point,options){const circle=Object.assign(layer('circle',options),{point:Array.from(point),
      setLatLng(next){this.point=Array.from(next);return this;},setRadius(radius){this.radius=radius;return this;},setStyle(style){Object.assign(this.options,style);return this;}});
      state.circles.push(circle);return circle;},
    polyline(points,options){const line=Object.assign(layer('polyline',options),{points:Array.from(points,point=>Array.from(point)),
      setLatLngs(next){this.points=Array.from(next,point=>Array.from(point));return this;},setStyle(style){Object.assign(this.options,style);return this;}});
      state.lines.push(line);return line;}
  };
  return {L,state};
}

async function harness(options={}){
  const errors=[],requests=[],confirmations=[],deviceCalls=[],intervals=[],gates=new Map(),failures=new Map(),watchers=new Map(),fixes=[];
  const virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',error=>errors.push(error.message));
  const dom=new JSDOM(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),{url:options.url||'https://ojjuda.kr/doori/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole});
  const w=dom.window,context=dom.getInternalVMContext();let hidden=false,consent=true,actor=user,leaseSerial=0,version=0,clock=Date.now();
  class Clock extends Date{constructor(...args){super(...(args.length?args:[clock]));}static now(){return clock;}}
  Object.assign(w,{structuredClone,TextEncoder,AbortSignal,scrollTo(){},matchMedia:()=>({matches:false,addEventListener(){}}),
    confirm(message){confirmations.push(message);return consent;},isSecureContext:true,Date:Clock});
  Object.defineProperty(w.document,'hidden',{get:()=>hidden,configurable:true});
  Object.defineProperty(w.document,'visibilityState',{get:()=>hidden?'hidden':'visible',configurable:true});
  if(options.android)Object.defineProperty(w.navigator,'userAgent',{value:'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36',configurable:true});
  w.setInterval=(fn,delay)=>{intervals.push({fn,delay,active:true});return intervals.length;};
  w.clearInterval=id=>{if(intervals[id-1])intervals[id-1].active=false;};
  w.HTMLElement.prototype.getClientRects=function(){return this.isConnected&&!this.closest('[hidden]')?[{x:0,y:0,width:360,height:300}]:[];};
  w.HTMLElement.prototype.scrollIntoView=function(){};
  w.navigator.geolocation={
    watchPosition(success,failure,settings){const id=deviceCalls.filter(call=>call.kind==='watch').length+1;deviceCalls.push({kind:'watch',id,settings});watchers.set(id,{success,failure});return id;},
    clearWatch(id){deviceCalls.push({kind:'clear',id});watchers.delete(id);},
    getCurrentPosition(success,failure,settings){deviceCalls.push({kind:'current',settings,at:clock});fixes.push({success,failure});}
  };
  w.navigator.vibrate=()=>true;w.Notification={permission:'default',requestPermission:async()=>{throw Error('Unexpected notification permission');}};
  const {L,state:maps}=fakeLeaflet(w);w.L=L;
  const style=w.document.createElement('link');style.id='doori-date-leaflet-style';style.dataset.ready='1';w.document.head.append(style);
  const database=new Map(rooms.map((room,index)=>[room.id,{mine:false,theirs:options.partnerSharing!==false,
    history_mine:false,history_theirs:options.partnerHistory!==false,day:todayKST(),shared_until:clock/1000+900,points:[],lease:null,
    trails:[{user_id:user.id,points:[sample(37.50123+index,127.02123,{updated:Date.now()/1000-90}),sample(37.50133+index,127.02133,{updated:Date.now()/1000-60})]},
      {user_id:room.partner.id,points:[sample(37.50223+index,127.02223,{updated:Date.now()/1000-90}),sample(37.50233+index,127.02233,{updated:Date.now()/1000-60})]}]}]));
  const backgroundCapability=options.backgroundSupported===false?{}:{background_mine:false};
  function locationFor(id){const data=database.get(id);if(!data)return {...backgroundCapability,mine:false,theirs:false,history_mine:false,history_theirs:false,day:todayKST(),shared_until:null,points:[]};
    return {...backgroundCapability,mine:data.mine,theirs:data.theirs,history_mine:data.history_mine,history_theirs:data.history_theirs,day:data.day,
      shared_until:data.mine&&data.theirs?data.shared_until:null,
      points:data.mine&&data.theirs?structuredClone(data.points):[]};}
  function snapshot(id=null,who=actor,small=false){const spaces=who.id===user.id?rooms:[],room=spaces.find(item=>item.id===id);
    return {user:who,spaces:structuredClone(spaces),pair:room?{id:room.id,partner:room.partner,archived_at:room.archived_at}:null,pair_id:room?.id||null,
      version:'location-'+version,records_version:'records-'+(room?.id||'none'),location:locationFor(room?.id),
      invite_version:null,invite_expires_at:null,...(small?{}:{hearts:[],records:room?[{kind:'settings',id:'settings',rev:1,data:{start:todayKST(),motto:'공간기록QA'}}]:[]})};}
  function todayResult(id){const data=database.get(id),shared=!!(data?.mine&&data.theirs&&data.history_mine&&data.history_theirs);
    return {pair_id:id,day:data?.day||todayKST(),shared,shared_until:shared?data.shared_until:null,trails:shared?structuredClone(data.trails):[]};}
  let todayOverride=null,backgroundOverride=null;
  const response=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>structuredClone(data),text:async()=>''});
  w.fetch=async(url,init={})=>{
    const pathname=new URL(url,w.location.href).pathname,body=JSON.parse(init.body||'{}'),payload=body.payload||{};
    const key=pathname.endsWith('/doori_location')?'location:'+body.action+(body.action==='location'?':'+payload.mode:''):
      pathname.endsWith('/doori_location_background')?'background:'+body.action:body.action||pathname;
    requests.push({pathname,key,...body,headers:init.headers,keepalive:init.keepalive});
    if(pathname.endsWith('/design-v4.txt'))return {ok:false};
    if(pathname.endsWith('/doori_spaces_ready'))return response(1);
    if(pathname.endsWith('/auth/v1/token')){if(gates.has('refresh'))await gates.get('refresh').promise;return response({access_token:'qa-refreshed',refresh_token:'qa-refresh',user:actor,expires_in:3600});}
    if(pathname.endsWith('/auth/v1/logout'))return response(null,204);
    if(pathname.endsWith('/doori_members')&&body.action==='requests')return response({incoming:[],outgoing:[]});
    if(pathname.endsWith('/doori_spaces')&&(body.action==='state'||body.action==='status')){
      const result=snapshot(payload.pair_id,actor,body.action==='status');if(gates.has(body.action))await gates.get(body.action).promise;return response(result);}
    if(pathname.endsWith('/doori_location_background')&&body.action==='issue'){
      const result=backgroundOverride||{handoff_code:handoffCode,expires_at:clock/1000+90};
      if(gates.has(key))await gates.get(key).promise;return response(result);
    }
    if(pathname.endsWith('/doori_location')){
      const failure=failures.get(key)?.shift();
      if(failure){if(gates.has(key))await gates.get(key).promise;return response({message:'위치 요청을 다시 확인해 주세요.'},failure);}
      const data=database.get(payload.pair_id),room=rooms.find(item=>item.id===payload.pair_id);let result;
      if(!data)return response({message:'공간 연결을 다시 확인해 주세요.'},403);
      if(body.action==='today')result=todayOverride||todayResult(payload.pair_id);
      else if(body.action==='clear'){data.trails=data.trails.filter(trail=>trail.user_id!==user.id);result=todayResult(payload.pair_id);}
      else if(body.action==='location'){
        if(payload.mode==='on'){data.mine=true;data.history_mine=payload.share_today===true;data.lease='qa-lease-'+(++leaseSerial);data.shared_until=clock/1000+900;version++;}
        else if(payload.mode==='off'){if(!payload.lease||payload.lease===data.lease){data.mine=false;data.history_mine=false;data.points=[];data.lease=null;version++;}}
        else if(payload.mode==='point'){
          const point={user_id:user.id,lat:payload.lat,lng:payload.lng,accuracy:payload.accuracy,updated:payload.sampled_at/1000};
          if (!data.theirs) data.points=[];
          else if (options.partnerFixOnUpload===false) data.points=[...data.points.filter(p=>p.user_id!==user.id),point];
          else data.points=[point,{user_id:room.partner.id,...sample(37.50223,127.02223,{updated:clock/1000})}];
          data.shared_until=clock/1000+900;version++;
        }else throw Error('Unexpected location mode '+payload.mode);
        result={location:locationFor(payload.pair_id),...(payload.mode==='on'?{lease:data.lease}:{})};
      }else throw Error('Unexpected location action '+body.action);
      if(gates.has(key))await gates.get(key).promise;
      return response(result);
    }
    if(pathname.endsWith('/doori_cycle')&&body.action==='state')return response({pair_id:payload.pair_id,mine:{settings:{cycle_days:28,period_days:5,prediction_enabled:false,rev:0},periods:[],intimacy:[],sharing:{periods:false,intimacy:false,rev:0}},partner:{...rooms[0].partner,settings:null,periods:[],intimacy:[],sharing:{periods:false,intimacy:false}}});
    throw Error('Unexpected HTTP request '+pathname+' '+body.action);
  };
  // The production config owns the shared Supabase SDK. Mock that external
  // boundary so auth.js, account switches and the real location modules run together.
  let canonical=null;
  const authListeners=[];
  function emitAuth(event,session){canonical=session;for(const listener of authListeners)listener(event,session);}
  w.OjjudaGetClient=async()=>({auth:{
    async getSession(){return {data:{session:canonical},error:null};},
    onAuthStateChange(listener){authListeners.push(listener);return {data:{subscription:{unsubscribe(){}}}};},
    async refreshSession(){
      if(gates.has('refresh'))await gates.get('refresh').promise;
      assert(canonical,'an existing shared session is required for refresh');
      const refreshed={...canonical,access_token:canonical.access_token+'-refreshed',expires_at:clock/1000+3600};
      emitAuth('TOKEN_REFRESHED',refreshed);return {data:{session:refreshed},error:null};
    },
    async signOut(options){assert.equal(options.scope,'local');emitAuth('SIGNED_OUT',null);return {error:null};},
    async setSession(){throw Error('Unexpected legacy auth migration');},
    async signInWithPassword(){throw Error('Unexpected password authentication');}
  }});
  const run=source=>vm.runInContext(source,context);
  const scripts=Array.from(html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/gi)).map(match=>new URL(match[1],w.location.href).pathname).filter(source=>source.startsWith('/features/doori/'));
  for(const expected of ['location-map.js','location.js','location-background.js'])assert(scripts.some(source=>source.endsWith('/'+expected)),'index loads '+expected);
  for(const source of scripts)vm.runInContext(fs.readFileSync(path.join(root,source.slice(1)),'utf8'),context,{filename:source});
  await settle();
  await run('dooriAccountReady()');assert.equal(run('dooriSharedAuthEnabled'),true,'the real common-auth bridge is exercised');
  const $=selector=>w.document.querySelector(selector);
  async function signed(index=0,who=user,instance='QA-SESSION'){
    actor=who;w.sessionStorage.setItem('doori.ojjuda.identity.v1',JSON.stringify({user:who.id,instance}));
    emitAuth('SIGNED_IN',{user:who,access_token:'qa-access-'+instance,refresh_token:'qa-refresh',expires_at:clock/1000+3600});
    await new Promise(resolve=>setTimeout(resolve,0));await settle();await run('poll()');await settle();
    if(index!==null)await run('selectSpace('+JSON.stringify(rooms[index].id)+')');await settle();
  }
  function hold(key){let release;const promise=new Promise(resolve=>release=resolve);gates.set(key,{promise,release});}
  function release(key){const gate=gates.get(key);gates.delete(key);gate?.release();}
  function count(key){return requests.filter(request=>request.key===key).length;}
  function activeLayers(kind){return maps.maps.flatMap(map=>[...map.layers]).filter(layer=>layer.kind===kind);}
  return {dom,w,run,$,requests,deviceCalls,confirmations,intervals,watchers,fixes,maps,database,signed,hold,release,count,activeLayers,
    consent(value){consent=value;},todayOverride(value){todayOverride=value;},backgroundOverride(value){backgroundOverride=value;},
    advance(ms){clock+=ms;},now(){return clock;},
    partnerJoins(){const data=database.get(rooms[0].id);data.theirs=true;data.points=[];data.shared_until=clock/1000+900;version++;},
    partnerSendsFix(){database.get(rooms[0].id).points.push({user_id:rooms[0].partner.id,...sample(35.1,129,{updated:clock/1000})});version++;},
    hide(){hidden=true;w.document.dispatchEvent(new w.Event('visibilitychange'));},show(){hidden=false;w.document.dispatchEvent(new w.Event('visibilitychange'));},
    emit(point=sample(37.50123,127.02123,{updated:clock/1000})){const fix=fixes.at(-1)||[...watchers.values()].at(-1);assert(fix,'an explicit location request exists');fix.success({coords:{latitude:point.lat,longitude:point.lng,accuracy:point.accuracy},timestamp:point.updated*1000});},
    deny(){(fixes.at(-1)||[...watchers.values()].at(-1))?.failure({code:1,message:'permission denied'});},
    fail(key,statuses){failures.set(key,statuses.slice());},
    snapshot,locationFor,
    assertNoErrors(){assert.deepEqual(errors,[],'no runtime errors in the real Doori modules');},
    close(){hidden=true;run('dooriEndWatch();dooriDisposeLocationPage();dooriResetBackgroundHandoff();current="home"');for(const gate of gates.values())gate.release();dom.window.close();}};
}

const cases=[];
function test(name,fn){cases.push({name,fn});}
async function openLocation(h){h.run("setPage('location')");await settle();assert(h.$('#dooriLocationPage'),'real location page opens');}
async function click(h,selector){const control=h.$(selector);assert(control,selector+' exists');control.click();await settle();}
async function start(h){await click(h,'#dooriLocationShare');assert.equal(h.count('location:location:on'),1);}
async function showToday(h){await click(h,'[data-location-mode="today"]');}
function exactLayers(h){return [...h.activeLayers('marker'),...h.activeLayers('polyline'),...h.activeLayers('circle')];}

test('opening the location map and its today tab never starts GPS or records a path',async()=>{
  const h=await harness();
  try{
    await h.signed();await openLocation(h);await showToday(h);
    assert.equal(h.deviceCalls.length,0);assert.equal(h.count('location:location:on'),0);
    assert.equal(h.count('location:location:point'),0);assert.equal(h.count('location:today'),0);
    assert.equal(exactLayers(h).length,0);assert.equal(h.confirmations.length,0);h.assertNoErrors();
  }finally{h.close();}
});

test('declining sharing consent starts neither a lease nor a GPS request',async()=>{
  const h=await harness();
  try{
    await h.signed();await openLocation(h);h.consent(false);await click(h,'#dooriLocationShare');
    assert.equal(h.confirmations.length,1);assert.match(h.confirmations[0],/오늘|동선/);
    assert.equal(h.count('location:location:on'),0);assert.equal(h.deviceCalls.length,0);h.assertNoErrors();
  }finally{h.close();}
});

test('explicit consent opts into today history and sends measured timestamps without duplicate or old samples',async()=>{
  const h=await harness();
  try{
    await h.signed();await openLocation(h);await start(h);
    const on=h.requests.find(request=>request.key==='location:location:on');
    assert.equal(on.payload.share_today,true);assert.equal(on.payload.pair_id,rooms[0].id);
    assert.equal(h.deviceCalls.filter(call=>call.kind==='watch').length,0);
    assert.equal(h.deviceCalls.filter(call=>call.kind==='current').length,1);
    assert.equal(h.deviceCalls.find(call=>call.kind==='current').settings.maximumAge,0);
    const position=sample(37.50123,127.02123,{updated:(Date.now()-10000)/1000});h.emit(position);await settle();
    const sent=h.requests.find(request=>request.key==='location:location:point');assert(sent);
    assert.equal(sent.payload.sampled_at,Math.floor(position.updated*1000));assert.equal(sent.payload.lease,h.database.get(rooms[0].id).lease);
    h.emit(position);h.emit(sample(37.5,127.02,{updated:(Date.now()-100000)/1000}));await settle();
    assert.equal(h.count('location:location:point'),1);h.assertNoErrors();
  }finally{h.close();}
});

test('location collection waits ten minutes between fresh single fixes and never uses a continuous watch',async()=>{
  const h=await harness();
  try{
    await h.signed();await openLocation(h);await start(h);h.emit();await settle();
    assert.equal(h.deviceCalls.filter(call=>call.kind==='current').length,1);
    h.advance(599999);
    for(const timer of h.intervals.filter(timer=>timer.active&&timer.delay<600000))await timer.fn();
    await settle();assert.equal(h.deviceCalls.filter(call=>call.kind==='current').length,1,'no extra device sample before ten minutes');
    h.advance(1);
    for(const timer of h.intervals.filter(timer=>timer.active&&timer.delay<=600000))await timer.fn();
    await settle();assert.equal(h.deviceCalls.filter(call=>call.kind==='current').length,2,'a new fix is requested at ten minutes');
    assert(h.deviceCalls.filter(call=>call.kind==='current').every(call=>call.settings.maximumAge===0));
    h.emit(sample(37.50143,127.02143,{updated:h.now()/1000}));await settle();
    assert.equal(h.requests.filter(request=>request.key==='location:location:point').at(-1).payload.sampled_at,h.now());
    assert.equal(h.deviceCalls.filter(call=>call.kind==='watch').length,0);h.assertNoErrors();
  }finally{h.close();}
});

test('the first sharer takes a fresh fix when the partner joins, without waiting ten minutes',async()=>{
  const h=await harness({partnerSharing:false,partnerFixOnUpload:false});
  try{
    await h.signed();await openLocation(h);await start(h);h.emit();await settle();
    assert.equal(exactLayers(h).length,0);
    h.advance(30000);h.partnerJoins();await h.run('poll()');
    for(const timer of h.intervals.filter(timer=>timer.active&&timer.delay<=30000))await timer.fn();
    assert.equal(h.fixes.length,2);assert.equal(h.count('location:location:point'),1,'no replay of the pre-consent sample');
    h.emit();await settle();assert.equal(h.activeLayers('marker').length,1);
    assert.equal(h.requests.filter(r=>r.key==='location:location:point').at(-1).payload.sampled_at,h.now());
    h.advance(6500);h.partnerSendsFix();await h.run('poll()');await settle();
    assert.equal(h.activeLayers('marker').length,2);assert.equal(h.fixes.length,2);
    assert.equal(h.maps.maps.at(-1).moves.at(-1).kind,'fitBounds');
  }finally{h.close();}
});

test('temporary GPS failure and a coarse first fix are retried, with a bounded delay',async()=>{
  const h=await harness();
  try{
    await h.signed();await openLocation(h);await start(h);
    h.fixes.at(-1).failure({code:3});await settle();
    assert.equal(h.count('location:location:off'),0);
    h.advance(60000);h.run('dooriCollectLocation()');assert.equal(h.fixes.length,2);
    h.emit(sample(37.5,127,{accuracy:1000,updated:h.now()/1000}));await settle();
    h.run('dooriCollectLocation()');assert.equal(h.fixes.length,2);assert.equal(h.count('location:location:point'),0);
    h.advance(60000);h.run('dooriCollectLocation()');h.emit();await settle();
    assert.equal(h.activeLayers('marker').length,2);h.assertNoErrors();
  }finally{h.close();}
});

test('repeated upload failures stop foreground GPS after three retries',async()=>{
  const h=await harness();
  try{
    await h.signed();await openLocation(h);await start(h);
    h.fail('location:location:point',[503,503,503,503]);
    for(let attempt=0;attempt<4;attempt++){
      if(attempt){h.advance(60000);h.run('dooriCollectLocation()');}
      h.emit();await settle();
    }
    assert.equal(h.count('location:location:off'),1);assert.equal(h.run('dooriLease'),null);
    h.advance(60000);h.run('dooriCollectLocation()');assert.equal(h.fixes.length,4);
  }finally{h.close();}
});

test('live point updates reuse the same map and preserve a user-selected viewport',async()=>{
  const h=await harness();
  try{
    await h.signed();await openLocation(h);await start(h);h.emit(sample(37.50123,127.02123,{updated:(Date.now()-20000)/1000}));await settle();
    const node=h.$('#dooriLocationMap'),map=h.maps.maps.at(-1),created=h.maps.maps.length;
    assert(map,'actual location renderer creates a Leaflet map');assert.equal(h.activeLayers('marker').length,2);
    map.panTo([37.6,127.1]);const moves=map.moves.length;
    h.advance(600000);h.run('dooriCollectLocation()');
    h.emit(sample(37.50143,127.02143,{updated:h.now()/1000}));await settle();
    assert.equal(h.$('#dooriLocationMap'),node);assert.equal(h.maps.maps.length,created);assert.equal(map.moves.length,moves);
    assert.deepEqual(map.center,[37.6,127.1]);assert(h.activeLayers('marker').some(marker=>marker.point[0]===37.50143));h.assertNoErrors();
  }finally{h.close();}
});

test('legacy live-only or one-sided history sharing never reads or reveals today trails',async()=>{
  for(const mode of ['legacy','partner-off']){
    const h=await harness({partnerHistory:mode!=='partner-off'});
    try{
      const data=h.database.get(rooms[0].id);
      if(mode==='legacy'){data.mine=true;data.history_mine=false;data.points=[{user_id:user.id,...sample()}];}
      await h.signed();await openLocation(h);if(mode!=='legacy')await start(h);
      await showToday(h);assert.equal(h.count('location:today'),0);assert.equal(h.activeLayers('polyline').length,0);
      if(mode==='legacy')assert.equal(h.deviceCalls.length,0);
      h.assertNoErrors();
    }finally{h.close();}
  }
});

test('today mode renders only measured trails and switching tabs neither restarts GPS nor replaces the map',async()=>{
  const h=await harness();
  try{
    await h.signed();await openLocation(h);await start(h);h.emit();await settle();
    const node=h.$('#dooriLocationMap'),created=h.maps.maps.length,fixes=h.deviceCalls.filter(call=>call.kind==='current').length;
    await showToday(h);assert(h.count('location:today')>=1);assert.equal(h.activeLayers('polyline').length,2);
    const expected=h.database.get(rooms[0].id).trails.map(trail=>trail.points.map(point=>[point.lat,point.lng]));
    for(const line of h.activeLayers('polyline'))assert(expected.some(points=>JSON.stringify(points)===JSON.stringify(line.points)),'line is from the measured route');
    await click(h,'[data-location-mode="live"]');assert.equal(h.activeLayers('polyline').length,0);
    assert.equal(h.$('#dooriLocationMap'),node);assert.equal(h.maps.maps.length,created);
    assert.equal(h.deviceCalls.filter(call=>call.kind==='current').length,fixes);assert.equal(h.deviceCalls.filter(call=>call.kind==='watch').length,0);assert.equal(h.count('location:location:on'),1);h.assertNoErrors();
  }finally{h.close();}
});

test('stopping sharing clears precise map data immediately and prevents further today reads',async()=>{
  const h=await harness();
  try{
    await h.signed();await openLocation(h);await start(h);h.emit();await settle();await showToday(h);
    assert(h.activeLayers('polyline').length);h.hold('location:location:off');
    h.$('#dooriLocationStop').click();assert.equal(exactLayers(h).length,0,'precise layers clear before the server responds');
    await settle();assert.equal(h.watchers.size,0);h.release('location:location:off');await settle();
    const reads=h.count('location:today');await h.run('dooriRefreshLocationHistory(true)');await settle();
    assert.equal(h.count('location:today'),reads);assert.equal(exactLayers(h).length,0);h.assertNoErrors();
  }finally{h.close();}
});

test('a status response captured before stop cannot restore sharing or precise map layers',async()=>{
  const h=await harness();
  try{
    await h.signed();await openLocation(h);await start(h);h.emit();await settle();await showToday(h);
    h.hold('status');const pending=h.run('poll()');await settle();
    await click(h,'#dooriLocationStop');const reads=h.count('location:today');
    h.release('status');await pending;await settle();
    assert.equal(h.run('remote.snap.location.mine'),false,'late status must not undo the explicit stop');
    assert.equal(exactLayers(h).length,0);assert.equal(h.count('location:today'),reads);h.assertNoErrors();
  }finally{h.close();}
});

test('hiding the tab clears all precise layers even when this tab has no local lease',async()=>{
  const h=await harness();
  try{
    await h.signed();await openLocation(h);await start(h);h.emit();await settle();await showToday(h);
    assert(exactLayers(h).length);h.run('clearLoc();dooriLease=null');
    h.hide();assert.equal(exactLayers(h).length,0);await settle();
    const fixes=h.deviceCalls.filter(call=>call.kind==='current').length;h.show();await settle();
    assert.equal(h.deviceCalls.filter(call=>call.kind==='current').length,fixes,'returning to the tab never requests a fix by merely opening the screen');h.assertNoErrors();
  }finally{h.close();}
});

test('late history from the previous room cannot reveal its route after a space switch',async()=>{
  const h=await harness();
  try{
    await h.signed();await openLocation(h);await start(h);h.emit();await settle();h.hold('location:today');
    h.$('[data-location-mode="today"]').click();await settle();assert.equal(h.count('location:today'),1);
    await h.run('selectSpace('+JSON.stringify(rooms[1].id)+')');await openLocation(h);
    h.release('location:today');await settle();
    assert.equal(h.run('remote.pair.id'),rooms[1].id);assert.equal(exactLayers(h).length,0);
    assert(h.requests.some(request=>request.key==='location:location:off'&&request.payload.pair_id===rooms[0].id));h.assertNoErrors();
  }finally{h.close();}
});

test('late history after logout cannot repopulate a map or persist coordinates in local storage',async()=>{
  const h=await harness();
  try{
    await h.signed();await openLocation(h);await start(h);h.emit();await settle();h.hold('location:today');
    h.$('[data-location-mode="today"]').click();await settle();await h.run('api("logout")');
    h.release('location:today');await settle();
    assert.equal(h.run('remote.user'),null);assert.equal(exactLayers(h).length,0);assert.equal(h.$('#dooriLocationMap'),null);
    const stored=Array.from({length:h.w.localStorage.length},(_,index)=>h.w.localStorage.getItem(h.w.localStorage.key(index))).join('');
    assert(!stored.includes('37.50123'));assert(!stored.includes('127.02123'));assert(!h.run('JSON.stringify(state)').includes('37.50123'));h.assertNoErrors();
  }finally{h.close();}
});

test('a GPS permission failure stops sharing and clears consent state instead of leaving a false live status',async()=>{
  const h=await harness();
  try{
    await h.signed();await openLocation(h);await start(h);h.deny();await settle();
    assert.equal(h.watchers.size,0);assert(h.count('location:location:off')>=1);assert.equal(exactLayers(h).length,0);
    assert.equal(h.run('remote.snap.location.mine'),false);assert.equal(h.run('remote.snap.location.history_mine'),false);h.assertNoErrors();
  }finally{h.close();}
});

test('expired mutual sharing immediately hides cached route data without requiring another server response',async()=>{
  const h=await harness();
  try{
    await h.signed();await openLocation(h);await start(h);h.emit();await settle();await showToday(h);assert(h.activeLayers('polyline').length);
    h.run('remote.snap.location.shared_until=Date.now()/1000-1;locView()');await settle();
    assert.equal(exactLayers(h).length,0);h.assertNoErrors();
  }finally{h.close();}
});

test('a wrong-room history response is rejected and never rendered',async()=>{
  const h=await harness();
  try{
    await h.signed();await openLocation(h);await start(h);h.emit();await settle();
    h.todayOverride({pair_id:rooms[1].id,day:todayKST(),shared:true,shared_until:Date.now()/1000+120,trails:[{user_id:rooms[1].partner.id,points:[sample(40,130),sample(40.001,130.001)]}]});
    await showToday(h);assert.equal(h.activeLayers('polyline').length,0);assert(!h.activeLayers('marker').some(marker=>marker.point[0]>=40));h.assertNoErrors();
  }finally{h.close();}
});

test('today history from a different Korean calendar day cannot remain visible',async()=>{
  const h=await harness();
  try{
    await h.signed();await openLocation(h);await start(h);h.emit();await settle();
    h.todayOverride({pair_id:rooms[0].id,day:'2020-01-01',shared:true,shared_until:Date.now()/1000+120,
      trails:structuredClone(h.database.get(rooms[0].id).trails)});
    await showToday(h);assert.equal(h.activeLayers('polyline').length,0);h.assertNoErrors();
  }finally{h.close();}
});

test('clearing today history requires an explicit confirmation and retains the other persons measured trail',async()=>{
  const h=await harness();
  try{
    await h.signed();await openLocation(h);await start(h);h.emit();await settle();await showToday(h);
    const previous=JSON.stringify(h.database.get(rooms[0].id).trails.find(trail=>trail.user_id===rooms[0].partner.id));
    h.consent(false);await click(h,'#dooriLocationClear');assert.equal(h.count('location:clear'),0);
    h.consent(true);await click(h,'#dooriLocationClear');assert.equal(h.count('location:clear'),1);
    assert.equal(h.requests.find(request=>request.key==='location:clear').payload.pair_id,rooms[0].id);
    assert.equal(h.database.get(rooms[0].id).trails.some(trail=>trail.user_id===user.id),false);
    assert.equal(JSON.stringify(h.database.get(rooms[0].id).trails.find(trail=>trail.user_id===rooms[0].partner.id)),previous);
    assert.equal(h.activeLayers('polyline').length,1);h.assertNoErrors();
  }finally{h.close();}
});

test('location updates and today refreshes do not refetch full room records or reset the live map',async()=>{
  const h=await harness();
  try{
    await h.signed();await openLocation(h);await start(h);h.emit();await settle();
    const reads=h.count('state'),created=h.maps.maps.length;
    await h.run('poll()');await settle();assert.equal(h.count('state'),reads);assert.equal(h.maps.maps.length,created);
    await showToday(h);await h.run('dooriRefreshLocationHistory(true)');await settle();
    assert.equal(h.count('state'),reads);assert.equal(h.maps.maps.length,created);h.assertNoErrors();
  }finally{h.close();}
});

for(const options of [{},{android:true,backgroundSupported:false},{url:'https://ojjuda.kr/doori/?background=update'}]) {
  test('the primary control uses foreground consent when an app handoff is unavailable '+JSON.stringify(options),async()=>{
    const h=await harness(options);
    try{
      await h.signed();await openLocation(h);
      assert.equal(h.count('background:issue'),0);assert.equal(h.deviceCalls.length,0);
      assert.match(h.$('#dooriLocationBackground').textContent,/화면을 보는 동안/);
      if(options.url)assert(!h.w.location.href.includes('background='));
      else assert(h.$('#dooriLocationBackgroundStart').hidden);
      h.consent(false);await click(h,'#dooriLocationShare');
      assert.equal(h.confirmations.length,1);assert.equal(h.deviceCalls.length,0);assert.equal(h.count('background:issue'),0);
      h.consent(true);await start(h);assert.equal(h.fixes.length,1);h.assertNoErrors();
    }finally{h.close();}
  });
}

for(const active of [true,false]){
  test('one Android share button offers the native confirmation, with a real link if activation expires '+active,async()=>{
    const h=await harness({android:true});
    try{
      Object.defineProperty(h.w.navigator,'userActivation',{value:{isActive:active}});
      let launches=0;
      h.w.document.addEventListener('click',event=>{
        if(event.target.id==='dooriBackgroundOpen'){event.preventDefault();launches++;}
      });
      await h.signed();await openLocation(h);
      assert.equal(h.count('background:issue'),0);assert.equal(h.$('#dooriLocationBackgroundStart').hidden,true);
      assert.match(h.$('#dooriLocationBackground').textContent,/상대A QA.*화면을 꺼도.*자정/);
      h.hold('background:issue');
      h.$('#dooriLocationShare').click();h.$('#dooriLocationShare').click();await settle();
      assert.equal(h.count('background:issue'),1);h.release('background:issue');await settle();
      assert.equal(h.requests.find(r=>r.key==='background:issue').payload.pair_id,rooms[0].id);
      const link=h.$('#dooriBackgroundOpen');assert(link && !link.hidden);
      assert.equal(link.getAttribute('href'),'intent://doori-location/share?code='+handoffCode+'#Intent;scheme=ojjuda;package=kr.ojjuda.agit;S.browser_fallback_url='+encodeURIComponent('https://play.google.com/apps/testing/kr.ojjuda.agit?hl=ko')+';end');
      assert(!/qa-access|qa-refresh|access_token|refresh_token/.test(link.href));
      assert.equal(launches,active?1:0);
      if(!active){link.click();assert.equal(launches,1);}
      assert.equal(h.deviceCalls.length,0);assert.equal(h.count('location:location:on'),0);
      const stored=Array.from({length:h.w.localStorage.length},(_,index)=>h.w.localStorage.getItem(h.w.localStorage.key(index))).join('');
      assert(!stored.includes(handoffCode));h.hide();assert.equal(h.run('dooriBackgroundHandoff'),null);
      h.show();assert.equal(h.$('#dooriBackgroundSetup'),null);h.assertNoErrors();
    }finally{h.close();}
  });
}

test('Android offers the official test enrollment and store without issuing a GPS or sharing request',async()=>{
  const h=await harness({android:true});
  try{
    await h.signed();await openLocation(h);
    const testing='https://play.google.com/apps/testing/kr.ojjuda.agit?hl=ko';
    const store='https://play.google.com/store/apps/details?id=kr.ojjuda.agit&hl=ko';
    const install=h.$('#dooriLocationInstall');assert(!install.hidden);
    const settingsLinks=Array.from(install.querySelectorAll('a'));
    assert.deepEqual(settingsLinks.map(link=>link.href),[testing,store]);
    assert(settingsLinks.every(link=>link.relList.contains('noreferrer')));
    assert.equal(h.count('background:issue'),0);assert.equal(h.deviceCalls.length,0);
    h.hold('background:issue');await click(h,'#dooriLocationShare');
    const links=h.$('#dooriBackgroundSetup .doori-install-links').querySelectorAll('a');
    assert.deepEqual(Array.from(links,link=>link.href),[testing,store]);
    links[0].addEventListener('click',event=>event.preventDefault());links[0].click();
    h.release('background:issue');await settle();
    assert.equal(h.run('dooriBackgroundHandoff'),null);assert.equal(h.$('#dooriBackgroundOpen').getAttribute('href'),null);
    assert.equal(h.count('location:location:on'),0);h.assertNoErrors();
  }finally{h.close();}
});

test('switching to foreground during the Android handoff requires web consent and cancels the pending launch',async()=>{
  const h=await harness({android:true});
  try{
    await h.signed();await openLocation(h);h.hold('background:issue');
    await click(h,'#dooriLocationShare');h.consent(false);await click(h,'#dooriBackgroundWeb');
    h.release('background:issue');await settle();
    assert.equal(h.$('#dooriBackgroundOpen'),null);assert.equal(h.fixes.length,0);assert.equal(h.confirmations.length,1);
    h.consent(true);await click(h,'#dooriLocationWebShare');assert.equal(h.fixes.length,1);
    assert.equal(h.$('#dooriLocationStop').hidden,false);assert.equal(h.$('#dooriLocationBackgroundStart').hidden,false);
    await click(h,'#dooriLocationStop');assert.equal(h.$('#dooriLocationShare').hidden,false);h.assertNoErrors();
  }finally{h.close();}
});

for(const boundary of ['room','close','account','hidden','logout']){
  test('a late background handoff cannot survive '+boundary+' context changes',async()=>{
    const h=await harness({android:true});
    try{
      await h.signed();await openLocation(h);
      h.hold('background:issue');h.$('#dooriLocationShare').click();await settle();assert.equal(h.count('background:issue'),1);
      if(boundary==='room')await h.run('selectSpace('+JSON.stringify(rooms[1].id)+')');
      else if(boundary==='close')h.run('close()');
      else if(boundary==='account')await h.signed(null,other,'QA-OTHER-SESSION');
      else if(boundary==='hidden'){h.hide();h.show();await settle();}
      else await h.run('api("logout")');
      h.release('background:issue');await settle();
      assert.equal(h.run('dooriBackgroundHandoff'),null);
      assert(!h.$('#dooriBackgroundOpen')?.getAttribute('href'));
      assert.equal(h.deviceCalls.length,0);assert.equal(h.count('location:location:on'),0);h.assertNoErrors();
    }finally{h.close();}
  });
}

test('an expired native handoff cannot be opened and can be prepared again with explicit consent',async()=>{
  const h=await harness({android:true});
  try{
    await h.signed();await openLocation(h);await click(h,'#dooriLocationShare');
    const link=h.$('#dooriBackgroundOpen');assert(link?.href);h.advance(90001);
    const event=new h.w.MouseEvent('click',{cancelable:true});link.onclick(event);
    assert.equal(event.defaultPrevented,true);assert.equal(link.getAttribute('href'),null);assert.equal(h.run('dooriBackgroundHandoff'),null);
    await click(h,'#dooriBackgroundRetry');assert.equal(h.count('background:issue'),2);assert(h.$('#dooriBackgroundOpen')?.getAttribute('href'));
    assert.equal(h.deviceCalls.length,0);h.assertNoErrors();
  }finally{h.close();}
});

test('malformed or expired native handoff replies never become external app links',async()=>{
  for(const result of [
    {handoff_code:handoffCode+';S.evil=1',expires_at:Date.now()/1000+90},
    {handoff_code:handoffCode.toUpperCase(),expires_at:Date.now()/1000+90},
    {handoff_code:handoffCode,expires_at:Date.now()/1000-1},
    {handoff_code:handoffCode,expires_at:Date.now()/1000+3600}
  ]){
    const h=await harness({android:true});
    try{
      await h.signed();await openLocation(h);h.backgroundOverride(result);
      await click(h,'#dooriLocationShare');
      assert.equal(h.run('dooriBackgroundHandoff'),null);assert.equal(h.$('#dooriBackgroundOpen').getAttribute('href'),null);
      assert.equal(h.$('#dooriBackgroundRetry').hidden,false);assert.equal(h.deviceCalls.length,0);h.assertNoErrors();
    }finally{h.close();}
  }
});

(async()=>{
  let failed=0;
  for(const {name,fn} of cases){try{await fn();console.log('PASS '+name);}catch(error){failed++;console.error('FAIL '+name+' -> '+(error.stack||error));}}
  console.log((cases.length-failed)+'/'+cases.length+' location UI regressions passed');if(failed)process.exitCode=1;
})().catch(error=>{console.error(error);process.exitCode=1;});
