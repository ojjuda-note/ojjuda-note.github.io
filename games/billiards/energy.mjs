// Presentation time is measured from the recorded tip contact, in milliseconds.
// All functions are deterministic so pausing / scrubbing does not move particles.
export const strokeMS=150;
// Quantise a presentation deadline to a nearby refresh. Never rewind a
// skipped shot or slow an online clock to catch up a late frame.
export function contactFrame(deadline,stamp,unstruck=false){
 const offset=stamp-deadline;
 // Allow an unshown local cue to absorb a short stall. A long skip
 // must still advance to the result, not restart the shot.
 return offset>=-8&&offset<(unstruck?1000:34)?stamp:deadline
}
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
const ink=[0xfffaff,0xffffff,0x77ddff,0x338bff,0xb77cff,0xffbd42,0x91eaff,0xf1ffff];
// A 164.4 px pull at width 411 can measure 164.39999999999998 px
// after subtracting pointer coordinates. Only absorb arithmetic noise.
export function dragPower(distance,width){
 const full=Math.min(170,width*.4);
 return distance>=full-1e-9?1:distance/full
}
// Dragging yields fractions of a percent. Only quantise presentation:
// the shot velocity, pitch and intensity still use the continuous value.
export function powerPercent(p){
 return !(p>0)?0:p>=1?100:Math.min(99,Math.max(1,Math.round(p*100)))
}
export function band(p){
 const n=powerPercent(p);
 return !n?0:n<=20?1:n<=40?2:n<=60?3:n<=80?4:n<=90?5:n<100?6:7
}
export const tint=p=>ink[band(p)];
export const cssTint=p=>'#'+tint(p).toString(16).padStart(6,'0');
// Keep the UI's seven exact ranges. On the cloth blend the light near a
// threshold to avoid an abrupt jump as a finger trembles on the slider.
export function chargeColor(force){
 const p=clamp(force||0);
 const cuts=[.20,.40,.60,.80,.90,1];
 for(let i=0;i<cuts.length;i++){
  const border=cuts[i],l=border-(i===5?.018:.015),r=border+(i===5?0:.016);
  if(p>r)continue;
  const t=clamp((p-l)/(r-l));
  let rgb=0;
  for(const shift of [16,8,0]){
   const a=ink[i+1]>>shift&255,b=ink[i+2]>>shift&255;
   rgb|=Math.round(a+(b-a)*t)<<shift
  }
  return rgb
 }
 return ink[7]
}
export function strokeGap(progress,p,reduced=false){
 const u=clamp(progress),back=.47+clamp(p)*9;
 if(reduced)return 1.06+back*(1-u*u);
 // A short final draw-back, then release in the last 50 ms.
 const tension=.30+.50*p;
 if(u<2/3)return 1.06+back+tension*smooth(u*1.70);
 const q=u*3-2;
 return 1.06+(back+tension)*(1-q*q*(1.62-.62*q))
}
export function followThrough(chalk,ball){
 const {age,power,origin,angle,contact}=chalk;
 const ms=age*(17000/60);
 if(ms<0||ms>=236)return;
 const pull=smooth((ms-120)/116);
 const run=ball.out?0:Math.max(0,(ball.x-origin.x)*Math.sin(angle)-(ball.z-origin.z)*Math.cos(angle));
 // If the cue ball stops against a nearby ball the tip cannot follow through it.
 const advance=Math.min(run*.83,(.65+3.1*power)*Math.sin(Math.min(1,ms/120)*Math.PI/2));
 return {origin,angle,contact,ms,gap:1.06-advance*(1-pull)+pull*5.6,opacity:1-smooth((ms-128)/108)}
}
export function recoil(ms,p){
 if(ms<60||ms>=185||p<=.58)return 0;
 const u=(ms-60)/125;
 return (p-.58)/.42*Math.sin(2*Math.PI*u)*(1-u)**2
}
export function potential(force){
 const p=clamp(force||0),phase=band(p);
 return {phase,p,max:p===1,light:chargeColor(p),
  particles:phase>=2?Math.ceil(3+31*p*p):0,
  winding:phase===3||phase===4,
  spark:phase===5,current:phase===6||phase===7,
  speed:1.9+7.1*p+4.8*p**3,reach:3+20*p}
}
