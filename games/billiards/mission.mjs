// Standalone one-shot challenges. No rewards or network state.
// Optional short course. The regular ten stages keep their original indices.
import {readLayout,layoutStage} from './layout.mjs?v=1';
const query=new URLSearchParams(globalThis.location?.search||'');
const course=query.get('course');
export const layoutRequested=course==='layout'&&query.has('mission');
export const layout=layoutRequested?readLayout(globalThis.location?.hash?.slice(1)):null;
export function dailyChoice(at=Date.now()){
 const day=Math.floor((at+9*3600000)/86400000);
 // Rotate all twelve layouts at midnight in Korea. Never change a shot in flight.
 const slot=((day-Date.UTC(2027,0,1)/86400000)%12+12)%12;
 const index=[0,10,2,5,4,7,1,11,6,8,3,9][slot];
 return {day,air:index>=10,index:index%10}
}
export const daily=course==='daily'&&query.has('mission')?dailyChoice():null;
export const trickCourse=daily?daily.air:course==='air';
export const precisionMode=course==='precision'&&query.has('mission');
const stages=precisionMode?[
 {title:'좁은 문',hint:'4번과 5번 사이로 흰 공을 보내 1번을 넣으세요.',cue:[-16,5],ball:[8,0],gate:[-5,2.47,2.76],pocket:[25.6,0]},
 {title:'힘 고정',hint:'힘은 35%예요. 1번을 왼쪽 위에 넣으세요.',cue:[-2,8],ball:[-15,-28],fixed:35,pocket:[-25,-50]},
 {title:'더블 포켓',hint:'1번은 왼쪽 아래, 2번은 오른쪽 위에 넣으세요.',cue:[-16,3.5],ball:[-6,6],second:[-3,4],other:[-25,50],pocket:[25,-50]}
]:trickCourse?[
 {title:'점프 샷',hint:'4번을 뛰어넘어 1번을 오른쪽에 넣으세요.',cue:[-18,0],ball:[14,0],block:true,jump:true,pocket:[25.6,0]},
 {title:'마세',hint:'4번 옆으로 휘어 1번을 오른쪽에 넣으세요.',cue:[-18,0],ball:[14,0],block:true,pocket:[25.6,0]}
]:[
 {title:'스트레이트',hint:'1번 공을 금색 포켓에 넣으세요.',cue:[-4,0],ball:[14,0],pocket:[25.6,0]},
 {title:'코너 샷',hint:'1번 공을 금색 코너에 넣으세요.',cue:[2,8],ball:[15,-28],pocket:[25,-50]},
 {title:'컷 샷',hint:'1번 공의 옆면을 쳐 금색 포켓으로 보내세요.',cue:[-12,3],ball:[5,-10],pocket:[25.6,0]},
 {title:'롱 샷',hint:'먼 거리에서 금색 포켓에 넣으세요.',cue:[0,43],ball:[11,-29],pocket:[25,-50]},
 {title:'뱅크 샷',hint:'1번 공을 쿠션에 맞혀 금색 포켓에 넣으세요.',cue:[2,-34],ball:[-13,-25],pocket:[25.6,0],bank:true},
 {title:'끌어치기',hint:'아래 당점으로 1번을 넣고 흰 공을 푸른 원 안에 세우세요.',cue:[-4,0],ball:[14,0],pocket:[25.6,0],zone:[5.8,0,2.6]},
 {title:'밀어치기',hint:'위 당점으로 1번을 넣고 흰 공을 푸른 원 안에 세우세요.',cue:[-4,0],ball:[14,0],pocket:[25.6,0],zone:[19,0,2.6]},
 {title:'콤비네이션',hint:'1번 공으로 2번 공을 쳐서 금색 포켓에 넣으세요.',cue:[-17,0],ball:[-3,0],second:[14,0],pocket:[25.6,0]},
 {title:'쿠션 먼저',hint:'흰 공을 아래쪽 짧은 쿠션에 먼저 맞혀 1번을 넣으세요.',cue:[2.4,18.88],ball:[19,-20],pocket:[25,-50],kick:true},
 {title:'코너 콤비',hint:'1번 공으로 2번 공을 쳐서 금색 코너에 넣으세요.',cue:[-1,-11],ball:[10,-20],second:[15,-30],pocket:[25,-50]}
];
// One complete round, with no checkpoint selection or individual bests.
const roundOrder=[0,1,3,4,7];
export const strokeMode=course==='strokes'&&query.has('mission');
export const missionStages=layout?[layoutStage(layout)]:strokeMode?roundOrder.map(i=>stages[i]):daily?[stages[daily.index]]:stages;
export function missionRack(i){
 const stage=missionStages[i],gate=[];
 if(stage.gate){
  const [x,z,d]=stage.gate;
  gate.push({n:4,x,z:z-d},{n:5,x,z:z+d})
 }
 return {rule:9,turn:0,team:[0,0],shots:1,hand:false,winner:null,missionPocket:stage.pocket,secondPocket:stage.other,missionZone:stage.zone,
  balls:[{n:0,x:stage.cue[0],z:stage.cue[1]},{n:1,x:stage.ball[0],z:stage.ball[1]},...gate,...(stage.obstacles||[]).map(b=>({...b})),...(stage.block?[{n:4,x:-4,z:0}]:[]),...(stage.second?[{n:2,x:stage.second[0],z:stage.second[1]}]:[])]};
}
// Interpolate the crossing at the blocker, independent of the replay frame rate.
function skillPass(shot,stage){
 let offset=0;
 for(let i=1;i<shot.frames.length;i++){
  const a=shot.frames[i-1],b=shot.frames[i];
  if(a[2]||b[2]||a[0]>11.76)break;
  if(a[0]<=-4&&b[0]>-4){
   const u=(-4-a[0])/(b[0]-a[0]);
   const h=(a.height||0)*(1-u)+(b.height||0)*u;
   const z=Math.abs(a[1]*(1-u)+b[1]*u);
   if(stage.jump)return h>2.2&&z<1.12;
   offset=z
  }
 }
 return !stage.jump&&offset>2.2&&shot.events.some(e=>e.type==='land')
}
// The cue must cross the gate on the cloth before contacting 1. The
// solver records 60 Hz positions, so interpolate rather than rounding.
function throughGate(shot,stage,first){
 const [x,z,d]=stage.gate;
 if(shot.events.some(e=>e.type==='land'||e.type==='hit'&&[4,5].some(n=>e.n===n||e.from===n)||
    e.type==='rail'&&e.n===0&&e.t<=first.t))return false;
 for(let j=1;j<shot.frames.length&&j-1<first.t*60;j++){
  const a=shot.frames[j-1],b=shot.frames[j];
  if(a[0]>=x||b[0]<x)continue;
  const u=(x-a[0])/(b[0]-a[0]);
  return j-1+u<first.t*60&&!a.height&&!b.height&&Math.abs(a[1]+u*(b[1]-a[1])-z)<=d-2.24
 }
 return false
}
function inPocket(shot,n,[x,z]){
 const ball=shot.next.balls.find(b=>b.n===n);
 return !!ball?.out&&Math.hypot(ball.x-x,ball.z-z)<3.4
}
export function missionCleared(shot,i){
 const stage=missionStages[i],events=shot.events,target=stage.second?2:1;
 const contact=events.findIndex(e=>e.type==='hit');
 const pot=events.findIndex(e=>e.type==='pot'&&e.n===target);
 if(events.some(e=>e.type==='off')||contact<0||events[contact].n!==1||pot<=contact||events.some(e=>e.type==='pot'&&!e.n))return false;
 if(stage.fixed&&shot.power!==stage.fixed/100)return false;
 if(stage.gate&&!throughGate(shot,stage,events[contact]))return false;
 if(stage.other&&(!events.some(e=>e.type==='pot'&&e.n===1)||!inPocket(shot,1,stage.other)))return false;
 if(stage.block&&(events.slice(0,contact).some(e=>e.type==='rail')||!skillPass(shot,stage)))return false;
 if(stage.kick&&!bottomFirst(events))return false;
 if(stage.bank&&!events.slice(contact+1,pot).some(e=>e.type==='rail'&&e.n===1))return false;
 if(stage.second&&!events.slice(contact+1,pot).some(e=>e.type==='hit'&&e.from===1&&e.n===2))return false;
 const cue=shot.next.balls[0];
 if(stage.zone&&Math.hypot(cue.x-stage.zone[0],cue.z-stage.zone[1])>stage.zone[2])return false;
 return inPocket(shot,target,stage.pocket);
}

