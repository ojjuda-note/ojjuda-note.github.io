import {locationLabel} from "../shared/location/regional-weather.mjs?v=20261224-evening1";
import {bindLocationSwitch} from './location-access.js?v=20261226-evening3';
import {rad,clamp,wrap,bearing,eq,altaz,angles,observer,transform,camera,project,devicePose} from './astro.js';
import {MAX_ZOOM,faintLimit,starId,deepSky,transposeVector,unproject,constellationOf} from './deep-sky.js';
import {satelliteLayer} from './satellites.js?v=20261214-switch1';
import {positions,nextRise} from './planets.js';
import {milkyWayAt} from './milky-way.js';
import {stories} from './stories.js';
import {photoViewer} from './photos.js?v=20261226-evening3';
import {observerPlace,positionOf} from './sky-location.js?v=20261226-evening3';
import {readStar,starLink} from './star-entry.js?v=20261226-evening3';
import {makeBackdrop} from './backdrop.js';
import {nightLighting,pointVisibility} from './sky-light.js';
import {moonInView,lunarRenderer} from './moon.js';
import {createStarBrush,paintSimpleStar,colorIndex} from './star-light.js';
import {depthText,targetGuide} from './target-guide.js';
import {meteorLayer} from './meteors.js';
import {groundBanners} from './ground-banners.js?v=20261220-ux2';

