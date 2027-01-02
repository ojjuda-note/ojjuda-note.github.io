// A brush-painted interlude for the original SVG board. There are no 3D
// imports in this branch. Static art lives only for the duration of a scene.
import {lines,jaw} from './royal-dialogue.mjs?v=20270102-jg29';
import {frameAt,guardContact,encircle,cueWindow,beatTime} from './cinema-time.mjs?v=20270102-jg29';
import {stride,straggler,chargePath} from './motion-rig.mjs?v=20270101-film1';
export {sequence,story} from './battle-plan.mjs?v=20270102-jg29';
const {PI,sin,cos,max,min,abs,sqrt,round}=Math,TAU=2*PI;
import {ink,brown,paper,gold,blue,red,spot,line,brush,local,stamp,human} from './ink-actors.mjs?v=20270102-jg28';
const clamp=t=>min(1,max(0,t)),mix=(a,b,t)=>a+(b-a)*t;
const ramp=(t,a,b)=>{const f=clamp((t-a)/(b-a));return f*f*(3-2*f)};
const wave=(t,a,b)=>sin(PI*ramp(t,a,b));
const rnd=i=>{const v=sin(i*55.942+71.48)*1815.56;return v-Math.floor(v)};
function canvas(width,height){
 if(typeof document==='undefined')return new OffscreenCanvas(width,height);
 const el=document.createElement('canvas');
 el.width=width;el.height=height;
 return el;
}
function scroll(width){
 const art=canvas(width,round(width*394/356)),c=art.getContext('2d');
 c.scale(width/356,width/356);
 c.lineCap='round';c.lineJoin='round';
 const tone=c.createLinearGradient(0,0,70,394);
 tone.addColorStop(0,'#dbb779');tone.addColorStop(.32,'#fff3d6');tone.addColorStop(.81,'#f0dbac');tone.addColorStop(1,'#c4975b');
 c.fillStyle=tone;c.fillRect(0,0,356,394);
 spot(c,255,95,34,34,'#c75234');
 for(let j=0;j<68;j++){
  const k=19+j*3.28;
  line(c,202+57*rnd(j),k,308+41*rnd(j+2),k-.88,.6+2.6*rnd(j+23),'#fff4d63b');
 }
 for(let layer=0;layer<4;layer++){
  const y=x=>97+layer*40+18*sin(x*.039+layer*19)+11*sin(x*.071+layer)
   +3*sin(x*.253+layer*9)+1.35*sin(x*.97)-4*rnd(x+layer);
  c.beginPath();c.moveTo(0,281);
  for(let x=0;x<=356;x++)c.lineTo(x,y(x));
  const wash=c.createLinearGradient(0,71+40*layer,0,167+40*layer);
  wash.addColorStop(0,['#95836dbb','#716c5acb','#54574be0','#394539ff'][layer]);
  wash.addColorStop(1,'#f6e7c7cc');
  c.lineTo(356,287);c.closePath();c.fillStyle=wash;c.fill();
  for(let j=0;j<195;j++){
   const a=j*1.831,x=a+2.6*rnd(j);
   line(c,x,y(x),x-7,y(x)+16*rnd(x),.6+3*rnd(a),'#38383012');
  }
 }
 // Small double-eaved pavilion, dry pine and windblown needles.
 for(const [x,y,z] of [[60,159,.89],[81,166,.55],[24,169,.61]]){
  local(c,x,y,z);
  for(let i=0;i<2;i++){
   c.fillStyle='#373433';c.fillRect(-14,-13,28,14);
   for(let j=0;j<6;j++)line(c,-11+4*j,-10,-11+4*j,-4,1.1,'#ceb67e');
   brush(c,'M-25 -18 Q-18 -12 -2 -27 L2 -27 Q21 -12 25 -18 L19 -12 L-19 -12Z',ink);
   c.translate(0,-19);c.scale(.74,.74);
  }
  line(c,0,-17,0,-28,1.8);c.restore();
 }
 for(let j=0;j<5;j++){
  local(c,351-8*j,242+5*j,1.13-.093*j);
  brush(c,'M30 12 Q1 -43 8 -75 Q-2 -98 -38 -117 Q5 -106 16 -87 Q12 -33 55 8Z','#272925');
  for(let i=0;i<52;i++){
   const x=-72+83*rnd(i),y=-126+25*rnd(i+3)+.29*x;
   spot(c,x,y,1+13*rnd(i+7),1+4*rnd(i),i%3?'#17211dda':'#34372ea1',rnd(i)-.51);
  }
  c.restore();
 }
 for(let j=0;j<330;j++){
  const x=356*rnd(j+81),y=273+112*rnd(j);
  line(c,x,y,x+2+31*rnd(j+5),y-.64,.37+1.5*rnd(j+46),'#4935211f');
 }
 for(let i=0;i<1366;i++){
  const x=rnd(i)*356,y=rnd(i+91)*394;
  spot(c,x,y,.37+1.1*rnd(i+17),.24,'#6c412629',rnd(i)*PI);
 }
 for(const x of [0,351]){
  c.fillStyle='#623920';c.fillRect(x,0,5,394);
  c.fillStyle='#c68045';c.fillRect(x+1,0,1.4,394);
 }
 for(const y of [0,380]){
  c.fillStyle='#684326';c.fillRect(0,y,356,14);
  line(c,0,y+2,356,y+2,1.37,gold);line(c,0,y+12,356,y+12,.74,gold);
 }
 stamp(c,29,83,24,'局','#ae3424');
 return art;
}
function splash(c,x,y,u,color,n=37){
 if(u<=0||u>=1)return;
 local(c,x,y);
 c.globalAlpha*=1-u*u;
 for(let k=0;k<n;k++){
  const a=TAU*rnd(k),r=(14+83*rnd(k+138))*(1-(1-u)**3);
  spot(c,cos(a)*r,sin(a)*r*.78+52*u*u,max(.39,6.4*(1-u)*rnd(k+99)),1.72*rnd(k+38)+.84,k%3?color:ink,a);
 }
 c.restore();
}
// Draw the original pen strokes once at 33 leg positions, with and
// without a flag. Lean, running distance and recoil stay continuous.
export function inkArmy(width,color){
 const sheet=canvas(1056,648),pen=sheet.getContext('2d');
 pen.lineCap=pen.lineJoin='round';
 const frames=[];
 for(let i=0;i<66;i++){
  const x=i%11*96,y=Math.floor(i/11)*108;
  const step=(i%33-16)*7/16;
  frames.push([x,y]);
  pen.setTransform(2,0,0,2,x+64,y+98);
  line(pen,-4,-22,-10,-46,2);
  if(i>=33)brush(pen,'M-9 -46L-29 -46L-23 -34L-7 -34Z',color,1.56);
  spot(pen,0,-24,6.22,6.22,ink);
  spot(pen,0,-22,4.08,2.93,'#dfaa70');
  spot(pen,0,-28,7.61,4.54,color);
  line(pen,-3,-14,-5-step,0,4.02);
  line(pen,3,-14,5+step,0,4.02);
  spot(pen,0,-10,7.56,10.91,color);
  line(pen,-7,-12,7,-12,2.92);
 }
 const scale=width/356;
 function ranks(c,t,take,offset=0){
  c.save();
  for(let j=0;j<12;j++){
   const z=(.26+.036*j)*scale;
   const depth=192+6.82*j;
   for(let i=0;i<36;i++){
    const id=i+j*36;
    const lag=take===0?.112*i/36:take===1?.047*i/36:.044;
    const flight=ramp(t,.238+lag+.037*rnd(id),.524+lag+.033*rnd(id+4));
    const side=take===0||take===1?1:i>13?1:-1;
    const x=i*11.7-26+flight*side*(423+50*rnd(id));
    if(x<-12||x>370)continue;
    const step=sin(132*t+rnd(id+31)*14)*flight;
    const [sx,sy]=frames[round(step*16)+16+(id%11===0?33:0)];
    const a=flight*side*.28,u=z*cos(a),v=z*sin(a);
    c.setTransform(u,v,-v,u,x*scale,(depth-13*flight+3*step)*scale-offset);
    c.drawImage(sheet,sx,sy,96,108,-32,-49,48,54);
   }
  }
  c.restore();
 }
 return ranks;
}
// Only the distant army is buffered. Its first pose is static for the
// whole command. Slow 2D drivers can use that time to draw a narrow strip
// ahead, without transferring the board, foreground or any game state.
function crowd(width,color,film){
 const scale=width/356,top=Math.floor(161*scale),height=Math.ceil(276*scale)-top;
 const draw=inkArmy(width,color),idle=canvas(width,height);
 const strip=idle.getContext('2d'),before=performance.now();
 draw(strip,0,0,top);
 const slow=performance.now()-before>=2;
 const index=film.cues.indexOf('charge'),take=film.calls[index]||0;
 const {start,span}=cueWindow(film,index);
 const first=start+beatTime('charge',.238,span),step=1000/60;
 const count=Math.ceil((start+beatTime('charge',.697,span)-first)/step);
 // Count completed and outstanding frames together. Drop skipped time
 // instead of queuing new work behind an old scene on a busy device.
 const ahead=Math.min(18,Math.floor(2500000/(width*height)));
 const frames=new Map();
 let worker,attempted=false,next=0,now=0,pending=0;
 function dispose(){
  worker?.terminate();worker=null;
  for(const frame of frames.values())frame.close();
  frames.clear();
 }
 function fill(){
  if(!worker)return;
  next=Math.max(next,now===0?0:now+3);
  try{
   while(pending<2&&next<Math.min(count,now+ahead)){
    pending++;
    worker.postMessage(next++);
   }
  }catch{dispose()}
 }
 function prepare(){
  attempted=true;
  if(!slow||!globalThis.Worker||!globalThis.OffscreenCanvas||!globalThis.ImageBitmap)return;
  try{
   worker=new Worker(new URL('./ink-worker.mjs?v=20270102-jg29',import.meta.url),{type:'module',name:'janggi-ink'});
   worker.onerror=e=>{e.preventDefault();dispose()};
   worker.onmessageerror=dispose;
   worker.onmessage=({data})=>{
    if(!data?.frame)return dispose();
    pending--;
    if(!worker||data.id<now-3)data.frame.close();
    else frames.set(data.id,data.frame);
    fill();
   };
   worker.postMessage({width,height,top,color,film,take,first,step});
   fill();
  }catch{dispose()}
 }
 function show(c,image){
  c.save();c.setTransform(1,0,0,1,0,0);
  c.drawImage(image,0,top);c.restore();
 }
 function paint(c,t,elapsed){
  if(!attempted&&t>.099&&t<.2)prepare();
  if(t<.238)return show(c,idle);
  if(t>=.697){if(worker)dispose();return}
  if(worker){
   now=max(0,min(count-1,round((elapsed-first)/step)));
   for(const [i,frame] of frames)if(i<now-3){frame.close();frames.delete(i)}
   fill();
   for(const i of [now,now-1,now+1,now-2,now+2,now-3]){
    if(frames.has(i))return show(c,frames.get(i));
   }
  }
  draw(c,t,take);
 }
 return {paint,dispose};
}
// Three practical gags unique to the scroll. Washes live behind the king
// and the stumbling guard, so neither silhouette is obscured.
function brushOff(c,t,take,team){
 if(t<.179||t>.746)return;
 c.save();c.globalAlpha=ramp(t,.179,.219);
 if(take===2){
  const thump=ramp(t,.211,.305);
  const lift=ramp(t,.321,.389);
  const squash=wave(t,.302,.329);
  const jiggle=sin((t-.305)*226)*wave(t,.301,.363);
  if(t>.302){
   const fade=1-ramp(t,.449,.623);
   local(c,114,196+1.92*jiggle,1+.15*squash,.16);
   c.globalAlpha=fade;
   stamp(c,-16,0,31,'퇴',team);stamp(c,16,0,31,'각',team);
   c.restore();
   splash(c,112,191,(t-.304)/.129,team,41);
  }
  if(lift<1){
   local(c,116,176*thump-184*lift+3*jiggle,1+.13*squash,.16-.076*lift);
   c.scale(1,1-.24*squash);
   brush(c,'M-32 -14L30 -14L30 19L-32 19Z',brown,3.1);
   brush(c,'M-32 9H30V18H-32Z',team,2.3);
   line(c,-28,-9,27,-9,2.81,gold);
   line(c,0,-14,0,-46,24,ink);
   spot(c,0,-44,27,12,brown);
   spot(c,1,-47,22,8.33,gold);
   c.restore();
  }
 }else if(take===1){
  const tip=ramp(t,.197,.32),out=ramp(t,.407,.529);
  const spill=ramp(t,.29,.565),recede=ramp(t,.526,.694);
  const pool=spill*(1-recede);
  if(pool>.005){
   local(c,87+81*spill,236);c.globalAlpha*=min(1,pool*5);
   for(let i=0;i<39;i++){
    const x=pool*(rnd(i+17)-.5)*409;
    const y=pool*(rnd(i+68)-.5)*64;
    spot(c,x,y,4+53*pool,3+23*pool,'#19182485',.089*cos(i));
   }
   for(let j=0;j<11;j++){
    const u=(.184*j+t*13)%1;
    spot(c,133*cos(j*5.7)*pool,-8-51*u,4*pool*(1-u),7*pool*(1-u),ink);
   }
   c.restore();
  }
  if(out<1){
   local(c,43+26*tip-140*out,164+42*tip,1,.126+1.57*tip+out);
   brush(c,'M-16 -31C-16 -17 -34 -21 -31 9Q-26 31 -15 33H15 Q26 31 31 9 C34 -21 16 -17 16 -31Z','#f4deac',2.93);
   spot(c,0,-31,22,8.43,ink);
   stamp(c,0,4,22,'墨',team);
   c.restore();
   splash(c,92,223,(t-.276)/.189,ink,27);
  }
 }else{
  const stroke=ramp(t,.268,.6);
  if(stroke>0&&stroke<1){
   c.globalAlpha*=ramp(stroke,.02,.136)*(1-ramp(stroke,.839,.996));
   const y=250-38*stroke+11*sin(TAU*stroke);
   const x=mix(-74,443,stroke);
   for(let i=0;i<42;i++){
    const angle=PI*(.051+.12*rnd(i+17));
    spot(c,x-65*rnd(i),y+72*rnd(i+19)-51,
     21+110*rnd(i+47),1.21+6.7*rnd(i+6),'#231e243b',-angle*.4);
   }
   local(c,x,y,1,-.56+.22*cos(10*stroke));
   line(c,0,-254,0,-61,23,ink);line(c,0,-254,0,-61,18,brown);line(c,-5,-254,-5,-61,2.16,gold);
   brush(c,'M-10 -56C-21 -19 -1 -3 -45 1 Q28 4 10 -56Z',ink,2.38);
   brush(c,'M-11 -54Q-11 -32 -13 -29L-9 -34L-7 -20L-4 -33L-1 -17L1 -32L4 -25L6 -31L11 -27L10 -56Z',paper);
   for(let j=1;j<=3;j++)line(c,-11,-50-5*j,11,-50-5*j,3.19,j===2?team:gold);
   c.restore();
  }
 }
 c.restore();
}
function charge(c,t,team,take,army,elapsed){
 const path=chargePath(t),guard=straggler(t);
 const down=guard.down,scare=guard.panic*(1-guard.down);
 const x=94+path.x*2.81-69*ramp(t,.543,.736);
 army.paint(c,t,elapsed);
 brushOff(c,t,take,team);
 if(t<.713){
  const lagX=151+guard.x*1.56;
  spot(c,lagX,298,29,3.71,'#30251f41');
  local(c,lagX,298-guard.flight*26-guard.bounce*9-down*9,.917,-down*1.49,t>.307?-1:1);
  human(c,t,team,{run:ramp(t,.213,.34),d:guard.follow+guard.run+guard.exit,alarm:scare});
  c.restore();
  splash(c,54,295,(t-.414)/.129,brown,18);
  if(t>.435&&t<.532){
   const u=(t-.435)/.097;
   for(let i=0;i<3;i++){
    const a=TAU*(i/3+u);
    const x=lagX-47+17*cos(a),y=242+4*sin(a)-17*u;
    line(c,x-4,y,x+4,y,2.24,gold);line(c,x,y-4,x,y+4,2.13,gold);
   }
  }
 }
 const zoom=1.37+.43*path.expression;
 const look=ramp(t,.382,.51)*(1-ramp(t,.554,.684));
 const shout=wave(t,.046,.155)+wave(t,.163,.289);
 spot(c,x,318,32*zoom,6.91,'#4033214e');
 const wobble=take===1?.139*wave(t,.348,.629)*sin(t*57):take===2?-.23*wave(t,.303,.412):0;
 local(c,x,318,zoom,.074*path.rock-.12*look+wobble);
 human(c,t,team,{royal:true,d:path.distance*2.81,run:path.running,shout,look,loose:t>.677,
  talk:jaw('flat',team===blue?'c':'h',take,t),shy:path.shy,alarm:wave(t,.479,.774),flag:ramp(t,.718,.846)});
 c.restore();
 if(t>.677){
  const u=ramp(t,.677,.731),bounce=wave(t,.731,.758)*7;
  local(c,x-41-u*28,259+53*u*u-bounce,1.13,-.42-1.16*u-.13*bounce/7);
  line(c,0,0,0,-48,4,ink);line(c,-6,-4,6,-4,4,gold);c.restore();
 }
 return t<.301?'전군, 돌격하라!!':t<.711?lines.flat[take]:'';
}
function roller(c,x,y,r,d){
 spot(c,x,y,r,r,ink);
 spot(c,x,y,r*.82,r*.82,'#e6b770');
 spot(c,x,y,r*.68,r*.68,brown);
 for(let i=0;i<4;i++){
  const a=d/r+i*PI/4;
  line(c,x-.81*r*cos(a),y-.81*r*sin(a),x+.81*r*cos(a),y+.81*r*sin(a),2.26,ink);
 }
 spot(c,x,y,r*.26,r*.26,gold);
}
function figure(c,t,type,team,d,a,take,run){
 if(type==='C'){
  const kick=take===2?wave(t,.258,.329)+.81*wave(t,.321,.393):wave(t,.311,.392);
  brush(c,'M-33 -8L-21 -33L19 -32L34 -12Z',team,2.91);
  local(c,-9-7*kick,-33,1,[-.255,-1.044,-.37][take]);
  line(c,-12,0,41,0,24,ink);line(c,-11,-2,41,-2,14,brown);
  for(let j=0;j<5;j++)line(c,j*10,-11,j*10,9,3.48,gold);
  line(c,44,-11,44,11,5,ink);
  c.restore();roller(c,-11,-16,16,d);roller(c,24,-11,11,d);
  stamp(c,-12,-16,14,'砲',team);
 }else if(type==='R'){
  brush(c,'M-43 -20L-35 -45L23 -41L35 -27L49 -26L40 -16Z',team,2.17);
  line(c,-27,-38,-27,-91,3.62);
  local(c,-27,-86,.76);
  brush(c,'M0 -3Q-21 -9 -48 5L-32 20L-4 19Z',team,1.92);
  c.restore();
  local(c,2,-33,.72);human(c,t,team,{blade:.8});c.restore();
  line(c,4,-29,57,-26,8);line(c,17,-30,56,-27,4,gold);
  roller(c,-23,-18,18,d);roller(c,23,-18,18,d);
 }else if(type==='H'||type==='E'){
  const horse=type==='H';
  const h=horse?37:46;
  for(let j=0;j<4;j++){
   const step=stride(d+19*(j%2),41,j<=1?-1:1);
   const x=j<=1?19:-19;
   line(c,x,-h,x+step.x,-3-step.lift*8*run,horse?6.01:13.76,j%2?ink:brown);
  }
  spot(c,0,-h,38,horse?15.62:27.16,ink);spot(c,-3,-h-3,32,horse?13.24:22.26,team);
  if(horse){
   spot(c,29,-h-15,11,24,ink,.51);spot(c,44,-h-29,17,9,ink,.51);
   line(c,36,-h-27,34,-h-45,4,ink);
   line(c,-33,-h,-54,-h+9+sin(d*.36)*4,5.61,ink);
   if(take===2)line(c,2,-h-37,67,-h-14-18*(1-a),3.92,ink);
  }else{
   spot(c,32,-h-5,23,23,ink);spot(c,26,-h-4,11,17,team);
   const v=63+(take===1?34:16)*a;
   brush(c,'M47 -54Q61 '+(-11-(take===1?86:46)*a)+' '+v+' '+(-18-43*a),null,9.71,ink);
   brush(c,'M41 -40 Q60 -27 63 -44',null,3.79,paper);
  }
  spot(c,44,-h-(horse?32:7),2.69,2.29,paper);
  local(c,-3,-h-(horse?12:24),.83);human(c,t,team,{blade:.21+.67*a});c.restore();
 }else{
  local(c,0,0,type==='K'?1.57:1.31);
  human(c,t,team,{guard:type==='A',blade:type==='P'?.13+.85*a:0,d,run,royal:type==='K',shout:.83*a});c.restore();
 }
}
function stroke(c,x,y,r,angle,team,v){
 if(v<=0||v>=1)return;
 local(c,x,y,1,angle);
 c.globalAlpha*=sin(PI*v)**.71;
 for(let j=0;j<7;j++){
  const n=r*(.91+.04*j);
  c.beginPath();
  c.arc(0,0,n,-1.76+1.42*v+.011*j,1.66*v+.013*j);
  c.strokeStyle=j===3?gold:j<4?ink:team;
  c.lineWidth=j===3?2.87:.65+2.91*rnd(39+j);
  c.stroke();
 }
 c.restore();
}
// A fired dot and its vanishing brush tail share one parabola. A virtual
// cannon pair gets an interception at .451 before the larger dot carries on.
function cannonade(c,t,take,dest,duel,defender){
 const angle=[-.255,-1.044,-.37][take];
 const first=45+44*cos(angle),high=251+44*sin(angle);
 for(let j=0;j<(take===2?3:1);j++){
  const u=(t-.312+j*.027)/.258;
  if(u<=0||u>=1)continue;
  const d=dest-first;
  const height=(d*Math.tan(-angle)+245-high)*.25+j*11;
  const pos=f=>[first+d*f,mix(high,245,f)-4*height*f*(1-f)];
  const dot=pos(u);
  splash(c,first,high,u*2.41,brown,17);
  for(let k=0;k<7;k++){
   const f=u-k*.031;
   if(f>.001)line(c,...pos(f),...pos(max(f-.038,0)),7.51-k,'#43312f73');
  }
  spot(c,...dot,9.23,9.3,ink);spot(c,dot[0]+3,dot[1]-3,2,2,paper);
  if(duel&&j===0){
   const v=(t-.335)/.116,[ix,iy]=pos(.139/.258);
   if(v>=0&&v<1){
    const x=mix(228,ix,v),y=mix(250,iy,v)-22*v*(1-v);
    line(c,x+19,y+7,x,y,4.34,defender);
    spot(c,x,y,6.84,6.84,ink);spot(c,x,y,4.31,4.31,defender);
   }
   splash(c,ix,iy,(t-.451)/.116,defender,29);
  }
 }
}
function fight(c,t,film,team,enemy){
 const {take,reaction,type,target}=film;
 const strike=ramp(t,.402,.573),hit=ramp(t,.57,.792);
 const swing=wave(t,.188,.576),run=ramp(t,take===2?.264:.162,.581);
 const attacking=wave(t,.341,.679),passing=wave(t,.424,.739);
 const fire=type==='C',duel=fire&&target==='C';
 const alarm=ramp(t,.312,.431),panic=ramp(t,.359,.56);
 const flee=!duel&&reaction===0;
 const block=reaction===1;
 const contest=!duel&&reaction===3;
 const dest=block?231:flee?288:contest?248:261;
 const tL=type==='P'?68:type==='E'?58:type==='R'?52:44;
 const lunge=wave(t,.518,.648)*(take===1?15:6);
 const x=fire?54:67+run*(dest-67-tL)+lunge;
 const hop=fire?0:type==='H'?[83,51,114][take]:take===2?type==='E'?41:30:0;
 const y=284-swing*hop+(type==='E'?5:1)*wave(t,.567,.625);
 const turn=fire?0:take===1?(type==='R'?.29:type==='P'?-.31:.171)*swing:0;
 const advance=wave(t,.106,.629);
 spot(c,x,285,38-12*swing*hop/104,6,'#21150f44');
 if(!fire&&advance>.04){
  for(let i=0;i<14;i++)spot(c,x-21-(37+76*rnd(7+i))*advance,282-17*rnd(i),advance*(9+23*rnd(65+i)),1.69,'#66422547',-.073);
 }
 local(c,x,y,1,turn);
 figure(c,t,type,team,x-67,strike,take,advance);
 c.restore();
 const fly=wave(t,.57,.788);
 const k=267+(flee?32:contest?-17:0)*panic+hit*48;
 const rise=reaction===2?53*wave(t,.377,.582):0;
 const spin=(flee?-.3:contest?.22:-.12)*panic+(target==='E'?2.3:4.72)*hit;
 if(hit<1){
  spot(c,k,291,32*(1-hit),4.91,'#251e1b49');
  local(c,k,289-rise-fly*(target==='E'?47:73),(1-hit)*.846,spin);
  c.scale(flee?2*ramp(t,.354,.423)-1:-1,1);
  const swift=flee?panic:.35*panic;
  if(target==='P')human(c,t,enemy,{run:swift,d:panic*68,guard:block,blade:contest?strike:0,alarm});
  else figure(c,t,target,enemy,(flee?45:13)*panic,contest?strike:.07,0,swift);
  c.restore();
 }
 if(block){
  local(c,228,258-ramp(t,.221,.437)*19,alarm*(1-hit));
  spot(c,0,0,11,32,ink);spot(c,0,0,9,29,enemy);spot(c,0,0,5,18,gold);c.restore();
 }else if(contest){
  stroke(c,247,241,49,PI,enemy,ramp(t,.352,.574));
 }
 if(fire)cannonade(c,t,take,dest,duel,enemy);
 if(type==='R'&&take===1)stroke(c,x-17,y-22,31,t*15,team,advance);
 if(type==='H'||type==='K'||(type==='P'&&take===1)){
  stroke(c,x,y-56,type==='P'?64:57,-.49,team,ramp(t,.421,.673));
  if(take===1)stroke(c,x-6,y-63,65,-1.19,team,ramp(t,.362,.583));
 }
 if(type==='A'&&take){
  const n=take===2?3:1;
  for(let j=0;j<n;j++){
   local(c,x+48,y-47+(j-(n-1)/2)*37,attacking,take===2?.19:t*31);
   spot(c,0,0,14,19,ink);spot(c,0,0,11,16,team);stamp(c,0,0,14,'士',team);c.restore();
  }
 }
 if(type==='K'&&take===2){
  local(c,dest,76+162*strike,passing+.47*attacking,.19*(1-strike));
  stamp(c,0,0,43,'令',team);c.restore();
 }
 if(type==='E'&&take===2){
  for(let i=0;i<3;i++){
   const u=(t-.563-i*.031)/.195;
   if(u>0&&u<1){
    c.beginPath();c.ellipse(x,282,131*u,25*u,0,0,TAU);
    c.lineWidth=4.2*(1-u);c.strokeStyle=i?team:ink;c.stroke();
   }
  }
 }
 splash(c,dest,244,(t-.565)/.36,enemy,65);
}

