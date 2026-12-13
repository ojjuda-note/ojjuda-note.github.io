import {angles,bearing,clamp,eq,observer,rad,transform,wrap} from './astro.js';
import {constellationOf} from './deep-sky.js';

// Never restore coordinates from the old ten-minute session cache.
try{sessionStorage.removeItem('sky-place');}catch{}
export function observerPlace(){return {lat:37.5665,lon:126.978,live:false};}
let usedHere=false;

// Navigation reuses the map module. Only the visible route owns a request.
// getCurrentPosition cannot be cancelled, so retire callbacks with their route.
export function bindSkyLocation({signal,change,busy=()=>{},error=()=>{},status=()=>{},article=false}){
 let permission,deadline,revision=0,pending=false,live=false,away=false;
 const active=()=>!signal.aborted&&!away&&!document.hidden;
 function reset(){
  clearTimeout(deadline);
  revision++;
  if(pending){pending=false;busy(false);}
  if(live){live=false;change(observerPlace());}
 }
 function permissionChanged(){
  status(permission.state);
  if(permission.state!=='granted'){usedHere=false;reset();}
  else if(!pending&&!live&&(!article||usedHere))request(false);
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
  if(!active()||pending||live)return;
  const ticket=++revision,status=await check();
  if(!active()||ticket!==revision)return;
  observe(status);
  if(status?.state==='granted'&&(!article||usedHere))request(false);
 }
 function request(manual=true){
  if(!active()||pending)return;
  const ticket=++revision;
  function fail(reason){
   if(ticket!==revision||signal.aborted)return;
   if(reason?.code===1)usedHere=false;
   reset();
   if(manual)error(reason?.code===1?'denied':'unavailable');
  }
  if(!navigator.geolocation){fail();return;}
  pending=true;busy(true);
  deadline=setTimeout(fail,manual?15000:10000);
  async function accept({coords,timestamp}){
   if(ticket!==revision||!active())return;
   const status=await check();
   if(ticket!==revision||!active())return;
   if(status)observe(status);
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
 resume();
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
 return {ra,dec,az,alt,con,site:site.live?'현재 위치':'서울 기준',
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
