// The captain and his companion are built from the same solid bronze and
// painted silk parts as the battle scenes.  The ground plane is in local XY.
import {createStage,primeStage,Pose} from './capture-3d.mjs?v=20270102-jg28';
import {colors,half,brass,gold,bronze,iron,steel,black,ivory,sides,rod,
 standard,ramp,mix} from './miniatures.mjs?v=20270102-jg28';
import {stride,joint} from './motion-rig.mjs?v=20270101-film1';

const {PI,sin,cos,hypot,sqrt,min,max}=Math;
const base=new Pose([178,197,0]);
const skin=0xffbf8d,leather=0x452631;
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const sum=(a,b,f=1)=>a.map((x,i)=>x+f*b[i]);
const turn=(p,other,f)=>p.map((v,i)=>mix(v,other[i],f));
const unit=a=>a.map(x=>x/max(.001,hypot(...a)));
const pulse=(t,a,b)=>sin(PI*ramp(t,a,b));

// The two palms meet at one target between them even while their bodies
// turn, crouch and rise. Elbows bend outwards, away from the breastplates.
function reach(body,from,target,side){
 const v=sum(target,body.p,-1);
 const to=[body.x,body.y,body.z].map(axis=>dot(v,axis)/dot(axis,axis));
 const axis=unit(sum(to,from,-1)),pole=[-.77,side*.72,-1.08];
 const normal=unit(sum(pole,axis,-dot(axis,pole)));
 const d=hypot(...sum(to,from,-1));
 const elbow=sum(turn(from,to,.5),normal,sqrt(max(0,10.24-d*d*.25)));
 return {elbow,to};
}

function face(scene,head,team,lead,happy,blink,sad,wind){
 const {put}=scene;
 put('ball',head.scale(2.82,2.95,3.14),skin,.07,.044);
 put('helm',head.move(-.25,0,1.88).pitch(half).scale(2.72,3.34,3.31),team,.38,.25);
 for(const z of [.96,1.35])put('hoop',head.move(-.21,0,z).pitch(half).scale(3.3,3.49,3.48),gold,.84);
 put('ball',head.move(-.42,0,4.63).scale(.72,.71,.59),brass,.83);
 put('ball',head.move(-.62,0,5).pitch(-.32+wind).move(-1.38).scale(2.62,.86,.91),team,.16,.33);
 put('box',head.move(3.08,0,1.49).roll(.7854).scale(.27,1.03,1.03),gold,.8);
 put('box',head.move(3.38,0,1.49).roll(.7854).scale(.14,.52,.52),team,.32,.5);
 if(lead){
  for(const s of sides)for(let i=0;i<3;i++){
   const wing=head.move(1.95,s*2.12,1.63).yaw(s*(2.23+i*.22)).pitch(.52+i*.32);
   put('spike',wing.move(1.56).scale(2.41,.36,.51),gold,.82);
  }
 }
 for(const s of sides){
  put('ball',head.move(-.48,s*2.64,-.4).pitch(.22).scale(1.61,.45,1.82),team,.28,.29);
  put('ball',head.move(1.07,s*2.62,-.58).scale(.4,.49,.44),brass,.74);
  const eye=head.move(2.46,s*1.14,-.34).yaw(.32*s);
  const openness=max(.072,(1-.42*happy)*(1-.94*blink));
  put('ball',eye.scale(.38,.65,.755*openness),ivory,.12,.1);
  put('ball',eye.move(.286,-.079*s,-.076*sad).scale(.19,.385,.57*openness),black,.14);
  if(openness>.35)put('ball',eye.move(.478,.07,.15*openness).scale(.128),ivory,.4,.34);
  put('ball',eye.move(.04,0,.85-.105*sad).roll((.16-.7*sad)*s).scale(.27,.772,.145),0x31151b);
  put('ball',eye.move(-.19,.36*s,-.75).scale(.24,.629,.284),0xf68a73,.08,.24);
 }
 const mouth=head.move(2.45,0,-1.47).pitch(-.38);
 put('ball',mouth.scale(.22,.49+.39*happy,.126+.36*happy),leather,.04);
 if(happy>.15)put('ball',mouth.move(.176,0,.155*happy).scale(.089,.68*happy,.18*happy),ivory,.04,.21);
}

