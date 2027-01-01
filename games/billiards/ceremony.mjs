import {clarity,focusArt} from './event-fade.mjs?v=1';
// All coordinates in this module are presentation copies. The lag tells
// the story of the break already assigned by the rules or the local host.
const clamp=x=>Math.max(0,Math.min(1,x));
const ease=x=>x*x*(3-2*x);
export const ramp=(x,start=0,end=1)=>ease(clamp((x-start)/(end-start)));
const full=[['door',2900],['rival',3000],['lag',4500],['rack',3350],['tip',2350],['return',1950]];
const short=[['nod',1900],['lift',1450],['return',1300]];
export function program(again,slow=false,flat=false){
 const rows=again?short:full;
 let length=0;
 const shots=rows.map(([name,time])=>{
  const from=length;
  length+=time*(slow?1.34:1)*(flat&&name==='door'?.65:1);
  return {name,from,to:length}
 });
 return {length,shots,frame(time){
  const shot=shots.find(({to})=>time<to);
  if(!shot||!(time>=0))return null;
  return {name:shot.name,u:(time-shot.from)/(shot.to-shot.from),fraction:time/length,again}
 }}
}
export function welcomePlan({mode,seen,again,mission,watching,online,hidden,reduced,enabled}){
 if(mode==='0'||!enabled||hidden||reduced||mission||watching||online)return;
 if(mode!=='1'&&(seen||again))return;
 return again?'short':'full'
}
// Constant rolling resistance with a smaller normal speed after the rail.
// Solve backwards from the two stopping distances. Both start together.
export function lagRoll(time,winner,radius){
 const start=25,end=-50+radius,stop=50-radius-(winner?2.3:8.6);
 const length=start-end,back=stop-end,loss=.81,friction=23.4;
 const rebound=Math.sqrt(2*friction*back),impact=rebound/loss;
 const launch=Math.sqrt(impact*impact+2*friction*length),hit=(launch-impact)/friction;
 const t=Math.max(0,time),after=Math.min(rebound/friction,t-hit);
 if(t<hit)return {z:start-(launch-.5*friction*t)*t,v:-launch+friction*t,hit};
 return {z:end+(rebound-.5*friction*after)*after,v:rebound-friction*after,hit}
}
export function processionalBalls(state,cut){
 const {name,u}=cut,balls=state.balls;
 if(!['door','rival','lag','rack'].includes(name))return balls;
 if(name==='door'||name==='rival')return balls.map(b=>({...b,out:true}));
 if(name==='lag'){
  const r=state.embedded?1.1:1.12,t=4.5*u-.2;
  return balls.map((b,i)=>i>1?{...b,out:true}:{...b,n:i,x:i?7:-7,z:lagRoll(t,i===state.turn,r).z,out:false})
 }
 const k=1-ramp(u,.02,.52);
 if(!k)return balls;
 if(state.carom){
  // The four-ball break can begin very near the cushion. Keep the whole
  // group in bounds by rotating the starting layout into place.
  const a=.235*k,cos=Math.cos(a),sin=Math.sin(a);
  return balls.map(b=>({...b,x:b.x*cos+b.z*sin,z:b.z*cos-b.x*sin}))
 }
 const rack=balls.slice(1),center=rack.reduce((sum,b)=>sum+b.z,0)/rack.length;
 return balls.map((b,i)=>i===0?{...b,z:b.z+13*k}:
  {...b,x:b.x*(1+2.55*k),z:center+(b.z-center)*(1+2.55*k)})
}

// Convex centre polygon expanded by a ball radius and the width of
// the wooden frame. The real eight-ball and nine-ball racks differ.
export function rackCorners(balls,radius){
 const p=balls.slice(1).filter(b=>!b.out).sort((a,b)=>a.x-b.x||a.z-b.z);
 if(p.length<3)return [];
 function side(q){
  const list=[];
  for(const c of q){
   while(list.length>1){
    const a=list.at(-2),b=list.at(-1);
    if((b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x)>.015)break;
    list.pop()
   }
   list.push(c)
  }
  return list.slice(0,-1)
 }
 const hull=side(p).concat(side(p.reverse()));
 if(hull.length<3)return [];
 const normal=(a,b)=>{
  const dist=Math.hypot(b.x-a.x,b.z-a.z);
  return [(b.z-a.z)/dist,(a.x-b.x)/dist]
 };
 return hull.map((b,i)=>{
  const [x,z]=normal(hull[(i+hull.length-1)%hull.length],b),[X,Z]=normal(b,hull[(i+1)%hull.length]);
  const r=(radius+.33)/(1+x*X+z*Z);
  return [b.x+(x+X)*r,b.z+(z+Z)*r]
 })
}
export function walkFrame(name,u){
 const nod=name==='nod';
 const progress=nod?1:ramp(u,.04,.8);
 const pose=nod?(u>.28&&u<.64?7:6):
  progress<.93?Math.floor(u*8.5)%4:progress<.975?4:progress<1?5:6;
 return {progress,pose,travel:1}
}
export function titleFor(cut,names,turn,carom,final){
 const {name,u}=cut;
 switch(name){
  case 'door':return final?'결승전':'경기 준비';
  case 'rival':return names[1]+' 입장';
  case 'lag':return u<.86?'선공 결정':names[turn]+' 선공';
  case 'rack':return carom?'공 배치':'랙 정렬';
  case 'tip':return carom?'첫 샷 준비':'브레이크 준비';
  case 'lift':case 'nod':return '한 판 더';
  default:return names[turn]+' 선공'
 }
}
export function showcase(state,cut,art,final){
 const walk=(cut.name==='rival'||cut.name==='nod')&&art?.naturalWidth>=1024;
 return {...state,balls:processionalBalls(state,cut),stage:{...cut,final,layout:state.balls},
  opening:walk?{...walkFrame(cut.name,cut.u),art}:null,
  arrivalProgress:cut.name==='return'?ramp(cut.u):null}
}