function surround(c,t,team,take,king){
 const size=ramp(t,.011,.174)*(1-ramp(t,.805,.991));
 if(!size)return;
 // Fan out the two far guards on the back rank. Keep their faces
 // inside the ink border even during the run up to the king.
 const edge=king[1]<50?-1:king[1]>344?1:0;
 local(c,...king);c.globalAlpha=size;
 c.beginPath();c.arc(0,0,22+11*(1-ramp(t,.22,.52)),0,TAU);
 c.strokeStyle=ink;c.lineWidth=2.68;c.stroke();
 c.strokeStyle=gold;c.lineWidth=1.21;c.stroke();
 for(let j=0;j<4;j++){
  const {angle,radius,advance,brace}=encircle(t,j,take);
  let a=angle;
  const r=radius;
  if(edge){
   const far=j>=2;
   const height=far?min((8+take)/r,.23):.63+.065*take;
   const tilt=Math.asin(height)*edge*(far?1:-1);
   a=j%2?PI-tilt:tilt;
  }
  const x=cos(a)*r,y=sin(a)*r;
  const dir=x>0?-1:1;
  local(c,0,0,1,a);
  line(c,23,0,r-5,0,2.63,ink);
  line(c,23,0,r-5,0,1.18,gold);
  brush(c,'M19 0l7 -3v6Z',team,.68,ink);
  if(t>.465)splash(c,23,0,(t-.465)/.22,gold,7);
  c.restore();
  const scale=(edge?.328:.395)*size;
  local(c,x,y+scale*30,scale,.09*brace,dir);
  spot(c,0,0,26,4,'#3d291b77');
  human(c,t,team,{run:1-advance,d:advance*56,guard:true,blade:.72*advance});
  c.restore();
 }
 c.restore();
}