function recruit(scene,team,t,q){
 const {put}=scene;
 const {x,y,angle,lead=false,step=0,run=0,kneel=0,bend=0,turnHead=0,nod=0,smile=0,blink=0,sad=0,takeoff=0}=q;
 const cycle=step*PI/6.9,wave=sin(cycle+.38)*run;
 const breath=sin(t*32+(lead?0:1.54));
 const p=base.move(x,y,takeoff).yaw(angle).scale(q.scale??1);
 const height=6.62-2.99*kneel-.98*bend+(.41-.43*cos(2*cycle))*run+.088*breath;
 const body=p.move(0,.22*wave,height).pitch(-.041-.202*run-.24*kneel-.46*bend+.018*breath)
  .yaw(.168*wave).roll(.058*wave);
 const shoulders=[];
 for(const s of sides){
  const foot=stride(step,13.8,s);
  const toe=[mix(.28*s+run*foot.x,s===1?3.85:-3.74,kneel),1.78*s,1.03+run*foot.lift*2.38+(s<0?.49*kneel:0)];
  const hip=[0,1.48*s,height-.3];
  const knee=joint(hip,toe,3.48,3.27,1,1.08);
  rod(scene,p,hip,knee,1.4,leather);
  rod(scene,p,knee,toe,1.21,iron,.36,'axle');
  put('ball',p.move(...knee).scale(1.48,1.29,1.21),iron,.29);
  put('ball',p.move(...knee).move(1.13).scale(.45,.86,.81),brass,.6);
  put('ball',p.move(...toe).pitch(run*foot.pitch-(s<0?.73*kneel:0)).move(.66).scale(2.03,1.26,1.03),black,.23);
  shoulders.push([.04,3.31*s,5.48]);
 }
 put('ball',body.move(0,0,3.19).scale(2.77,3.92,4.41),team,.22,.32);
 put('helm',body.move(0,0,-.17).pitch(half).scale(1.92,3.92,3.34),team,.31,.27);
 for(let i=0;i<5;i++)put('axle',body.move(0,0,.53+i*.94).pitch(half)
  .scale(.536,3.54-i*.098,3.09-i*.088),i===1?brass:i===0?leather:team,i===1?.76:.22,.21);
 for(const s of sides){
  rod(scene,body,[2.06,s*2.11,5.67],[2.72,.02,3.65],.24,gold,.82);
  for(let i=0;i<3;i++)put('ball',body.move(2.29,s*1.91,1.49+i*.935).scale(.22),gold,.74);
 }
 const insignia=body.move(2.97,0,3.57).roll(.785);
 put('box',insignia.scale(.37,1.32,1.32),lead?gold:steel,.73);
 put('box',insignia.move(.389).scale(.23,.82,.82),team,.36,.44);
 put('ball',insignia.move(.602).scale(.31),gold,.69,.23);
 put('axle',body.move(0,0,6.33).pitch(half).scale(.51,2.35,2.12),leather,.22);
 const head=body.move(.49,0,9.29).yaw(turnHead).pitch(nod+.13*run+.029*breath);
 face(scene,head,team,lead,smile,blink,sad,-.15-.31*run+.077*sin(t*22));
 const cape=body.move(-2.34,0,6.16).pitch(1.15-.68*run+.19*kneel+.048*sin(t*31));
 put('flag',cape.move(-4.16).scale(4.23,3.42,2.88),team,.14,.33);
 return {p,body,head,team,shoulders,lead,wave};
}

function arms(scene,actor,action){
 const {put}=scene,{body,team,lead,shoulders,wave}=actor;
 const hands=[];
 for(const s of sides){
  const from=shoulders[(s+1)/2];
  const usual=[2.76-2.41*wave*s,4.52*s,1.88-1.28*wave*s];
  const goal=action(s,usual);
  const {elbow,to}=reach(body,from,goal||body.at(...usual),s);
  rod(scene,body,from,elbow,1.22,team,.21);
  rod(scene,body,elbow,to,1.026,leather,.33);
  rod(scene,body,turn(elbow,to,.18),turn(elbow,to,.67),1.13,lead?brass:iron,.6,'axle');
  put('ball',body.move(...from).scale(2.18,1.85,1.62),lead?brass:steel,.57);
  put('ball',body.move(...from).move(1.63,.16*s).scale(.64,1.18,1.08),team,.34,.25);
  put('ball',body.move(...elbow).scale(1.33),team,.27,.31);
  const grip=body.move(...to);
  put('ball',grip.scale(1.13,1.07,1.26),skin,.07);
  put('ball',grip.move(.22,-s*.81,.17).scale(.68,.61,.49),skin,.09);
  hands.push(grip);
 }
 return hands;
}

