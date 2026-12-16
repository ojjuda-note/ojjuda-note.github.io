import {shift,today,keyOf,dayDiff} from './data.mjs';
const HOUR9=32400000;
export const dateInKorea=t=>keyOf(t+HOUR9);
export const timeInKorea=t=>new Date(t+HOUR9).toISOString().slice(11,16);
export const routeKey='ojjuda:lifetime:health:v2:track/';
export const bounds=[[36.3631,127.373],[36.38,127.403]];
const samplePath=[[238,550],[264,535],[309,526],[353,526],[391,535],[410,541],[435,540],[478,518],[512,510],[562,516],[599,518],[600,489],[602,451],[603,410],[605,362],[606,315],[606,274],[573,262],[554,239],[560,218],[585,200],[605,199],[633,210],[654,232],[705,233],[764,241],[821,236],[890,219]];
export function sampleRoute(d,now=today()){
 const ago=dayDiff(now,d);
 if(ago<0||ago>6)return [];
 const path=samplePath.slice(ago%3, samplePath.length-ago%5);
 if(ago%2)path.reverse();
 const begin=Date.parse(d+'T08:12:00+09:00')+ago*24*60000;
 return path.map(([x,y],i)=>({lat:36.38-0.0169*y/840,lng:127.373+0.03*x/1200,t:begin+i*(60000+ago*2000),cut:i===0}));
}
export function meters(a,b){
 const r=Math.PI/180,dy=(a.lat-b.lat)*r,dx=(a.lng-b.lng)*r;
 const n=Math.sin(dy/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dx/2)**2;
 return 12742000*Math.asin(Math.min(1,Math.sqrt(n)));
}
export function valid(p){
 return p&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lng)&&Math.abs(p.lng)<=180&&Number.isFinite(p.t)&&p.t>0&&p.t<8640000000000000;
}
export function gap(last,p){
 if(!last||p.cut||p.t<=last.t||p.t-last.t>300000||dateInKorea(p.t)!==dateInKorea(last.t))return true;
 return meters(last,p)>100+(p.t-last.t)*.095;
}
export function acceptPosition(pos,last,split,now=Date.now()){
 const {latitude:lat,longitude:lng,accuracy}=pos.coords, t=Math.round(pos.timestamp);
 const p={lat:+lat.toFixed(6),lng:+lng.toFixed(6),t,cut:!!split};
 if(!valid(p)||!Number.isFinite(accuracy)||accuracy>65||t<now-60000||t>now+3000||last&&last.t>=t)return null;
 if(last&&!split){
  const sec=(t-last.t)/1000,dist=meters(last,p);
  if(sec<5||dist<Math.max(8,accuracy*.8)||sec<60&&dist>90+sec*95)return null;
 }
 p.cut=gap(last,p);
 return p;
}
export function summarize(points){
 let m=0,ms=0,prev=null,sections=[];
 for(const p of points){
  if(gap(prev,p))sections.push([]);
  else {m+=meters(prev,p);ms+=p.t-prev.t}
  sections.at(-1).push(p);prev=p;
 }
 return {m,ms,sections,first:points[0],last:points.at(-1)};
}
export const lengthLabel=m=>m>=1000?(m/1000).toFixed(2)+' km':Math.round(m)+' m';
export function duration(ms){
 const min=Math.floor(ms/60000);
 return min>=60?Math.floor(min/60)+'시간 '+(min%60)+'분':min?min+'분':Math.max(0,Math.floor(ms/1000))+'초';
}
export function groupTracks(segments,now=Date.now()){
 const byDay=new Map();
 for(const seg of segments){
  let last;
  for(const point of seg){
   if(!valid(point)||point.t>now+3000){last=null;continue}
   const d=dateInKorea(point.t);
   const list=byDay.get(d)||[];
   list.push({...point,cut:gap(last,point)});
   byDay.set(d,list);last=point;
  }
 }
 for(const [d,list] of byDay){
  list.sort((a,b)=>a.t-b.t);
  const clean=list.filter((p,i)=>i===0||list[i-1].t!==p.t);
  if(clean.length)byDay.set(d,clean);else byDay.delete(d);
 }
 return byDay;
}
export function parseGPX(text,now=Date.now()){
 if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('표준 GPX 파일만 지원해요.');
 const doc=new DOMParser().parseFromString(text,'application/xml');
 if(doc.documentElement.localName!=='gpx'||doc.querySelector('parsererror'))throw Error('GPX 파일을 읽을 수 없어요.');
 const parts=Array.from(doc.getElementsByTagNameNS('*','trkseg'));
 if(!parts.length)parts.push(...doc.getElementsByTagNameNS('*','rte'));
 let n=0;
 const tracks=parts.map(seg=>Array.from(seg.children).filter(o=>['trkpt','rtept'].includes(o.localName)).map(el=>{
   if(++n>40000)throw Error('한 번에 4만 지점까지 불러올 수 있어요.');
   const when=el.getElementsByTagNameNS('*','time')[0]?.textContent.trim()||'';
   const lat=el.getAttribute('lat')?.trim(),lng=el.getAttribute('lon')?.trim();
   if(!lat||!lng||!/(Z|[+-]\d\d:\d\d)$/i.test(when))return null;
   return {lat:Number(lat),lng:Number(lng),t:Date.parse(when)};
 }));
 const grouped=groupTracks(tracks,now);
 if(!grouped.size)throw Error('날짜와 시간이 있는 실제 이동 기록이 필요해요.');
 return grouped;
}
export function readRoute(d){
 try{
  const arr=JSON.parse(localStorage.getItem(routeKey+d)||'[]');
  return Array.isArray(arr)?arr.filter(p=>valid(p)&&dateInKorea(p.t)===d):[];
 }catch{return []}
}
export function putRoute(d,points){
 try{if(points.length)localStorage.setItem(routeKey+d,JSON.stringify(points));else localStorage.removeItem(routeKey+d);return true}catch{return false}
}
export function eraseRoutes(){
 try{for(const key of Object.keys(localStorage))if(key.startsWith(routeKey))localStorage.removeItem(key);return true}catch{return false}
}
export function routePreview(points,example=false){
 if(!points.length)return '';
 const {sections}=summarize(points);
 let xy,width,height;
 if(example){
  width=1000;height=500;
  xy=p=>[(p.lng-127.373)*40000-65,(36.38-p.lat)*840/.0169-116];
 }else{
  const c=Math.max(.01,Math.cos(points[0].lat*Math.PI/180));
  let l=Infinity,r=-Infinity,top=-Infinity,bottom=Infinity;
  for(const p of points){l=Math.min(l,p.lng);r=Math.max(r,p.lng);top=Math.max(top,p.lat);bottom=Math.min(bottom,p.lat)}
  width=1000;height=500;
  const k=Math.min(785/Math.max(1e-7,(r-l)*c),360/Math.max(1e-7,top-bottom));
  xy=p=>[500+(p.lng-(l+r)/2)*k*c,250+((top+bottom)/2-p.lat)*k];
 }
 const segPath=sections.map(line=>line.map((p,i)=>(i?'L':'M')+xy(p).map(n=>Math.round(n)).join(' ')).join('')).join('');
 const dot=(p,clr,r)=>{const [cx,cy]=xy(p);return `<circle cx="${cx}" cy="${cy}" r="${r}" stroke="#fff" stroke-width="6" fill="${clr}"/>`};
 const backdrop=example?'<image href="/features/lifetime/health/route-example.svg" x="-65" y="-116" width="1200" height="840"/>':
 '<defs><pattern id="track-grid" width="58" height="58" patternUnits="userSpaceOnUse"><path d="M0 58V0H58" fill="none" stroke="#d3dde6" stroke-width="3"/></pattern></defs><rect width="100%" height="100%" fill="url(#track-grid)"/>';
 return `<svg aria-hidden="true" class="trackPreview" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet">${backdrop}
 <g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${segPath}" stroke="#fff" stroke-width="22"/><path d="${segPath}" stroke="#2365e6" stroke-width="13"/></g>
 ${sections.filter(g=>g.length===1).map(g=>dot(g[0],'#2365e6',9)).join('')}
 ${dot(points[0],'#07865d',23)}${points.length>1?dot(points.at(-1),'#e74630',22):''}</svg>`;
}
