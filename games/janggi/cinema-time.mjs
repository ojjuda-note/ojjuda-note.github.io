// Times are relative to one shot, poses are fractions of its choreography.
// Separate keys allow time to read the defender, the strike and the outcome.
// A monotone cubic interpolant keeps the camera moving across beat boundaries.
const hit=[[0,0],[.16,.16],[.282,.312],[.405,.433],[.575,.57],[.736,.657],[.879,.806],[1,1]];
const order=[[0,0],[.077,.086],[.237,.247],[.334,.365],[.407,.421],[.493,.477],[.555,.545],
 [.642,.642],[.727,.741],[.805,.824],[.887,.885],[.949,.931],[1,1]];
const call=[[0,0],[.198,.255],[.427,.443],[.751,.724],[1,1]];
const curves={hit,charge:order,mate:call,check:call,escape:call};
const rates={slow:.75,normal:1,quick:1.6};

export function paceOf(name){
 return Object.hasOwn(rates,name)?rates[name]:1;
}

function slope(keys,i){
 const a=keys[i],b=keys[i+1];
 return (b[1]-a[1])/(b[0]-a[0]);
}
function tangent(keys,i){
 if(!i)return slope(keys,0);
 if(i===keys.length-1)return slope(keys,i-1);
 const a=slope(keys,i-1),b=slope(keys,i);
 return 2*a*b/(a+b);
}
export function poseAt(cue,time){
 if(time<=0||time>=1)return Math.max(0,Math.min(1,time));
 const keys=curves[cue];
 let i=0;
 while(keys[i+1][0]<time)i++;
 const a=keys[i],b=keys[i+1],span=b[0]-a[0],t=(time-a[0])/span,q=1-t;
 return a[1]*q*q*(1+2*t)+b[1]*t*t*(1+2*q)+span*t*q*(q*tangent(keys,i)-t*tangent(keys,i+1));
}

// Invert a handful of timestamps once when scheduling the effect track.
// The engine, turn clock, input and ordinary board travel stay independent.
export function timeAt(cue,pose){
 const key=curves[cue].find(pair=>pair[1]===pose);
 if(key)return key[0];
 let lo=0,hi=1;
 for(let n=0;n<18;n++){
  const t=(lo+hi)*.5;
  if(poseAt(cue,t)<pose)lo=t;else hi=t;
 }
 return (hi+lo)*.5;
}

export const landing=chariot=>chariot?.581:.542;
const actionLength={C:6200,R:5500,H:5120,E:5410,A:4830,P:4780,K:5030};
export function timing(type,travel,capture,cues,pace){
 const rate=paceOf(pace);
 const action=capture?Math.round(actionLength[type]/rate):travel;
 // Defence stays wide. The brief encirclement has no dialogue.
 const speech=Math.round(Math.max(2290,2460/rate));
 const spans=cues.map(cue=>cue==='charge'?Math.round(3700+replyMs+6500/rate):
  cue==='mate'?Math.round(Math.max(1700,Math.min(3100,2350/rate))):
  cue==='escape'?Math.round(Math.max(1170,Math.min(1570,1290/rate))):speech);
 const span=spans[0]??speech;
 const pause=Math.round(360/rate);
 const cueAt=action+(cues[0]==='escape'?Math.round(128/rate):pause);
 const total=cues.length?cueAt+spans.reduce((a,b)=>a+b,0)+(cues.length-1)*pause:action;
 return {rate,action,span,spans,pause,cueAt,total,contact:action*(capture?timeAt('hit',.57):.8),
  launch:capture&&type==='C'?action*timeAt('hit',.312):0};
}

export function cueWindow(film,index){
 let start=film.cueAt;
 for(let i=0;i<index;i++)start+=(film.spans?.[i]??film.span)+film.pause;
 return {start,span:film.spans?.[index]??film.span};
}

// Direction is authored on a 12.6 s track. The first order and the
// embarrassed reply always run at normal speech speed. Only the chase
// and surrender expand or contract with the player's speed preference.
export const replyMs=3000;
const replyRate=replyMs/2400;
const march=span=>(span-3700-replyMs)/6500;
export const replyStart=span=>3700+2600*march(span);
export const replyPosition=pose=>(timeAt('charge',pose)*12600-6300)*replyRate;