export function inkCharge(canvas,film,side){
 const c=canvas.getContext('2d'),w=canvas.width,team=side==='c'?blue:red;
 const ground=scroll(w),army=crowd(w,team,film);
 c.setTransform(w/356,0,0,canvas.height/394,0,0);c.lineCap='round';c.lineJoin='round';
 function draw(t,elapsed){
  c.drawImage(ground,0,0,356,394);
  const speech=charge(c,t,team,film.calls[0],army,elapsed);
  const fade=t<.306?ramp(t,.048,.095)*(1-ramp(t,.256,.301)):ramp(t,.47,.503)*(1-ramp(t,.67,.711));
  return {speech,fade};
 }
 return {draw,dispose:()=>army.dispose()};
}

function palace(c,t,team,take,king,escape){
 const n=escape?[1,3,6][take]:[3,4,12][take];
 const h=wave(t,.052,.941);
 local(c,king[0],king[1]);
 for(let j=0;j<n;j++){
  const due=guardContact(escape?'escape':'check',take,j);
  const u=t-due;
  const a=j*TAU/n+take*.42+(take===1?1-ramp(t,0,.42):0);
  const r=(escape?27:18)+max(0,-u)*86+max(0,u)*(escape?75:43);
  local(c,0,0,h,a);
  if(escape){
   spot(c,26,0,3.93,10.33,ink);
   spot(c,26,0,2.48,8.62,team);
  }
  line(c,r,0,r+18,0,1.46,ink);
  line(c,r+14,0,r+18,2.3,2.01,team);
  line(c,r+14,0,r+18,-2.3,2.01,team);
  brush(c,'M'+r+' 0 l6 -2.7 v5.4Z',team);
  if(u>0)splash(c,escape?26:19,0,u/.196,team,8);
  c.restore();
 }
 c.restore();
}