// One knee down, a glance up, an offered hand. They keep their grip until
// both feet have taken the weight, then fall into step on the same beat.
export function liftPath(t){
 const rise=ramp(t,.367,.549),face=ramp(t,.566,.709),move=ramp(t,.768,1.076);
 const start=ramp(t,.048,.284),arrive=1-(1-start)**2;
 const hold=ramp(t,.248,.351)*(1-ramp(t,.532,.613));
 const pat=ramp(t,.619,.68)*(1-ramp(t,.75,.812));
 const tap=sin(ramp(t,.68,.75)*PI*2)**2;
 const haul=pulse(t,.347,.532);
 const lift=rise-.089*haul;
 const common={
  step:move*23,run:ramp(t,.758,.83)*.79,y:move*17-3.55
 };
 const left={
  ...common,lead:true,x:-6.59+.92*lift+.69*face,
  angle:.38+.19*rise+1.002*face,turnHead:.54*(1-rise)-.42*pulse(t,.204,.587)-.55*pulse(t,.629,.785),
  nod:-.57+.81*ramp(t,.156,.245)-.21*lift-.27*pulse(t,.667,.746)+.11*face,
  kneel:1-lift,bend:.235*(1-rise)+.36*haul,smile:ramp(t,.542,.7),
  blink:1-ramp(t,.117,.184)+pulse(t,.461,.498)+pulse(t,.722,.765),sad:1-ramp(t,.302,.548)
 };
 const right={
  ...common,x:5.97+29*(1-arrive)-.99*face,y:common.y-2.1*(1-arrive),
  angle:PI-.167-.29*arrive-1.114*face,step:29*arrive+common.step,
  run:common.run+pulse(t,.043,.276)*.934,
  turnHead:-.18*arrive+.37*pulse(t,.312,.539)+.73*pulse(t,.595,.793)+.18*face,
  nod:-.28*pulse(t,.21,.489)-.17*pulse(t,.616,.672)+.109*face,
  bend:.52*pulse(t,.179,.493),smile:.56*ramp(t,.12,.29)+.44*rise,blink:pulse(t,.393,.428)+pulse(t,.674,.727)
 };
 return {left,right,hold,grasp:[178-.17+1.29*haul,197+common.y+3.19,8.09+3.26*rise+.38*haul],pat,tap};
}

function encourage(scene,team,t){
 const path=liftPath(t),{hold,pat,tap,grasp}=path;
 const captain=recruit(scene,team,t,path.left),mate=recruit(scene,team,t,path.right);
 arms(scene,captain,(s,h)=>{
  const palm=turn(h,[4.54,2.07*s,1.38],path.left.kneel);
  if(s===-1)return captain.body.at(...palm);
  return turn(captain.body.at(...palm),sum(grasp,[-.49,.19,.112]),hold);
 });
 arms(scene,mate,(s,h)=>{
  if(s===-1)return;
  const offer=pulse(t,.151,.419);
  const palm=mate.body.at(...turn(h,[5.71,3.65,4.22],offer));
  const take=turn(palm,sum(grasp,[.5,-.19,-.112]),hold);
  return turn(take,captain.body.at(.93,-3.87,7.31+1.12*tap),pat);
 });
}

function celebrate(scene,team,t){
 const walked=ramp(t,-.06,.307),raise=ramp(t,.297,.441);
 const lift=raise+.066*pulse(t,.425,.49)-.143*pulse(t,.69,.789);
 const jump=pulse(t,.32,.47),pose=ramp(t,.41,.67);
 const salute=pulse(t,.163,.354);
 const captain=recruit(scene,team,t,{
  x:0,y:-22+23*walked,lead:true,step:23*walked,run:.886*pulse(t,-.107,.29),
  angle:half-.14+.16*pose,turnHead:.23*sin(PI*2*t),
  bend:.55*pulse(t,.208,.355),nod:.088-.51*salute+.3*pulse(t,.326,.612),
  smile:ramp(t,.225,.376),blink:pulse(t,.246,.321)+pulse(t,.638,.681),takeoff:1.76*jump
 });
 const hands=arms(scene,captain,(s,h)=>{
  const cheer=s<0?[2.27,-5.63,11.42]:[1.16,5.79,9.9+.71*sin(24*t)];
  const palm=turn(h,[4.42,s*.92,s<0?4.86:3.01],salute);
  return captain.body.at(...turn(palm,cheer,lift));
 });
 const sword=hands[0].yaw(-1.41).pitch(-.21+lift*1.04+.045*sin(26*t)).roll(.36);
 scene.put('axle',sword.scale(2.06,.46,.49),bronze,.77);
 scene.put('ball',sword.move(-2.19).scale(.71),gold,.86);
 scene.put('axle',sword.move(2.16).scale(.39,1.86,1.91),gold,.83);
 scene.put('box',sword.move(6.61).scale(4.33,.29,.82),steel,.83);
 scene.put('box',sword.move(6.71,.31).scale(4.45,.12,.174),ivory,.69,.28);
 scene.put('spike',sword.move(11.24).scale(1.06,.29,.84),ivory,.79);
 const shine=pulse(t,.399,.557)+pulse(t,.694,.794);
 if(shine>.01)scene.puff(sword.at(12.24),6.3,6.3,0xffd27c,shine);
 for(const side of sides){
  const arrive=ramp(t,.052+side*.017,.43),beat=sin((t+.056*side)*PI*4.5)**2;
  const cheer=ramp(t,.32,.433),height=3.7*max(0,beat-.18)*cheer;
  const guard=recruit(scene,team,t,{
   x:side*(14.92+5.8*(1-arrive)),y:-29.86+22*arrive,takeoff:height,scale:.89,
   angle:half+side*.33,step:25*arrive,run:.88*pulse(t,-.035,.417),
   turnHead:side*(.311-.245*cheer),smile:.3+.7*cheer,nod:.057+.24*beat,
   blink:pulse(t,.37+side*.024,.435+side*.024)+pulse(t,.718+side*.057,.781+side*.057)
  });
  arms(scene,guard,(s,h)=>{
   const wave=s===side?1-beat:beat;
   const target=[1.41+wave,s*(5.81+.47*wave),7.24+3.58*wave];
   return guard.body.at(...turn(h,target,cheer));
  });
 }
}

