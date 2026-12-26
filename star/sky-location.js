import {angles,bearing,clamp,eq,observer,rad,transform,wrap} from './astro.js';
import {constellationOf} from './deep-sky.js';

// Never restore coordinates from the old ten-minute session cache.
try{sessionStorage.removeItem('sky-place');}catch{}
const DEFAULT={lat:36.3504,lon:127.3845,live:false};
export function observerPlace(){return {...DEFAULT};}
let usedHere=false,approxPlace=null,approxPending=null,approxAt=0,autoTried=false;

// When the device cannot give a fix, use the network's approximate Korean
// location for the map. Raw coordinates stay in this module and are never sent
// to the weather function, which receives only a named city.
function lookupApprox(){
 if(approxPlace)return Promise.resolve(approxPlace);
 if(approxPending)return approxPending;
 if(typeof fetch!=='function'||(approxAt&&Date.now()-approxAt<60000))return Promise.resolve(null);
 approxAt=Date.now();
 const controller=typeof AbortController==='function'?new AbortController():null;
 const timer=setTimeout(()=>controller?.abort(),4000);
 approxPending=(async()=>{
  try{
   const response=await fetch('https://ipwho.is/?fields=success,country_code,latitude,longitude',{
    signal:controller?.signal,credentials:'omit',referrerPolicy:'no-referrer'});
   if(!response.ok)return null;
   const data=await response.json();
   if(!data||data.success===false||data.country_code!=='KR')return null;
   const lat=Number(data.latitude),lon=Number(data.longitude);
   if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat<33||lat>39.5||lon<124||lon>132)return null;
   approxPlace={lat,lon,live:false,approx:true};
   return approxPlace;
  }catch{return null;}
  finally{clearTimeout(timer);approxPending=null;}
 })();
 return approxPending;
}
function fallbackPlace(){return approxPlace?{...approxPlace}:observerPlace();}