// Integrate a linear velocity ramp at either end of a silent section.
// No sudden switch of camera velocity between a spoken line and a run.
function section(ms,total,length,first,last){
 const edge=258;
 const speed=(length-edge*(first+last)*.5)/(total-edge);
 if(ms<edge)return ms*(first+(speed-first)*ms/(2*edge));
 const left=total-ms;
 if(left<edge)return length-left*(last+(speed-last)*left/(2*edge));
 return ms*speed+edge*(first-speed)*.5;
}
function orderTime(ms,span){
 if(ms<=3700)return ms;
 const rate=march(span),at=replyStart(span);
 if(ms<6300)return 3700+section(ms-3700,2600,2600*rate,1,replyRate);
 if(ms<=8700)return at+(ms-6300)*replyRate;
 return at+replyMs+section(ms-8700,3900,3900*rate,replyRate,rate);
}
function orderFrame(ms,span){
 if(ms<=3700)return ms;
 const at=replyStart(span);
 if(ms>=at&&ms<=at+replyMs)return 6300+(ms-at)/replyRate;
 let lo=ms<at?3700:8700,hi=ms<at?6300:12600;
 for(let i=0;i<20;i++){
  const mid=(lo+hi)*.5;
  if(orderTime(mid,span)<ms)lo=mid;else hi=mid;
 }
 return (hi+lo)*.5;
}
export function beatTime(cue,pose,span){
 const progress=timeAt(cue,pose);
 return cue==='charge'?orderTime(progress*12600,span):progress*span;
}

export function frameAt(film,elapsed){
 if(elapsed<film.action)return {pose:film.shot?poseAt('hit',elapsed/film.action):elapsed/film.action};
 if(elapsed<film.cueAt||elapsed>=film.total)return {rest:true};
 for(let i=0;i<film.cues.length;i++){
  const cue=film.cues[i],{start,span}=cueWindow(film,i);
  const local=elapsed-start;
  if(local<0)return {rest:true};
  if(local>=span)continue;
  const progress=cue==='charge'?orderFrame(local,span)/12600:local/span;
  return {cue,pose:poseAt(cue,progress)};
 }
 return {rest:true};
}

// The render worker and the Web Audio clock use the same impact poses.
// A fixed sequence prevents arrows changing order after a dropped frame.
// The four approach lanes share one clock in the ink and WebGL renderers.
// Coordinates are relative to the losing king. No change to the board.
export function encircle(t,lane,take){
 const start=.035+(take===2?lane%2*.096:.015*lane);
 const step=Math.max(0,Math.min(1,(t-start)/(.492-start)));
 const advance=step*step*(3-2*step);
 const lock=Math.max(0,Math.min(1,(t-.444)/.133));
 const brace=Math.sin(lock*Math.PI);
 const turn=take===1?Math.PI/4*(2-advance):take===2?Math.PI/4:0;
 return {angle:lane*Math.PI/2+turn,radius:85-40*advance-2.7*brace,
  advance,brace,stride:advance*10.5+lane*Math.PI};
}

export function guardContact(cue,take,j){
 if(cue==='escape')return .416+.032*(j%3);
 if(take!==2)return .452+j*.019;
 const v=Math.sin(180.33*(j+84)+42.58)*13918.233;
 return .416+.12*(v-Math.floor(v));
}

// Tangent steering for a charge. Advance the wheels by arc length and coast
// through contact with continuous speed, even when the start square is near.
export function cartPose(t,dist,take,radius){
 const {sin,PI,min,max,atan2,hypot}=Math;
 const u=min(1,max(0,(t-.155)/.415));
 const a=take===2?u*u:u*u*(2-u);
 const run=max(38,dist-32.2-radius*.84);
 const reach=dist-32.2-radius*.84;
 const bend=take===1?min(25,run*.158):0;
 const h=bend*sin(PI*a)**2;
 const yaw=atan2(PI*bend*sin(2*PI*a),run);
 const speed=run*(take===2?2:1)/.415;
 const extra=21*(1-Math.exp(-max(0,t-.57)*speed/21));
 // Integrate the gentle curve. Keep stride, dust and axle rotation coupled.
 let length=run*a;
 if(bend){
  length=0;
  for(let k=0;k<12;k++)length+=hypot(run,PI*bend*sin(PI*a*(2*k+1)/12))*a/12;
 }
 return {x:reach+run*(a-1)+extra,y:h,yaw,distance:length+extra};
}