function banners(scene,team,up,t){
 for(const side of sides){
  const height=up?.49+.51*ramp(t,.054,.336):.9+.1*ramp(t,.525,.744);
  const scale=up?1.14:1.105;
  const pole=base.move(side*(up?19.84:17.09),-23.6,3*scale*height);
  const f=pole.pitch(side*(.127+.038*sin(14*t+side))).yaw(side<0?0:PI);
  standard(scene,f.scale(1,1,height),team,scale);
 }
}

function maps(gl){
 const canvas=document.createElement('canvas');
 canvas.width=canvas.height=512;
 const ctx=canvas.getContext('2d');
 ctx.fillStyle='black';ctx.fillRect(0,0,512,512);
 ctx.font='bold 91px "Noto Serif KR","Batang",serif';ctx.textAlign='center';
 ctx.textBaseline='middle';ctx.fillStyle='white';
 ctx.fillText('楚',64,67);ctx.fillText('漢',448,195);
 const noise=new Uint8Array(128*128);
 for(let i=0,seed=418;i<noise.length;i++){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  noise[i]=seed>>>24;
 }
 return [canvas,noise].map((data,i)=>{
  const map=gl.createTexture();
  gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,map);
  if(!i)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,data);
  else gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,128,128,0,gl.RED,gl.UNSIGNED_BYTE,data);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  return map;
 });
}

export function procession(canvas,up,side){
 const gl=canvas.getContext('webgl2',{alpha:true,stencil:true,antialias:true,depth:true,premultipliedAlpha:true});
 if(!gl)return null;
 const team=colors[side]||colors.c;
 const pending=primeStage(gl,false);
 let stage,textures=[],closed=false;
 gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
 gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
 gl.viewport(0,0,canvas.width,canvas.height);
 gl.clearColor(0,0,0,0);
 function draw(t){
  if(!stage||closed)return;
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT|gl.STENCIL_BUFFER_BIT);
  stage.clear();
  banners(stage,team,up,t);
  if(up)celebrate(stage,team,t);
  else encourage(stage,team,t);
  const pan=up?ramp(t,0,.522):ramp(t,.185,.744);
  const follow=up?0:ramp(t,.768,1.076);
  const zoom=up?6.63-.26*pan:8.11-1.28*pan;
  const view={x:178+(up?0:-6.37+6.37*ramp(t,.101,.319)),y:197+follow*14.6,z:up?18.59:14.63+2.14*pan,
   zoom,pitch:1.35+.085*pan,yaw:up?.21-.34*pan:-.093+.146*pan,depth:.0089,mix:.274};
  if(up)view.flash=[175,201,18,.234*pulse(t,.325,.479)];
  stage.draw(view,t*(up?7.8:9.4),0);
 }
 // Wait for first-use shader work outside the animation clock. Polling
 // with a zero timeout never blocks the page or reads back framebuffer data.
 async function ready(alive){
  if(!await pending.ready)throw Error('Unavailable Janggi ceremony');
  if(closed||!alive())return;
  if(!stage){
   stage=createStage(gl,pending);
   textures=maps(gl);
  }
  draw(.477);
  const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
  if(!fence)return;
  gl.flush();
  try{
   for(let i=0;i<45&&alive()&&!gl.isContextLost();i++){
    if(gl.clientWaitSync(fence,0,0)!==gl.TIMEOUT_EXPIRED)break;
    await new Promise(requestAnimationFrame);
   }
  }finally{gl.deleteSync(fence)}
 }
 function dispose(){
  if(closed)return;
  closed=true;pending.dispose();stage?.dispose();
  for(const texture of textures)gl.deleteTexture(texture);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
 }
 return {draw,ready,dispose};
}