// Navigation reuses the map module. Only the visible route owns a request.
// getCurrentPosition cannot be cancelled, so retire callbacks with their route.
export function bindSkyLocation({signal,change,busy=()=>{},error=()=>{},status=()=>{},article=false,enabled=()=>true,settled=()=>{}}){
 let permission,deadline,revision=0,pending=false,live=false,away=false;
 const active=()=>!signal.aborted&&!away&&!document.hidden;
 const fallback=()=>enabled()?fallbackPlace():observerPlace();
 function reset(){
  clearTimeout(deadline);
  revision++;
  if(pending){pending=false;busy(false);}
  if(live){live=false;change(fallback());}
 }
 function useApprox(){
  if(article||!enabled())return;
  if(approxPlace){if(active()&&!pending&&!live&&enabled())change({...approxPlace});return;}
  lookupApprox().then(place=>{
   if(active()&&!pending&&!live&&enabled()){if(place)change({...place});else settled();}
  });
 }
 function permissionChanged(){
  status(permission.state);
  if(permission.state!=='granted'){
   usedHere=false;
   reset();
   if(permission.state==='denied'&&enabled())useApprox();
  }else if(enabled()&&!pending&&!live&&(!article||usedHere))request(false);
 }
 function observe(next){
  if(permission===next)return;
  permission?.removeEventListener?.('change',permissionChanged);
  permission=next;
  if(next)status(next.state);
  permission?.addEventListener?.('change',permissionChanged);
 }
 async function check(){
  try{return await navigator.permissions?.query({name:'geolocation'});}catch{return null;}
 }
 async function resume(){
  if(!active()||pending||live||!enabled())return;
  const ticket=++revision,next=await check();
  if(!active()||ticket!==revision||!enabled())return;
  observe(next);
  const state=next?.state;
  if(state==='granted'&&(!article||usedHere)){request(false);return;}
  // The map asks once on entry even before the browser has decided, so a first
  // visit does not stay on Seoul until the separate control is tapped.
  if(!article&&(state==='prompt'||!state)&&!autoTried){
   autoTried=true;
   request(false);
   return;
  }
  if(!article)useApprox();
  else if(approxPlace&&!live&&!pending)change({...approxPlace});
 }
 function request(manual=true){
  if(!active()||pending||(!manual&&!enabled()))return;
  const ticket=++revision;
  function fail(reason){
   if(ticket!==revision||signal.aborted)return;
   if(reason?.code===1)usedHere=false;
   reset();
   if(manual){
    error(reason?.code===1?'denied':'unavailable');
    if(!article)useApprox();
    return;
   }
   // Automatic attempts stay silent. Refresh the permission state so recovery
   // controls can appear, then use the approximate location fallback.
   check().then(next=>{
    if(signal.aborted||!active())return;
    if(next)observe(next);
    if(!article&&!live&&!pending)useApprox();
   },()=>{if(!article&&!live&&!pending)useApprox();});
  }
  if(!navigator.geolocation){fail();return;}
  pending=true;busy(true);
  deadline=setTimeout(fail,manual?15000:10000);
  async function accept({coords,timestamp}){
   if(ticket!==revision||!active())return;
   const next=await check();
   if(ticket!==revision||!active())return;
   if(next)observe(next);
   if(permission&&permission.state!=='granted'){fail({code:1});return;}
   const {latitude:lat,longitude:lon}=coords||{};
   if(!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lon)||Math.abs(lon)>180||
      (Number.isFinite(timestamp)&&Date.now()-timestamp>30000)){fail();return;}
   clearTimeout(deadline);
   revision++;pending=false;busy(false);live=true;usedHere=true;
   const height=Number.isFinite(coords.altitude)&&Number.isFinite(coords.altitudeAccuracy)
     &&coords.altitudeAccuracy>=0&&coords.altitudeAccuracy<=100?coords.altitude:0;
   change({lat,lon,live:true,height},manual);
  }
  try{navigator.geolocation.getCurrentPosition(accept,fail,{maximumAge:0,timeout:10000});}
  catch{fail();}
 }
 function visibility(){if(document.hidden)reset();else resume();}
 function hide(){away=true;reset();}
 function show(){if(away){away=false;resume();}}
 if(signal.aborted)return request;
 document.addEventListener('visibilitychange',visibility,{signal});
 window.addEventListener('pagehide',hide,{signal});
 window.addEventListener('pageshow',show,{signal});
 signal.addEventListener('abort',()=>{observe(null);reset();},{once:true});
 request.reset=()=>{const wasLive=live;reset();if(!wasLive)change(observerPlace());};
 if(enabled()){
  if(approxPlace)change({...approxPlace});
  resume();
 }else change(observerPlace());
 return request;
}
export function coordinates(vec){
 return {ra:wrap(Math.atan2(vec[1],vec[0])/rad),dec:Math.asin(clamp(vec[2],-1,1))/rad};
}
export function positionOf(target,site,catalog,date=new Date()){
 const vec=target.vec||eq(target.ra,target.dec);
 const {ra,dec}=coordinates(vec);
 const horizontal=target.planet?target:angles(transform(observer(date,site.lat,site.lon),vec));
 const {az,alt}=horizontal;
 const id=constellationOf(vec,catalog.bounds);
 const con=catalog.figures.find(f=>f[0]===id)?.[1]||'';
 return {ra,dec,az,alt,con,site:site.live?'현재 위치':site.approx?'대략 위치':'대전 기준',
  bearing:bearing(az)+' · 고도 '+alt.toFixed(1)+'°',
  state:alt<0?'지평선 아래':'지평선 위'};
}
export function equatorialText(ra,dec){
 const minutes=Math.round(wrap(ra)*4)%1440;
 const arcMinutes=Math.round(Math.abs(dec)*60);
 return '적경 '+Math.floor(minutes/60)+'시 '+minutes%60+'분 · 적위 '+(dec<0?'−':'+')+Math.floor(arcMinutes/60)+'° '+arcMinutes%60+'′';
}
export function drawLocator(canvas,place){
 const size=104,scale=Math.min(window.devicePixelRatio||1,2);
 canvas.width=size*scale;canvas.height=size*scale;
 const g=canvas.getContext('2d'),c=size/2,r=35;
 g.scale(scale,scale);g.translate(c,c);
 g.strokeStyle='#58667b';g.lineWidth=1;g.beginPath();g.arc(0,0,r,0,2*Math.PI);g.stroke();
 g.strokeStyle='#344358';g.beginPath();g.moveTo(-r,0);g.lineTo(r,0);g.moveTo(0,-r);g.lineTo(0,r);g.stroke();
 g.textAlign='center';g.textBaseline='middle';g.font='11px system-ui';g.fillStyle='#c5ceda';
 for(const [name,x,y] of [['북',0,-45],['동',45,0],['남',0,45],['서',-45,0]])g.fillText(name,x,y);
 const az=place.az*rad,dist=r*(1-clamp(place.alt,0,90)/90);
 const x=dist*Math.sin(az),y=-dist*Math.cos(az);
 if(place.alt<0){g.strokeStyle='#f5c58a';g.lineWidth=3;g.beginPath();g.arc(0,0,r,az-Math.PI/2-.1,az-Math.PI/2+.1);g.stroke();}
 else{g.fillStyle='#b4f3d3';g.beginPath();g.arc(x,y,3.7,0,2*Math.PI);g.fill();}
 canvas.setAttribute('aria-label',place.state+' · '+place.bearing);
}
