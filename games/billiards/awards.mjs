// Read the settled physics tape. Coordinates here always use table units,
// including when the host supplies tenths of a unit in its packed frames.
import {winningStroke} from './reactions.mjs?v=11';

const cue=shot=>shot.base.cue||0;
function at(shot,slot,t){
 const {world,frames}=shot;
 t=Math.max(0,Math.min(frames.length-1,t));
 const i=Math.floor(t),f=frames[i],g=frames[i+1]||f,k=slot*3;
 const sample=j=>(f[j]+(g[j]-f[j])*(t-i))*(world?.1:1);
 return {x:sample(k)-(world?25:0),z:sample(k+1)-(world?50:0),t}
}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function travel(shot,slot,begin,end,rails=[]){
 const time=[begin,end,...rails.map(r=>r.t)];
 const n=Math.min(75,Math.ceil(end-begin));
 for(let i=1;i<n;i++)time.push(begin+(end-begin)*i/n);
 const path=[];
 for(const stamp of time.sort((a,b)=>a-b)){
  const p=at(shot,slot,stamp);
  if(!path.length||distance(p,path.at(-1))>.045)path.push(p)
 }
 return path
}
// A high cue alone is insufficient. Find a crossing in the two balls'
// relative motion and verify vertical clearance at that sub-frame instant.
export function vault(shot,until){
 const {base,frames,world}=shot,c=cue(shot),k=c*3,d=world?2.2:2.24;
 const scale=world?.1:1;
 for(let i=1;i<frames.length&&i-1<until;i++){
  const a=frames[i-1],b=frames[i];
  if(Math.max(a.height||0,b.height||0)<d*.8)continue;
  for(let j=0;j<base.balls.length;j++){
   if(j===c||base.balls[j].out)continue;
   const l=3*j;
   if(world?!a[l+2]||!b[l+2]:a[l+2]||b[l+2])continue;
   const x=(a[k]-a[l])*scale,z=(a[k+1]-a[l+1])*scale;
   const u=(b[k]-b[l])*scale-x,v=(b[k+1]-b[l+1])*scale-z;
   const speed=u*u+v*v;
   if(speed<1e-7)continue;
   const f=-(x*u+z*v)/speed;
   if(f<0||f>1||i-1+f>=until)continue;
   const height=(1-f)*(a.height||0)+f*(b.height||0);
   const side=Math.hypot(x+f*u,z+f*v);
   if(side<d*.79&&height>0&&Math.hypot(side,height)>=d-.005){
    const t=i-1+f;
    return {...at(shot,c,t),height,slot:j,bearing:Math.atan2(u,v)}
   }
  }
 }
}
function bend(path){
 const a=path[0],b=path.at(-1),span=distance(a,b);
 if(span<5)return 0;
 let largest=0;
 for(const p of path){
  largest=Math.max(largest,Math.abs((b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x))/span)
 }
 return largest
}
export function shotSkill(shot,data){
 if(!shot.scored||shot.foul||shot.lost||!shot.frames?.length||!data.reel)return;
 const {base}=shot,c=cue(shot),{pots,marks,reel,impulse}=data;
 const hits=marks.filter(e=>e.kind==='hit'),rails=marks.filter(e=>e.kind==='rail');
 const contact=hits.find(e=>e.slot===c||e.from===c);
 const till=contact?.t??impulse?.hit??reel.t;
 const point={x:reel.x,z:reel.z,t:reel.t};
 const airborne=vault(shot,till);
 const drops=data.credited??pots.filter(p=>p.n>0);
 if(airborne)return {kind:'jump',point:airborne,path:[at(shot,c,airborne.t-3),at(shot,c,airborne.t+3)]};
 if(drops.length>=2)return {kind:drops.length>=3?'salvo':'twin',point,
  mouths:drops.slice(0,5).map(p=>({x:p.cx,z:p.cz,t:p.t}))};
 const first=rails.find(m=>m.slot===c&&m.t<till);
 if(base.carom&&impulse?.curve&&till>2){
  const path=travel(shot,c,0,first?.t??till);
  if(bend(path)>.56)return {kind:'curve',path,point:path.at(-1)}
 }
 if(base.carom){
  const banks=rails.filter(m=>m.slot===c&&m.t<=reel.t);
  if(banks.length>=3)return {kind:'bank',point,rails:banks,path:travel(shot,c,0,reel.t,banks)};
  if(till>0&&distance(at(shot,c,0),at(shot,c,till))>35)
   return {kind:'stars',point,path:travel(shot,c,0,till,banks.filter(r=>r.t<till))};
  return
 }
 const drop=drops[0];if(!drop)return;
 const slot=base.balls.findIndex(b=>b.n===drop.n);
 if(slot<0)return;
 // Preserve recorded skill shots even if the object later clips another ball.
 if(data.path){
  const {kind,dots,turns}=data.path;
  return {kind:kind==='long'?'stars':kind,point,path:dots,rails:turns}
 }
 // A kiss has to redirect the actual scoring ball. Compare intact samples
 // on either side, not just the number of contacts or an unrelated ricochet.
 const turns=hits.filter(h=>h.t<drop.t&&(h.slot===slot||h.from===slot));
 const last=turns.at(-1);
 if(turns.length<2||last.slot===c||last.from===c||drop.bank)return;
 const i=Math.floor(last.t)-1,j=Math.ceil(last.t)+1;
 if(i-2<=turns.at(-2).t||j+2>=drop.t||j+2>=shot.frames.length||
    rails.some(r=>r.slot===slot&&r.t>=i-2&&r.t<drop.t))return;
 function miss(t){
  const a=at(shot,slot,t),b=at(shot,slot,t+2);
  const x=drop.cx-b.x,z=drop.cz-b.z,dx=b.x-a.x,dz=b.z-a.z,len=distance(a,b);
  if(len<.28||Math.hypot(x,z)<5)return NaN;
  return x*dx+z*dz>0?Math.abs(x*dz-z*dx)/len:Infinity
 }
 if(miss(i-2)>4&&miss(j)<2.4)return {kind:'clover',point:{x:drop.cx,z:drop.cz,t:drop.t}}
}
const milestones={2:'blue',3:'gold',5:'perimeter',7:'spotlight',10:'ovation'};
export const awardNames={first:'첫 득점',blue:'2연속 득점',gold:'3연속 득점',perimeter:'5연속 득점',
 spotlight:'7연속 득점',ovation:'10연속 득점',jump:'점프 샷',curve:'마세',twin:'더블 포켓',
 salvo:'연속 포켓',bank:'쿠션 명장면',stars:'장거리 득점',clover:'행운의 득점',perfect:'퍼펙트 경기',
 win:'결정구',cool:'연속 득점 종료',clutch:'추격'};
