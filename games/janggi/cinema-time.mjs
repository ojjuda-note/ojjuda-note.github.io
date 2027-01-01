// Times are relative to one shot, poses are fractions of its choreography.
// Separate keys allow time to read the defender, the strike and the outcome.
// A monotone cubic interpolant keeps the camera moving across beat boundaries.
const hit=[[0,0],[.16,.16],[.282,.312],[.405,.433],[.575,.57],[.736,.657],[.879,.806],[1,1]];
const order=[[0,0],[.077,.086],[.237,.247],[.334,.365],[.407,.421],[.493,.477],[.555,.545],
 [.642,.642],[.727,.741],[.805,.824],[.887,.885],[.949,.931],[1,1]];
const call=[[0,0],[.198,.255],[.427,.443],[.751,.724],[1,1]];
const curves={hit,mate:order,check:call,escape:call};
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
 const span=Math.round(cues.includes('mate')?3700+8900/rate:Math.max(2290,2460/rate));
 const pause=Math.round(360/rate);
 const cueAt=action+pause;
 const total=cues.length?cueAt+(cues.length-1)*(span+pause)+span:action;
 return {rate,action,span,pause,cueAt,total,contact:action*(capture?timeAt('hit',.57):.8),
  launch:capture&&type==='C'?action*timeAt('hit',.312):0};
}

// Leave the initial order at natural speech speed at every pace.
export function beatTime(cue,pose,span){
 const progress=timeAt(cue,pose);
 if(cue!=='mate')return progress*span;
 const ms=12600*progress;
 return ms<3700?ms:3700+(ms-3700)*(span-3700)/8900;
}

export function frameAt(film,elapsed){
 if(elapsed<film.action)return {pose:film.shot?poseAt('hit',elapsed/film.action):elapsed/film.action};
 const offset=elapsed-film.cueAt;
 if(offset<0||elapsed>=film.total)return {rest:true};
 const period=film.span+film.pause;
 const index=Math.floor(offset/period),cue=film.cues[index],local=offset-index*period;
 if(local>=film.span||!cue)return {rest:true};
 const progress=cue==='mate'?(local<3700?local:3700+(local-3700)*8900/(film.span-3700))/12600:local/film.span;
 return {cue,pose:poseAt(cue,progress)};
}

// The render worker and the Web Audio clock use the same impact poses.
// A fixed sequence prevents arrows changing order after a dropped frame.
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
