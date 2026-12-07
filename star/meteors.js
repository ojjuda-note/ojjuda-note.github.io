// Annual activity windows and sampled J2000 radiants (RA/Dec in degrees):
// IMO Meteor Shower Calendar 2026, tables 5–6. Interpolate the radiant's drift.
import {angles,clamp,dot,eq,project,rad,transform,wrap} from './astro.js';
import {unproject} from './deep-sky.js';

const dayMs=86400000;
const dayOfYear=(m,d)=>(Date.UTC(2000,m-1,d)-Date.UTC(2000,0,1))/dayMs;
const dayCode=n=>dayOfYear(Math.floor(n/100),n%100);
const annual=[
 ['사분의자리 유성우',1228,112,103,41,80,[[1230,226,50],[105,231,49],[110,234,48]]],
 ['거문고자리 유성우',414,430,422,49,18,[[415,263,34],[420,269,34],[425,274,34],[430,279,34]]],
 ['물병자리 에타 유성우',419,528,506,66,50,[[420,323,-7],[430,332,-3],[510,341,1],[525,353,7]]],
 ['물병자리 델타 남쪽 유성우',712,823,731,41,25,[[710,325,-19],[720,333,-18],[730,340,-16],[810,349,-13],[820,356,-11]]],
 ['페르세우스자리 유성우',717,824,813,59,100,[[715,6,50],[725,22,53],[805,37,56],[815,51,58],[825,63,58]]],
 ['오리온자리 유성우',1002,1107,1021,66,20,[[1005,85,14],[1015,91,15],[1025,98,16],[1105,105,17]]],
 ['황소자리 남쪽 유성우',920,1120,1105,27,7,[[920,18,5],[1005,28,8],[1020,40,12],[1105,52,15],[1120,64,16]]],
 ['황소자리 북쪽 유성우',1020,1210,1112,29,5,[[1020,38,18],[1105,52,21],[1115,61,23],[1125,70,24],[1130,74,24]]],
 ['사자자리 유성우',1106,1130,1117,71,15,[[1110,147,24],[1115,150,23],[1120,153,21],[1130,159,19]]],
 ['11월 오리온자리 유성우',1113,1206,1128,44,3,[[1115,81,16],[1125,88,16],[1130,92,16]]],
 ['쌍둥이자리 유성우',1204,1220,1214,35,150,[[1205,103,33],[1210,108,33],[1215,113,33],[1220,118,32]]],
 ['작은곰자리 유성우',1217,1226,1222,33,10,[[1220,217,76],[1225,217,74]]]
];
const antihelion=['태양 반대쪽의 산재유성',1210,920,0,30,4,[[1210,90,23],[1230,111,21],[120,132,16],[220,164,5],[320,192,-6],[420,222,-16],[520,252,-22],[620,281,-23],[720,310,-17],[820,340,-7],[915,5,2]]];

const showers=[...annual,antihelion].map(([name,from,to,peak,speed,rate,points])=>{
 const start=dayCode(from);
 const unwrap=n=>{const t=dayCode(n);return t<start-10?t+366:t;};
 return {name,start,end:unwrap(to)+1,peak:peak?unwrap(peak):null,speed,rate,
  track:points.map(([date,ra,dec])=>[unwrap(date),ra,dec])};
});

export function activeRadiants(date,basis){
 const day=dayOfYear(date.getUTCMonth()+1,date.getUTCDate())+
  (date.getTime()-Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate()))/dayMs;
 const result=[];
 for(const s of showers){
  const t=day<s.start?day+366:day;
  if(t<s.start||t>=s.end)continue;
  const track=s.track;
  let i=1;while(i<track.length-1&&t>track[i][0])i++;
  const [a,ra,dec]=track[i-1],[b,rb,db]=track[i];
  const f=(t-a)/(b-a);
  const v=transform(basis,eq(ra+f*(wrap(rb-ra+180)-180),dec+f*(db-dec)));
  if(v[2]<=0)continue;
  const season=s.peak===null?1:.12+.88*Math.exp(-Math.abs(t-s.peak)/3.5);
  result.push({name:s.name,local:v,speed:s.speed,weight:s.rate*season*v[2]});
 }
 return result;
}