const live=new WeakMap();
export function project(svg,motion){
 live.get(svg)?.();
 if(!motion?.film||motion.endsAt<=performance.now()||!svg.isConnected)return true;
 const film=motion.film;
 const width=min(1056,max(356,round(svg.clientWidth*min(devicePixelRatio||1,2.21))));
 const art=canvas(width,round(width*394/356)),ctx=art.getContext('2d');
 if(!ctx)return false;
 art.className='jg-ink-scene';art.setAttribute('aria-hidden','true');
 ctx.scale(width/356,width/356);
 ctx.lineCap='round';ctx.lineJoin='round';
 const seal=document.createElement('span'),line=document.createElement('span');
 seal.className='jg-seal';seal.setAttribute('role','status');line.className='jg-cut-title';
 const skip=document.createElement('button');
 skip.className='jg-skip';skip.type='button';skip.innerHTML='<span>건너뛰기 ▸</span>';
 const light=motion.stone.toUpperCase()===motion.stone;
 const attacker=light?blue:red,target=light?red:blue;
 const king=own=>{
  const stone=svg.querySelector('.bd-pc[data-piece="'+(light===own?'K':'k')+'"]');
  const tile=stone&&svg.querySelector('circle[data-i="'+stone.dataset.sq+'"]');
  return tile?[+tile.getAttribute('cx'),+tile.getAttribute('cy')]:[178,197];
 };
 const pos={escape:king(true),check:king(false)};
 const ground=film.shot?scroll(width):null;
 svg.after(art,skip,seal,line);svg.setAttribute('inert','');
 let frame,active=true;
 function close(){
  if(!active)return;
  active=false;cancelAnimationFrame(frame);live.delete(svg);
  svg.removeAttribute('inert');svg.classList.remove('jg-ink-cover');
  art.remove();skip.remove();seal.remove();line.remove();
  skip.onclick=null;
 }
 function draw(){
  try{paint()}catch(error){
   close();motion.skip?.();
   console.warn('장기 수묵극 표시를 중단했어요.',error);
  }
 }
 function paint(){
  const elapsed=performance.now()+motion.duration-motion.endsAt;
  if(!active||!svg.isConnected||!art.isConnected||elapsed>=film.total)return close();
  const f=frameAt(film,max(0,elapsed)),t=f.pose;
  ctx.clearRect(0,0,356,394);
  let words='',spoken=false,fade=0,stamp='',strength=0,covered=false;
  if(!f.rest&&(f.cue||film.shot)){
   const cue=f.cue;
   const take=cue?film.calls[film.cues.indexOf(cue)]||0:film.take;
   if(!cue){
    ctx.save();
    // The paper opens from the centre in two uneven brush strokes.
    const opening=ramp(t,0,.107)*(1-ramp(t,.9,1));
    const half=207*opening;
    covered=half>=197;
    if(!covered){ctx.beginPath();ctx.rect(0,197-half,356,half*2);ctx.clip()}
    ctx.drawImage(ground,0,0,356,394);
    for(let j=0;j<7;j++){
     const x=106+j*16+56*t,y=97-12*sin(j);
     const q=3*sin(52*t+j);
     ctx.beginPath();ctx.moveTo(x-5,y+q);ctx.quadraticCurveTo(x-3,y-2,x,y+2);ctx.quadraticCurveTo(x+3,y-2,x+5,y+q);
     ctx.lineWidth=1.06;ctx.strokeStyle=ink;ctx.stroke();
    }
    fight(ctx,t,film,attacker,target);
    words=film.title||'';fade=ramp(t,.049,.156)*(1-ramp(t,.789,.919));
    ctx.restore();
   }else if(cue==='mate'){
    surround(ctx,t,attacker,take,pos.check);
    stamp='외통';strength=ramp(t,.33,.51)*(1-ramp(t,.801,1));
   }else{
    palace(ctx,t,attacker,take,pos[cue],cue==='escape');
    strength=ramp(t,.038,.24)*(1-ramp(t,.759,.94));
    stamp=cue==='escape'?'멍군':'장군';
   }
  }
  // Avoid repainting the detailed SVG only when the scroll covers it.
  if(svg.classList.contains('jg-ink-cover')!==covered)svg.classList.toggle('jg-ink-cover',covered);
  if(seal.textContent!==stamp){
   seal.textContent=stamp;seal.dataset.cue=f.cue||'';
   seal.style.bottom=f.cue!=='escape'&&pos.check[1]>222?'74%':f.cue==='mate'?'5%':'';
  }
  if(line.textContent!==words){line.textContent=words;line.classList.toggle('jg-command',spoken)}
  seal.style.opacity=String(strength);
  line.style.opacity=String(fade);
  frame=requestAnimationFrame(draw);
 }
 skip.onclick=e=>{e.stopPropagation();close();motion.skip?.()};
 live.set(svg,close);
 draw();return true;
}