// Each match owns a fresh tracker. Never call a partial record perfect
// after joining mid-rack, and never count a display-only replay.
export function awardSequence(){
 let expected=0,nextOwner,complete=true,previous=null;
 const counted=new WeakSet(),made=[0,0],missed=[false,false];
 return (shot,after,data,run,change)=>{
  const base=shot?.base,owner=base?.turn;
  if(!base||base.online||after?.online||shot.replay||shot.demo||shot.advised||
     base.missionPocket!=null||![0,1].includes(owner)||after?.shots!==base.shots+1||counted.has(shot.frames))return;
  if(!Array.isArray(shot.frames)||!shot.frames.length)return;
  counted.add(shot.frames);
  if(expected!==base.shots||nextOwner!=null&&nextOwner!==owner||base.winner!=null)complete=false;
  nextOwner=shot.scored&&!shot.foul&&!shot.lost?owner:1-owner;
  expected=after.shots;
  const last=previous;
  previous=run;
  if(!shot.scored||shot.foul||shot.lost){
   missed[owner]=true;
   return last?.count>=2&&last.owner===owner?{kind:'cool',owner,tier:last.tier}:undefined
  }
  const first=!made[owner]++&&(complete||(base.carom&&base.points?.[owner]===0));
  const winner=shot.world?(owner?'p2':'p1'):owner;
  const final=winningStroke(shot)&&after.winner===winner;
  const perfect=final&&complete&&!missed[owner];
  const skill=shotSkill(shot,data);
  const before=base.points,points=after.points,other=1-owner;
  const gap=base.carom&&points&&before&&before[owner]<before[other]&&
   points[owner]===before[owner]+1&&points[other]===before[other]?points[other]-points[owner]:null;
  const tier=run?.count||0,milestone=milestones[tier];
  // Prefer the actual pocket combination over a second milestone burst.
  const multi=skill?.kind==='twin'||skill?.kind==='salvo';
  const kind=perfect?'perfect':final?milestone||'win':multi?skill.kind:milestone||skill?.kind||(first?'first':null);
  if(!kind&&gap==null&&!change?.comeback)return;
  return {kind:kind||'clutch',skill,first,perfect,final,owner,tier,ovation:tier===10||!!change?.comeback,
   gap,point:skill?.point||data.reel&&{x:data.reel.x,z:data.reel.z}}
 }
}
export function awardReel(shot,reel,award){
 if(!reel)return;
 if(award?.skill?.kind!=='jump')return reel;
 const p=award.skill.point;
 return {...reel,flight:p,begin:Math.max(0,Math.floor(p.t-24)),finish:Math.min(shot.frames.length,Math.ceil(p.t+39))}
}