// This overlay owns only the chapter title, fades and skip target. All
// action takes place in the player's renderer, including the light view.
export function welcomeLayer(doc,{final,names,turn,carom,place,rule,rival},close){
 const layer=doc.createElement('button');
 layer.type='button';layer.className='procession';layer.setAttribute('aria-label','연출 건너뛰기');
 layer.innerHTML='<span class="sceneTitle"><small></small><strong></strong></span><span class="sceneSkip">건너뛰기 ›</span><span class="sceneTime"></span>';
 const label=layer.querySelector('strong'),title=layer.querySelector('small'),meter=layer.querySelector('.sceneTime');
 if(Number.isInteger(rival)){
  const photo=doc.createElement('span');
  photo.className='nextRival';photo.setAttribute('aria-hidden','true');
  photo.style.backgroundPosition=(rival*25)+'% 28%';layer.append(photo)
 }
 const key=e=>{e.preventDefault();e.stopImmediatePropagation();close()};
 const hidden=()=>{if(doc.hidden)close()};
 layer.onclick=close;doc.body.classList.add('arrival');doc.body.append(layer);
 doc.addEventListener('keydown',key,true);
 doc.addEventListener('visibilitychange',hidden);window.addEventListener('pagehide',close);
 const tag=layer.querySelector('.sceneTitle'),rivalArt=layer.querySelector('.nextRival');
 let text;
 return {
  paint(cut){
   const next=cut.name==='rival'&&Number.isInteger(rival)?names[0]+' 대 '+names[1]:cut.name==='lag'?'선공 결정':titleFor(cut,names,turn,carom,final);
   if(text!==next||layer.dataset.chapter!==cut.name){
    label.textContent=text=next;layer.dataset.chapter=cut.name;
    title.textContent=place+'　/　'+rule
   }
   const {u,name}=cut;
   // Announce the starting player on the return, once the lag has ended.
   // Don't replace the caption for only the last few tenths of a chapter.
   const opacity=1-ramp(u,0,.19)+(name==='return'?0:ramp(u,.83,1));
   focusArt(tag,clarity(u),4);
   if(rivalArt)focusArt(rivalArt,clarity(u),4);
   const flash=final&&(name==='door'||name==='rival')?Math.max(0,1-Math.abs(.58-u)*29):0;
   layer.style.setProperty('--fade',opacity.toFixed(3));
   layer.style.setProperty('--flash',(flash*.36).toFixed(3));
   meter.style.transform='scaleX('+cut.fraction+')'
  },
  end(){
   layer.onclick=null;layer.remove();doc.body.classList.remove('arrival');
   doc.removeEventListener('keydown',key,true);doc.removeEventListener('visibilitychange',hidden);
   window.removeEventListener('pagehide',close)
  }
 }
}

export function flatRack(g,s){
 if(!s.stage||s.carom||s.stage.name!=='rack'||s.stage.u<.48)return;
 const corners=rackCorners(s.stage.layout,s.embedded?1.1:1.12);
 const t=ramp(s.stage.u,.7,.94);
 g.save();g.translate(1.5*t,-3*t);g.globalAlpha=ramp(s.stage.u,.48,.6)*(1-t);
 g.lineJoin='round';g.beginPath();
 for(const [x,z] of corners)g.lineTo(x,z);
 g.closePath();g.lineWidth=.55;g.strokeStyle='#753c22';g.stroke();
 g.strokeStyle='#ffd58e';g.lineWidth=.16;g.stroke();g.restore()
}
export function flatCeremony(g,s,w,h){
 const cut=s.stage;if(!cut)return;
 const {u,name}=cut;
 if(name==='door'){
  g.fillStyle='rgba(0,4,10,'+(.86*(1-ramp(u,.07,.85)))+')';g.fillRect(0,0,w,h)
 }
 if(name!=='tip'&&name!=='lift')return;
 g.save();g.fillStyle='#041015c9';g.fillRect(0,0,w,h);
 g.translate(w*.5,h*.49);
 const px=Math.min(w,h)/220;
 g.scale(px,px);g.rotate(-.57);
 const wood=g.createLinearGradient(-7,0,7,0);
 wood.addColorStop(0,'#754320');wood.addColorStop(.56,'#fff0ce');wood.addColorStop(1,'#995921');
 g.fillStyle=wood;g.fillRect(-7,0,14,190);g.fillStyle='#ffe9c3';g.fillRect(-7,0,14,32);
 g.fillStyle='#3979bb';g.fillRect(-7,-4,14,5);
 if(name==='tip'){
  const touch=ramp(u,.09,.22)*(1-ramp(u,.72,.94));
  const sway=Math.sin(6*Math.PI*u);
  g.save();g.translate(sway*6,-19-22*(1-touch));g.rotate(sway*.13);
  g.fillStyle='#4079a4';g.fillRect(-16,-16,32,32);g.fillStyle='#092949';g.fillRect(-16,-13,32,24);
  g.fillStyle='#ffdd91';g.fillRect(-16,-10,32,1);g.fillRect(-16,7,32,1);g.restore();
  g.fillStyle='#89b9e3';
  for(let i=0;i<21;i++){
   const t=(u-.13-i*.023)*4;
   if(t>0&&t<1)g.fillRect(Math.sin(i)*t*21-35*t*t,52*t*t,1.4,1.4)
  }
 }
 g.restore()
}
