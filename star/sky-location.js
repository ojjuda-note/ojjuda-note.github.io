import {angles,bearing,clamp,eq,observer,rad,transform,wrap} from './astro.js';
import {constellationOf} from './deep-sky.js';

const fallback={lat:37.5665,lon:126.978,live:false};
export function observerPlace(){
 try{
  const saved=JSON.parse(sessionStorage.getItem('sky-place'));
  if(saved&&Number.isFinite(saved.lat)&&Number.isFinite(saved.lon)&&Date.now()-saved.at<600000)
   return {lat:saved.lat,lon:saved.lon,live:true};
 }catch{}
 return {...fallback};
}
export function savePlace(site){
 try{sessionStorage.setItem('sky-place',JSON.stringify({lat:site.lat,lon:site.lon,at:Date.now()}));}catch{}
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