const $=id=>document.getElementById(id), chart=$('chart'),ctx=chart.getContext('2d');
const ui={lines:true,grid:false};
const moonCheck=$('showMoon'),moonKey='ojjuda.sky.show-moon';
try{moonCheck.checked=localStorage.getItem(moonKey)==='true';}catch{}
const starStyleKey='ojjuda.sky.star-style';
let realisticBrush,paintStar,light,detailPending=false,detailLoaded=false,starStyle='realistic',moonDisc=null;
const lunar=lunarRenderer(drawSoon);
const view={az:150,alt:29,roll:0,zoom:1},loc=observerPlace();
const dirs=['북','북동','동','남동','남','남서','서','북서'],dir=a=>dirs[Math.round(wrap(a)/45)%8];
const colors=['#b3a5ed','#8bc6c5','#b8a8d3','#b6c4e2','#cbbb96'];
const emphasis='#b4dcf6';
const favorites='Ori Cyg Sco UMa Cas Leo Tau Sgr Aql Gem And Peg Lyr Aur Boo CMa Per CrB Vir Cru Cen Car Psc'.split(' ');
let planets=[],lockedTarget=null,upcomingRise=null,lunarRise=null;
const terrainStars=[];
let lastInitial=false,photoReady,photoIndex={},catalog,figures=[],stars=[],visible=[],basis,backdrop,terrain,w=0,h=0,scale=1,cam,selected,hit=[];
let initialized=false,frame=0,lastSky=0,stablePose=null,sensor='off',sensorTimer,noticeTimer;
const visitDeep=deepSky(drawSoon,()=>toast('희미한 별 자료를 다시 불러오는 중이에요.'));
let pointers=new Map(),gesture=null,lastPinch=0,cardMap=new Map(),shownObject=null,userMoved=false;
let groundCeiling=-1;
const markTarget=targetGuide($('targetGuide'),$('view'),$('object'),document.querySelector('#map-screen .mode-switch'),drawSoon);
const showers=meteorLayer($('meteors'),()=>({w,h,cam,scale,aboveTerrain}),toast);
const positionBanners=groundBanners($('view'),$('groundBanners'),[
 document.querySelector('.az-widget'),document.querySelector('.mapbar'),document.querySelector('.zoom'),
 document.querySelector('.sky-head'),document.querySelector('.explore-nav'),document.querySelector('#map-screen .mode-switch')
],()=>{if(initialized)drawSoon();});
const image=src=>new Promise((ok,no)=>{const im=new Image();im.onload=()=>ok(im);im.onerror=no;im.src=src;});
const read=async (name,signal)=>{const r=await fetch('./assets/'+name,{signal});if(!r.ok)throw Error(name);return r.json();};
function toast(text,ms=3200){clearTimeout(noticeTimer);$('toast').textContent=text;$('toast').hidden=!text;if(text)noticeTimer=setTimeout(()=>{$('toast').hidden=true;},ms);}
const mapScreen=$('map-screen');
let mapActive=!mapScreen.hidden;
const satellites=satelliteLayer({
 place:loc,daylight:()=>light?.sun.local[2]>0,isActive:()=>initialized&&mapActive&&!document.hidden&&!mapScreen.hidden,
 onPick:chooseSatellite,onRemove:()=>{if(shownObject?.satellite)hideObject();},
 redraw:current=>{
  if(shownObject?.satellite&&current?.id===shownObject.id){
   shownObject=current;
   if(lockedTarget===current.id){view.az=current.az;view.alt=Math.max(0,current.alt);}
   satelliteInfo(current);
  }
  drawSoon();
 }
});
function satelliteInfo(obj){
 const {position,note,epoch}=satellites.details(obj);
 $('objectName').textContent=obj.name;
 $('objectDetails').textContent=position;
 $('objectStory').textContent=[note,epoch].filter(Boolean).join(' · ');
}
function chooseSatellite(obj,center){
 userMoved=true;selected=null;shownObject=obj;lockedTarget=center?obj.id:null;
 if(center){stopSensor();Object.assign(view,{az:obj.az,alt:Math.max(0,obj.alt),roll:0});}
 $('awaySign').hidden=true;$('storyLink').hidden=true;$('relatedStory').hidden=true;
 satelliteInfo(obj);$('object').hidden=false;syncSelection();drawSoon();
}
function drawSoon(){if(mapActive&&!frame&&!document.hidden&&!mapScreen.hidden)frame=requestAnimationFrame(()=>{frame=0;if(initialized&&mapActive&&!mapScreen.hidden)draw();});}
function rank(f){const i=favorites.indexOf(f.id);return i<0?100:i;}
function updateSky(reset=false){
 const now=new Date();basis=observer(now,loc.lat,loc.lon);lastSky=now.getTime();
 light=nightLighting(now,loc,basis);
 $('dayPreview').hidden=!(light.sun.local[2]>0);
 loadSkyDetail();
 showers.setSky(now,basis,light.sun.local);
 // Camera movement changes projection, not the observer's horizon.
 terrainStars.length=0;
 for(const s of stars){
  s.local=transform(basis,s.vec);
  if(aboveTerrain(s.local))terrainStars.push(s);
 }
 for(const f of figures){
  f.local=transform(basis,f.vec);Object.assign(f,angles(f.local));
  f.localPaths=f.paths.map(path=>path.map(p=>transform(basis,p)));
 }
 const seen=new Set();
 visible=figures.filter(f=>f.alt>0).sort((a,b)=>rank(a)-rank(b)||b.alt-a.alt).filter(f=>{if(seen.has(f.id))return false;seen.add(f.id);return true;});
 if((reset||!lastInitial)&&!userMoved&&!stablePose){
  lastInitial=true;const initial=visible.find(f=>f.alt>12&&f.alt<55&&rank(f)<100)??visible.find(f=>f.alt>15)??visible[0];
  if(initial)view.az=initial.az;
 }
 planets=positions(now,loc.lat,loc.lon);
 if(shownObject?.skyPhoto||shownObject?.deep)shownObject.local=transform(basis,shownObject.vec);
 // Keep the same target identity when the highest point of the band moves.
 if(shownObject?.milkyWay){
  Object.assign(shownObject,milkyWayAt(basis));
  describeBand(shownObject);
 }
 if(shownObject&&lockedTarget===shownObject){
  const {az,alt}=angles(shownObject.local);view.az=az;view.alt=Math.max(0,alt);
 }
 if(shownObject?.planet){
  shownObject=shownObject.id==='Moon'?moonTarget():planets.find(p=>p.id===shownObject.id);
  if(lockedTarget===shownObject.id){view.az=shownObject.az;view.alt=Math.max(0,shownObject.alt);}
  if(reset||!upcomingRise||now>=upcomingRise)updateRise(now);
  showPlanetInfo(shownObject);
 }
 if($('planetFinder').open)planetList();
 $('planetPicker').disabled=false;
 $('satellitePicker').disabled=false;
 $('milkyWayPicker').disabled=false;
 refreshCards();
}
// Use the small sky texture for the first frame. Zoom and Milky Way
// selection bypass the delay, even if the initial map is still loading.
let skyDetailRequested=false;
function requestSkyDetail(){
 skyDetailRequested=true;
 loadSkyDetail();
}
function loadSkyDetail(){
 if(!skyDetailRequested||document.hidden)return;
 if(!mapActive||mapScreen.hidden||!backdrop?.setDetail||detailLoaded||detailPending||navigator.connection?.saveData)return;
 detailPending=true;
 image(backdrop.detailSrc).then(im=>{
  if(!mapActive||mapScreen.hidden)return;
  backdrop.setDetail(im);detailLoaded=true;drawSoon();
 }).catch(()=>{}).finally(()=>{detailPending=false;});
}
const styleChoices=document.querySelectorAll('input[name="star-style"]');
function applyStarStyle(value){
 const style=value==='simple'?'simple':'realistic';
 starStyle=style;
 for(const choice of styleChoices)choice.checked=choice.value===style;
 paintStar=style==='simple'?paintSimpleStar:(realisticBrush??=createStarBrush());
 if(initialized)drawSoon();
}
function loadStarStyle(){
 let style;
 try{style=localStorage.getItem(starStyleKey);}catch{}
 applyStarStyle(style);
}
for(const choice of styleChoices)choice.addEventListener('change',()=>{
 applyStarStyle(choice.value);
 try{localStorage.setItem(starStyleKey,choice.value);}catch{}
});
window.addEventListener('storage',e=>{if(e.key===starStyleKey||e.key===null)loadStarStyle();});
window.addEventListener('pageshow',e=>{if(e.persisted)loadStarStyle();});
loadStarStyle();
function resize(){
 if(!mapActive)return;
 const box=$('view').getBoundingClientRect();if(!box.width||!box.height)return;
 w=box.width;h=box.height;
 const dpr=Math.min(window.devicePixelRatio||1,2);
 const width=Math.round(w*dpr),height=Math.round(h*dpr);
 if(chart.width!==width)chart.width=width;
 if(chart.height!==height)chart.height=height;
 ctx.setTransform(dpr,0,0,dpr,0,0);
 if(!userMoved&&!stablePose)view.alt=defaultAlt();
 drawSoon();
}
function baseScale(){return Math.max(w*.43,Math.min(h*1.22,w*1.15));}
function defaultAlt(){return clamp(2*Math.atan(h/(2*baseScale()))/rad*.64,15,h>w?19:34);}
function pick(f){
 lockedTarget=f;
 if($('finder').open)$('finder').close();stopSensor();userMoved=true;selected=f;view.az=f.az;view.alt=f.alt;view.roll=0;
 showObject(f);syncSelection();drawSoon();
}
function thumb(canvas,f,color){
 const W=90,H=60,ratio=2;canvas.width=W*ratio;canvas.height=H*ratio;
 const g=canvas.getContext('2d');g.scale(ratio,ratio);
 const paths=f.raw.map(path=>path.map(([a,d])=>[-(wrap(a-f.ra+180)-180)*Math.cos(f.dec*rad),-d]));
 const all=paths.flat(),xs=all.map(p=>p[0]),ys=all.map(p=>p[1]);
 const xmin=Math.min(...xs),xmax=Math.max(...xs),ymin=Math.min(...ys),ymax=Math.max(...ys);
 const k=Math.min(72/Math.max(1,xmax-xmin),46/Math.max(1,ymax-ymin));
 const pos=p=>[(p[0]-(xmax+xmin)/2)*k+W/2,(p[1]-(ymax+ymin)/2)*k+H/2];
 g.strokeStyle=color;g.lineWidth=1.55;g.globalAlpha=.8;
 for(const line of paths){g.beginPath();line.map(pos).forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.stroke();}
 g.fillStyle=color;g.globalAlpha=1;
 for(const p of all){const [x,y]=pos(p);g.beginPath();g.arc(x,y,2.45,0,Math.PI*2);g.fill();}
}
function refreshCards(){
 $('count').textContent=visible.length;
 const cont=$('cards'),keys=visible.map(f=>f.key).join(',');
 if(cont.dataset.keys!==keys){
  const offset=cont.scrollLeft;cont.replaceChildren();cardMap.clear();
  for(const [i,f] of visible.entries()){
   const btn=document.createElement('button');btn.className='card';btn.title=f.name+' 보기';
   const thumbEl=document.createElement('canvas');thumbEl.setAttribute('aria-hidden','true');
   const copy=document.createElement('span');copy.className='card-copy';
   const title=document.createElement('b');title.textContent=f.name;const sub=document.createElement('small');sub.textContent=f.latin;
   const alt=document.createElement('span');alt.className='card-angle';
   copy.append(title,sub);btn.append(thumbEl,copy,alt);btn.onclick=()=>pick(f);cont.append(btn);
   thumb(thumbEl,f,i===0?emphasis:colors[(i-1+colors.length)%colors.length]);cardMap.set(f.key,{btn,alt});
  }
  cont.scrollLeft=offset;cont.dataset.keys=keys;
 }
 for(const f of visible){cardMap.get(f.key).alt.textContent=Math.round(f.alt)+'°';}
 syncSelection();
}
function syncSelection(){
 satellites.track(shownObject?.satellite?shownObject.id:null);
 $('object').toggleAttribute('data-satellite',Boolean(shownObject?.satellite));
 const moonSelected=shownObject?.id==='Moon';
 $('targetGuide').toggleAttribute('data-moon',moonSelected);
 $('objectMoonZoom').hidden=!moonSelected;$('objectPhoto').hidden=moonSelected;
 for(const [key,{btn}] of cardMap)btn.setAttribute('aria-pressed',String(key===selected?.key));
 const active=Boolean(shownObject?.milkyWay);
 $('milkyWayPicker').setAttribute('aria-pressed',String(active));
 $('milkyWayPicker').classList.toggle('on',active);
}
$('picker').onclick=()=>$('finder').showModal();$('closeFinder').onclick=()=>$('finder').close();
const riseFormat=new Intl.DateTimeFormat('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function signedAngle(value){
 const n=Math.abs(value).toFixed(1);return (value<0?'−':'')+n+'°';
}
function planetStatus(visibleInSky,alt){
 return visibleInSky?'지평선 위':alt>0?'지형에 가려짐':'지평선 아래';
}
function moonTarget(){
 const local=light.moon.local;
 return {id:'Moon',name:'달',planet:true,local,...angles(local)};
}
function lunarStatus(){
 const moon=light.moon,{az,alt}=angles(moon.local);
 if(alt>0){
  lunarRise=null;
  const visible=aboveTerrain(moon.local);
  return {az,alt,visible,label:visible?'':'지형에 가려짐',rise:''};
 }
 // The same prediction is shared by the list and detail view until it expires or the observer moves.
 if(!lunarRise||lunarRise.lat!==loc.lat||lunarRise.lon!==loc.lon||lastSky>=lunarRise.until||lastSky<lunarRise.from){
  const rise=nextRise('Moon',new Date(lastSky),loc.lat,loc.lon,32);
  lunarRise={lat:loc.lat,lon:loc.lon,from:lastSky,until:rise?.getTime()??lastSky+86400000,
   text:rise?'다음에 뜨는 시각 '+riseFormat.format(rise):''};
 }
 return {az,alt,visible:false,label:planetStatus(false,alt),rise:lunarRise.text};
}
function planetList(){
 const list=$('planetList');
 // Geometric visibility only. Clouds and local obstructions still matter.
 const best=light.sun.local[2]<Math.sin(-6*rad)?planets
   .filter(p=>p.alt>=20&&p.mag<=2&&aboveTerrain(p.local))
   .sort((a,b)=>(a.mag-a.alt/30)-(b.mag-b.alt/30))[0]:null;
 const {az,alt,visible,label,rise}=lunarStatus();
 const position=$('moonPosition'),riseLine=$('moonRise');
 position.classList.toggle('up',visible);
 position.textContent=visible?dir(az)+' · 고도 '+signedAngle(alt):label;
 riseLine.hidden=!rise;riseLine.textContent=rise;
 $('moonThumb').hidden=!visible;
 if(visible){
  const ctx=$('moonThumb').getContext('2d');ctx.clearRect(0,0,80,80);
  const disc=moonInView(light.moon,camera(az,alt,0),80,80,100,aboveTerrain);
  lunar.paint(ctx,light.moon,{x:40,y:40,r:33,rotation:disc.rotation},starStyle);
 }
 for(const p of planets){
  let button=list.querySelector('[data-body="'+p.id+'"]');
  if(!button){
   button=document.createElement('button');button.className='planet-card';button.dataset.body=p.id;
   const img=document.createElement('img');img.src=p.file;img.alt='';
   const copy=document.createElement('span');copy.className='planet-copy';
   const b=document.createElement('b');b.textContent=p.name;
   const position=document.createElement('small');copy.append(b,position);button.append(img,copy);
   button.onclick=()=>choosePlanet(planets.find(body=>body.id===p.id),true);
   list.append(button);
  }
  button.setAttribute('aria-pressed',String(shownObject?.id===p.id));
  const visibleInSky=aboveTerrain(p.local);
  const line=button.querySelector('small');line.className=visibleInSky?'up':'';
  line.textContent=(p===best?'지금 추천 · ':'')+planetStatus(visibleInSky,p.alt)+' · '+dir(p.az)+' '+signedAngle(p.alt);
 }
}
function updateRise(now){
 upcomingRise=shownObject?.planet&&shownObject.id!=='Moon'&&shownObject.alt<0?nextRise(shownObject.id,now,loc.lat,loc.lon):null;
}
function showPlanetInfo(p){
 const away=!aboveTerrain(p.local);
 $('awayBody').textContent=p.name;$('awaySign').hidden=!away||p.alt>0;$('storyLink').hidden=true;$('relatedStory').hidden=true;
 $('objectName').textContent=p.name;
 let status=planetStatus(!away,p.alt);
 let story=p.alt<0&&upcomingRise?'다음에 뜨는 시각 '+riseFormat.format(upcomingRise):'';
 if(p.id==='Moon'){
  const moon=lunarStatus();
  status=planetStatus(moon.visible,p.alt);
  story=moon.rise;$('awaySign').hidden=p.alt>0;
 }
 $('objectDetails').textContent=status+' · '+bearing(p.az)+' · 고도 '+signedAngle(p.alt);
 $('objectStory').textContent=story;
 $('object').hidden=false;
}
function choosePlanet(p,center){
 if(!p)return;
 if($('planetFinder').open)$('planetFinder').close();
 selected=null;shownObject=p;userMoved=true;
 if(center){
  stopSensor();lockedTarget=p.id;view.az=p.az;view.alt=Math.max(0,p.alt);view.roll=0;
 }else{lockedTarget=null;}
 updateRise(new Date());showPlanetInfo(p);syncSelection();drawSoon();
}
$('planetPicker').onclick=()=>{planetList();$('planetFinder').showModal();};
$('closePlanets').onclick=()=>$('planetFinder').close();
function describeBand(band){
 const region=figureAt(band.vec);
 $('objectStory').textContent=region?region.name+' 부근':'';
}
$('milkyWayPicker').onclick=()=>{
 if(shownObject?.milkyWay){hideObject();return;}
 requestSkyDetail();
 const band=milkyWayAt(basis),{az,alt}=angles(band.local);
 stopSensor();userMoved=true;view.az=az;view.alt=alt;view.zoom=Math.min(1,view.zoom);
 lockedTarget=band;selected=null;showObject(band);describeBand(band);
 syncSelection();drawSoon();
};
function drawPlanets(){
 for(const p of planets){
  if(!aboveTerrain(p.local))continue;
  const xy=screen(p.local);if(!onScreen(xy,8))continue;
  const radius=clamp((2.65-.36*p.mag)*Math.pow(view.zoom,.22),.85,5.4);
  const visibility=pointVisibility(light,p.mag,p.local[2]);if(visibility<=.018)continue;
  ctx.fillStyle=p.color;ctx.globalAlpha=visibility;ctx.beginPath();ctx.arc(...xy,radius,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
  hit.push({obj:p,p:xy,score:-2});
 }
}
function onScreen(p,pad=0){return p&&p[0]>-pad&&p[0]<w+pad&&p[1]>-pad&&p[1]<h+pad;}
const screen=v=>project(v,cam,w/2,h/2,scale);
function aboveTerrain(v){
 if(v[2]<0)return false;if(v[2]>.25)return true;
 const az=wrap(Math.atan2(v[0],v[1])/rad);return v[2]>Math.sin(terrain[Math.floor(az/360*terrain.length)]*rad);
}
function gridLine(vectors){
 ctx.beginPath();let prev=null;
 for(const v of vectors){const p=screen(v);if(!p||!onScreen(p,45)||!aboveTerrain(v)){prev=null;continue;}
  if(prev&&Math.hypot(p[0]-prev[0],p[1]-prev[1])<w/3)ctx.lineTo(...p);else ctx.moveTo(...p);prev=p;}
 ctx.stroke();
}
function drawGrid(){
 ctx.strokeStyle='rgba(150,176,205,.28)';ctx.lineWidth=.8;ctx.setLineDash([3,5]);
 for(let a=0;a<360;a+=30)gridLine(Array.from({length:45},(_,i)=>altaz(a,2*i)));
 for(let d=15;d<90;d+=15)gridLine(Array.from({length:181},(_,i)=>altaz(2*i,d)));
 ctx.setLineDash([]);
}
function figureLine(f,active){
 ctx.strokeStyle=active?emphasis:f.color;ctx.globalAlpha=active?.46:.20;ctx.lineWidth=active?1.15:.85;
 ctx.beginPath();
 for(const path of f.localPaths)for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i];if(!aboveTerrain(a)||!aboveTerrain(b))continue;
  const p=screen(a),q=screen(b);if(!p||!q||Math.max(p[0],q[0])<0||Math.min(p[0],q[0])>w||Math.max(p[1],q[1])<0||Math.min(p[1],q[1])>h||Math.hypot(p[0]-q[0],p[1]-q[1])>scale*1.5)continue;
  ctx.moveTo(...p);ctx.lineTo(...q);
 }
 ctx.stroke();ctx.globalAlpha=1;
}
function drawStars(){
 const gain=faintLimit(view.zoom)-6.8,zoomFactor=clamp(view.zoom**.16,.95,1.35);
 const forward=transposeVector(basis,cam[2]),radius=2*Math.atan(Math.hypot(w/2+8,h/2+8)/scale);
 if(light.limit+gain>6.8)visitDeep(view.zoom,forward,radius,(x,y,z,mag,color,id,ly)=>{
  const vec=[x,y,z],local=transform(basis,vec);if(!aboveTerrain(local))return;
  const p=screen(local);if(!onScreen(p,5))return;
  const effective=mag-gain,visibility=pointVisibility(light,effective,local[2]);
  if(paintStar(ctx,p[0],p[1],effective,color,zoomFactor,visibility))
   hit.push({p,obj:{vec,local,hip:id,mag,ly,deep:true},score:2});
 });
 for(let index=terrainStars.length-1;index>=0;index--){
  const s=terrainStars[index],v=s.local;
  const p=screen(v);if(!onScreen(p,10))continue;
  const effective=s.mag-gain,visibility=pointVisibility(light,effective,v[2]);
  if(paintStar(ctx,p[0],p[1],effective,s.color,zoomFactor,visibility))
   hit.push({p,obj:s,score:s.mag<2?1:2});
 }
 ctx.globalAlpha=1;
}
let lastAzimuth,lastRulerWidth,lastRatio;
function ruler(){
 const el=$('ruler'),rw=el.clientWidth,rh=28,dpr=Math.min(devicePixelRatio||1,2);
 if(rw===lastRulerWidth&&lastRatio===dpr&&lastAzimuth===view.az)return;
 lastRulerWidth=rw;lastRatio=dpr;lastAzimuth=view.az;
 if(el.width!==Math.round(rw*dpr)||el.height!==Math.round(rh*dpr)){el.width=Math.round(rw*dpr);el.height=Math.round(rh*dpr);}
 const g=el.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,rw,rh);g.font='11px ui-monospace,monospace';g.textAlign='center';
 const px=rw/100;
 for(let n=Math.floor((view.az-50)/5)*5;n<=view.az+50;n+=5){const x=rw/2+(n-view.az)*px,major=wrap(n)%45===0;
  g.globalAlpha=clamp((rw/2-Math.abs(x-rw/2))/30,0,1);g.fillStyle=major?'#dce5eb':'#8e99a8';g.fillRect(x,2,1,major?8:4);
  if(major)g.fillText(dirs[wrap(n)/45],x,23);}
 g.globalAlpha=1;g.fillStyle=emphasis;g.beginPath();g.moveTo(rw/2-3,0);g.lineTo(rw/2+3,0);g.lineTo(rw/2,5);g.fill();
 const angle=Math.round(wrap(view.az))%360+'°',label=dir(view.az)+'쪽 하늘';
 if($('angle').textContent!==angle)$('angle').textContent=angle;
 if($('bearingLabel').textContent!==label)$('bearingLabel').textContent=label;
}
function draw(){
 if(!w||!h)return;
 scale=baseScale()*view.zoom;cam=camera(view.az,view.alt,view.roll);backdrop(w,h,scale,cam,basis,light);ctx.clearRect(0,0,w,h);hit=[];
 if(ui.grid)drawGrid();
 if(shownObject?.milkyWay){
  ctx.save();ctx.strokeStyle='rgba(201,207,248,.65)';ctx.lineWidth=1.3;
  ctx.setLineDash([5,8]);gridLine(shownObject.path);ctx.restore();
 }
 if(ui.lines){for(const f of figures)if(f!==selected)figureLine(f,false);if(selected)figureLine(selected,true);}
 drawStars();drawPlanets();satellites.draw(ctx,screen,onScreen,aboveTerrain,hit);drawLunarMap();
 if(shownObject?.deep)shownObject.local=transform(basis,shownObject.vec);
 markTarget(shownObject,shownObject?.name||(shownObject?.hip?starId(shownObject.hip):selected?.name),cam,w,h,scale,ctx,shownObject?.id==='Moon'&&moonDisc?moonDisc.r:0);
 if(shownObject&&!shownObject.planet&&!shownObject.satellite)objectFields();
 positionBanners(w,h,scale,cam,groundCeiling,!shownObject);
 ruler();
 const zoomText=Number(view.zoom.toFixed(1))+'×';
 if($('zoomLevel').textContent!==zoomText)$('zoomLevel').textContent=zoomText;
 if($('zoomIn').disabled!==(view.zoom>=MAX_ZOOM))$('zoomIn').disabled=view.zoom>=MAX_ZOOM;
 if($('zoomOut').disabled!==(view.zoom<=.78))$('zoomOut').disabled=view.zoom<=.78;
}
function drawLunarMap(){
 // Enlarge the chart symbol at wide fields of view so the lunar phase stays legible.
 const minRadius=16*Math.cbrt(Math.max(1,view.zoom));
 moonDisc=moonCheck.checked?moonInView(light.moon,cam,w,h,scale,aboveTerrain,minRadius):null;
 const target=$('moonOnMap');
 target.hidden=!moonDisc;
 if(moonDisc){
  lunar.paint(ctx,light.moon,moonDisc,starStyle);
  const {x,y,r}=moonDisc;
  target.style.left=x+'px';target.style.top=y+'px';
  target.style.width=target.style.height=Math.max(44,2*r)+'px';
 }
 if($('lunarView').open)drawLunarDetail();
 if($('planetFinder').open)planetList();
}
function drawLunarDetail(){
 const canvas=$('lunarDisc'),{visible,label,rise,az,alt}=lunarStatus();
 canvas.hidden=!visible;
 $('lunarAway').hidden=visible;
 if(!visible){
  if($('lunarAwayLabel').textContent!==label)$('lunarAwayLabel').textContent=label;
  if($('lunarAwayRise').textContent!==rise)$('lunarAwayRise').textContent=rise;
  return;
 }
 const side=canvas.clientWidth;
 if(!side)return;
 const size=Math.max(2,Math.min(896,Math.round(side*Math.min(window.devicePixelRatio||1,2))));
 if(canvas.width!==size||canvas.height!==size)canvas.width=canvas.height=size;
 const ctx=canvas.getContext('2d');ctx.clearRect(0,0,size,size);
 // Preserve the orientation seen in the sky even for a tilted phone.
 const rotation=moonDisc?.rotation??moonInView(light.moon,camera(az,alt),2,2,1,aboveTerrain).rotation;
 lunar.paint(ctx,light.moon,{x:size/2,y:size/2,r:size/2-1,rotation},starStyle,size);
}
function openLunarDetail(fromFinder=false){
 if(!light)return;
 const {az,alt,visible}=lunarStatus();
 if(!fromFinder&&!visible)return;
 if(fromFinder){
  if($('planetFinder').open){$('planetFinder').close();if(shownObject?.id!=='Moon')hideObject();}
  stopSensor();userMoved=true;
  Object.assign(view,{az,alt:Math.max(0,alt),roll:0});draw();
 }
 const dialog=$('lunarView'),canvas=$('lunarDisc');
 if(dialog.open)return;
 dialog.showModal();drawLunarDetail();
 const origin=moonDisc,rect=canvas.getBoundingClientRect(),box=chart.getBoundingClientRect();
 if(origin&&rect.width&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&canvas.animate){
  const x=box.left+origin.x-rect.left-rect.width/2,y=box.top+origin.y-rect.top-rect.height/2;
  canvas.animate([{transform:'translate('+x+'px,'+y+'px) scale('+Math.min(1,2*origin.r/rect.width)+')'},{transform:'none'}],{duration:420,easing:'cubic-bezier(.18,.72,.24,1)'});
 }
}
moonCheck.onchange=()=>{
 try{localStorage.setItem(moonKey,String(moonCheck.checked));}catch{}
 if(moonCheck.checked){choosePlanet(moonTarget(),true);return;}
 moonDisc=null;$('moonOnMap').hidden=true;
 if(shownObject?.id==='Moon')hideObject();
 if($('planetFinder').open)$('planetFinder').close();
 drawSoon();
};
$('objectMoonZoom').onclick=()=>openLunarDetail(true);
$('moonOnMap').onclick=()=>openLunarDetail();
$('findMoon').onclick=()=>openLunarDetail(true);
$('closeMoon').onclick=()=>$('lunarView').close();
$('lunarView').addEventListener('close',()=>{lunar.release();if(document.activeElement===document.body)chart.focus({preventScroll:true});});
$('lunarView').onclick=e=>{if(e.target===$('lunarView'))$('lunarView').close();};
function objectFields(){
 const obj=shownObject,{az,alt}=angles(obj.local),star='mag'in obj;
 $('objectName').textContent=obj.name||(star?starId(obj.hip):selected?.name)||'';
 const distance=obj.ly>0?' · 약 '+obj.ly.toLocaleString('ko-KR',{maximumFractionDigits:obj.ly<30?1:0})+'광년':'';
 $('objectDetails').textContent=(star&&selected?selected.name+' · ':'')+bearing(az)+' · '+(alt<0?depthText(alt)+' · 지금은 볼 수 없어요':'고도 '+Math.round(alt)+'°')+(star?' · '+obj.mag.toFixed(1)+'등급'+distance:'');
}
function showObject(obj){
 shownObject=obj;objectFields();$('awaySign').hidden=true;
 $('objectStory').textContent=obj.skyPhoto?(selected?.name||''):(stories[selected?.id]||'');
 const link=$('storyLink'),con=selected?.id;
 link.hidden=!obj.hip&&!con;
 if(!link.hidden){
  link.href=obj.hip?starLink(obj,'./stories.html'):'./stories.html?con='+encodeURIComponent(con);
  link.textContent=obj.hip?'별 이야기':'별자리 이야기';
 }
 const related=$('relatedStory');related.hidden=!obj.hip||!con;
 if(!related.hidden)related.href='./stories.html?con='+encodeURIComponent(con);
 $('object').hidden=false;
}
function hideObject(){lockedTarget=null;shownObject=null;selected=null;$('object').hidden=true;$('awaySign').hidden=true;syncSelection();drawSoon();}
$('closeObject').onclick=hideObject;
$('centerObject').onclick=()=>{
 if(!shownObject)return;
 const {az,alt}=angles(shownObject.local);
 stopSensor();userMoved=true;view.az=az;view.alt=Math.max(0,alt);view.roll=0;
 lockedTarget=shownObject.planet||shownObject.satellite?shownObject.id:shownObject;drawSoon();
};
$('meteorPreview').onclick=()=>{$('dialog').close();showers.preview();};
function figureAt(vec){
 const id=constellationOf(vec,catalog.bounds);
 return figures.filter(f=>f.id===id).sort((a,b)=>b.vec.reduce((sum,x,i)=>sum+x*vec[i],0)-a.vec.reduce((sum,x,i)=>sum+x*vec[i],0))[0];
}
function selectAt(x,y){
 if(!basis||!cam)return;
 if(moonDisc&&Math.hypot(x-moonDisc.x,y-moonDisc.y)<=Math.max(22,moonDisc.r)){openLunarDetail();return;}
 let obj=null,best=Infinity;
 for(const t of hit){const d=Math.hypot(t.p[0]-x,t.p[1]-y);if(d>(t.obj.satellite?(t.obj.featured?15:6):10))continue;
  const value=d+t.score*.5;if(value<best){best=value;obj=t.obj;}}
 if(obj?.satellite){chooseSatellite(obj,false);return;}
 if(obj?.planet){choosePlanet(obj,false);return;}
 lockedTarget=null;
 const local=obj?.local||unproject(x,y,w,h,scale,cam);
 if(!aboveTerrain(local)){hideObject();return;}
 selected=figureAt(obj?.vec||transposeVector(basis,local));
 if(!selected){hideObject();return;}
 userMoved=true;showObject(obj||selected);syncSelection();drawSoon();
}
const mapTools=$('mapTools');
$('openMapTools').onclick=()=>mapTools.showModal();
$('photoButton').addEventListener('click',()=>mapTools.close());
const refreshPhoto=photoViewer(()=>{
 if(!initialized||!cam)return null;
 const object=shownObject?.id==='Moon'?null:shownObject;
 if(object?.planet)return object;
 if(object?.skyPhoto)return object.reference;
 if(object&&!object.satellite&&!object.milkyWay&&!('mag' in object))return photoIndex[selected.id];
 const v=object?.vec||transposeVector(basis,cam[2]);
 const ra=wrap(Math.atan2(v[1],v[0])/rad),dec=Math.asin(clamp(v[2],-1,1))/rad;
 if(object?.milkyWay)return {ra,dec,name:'은하수 · 이 구간',fov:8};
 if(object&&!object.satellite){
  const sample=photoIndex[selected?.id];
  if(sample&&Math.abs(wrap(ra-sample.ra+180)-180)<.0001&&Math.abs(dec-sample.dec)<.0001)return sample;
  return {ra,dec,name:object.name||starId(object.hip),fov:.6};
 }
 return {ra,dec,name:'이 방향의 하늘',fov:clamp(2*Math.atan(w/2/scale)/rad,1.5,12)};
},target=>{
 const current=target.planet?planets.find(p=>p.id===target.id):target;
 return positionOf(current,loc,catalog);
},target=>{
 if(target.planet)choosePlanet(planets.find(p=>p.id===target.id),true);
 else focusOnPhoto(target);
});
function focusAt(obj){
 stopSensor();userMoved=true;lockedTarget=obj;
 obj.local=transform(basis,obj.vec);
 const {az,alt}=angles(obj.local);view.az=az;view.alt=Math.max(0,alt);view.roll=0;
 selected=obj.key?obj:figureAt(obj.vec);
 showObject(obj);syncSelection();drawSoon();
}
function focusOnPhoto(target){
 const vec=eq(target.ra,target.dec);
 focusAt({skyPhoto:true,name:target.name,vec,reference:target});
}
async function openLinkedTarget(params,signal){
 try{
  if(params.has('satellites')){satellites.open();return;}
  if(params.has('planets')){$('planetPicker').click();return;}
  if(params.has('photo')){
   const collection=await read('nasa/gallery.json'),item=collection.find(p=>p.id===params.get('photo'));
   if(signal.aborted)return;
   if(item){focusOnPhoto({...item,name:item.title,file:item.image,archive:true});return;}
  }else if(params.has('field')){
   await photoReady; if(signal.aborted)return;
   const sample=photoIndex[params.get('field')];
   if(sample?.file){focusOnPhoto(sample);return;}
  }else if(params.has('star')){
   const entry=await readStar(params,catalog);
   if(signal.aborted)return;
   if(entry){focusAt(stars.find(s=>s.hip===entry.hip)||entry);return;}
  }else if(params.has('con')){
   const figure=figures.find(f=>f.id===params.get('con'));
   if(figure){focusAt(figure);return;}
  }else return;
  toast('이 천체의 위치를 찾을 수 없어요.');
 }catch{if(!signal.aborted)toast('이 천체의 위치를 불러오지 못했어요.');}
}
for(const key of ['lines','grid'])$(key).onclick=()=>{ui[key]=!ui[key];$(key).classList.toggle('on',ui[key]);$(key).setAttribute('aria-pressed',ui[key]);drawSoon();};
function zoom(factor,anchor=null){
 const before=view.zoom;view.zoom=clamp(before*factor,.78,MAX_ZOOM);
 if(before===view.zoom)return;
 if(view.zoom>1)requestSkyDetail();
 if(anchor&&sensor!=='on'&&cam){
  lockedTarget=null;
  const oldScale=baseScale()*before,newScale=baseScale()*view.zoom;
  const target=unproject(anchor[0],anchor[1],w,h,oldScale,camera(view.az,view.alt,view.roll));
  for(let i=0;i<4;i++){
   const pix=project(target,camera(view.az,view.alt,view.roll),w/2,h/2,newScale);if(!pix)break;
   const dx=pix[0]-anchor[0],dy=pix[1]-anchor[1];if(Math.abs(dx)+Math.abs(dy)<.5)break;
   view.az=wrap(view.az+clamp(2*dx/(newScale*rad*Math.max(.17,Math.cos(view.alt*rad))),-18,18));
   view.alt=clamp(view.alt-clamp(2*dy/(newScale*rad),-18,18),-5,90);
  }
  userMoved=true;
 }
 drawSoon();
}
$('zoomIn').onclick=()=>zoom(1.25);$('zoomOut').onclick=()=>zoom(.8);
const shell=document.querySelector('.sky-app');
function syncFullscreen(){
 const on=Boolean(document.fullscreenElement||document.webkitFullscreenElement||shell.classList.contains('quiet'));
 $('expand').setAttribute('aria-pressed',on);$('expand').setAttribute('aria-label',on?'전체 화면 종료':'전체 화면');
}
$('expand').onclick=async()=>{
 try{
  if(document.fullscreenElement){await document.exitFullscreen();}
  else if(document.webkitFullscreenElement){document.webkitExitFullscreen();}
  else if(shell.classList.contains('quiet')){shell.classList.remove('quiet');}
  else if(document.documentElement.requestFullscreen&&document.fullscreenEnabled){await document.documentElement.requestFullscreen();}
  else if(document.documentElement.webkitRequestFullscreen&&document.webkitFullscreenEnabled){document.documentElement.webkitRequestFullscreen();}
  else{shell.classList.add('quiet');}
 }catch{shell.classList.toggle('quiet');}
 syncFullscreen();
};
document.addEventListener('fullscreenchange',syncFullscreen);document.addEventListener('webkitfullscreenchange',syncFullscreen);
$('help').onclick=()=>{mapTools.close();$('dialog').showModal();};$('closeDialog').onclick=()=>$('dialog').close();
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&shell.classList.contains('quiet')&&!document.querySelector('dialog[open]')){shell.classList.remove('quiet');syncFullscreen();}});
function setSensorUI(){
 const on=sensor==='on',pending=sensor==='waiting';$('track').setAttribute('aria-pressed',on);$('track').querySelector('span').textContent=on?'연동 중':pending?'센서 확인 중':'방향 연동';$('hint').textContent=on?'휴대폰 방향을 따라가는 중':'드래그하여 둘러보기';
}
function stopSensor(){
 resumeSensor=false;sensorAttempt++;quietPending=false;clearTimeout(sensorTimer);window.removeEventListener('deviceorientationabsolute',motion);window.removeEventListener('deviceorientation',motion);
 stablePose=null;sensor='off';view.roll=0;setSensorUI();
}
function motion(e){
 if(!mapActive||document.hidden||mapScreen.hidden)return;
 const now=performance.now();
 if(stablePose&&now-stablePose.time<35)return;
 const sc=screen.orientation?.angle??window.orientation??0,pose=devicePose(e,sc,view.az);if(!pose)return;lockedTarget=null;
 // When held face-up as a compass, use the top of the screen as its bearing.
 if(pose.alt< -38){
  const a=e.alpha*rad,b=e.beta*rad,g=e.gamma*rad,k=sc*rad;
  const ca=Math.cos(a),sa=Math.sin(a),sb=Math.sin(b),cb=Math.cos(b),sg=Math.sin(g),cg=Math.cos(g);
  const east=(ca*cg-sa*sb*sg)*Math.sin(k)-sa*cb*Math.cos(k);
  const north=(sa*cg+ca*sb*sg)*Math.sin(k)+ca*cb*Math.cos(k);
  pose.az=Number.isFinite(e.webkitCompassHeading)&&e.webkitCompassHeading>=0?wrap(e.webkitCompassHeading+sc):wrap(Math.atan2(east,north)/rad);
  pose.alt=defaultAlt();pose.roll=0;
 }
 const k=stablePose?1-Math.exp(-(now-stablePose.time)/65):1;
 view.az=wrap(view.az+(wrap(pose.az-view.az+180)-180)*k);view.alt+=k*(pose.alt-view.alt);view.roll+=k*(wrap(pose.roll-view.roll+180)-180);
 stablePose={time:now};userMoved=true;if(sensor!=='on'){sensor='on';quietPending=false;clearTimeout(sensorTimer);setSensorUI();}drawSoon();
}
let sensorAttempt=0,quietPending=false,resumeSensor=false,requestingMotion=false;
async function startSensor(quiet=false){
 if(requestingMotion)return;
 const attempt=++sensorAttempt;
 if(!('DeviceOrientationEvent'in window)){if(!quiet)toast('방향 센서가 없어 손으로 돌려볼 수 있어요.');return;}
 try{
  if(typeof DeviceOrientationEvent.requestPermission==='function'){
   if(quiet)return;
   requestingMotion=true;
   try{
    if(await DeviceOrientationEvent.requestPermission(true)!=='granted')throw Error('permission');
   }finally{requestingMotion=false;}
  }
  if(sensorAttempt!==attempt)return;
  if(mapActive&&!mapScreen.hidden&&!document.hidden)listenForMotion(quiet);
 }catch{
  if(sensorAttempt!==attempt)return;
  stopSensor();if(!quiet)toast('방향 권한을 허용해 주세요.');
 }
}
function listenForMotion(quiet){
  sensor='waiting';quietPending=quiet;if(!quiet)setSensorUI();
  window.addEventListener('deviceorientationabsolute',motion);window.addEventListener('deviceorientation',motion);
  sensorTimer=setTimeout(()=>{if(sensor==='waiting'){stopSensor();if(!quiet)toast('나침반 신호가 없어요. 지도를 손으로 돌려보세요.');}},4800);
}
$('track').onclick=()=>{if(sensor==='on'||(sensor==='waiting'&&!quietPending)){stopSensor();drawSoon();return;}if(quietPending)stopSensor();startSensor();};
function applyPlace(site,manual){
 const weather=$('nightWeather');
 if((loc.live&&!site.live)||(loc.approx&&!site.approx&&!site.live))weather?.close();
 Object.assign(loc,{height:0,live:false,approx:false,pending:false},site);
 refreshForecast?.();
 if(weather?.open)weather.dispatchEvent(new Event('skyplacechange'));
 $('place').textContent=locationLabel(loc);
 $('gpsSource').textContent='사용 위치: '+$('place').textContent;
 $('coords').textContent=Math.abs(loc.lat).toFixed(2)+'° '+(loc.lat<0?'S':'N')+'  '+Math.abs(loc.lon).toFixed(2)+'° '+(loc.lon<0?'W':'E');
 lunarRise=null;
 updateSky(true);refreshPhoto();satellites.resume();drawSoon();
 if(manual&&loc.live)toast('현재 위치를 적용했어요.',1700);
 else if(!loc.live&&$('toast').textContent==='현재 위치를 적용했어요.')toast('');
}
chart.addEventListener('pointerdown',e=>{
 chart.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);
 if(pointers.size===1){gesture={x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,moved:false};lastPinch=0;}
 else if(pointers.size===2){gesture.moved=true;const [a,b]=pointers.values();lastPinch=Math.hypot(a[0]-b[0],a[1]-b[1]);}
});
chart.addEventListener('pointermove',e=>{
 if(!pointers.has(e.pointerId)||!gesture)return;pointers.set(e.pointerId,[e.clientX,e.clientY]);
 if(pointers.size===2){const [a,b]=pointers.values(),dist=Math.hypot(a[0]-b[0],a[1]-b[1]);if(lastPinch>0&&dist>0){const box=chart.getBoundingClientRect();zoom(dist/lastPinch,[(a[0]+b[0])/2-box.left,(a[1]+b[1])/2-box.top]);}lastPinch=dist;return;}
 if(!gesture.moved&&Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>4){gesture.moved=true;lockedTarget=null;stopSensor();userMoved=true;}
 if(gesture.moved){lockedTarget=null;const gain=2/(Math.max(1,scale)*rad);view.az=wrap(view.az-(e.clientX-gesture.lastX)*gain);view.alt=clamp(view.alt+(e.clientY-gesture.lastY)*gain,-5,90);drawSoon();}
 gesture.lastX=e.clientX;gesture.lastY=e.clientY;
});
function endPointer(e){
 if(!pointers.has(e.pointerId))return;
 if(pointers.size===1&&gesture&&!gesture.moved&&e.type==='pointerup'){const box=chart.getBoundingClientRect();selectAt(e.clientX-box.left,e.clientY-box.top);}
 pointers.delete(e.pointerId);if(pointers.size===1){const [p]=pointers.values();gesture.lastX=p[0];gesture.lastY=p[1];gesture.moved=true;}else if(!pointers.size)gesture=null;
}
chart.addEventListener('pointerup',endPointer);chart.addEventListener('pointercancel',endPointer);chart.addEventListener('lostpointercapture',endPointer);
chart.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-clamp(e.deltaY,-120,120)*.0017),[e.offsetX,e.offsetY]);},{passive:false});
chart.addEventListener('keydown',e=>{
 if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','=','-'].includes(e.key))return;e.preventDefault();lockedTarget=null;stopSensor();userMoved=true;
 if(e.key==='+'||e.key==='=')zoom(1.25);else if(e.key==='-')zoom(.8);else{view.az=wrap(view.az+({ArrowLeft:-5,ArrowRight:5}[e.key]||0));view.alt=clamp(view.alt+({ArrowUp:5,ArrowDown:-5}[e.key]||0),-5,90);drawSoon();}
});
const formatTime=new Intl.DateTimeFormat('ko-KR',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function tick(){if(!mapActive||document.hidden||mapScreen.hidden)return;const now=new Date();$('clock').textContent=formatTime.format(now);$('clock').dateTime=now.toISOString();
 if(initialized&&(now<lastSky||now-lastSky>=20000)){updateSky(now<lastSky);drawSoon();}
}
let tickTimer;
function syncMapActivity(){
 clearInterval(tickTimer);
 if(!mapActive||document.hidden||mapScreen.hidden){
  const restart=resumeSensor||sensor==='on'||sensor==='waiting';
  stopSensor();
  resumeSensor=restart;
  pointers.clear();gesture=null;lastPinch=0;
  satellites.pause();return;
 }
 // Resume an already authorized listener only. Never prompt on a route change.
 if(resumeSensor){resumeSensor=false;listenForMotion(true);}
 tick();satellites.resume();loadSkyDetail();drawSoon();
 tickTimer=setInterval(tick,10000);
}
document.addEventListener('visibilitychange',syncMapActivity);

tick();
async function readMapCatalog(){
 let lastError;
 for(let attempt=0;attempt<3;attempt++){
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),10000);
  try{return await Promise.all([read('catalog.json',controller.signal),read('horizon.json',controller.signal)]);}
  catch(error){lastError=error;controller.abort();}
  finally{clearTimeout(timeout);}
  if(attempt<2){const message=$('skyLoadMessage');if(message)message.textContent='하늘 지도를 다시 불러오는 중이에요…';await new Promise(resolve=>setTimeout(resolve,600*(attempt+1)));}
 }
 throw lastError;
}
let mapInitialization;
function initializeMap(){
 return mapInitialization??=(async()=>{
 // The star catalog and terrain drive the map. Optional artwork must not block navigation.
 const artwork=Promise.all([image('./assets/milkyway.webp'),image('./assets/horizon.webp')]).catch(()=>null);
 const photos=read('photos/index.json').catch(()=>({}));
 const [data,ridge]=await readMapCatalog();
 photoReady=photos.then(index=>{photoIndex=index||{};});
 catalog=data;terrain=ridge.map(alt=>alt/1.7-8.7);groundCeiling=Math.sin((Math.min(...terrain)-.55)*rad);stars=catalog.stars.map(([ra,dec,mag,bv,hip,name,con,ly])=>({vec:eq(ra,dec),mag,hip,name,con,ly,color:colorIndex(bv===''?.4:Number(bv))}));
 figures=catalog.figures.map(([id,name,latin,ra,dec,raw],i)=>({id,key:id+i,name,latin,ra,dec,vec:eq(ra,dec),raw,paths:raw.map(l=>l.map(p=>eq(...p))),color:colors[i%colors.length]}));
 const space=$('space');
 space.style.background='linear-gradient(#070d19,#172339)';
 backdrop=Object.assign(()=>{}, {suspend(){}});
 initialized=true;resize();updateSky();drawSoon();
 artwork.then(images=>{
  if(!images)return;
  const next=makeBackdrop(space,...images);
  backdrop=next;
  if(!skyDetailRequested)setTimeout(requestSkyDetail,8000);
  if(!mapActive||mapScreen.hidden){next.suspend();return;}
  loadSkyDetail();drawSoon();
 }).catch(error=>console.warn('별지도 배경을 생략합니다.',error));
 new ResizeObserver(resize).observe($('view'));
 if(mapScreen.hidden)suspendMap();
 })();
}