export function meteorPath(radiant,start){
 const c=clamp(dot(radiant,start),-1,1),s=Math.sqrt(1-c*c);
 if(s<.18||c<-.83)return null;
 // Continue on the great circle from the radiant through the visible start.
 const tangent=start.map((v,i)=>(c*v-radiant[i])/s);
 return theta=>start.map((v,i)=>v*Math.cos(theta)+tangent[i]*Math.sin(theta));
}

export function meteorLayer(canvas,view,notify){
 const ctx=canvas.getContext('2d'),reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let active=true,sources=[],night=false,ready=false,event=null,timer=0,frame=0;
 function clear(){
  cancelAnimationFrame(frame);frame=0;event=null;
  ctx.clearRect(0,0,canvas.width,canvas.height);
 }
 function schedule(){
  clearTimeout(timer);timer=0;
  if(active&&ready&&night&&sources.length&&!reduce.matches&&!document.hidden){
   timer=setTimeout(()=>{timer=0;start(false);schedule();},(22+Math.random()*43)*1000);
  }
 }
 function draw(now){
  frame=0;
  const sky=view();const e=event;
  if(!e||document.hidden||document.querySelector('dialog[open]')){clear();return;}
  const t=(now-e.start)/e.duration;
  const {w,h,cam,scale,aboveTerrain}=sky,dpr=Math.min(devicePixelRatio||1,2);
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
   canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  }
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  if(t>=1){clear();return;}
  const head=e.angle*t,tail=Math.max(0,head-e.angle*.4);
  const points=Array.from({length:9},(_,i)=>e.path(tail+(head-tail)*i/8));
  const opacity=Math.min(1,Math.max(0,t)*9,(1-t)*5);
  ctx.lineCap='round';
  for(let i=1;i<points.length;i++){
   if(!aboveTerrain(points[i-1])||!aboveTerrain(points[i]))continue;
   const a=project(points[i-1],cam,w/2,h/2,scale),b=project(points[i],cam,w/2,h/2,scale);
   if(!a||!b)continue;
   ctx.strokeStyle='rgba(203,229,255,'+opacity*(i/8)**1.6+')';ctx.lineWidth=.65+i*.12;
   ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();
   if(i===8){ctx.beginPath();ctx.fillStyle='rgba(243,248,255,'+opacity+')';ctx.arc(...b,1.4,0,2*Math.PI);ctx.fill();}
  }
  frame=requestAnimationFrame(draw);
 }
 function start(preview){
  const {w,h,cam,scale,aboveTerrain}=view();
  if(!cam||!sources.length||document.hidden||document.querySelector('dialog[open]'))return false;
  const total=sources.reduce((n,s)=>n+s.weight,0);let pick=Math.random()*total;
  const shower=sources.find(s=>(pick-=s.weight)<=0)||sources[sources.length-1];
  for(let i=0;i<24;i++){
   const start=unproject(w*(.17+.66*Math.random()),h*(.20+.42*Math.random()),w,h,scale,cam);
   if(!aboveTerrain(start)||start[2]<Math.sin(4*rad))continue;
   const path=meteorPath(shower.local,start);if(!path)continue;
   const angle=Math.min((8+Math.random()*9)*rad,w*.48/scale);
   if(!aboveTerrain(path(angle)))continue;
   const end=project(path(angle),cam,w/2,h/2,scale);
   if(!end||end[0]<8||end[0]>w-8||end[1]<12||end[1]>h-18)continue;
   clear();event={path,angle,start:performance.now(),duration:clamp(31500/shower.speed,530,1080)};
   if(preview)notify(shower.name+' · 모의 경로',2400);
   frame=requestAnimationFrame(draw);return true;
  }
  return false;
 }
 document.addEventListener('visibilitychange',()=>{clear();schedule();});
 reduce.addEventListener('change',()=>{clear();schedule();});
 return {
  setActive(value){active=value;clear();schedule();},
  setSky(date,basis,sunLocal){
   night=angles(sunLocal).alt<-6;
   sources=activeRadiants(date,basis);ready=true;
   if(!night||!sources.length||!timer)schedule();
  },
  preview(){if(!start(true))notify('이 방향에서는 유성 경로가 보이지 않아요. 다른 쪽 하늘을 향해 보세요.');}
 };
}