// Each demonstration goes through the same solver as the player's shot.
const shots=precisionMode?[
 [Math.atan2(21.76,5),47],[-.341566808,35],[Math.atan2(7.76,-2.5),68]
]:trickCourse?[[Math.PI/2,80,0,0,45],[Math.PI/2-.208,45,0,.8,45]]:[
 [Math.PI/2,25],[.341566808,35],[.8221411513490535,45],[.138234466,55],
 [-2.13621956,65],[Math.PI/2,25,-1],[Math.PI/2,25,1],[Math.PI/2,42],
 [2.99464696,75],[.95957,50]
];

export const examples=layout?[]:strokeMode?roundOrder.map(i=>shots[i]):daily?[shots[daily.index]]:shots;

export function strokeRound(storage,validate){
 const key='ojjuda.billiards.strokes.v1';
 const sum=list=>list.reduce((n,row)=>n+row[0],0);
 function read(){
  try{
   const rows=JSON.parse(storage.getItem(key));
   if(Array.isArray(rows)&&rows.length===roundOrder.length&&
    rows.every(row=>row?.length===7&&validate(JSON.stringify(row),row[0]))&&
    Number.isSafeInteger(sum(rows)))return rows
  }catch{}
  return null
 }
 let best=read(),rows=[],gain=null,saved=true;
 return {
  get best(){return best&&sum(best)},
  get total(){return sum(rows)},
  get gain(){return gain},
  get saved(){return saved},
  record(i){return best?.[i]},
  reset(){rows=[];gain=null},
  finish(i,count,shot){
   if(i!==rows.length||i>=roundOrder.length||shot.replay||shot.demo)return;
   const record=[count,shot.direction,shot.power,...shot.contact,2];
   if(!validate(JSON.stringify(record),count))return;
   rows.push(record);
   if(rows.length!==roundOrder.length)return;
   const other=read();
   if(other&&(!best||sum(other)<=sum(best))){best=other;saved=true}
   if(best&&sum(rows)>=sum(best))return;
   gain=best?sum(best)-sum(rows):0;
   best=rows;
   try{storage.setItem(key,JSON.stringify(rows));saved=true}catch{saved=false}
  }
 }
}
function bottomFirst(events){
 const first=events.find(e=>e.type==='hit'||(e.type==='rail'&&e.n===0));
 return first?.type==='rail'&&first.wall==='bottom';
}
export function lesson(shot,missionIndex){
 const events=shot.events;
 if(events.some(e=>e.type==='off'))return '큐 각도나 힘을 줄여서 테이블 안에 착지시켜 보세요.';
 if(events.some(e=>e.type==='pot'&&!e.n))return '흰 공도 빠졌어요. 힘을 줄이거나 당점을 아래로 옮겨 보세요.';
 const stage=missionStages[missionIndex],target=stage.second?2:1;
 const first=events.findIndex(e=>e.type==='hit');
 if(stage.gate&&(first<0||!throughGate(shot,stage,events[first])))return '쿠션과 4번·5번 공을 건드리지 않고 두 공 사이로 보내세요.';
 if(stage.block){
  if(events.slice(0,first<0?events.length:first).some(e=>e.type==='rail'))return '쿠션을 거치지 않고 4번 공을 피하세요.';
  if(events[first]?.n===4||!skillPass(shot,stage))return stage.jump?'큐를 45도로 세우고 힘을 80%까지 올려 보세요.':'오른쪽 당점을 주고 4번 공 위쪽을 겨냥해 보세요.';
  if(first<0)return '4번은 피했어요. 예상 경로의 끝을 1번에 맞춰 보세요.'
 }
 if(first<0)return '1번 공에 닿지 않았어요. 흰 원을 1번 공 가장자리에 붙여 보세요.';
 if(events[first].n!==1)return '1번 공부터 맞혀 보세요.';
 if(stage.kick&&!bottomFirst(events))return '흰 공을 아래쪽 짧은 쿠션에 먼저 맞히세요.';
 if(stage.second&&!events.some(e=>e.type==='hit'&&e.from===1&&e.n===2))return '1번 공이 2번 공을 밀도록 조준하세요.';
 if(stage.other){
  if(!inPocket(shot,1,stage.other))return '1번을 오른쪽 쿠션에 맞혀 왼쪽 아래로 보내세요.';
  if(!inPocket(shot,2,stage.pocket))return '1번은 성공했어요. 2번을 오른쪽 위로 보내세요.'
 }
 if(stage.bank&&!events.some(e=>e.type==='rail'&&e.n===1))return '1번 공이 먼저 쿠션을 거쳐야 해요.';
 const ball=shot.next.balls.find(b=>b.n===target);
 const [x,z]=stage.pocket;
 if(ball?.out&&Math.hypot(ball.x-x,ball.z-z)>=3.4)return '다른 포켓에 들어갔어요. 금색 고리를 노려 보세요.';
 if(stage.zone&&ball?.out){
  const cue=shot.next.balls[0],dx=cue.x-stage.zone[0],dz=cue.z-stage.zone[1];
  const direction=[Math.abs(dz)>.1?(dz>0?'아래':'위'):'',Math.abs(dx)>.1?(dx>0?'오른쪽':'왼쪽'):''].filter(Boolean).join(' ');
  const gap=Math.hypot(dx,dz)-stage.zone[2];
  if(gap>0)return '흰 공이 원 밖 '+direction+'에 멈췄어요. 원까지 '+(Math.ceil(gap/2.24*10)/10)+'공 거리예요. '+stage.hint;
 }
 const k=shot.next.balls.findIndex(b=>b.n===target)*3;
 const nearest=shot.frames.reduce((d,f)=>Math.min(d,Math.hypot(f[k]-x,f[k+1]-z)),Infinity);
 return target+'번 공과 목표 중심의 최소 거리 '+(nearest/2.24).toFixed(1)+'공. 지난 경로를 보며 조준을 바꿔 보세요.';
}

// Local practice only. Zero means completed before attempts were recorded.
export function practiceReport(best){
 const count=missionStages.length;
 const groups=precisionMode?[['좁은 문',[0]],['힘 고정',[1]],['더블 포켓',[2]]]:trickCourse?[['점프',[0]],['마세',[1]]]:[
  ['기본기',[0,1,2,3]],['쿠션',[4,8]],['당점',[5,6]],['콤비',[7,9]]
 ];
 const badges=groups.map(([name,ids])=>({
  name,total:ids.length,done:ids.filter(i=>best[i]!=null).length
 }));
 const first=best.filter(v=>v===1).length;
 let review=-1;
 for(let i=0;i<count;i++){
  if(best[i]>1&&(review<0||best[i]>best[review]))review=i
 }
 if(review<0)review=best.indexOf(0);
 return {badges,first,review}
}