function suspendMap(){
 mapActive=false;syncMapActivity();
 showers.setActive(false);
 backdrop?.suspend();
 detailLoaded=false;
 for(const layer of [chart,$('space'),$('meteors')]){layer.width=1;layer.height=1;}
}

let firstMapVisit=true,lastMapSearch='',refreshForecast;
export async function showMap(params,signal){
 if(signal.aborted)return;
 mapActive=true;
 signal.addEventListener('abort',suspendMap,{once:true});
 const weatherButton=$('weatherOpen');
 const preview=$('skyForecast');
 const weatherModule=()=>import('./night-weather.js?v=20270102-evening1');
 if(preview){
  refreshForecast=null;
  $('nightWeather').addEventListener('close',()=>{if(!preview.querySelector('strong'))refreshForecast?.()},{signal});
  weatherModule().then(({mountForecast})=>{
   if(!signal.aborted)refreshForecast=mountForecast(preview,loc,signal);
  }).catch(()=>{if(!signal.aborted)preview.textContent='날씨 다시 보기 ›'});
 }
 const openWeather=async followMap=>{
  const dialog=$('nightWeather'),content=$('nightContent');
  content.textContent='날씨를 준비하고 있어요.';
  dialog.showModal();
  dialog.scrollTop=0;
  try{
   const {showWeather}=await weatherModule();
   if(dialog.open&&!signal.aborted)showWeather(dialog,content,loc,followMap);
  }catch{
   content.textContent='날씨 화면을 열 수 없어요. 연결을 확인하고 페이지를 새로고침해 주세요.';
  }
 };
 if(preview)preview.onclick=()=>openWeather(true);
 if(weatherButton){
  weatherButton.onclick=()=>openWeather(false);
  weatherButton.removeAttribute('aria-busy');
  weatherButton.disabled=false;
 }
 await initializeMap();
 if(signal.aborted)return;
 mapActive=true;
 resize();syncMapActivity();loadSkyDetail();showers.setActive(true);
 if(!loc.live&&!loc.approx){
  loc.pending=true;
  $('place').textContent='위치 확인 중';
  $('gpsSource').textContent='위치를 확인하고 있어요. 확인 전에는 대전 기준이에요.';
 }
 bindLocationSwitch({signal,input:$('gpsSwitch'),change:applyPlace,
  settled:()=>{loc.pending=false;refreshForecast?.();if($('nightWeather')?.open)$('nightWeather').dispatchEvent(new Event('skyplacechange'));if(!loc.live&&!loc.approx){$('place').textContent=locationLabel(loc);$('gpsSource').textContent='사용 위치: '+locationLabel(loc);}},
  busy:value=>{if(value){if(!loc.live&&!loc.approx){loc.pending=true;refreshForecast?.();}$('place').textContent='위치 확인 중';$('gpsSource').textContent='현재 위치 확인 중 · 확인 전에는 기존 기준이에요.';}else if(loc.live||loc.approx){$('place').textContent=locationLabel(loc);$('gpsSource').textContent='사용 위치: '+$('place').textContent;}},
  error:()=>toast('위치 신호를 받지 못했어요. 휴대폰의 위치 기능을 확인해 주세요.')});
 if(!params.size&&lastMapSearch)hideObject();
 lastMapSearch=params.toString();
 if(params.size)await openLinkedTarget(params,signal);
 if(signal.aborted)return;
 if(firstMapVisit&&!shownObject&&matchMedia('(pointer:coarse)').matches&&'ondeviceorientationabsolute'in window)startSensor(true);
 firstMapVisit=false;
}
