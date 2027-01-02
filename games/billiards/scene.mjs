import {clarity,focusArt} from './event-fade.mjs?v=1';
import {closingView} from './finale.mjs?v=1';
import {cueFX,chargeMotion,flatStrike,flatCharge} from './cue-fx.mjs?v=14';
import {tipPose,leather} from './energy.mjs?v=5';
import {shaftParts} from './bridge.mjs?v=1';
import {lightCue,matchPools} from './cue-light.mjs?v=6';
import {presentation} from './presentation.mjs?v=2';
import {flatRack,flatCeremony} from './ceremony.mjs?v=2';
import {cushionMesh,flatCushion} from './cushion.mjs?v=3';
import {trackingLens} from './lens.mjs?v=1';
import {paintImpulse} from './impulse.mjs?v=1';
import {polish,flatMarkers} from './lacquer.mjs?v=5';
import {hallKey,halls,hallPlate} from './halls.mjs?v=1';
import {finishFor,deckArt,floorPlan} from './interior.mjs?v=2';
import {panels} from './millwork.mjs?v=1';
import {skyPass} from './room-pass.mjs?v=2';
import {backdrop,atmosphere} from './panorama.mjs?v=3';
import {tapeRoll,previewPaint} from './tape-roll.mjs?v=13';
import {motionBudget,motionShadows,softwareRasterizer} from './render-budget.mjs?v=5';
import {framing,nearest,elevation,behindCue,cueEye} from './orbit.mjs?v=3d10';
import * as T from './three.module.min.js?v=160';
import {R,holes,guideSegments} from './physics.mjs?v=3d31';
let guideCache;
function previewGuide(s,a,contact,p){
 if(!contact?.[2]||s.online)return guideSegments(s,a,contact,p);
 const key=[a,p,...contact,s.cue,s.kind,s.embedded,...s.balls.flatMap(b=>[b.n,b.x,b.z,b.out,b.potted,b.dead])].join('|');
 if(guideCache?.state===s&&guideCache.key===key&&guideCache.preview===s.preview)return guideCache.value;
 const value=guideSegments(s,a,contact,p);
 guideCache={state:s,key,value,preview:s.preview};
 return value
}
export function leatherMesh(){
 const profile=[];
 for(let i=0;i<=10;i++){
  const a=i*Math.PI/20;
  profile.push(new T.Vector2(leather*Math.sin(a),leather*(1-Math.cos(a))))
 }
 profile.push(new T.Vector2(leather,shaftParts[0][1]));
 return new T.LatheGeometry(profile,24)
}
const tau=Math.PI*2,V=T.Vector3;
// At fractional device pixel ratios innerHeight can round to 540 even
// when the CSS viewport is just taller. Match the controls' actual layout.
const sideControls=(w,h)=>globalThis.matchMedia?.('(orientation: landscape) and (max-height: 540px)').matches??(w>h&&h<=540);
// Contact shadow widens and fades as a ball separates from the cloth.
// Shared by both renderers; parameters are visual, not adjudication physics.
export function ballShadow(height=0,drop=0){
 const h=Number.isFinite(height)?Math.max(0,Math.min(8,height)):0;
 const d=Number.isFinite(drop)?Math.max(0,Math.min(1,drop)):0;
 return {x:.09+.14*h,z:.07+.1*h,scale:(1-.72*d)*(1+.12*h),
  opacity:(1-.9*d)/(1+.65*h+.1*h*h),visible:d<.24};
}
function texture(w,h,paint,anisotropy=1){
 const c=document.createElement('canvas');c.width=w;c.height=h;paint(c.getContext('2d'),w,h);
 const m=new T.CanvasTexture(c);m.colorSpace=T.SRGBColorSpace;m.anisotropy=anisotropy;return m;
}
let seed=27;
const rnd=()=>((seed=seed*16807%2147483647)/2147483647);
function paintHall(g,w,h,key,source){
 const picture=source(key);
 if(picture){
  g.drawImage(picture,0,0,w,h);
  return {x:0,y:0,w,h,width:w,height:h,aspect:picture.naturalWidth/picture.naturalHeight,world:true}
 }
 backdrop(g,w,h,key,{night,grand:night,lake});
 atmosphere(g,w,h,key,0);
 return null
}
function night(g,w,h){
 const sky=g.createLinearGradient(0,0,0,h);
 for(const [p,c] of [[0,'#070e26'],[.085,'#383568'],[.16,'#f89971'],[.17,'#222955'],[.29,'#0c1329'],[1,'#040812']])sky.addColorStop(p,c);
 g.fillStyle=sky;g.fillRect(0,0,w,h);
 for(let i=0;i<210;i++){g.fillStyle='rgba(246,232,205,'+rnd()+')';g.fillRect(rnd()*w,rnd()*h*.12,1.7,1.7)}
 const wide=w>h,y=h*(wide?.215:.174),x=w*(wide?.162:.205);
 g.fillStyle='#fff5ce';g.shadowColor='#ffd89c';g.shadowBlur=24;g.beginPath();g.arc(w*(wide?.84:.8),h*.096,14,0,tau);g.fill();g.shadowBlur=0;
 g.fillStyle='#151831';g.beginPath();g.moveTo(0,y);for(let i=0;i<=w;i+=8)g.lineTo(i,y-29-62*Math.exp(-(((x-i)/92)**2))-rnd()*7);g.lineTo(w,y);g.fill();
 g.fillRect(x-3,y-134,6,60);g.fillRect(x-10,y-141,20,14);g.fillRect(x-1,y-171,2,45);
 g.fillStyle='#ffd177';g.fillRect(x-10,y-138,20,4);g.fillStyle='#ff554e';g.fillRect(x-2,y-172,4,5);
 for(let j=0;j<2;j++)for(let i=0;i<w;){
  const bw=10+rnd()*28,bh=9+rnd()*h*(Math.abs(x-i)<62?.024:j?.035:.058);
  g.fillStyle=j?'#0b1024':'#242645';g.fillRect(i,y-bh,bw,bh+1);
  for(let a=i+3;a<i+bw-3;a+=5)for(let b=y-bh+4;b<y;b+=6)if(rnd()>.58){
   g.fillStyle=rnd()>.4?'#ffc37a':'#8aa6dc';g.fillRect(a,b,2.5,2);
   g.globalAlpha=.15;g.fillRect(a+rnd()*6,y+rnd()*h*.093,2+rnd()*9,1.5);g.globalAlpha=1;
  }
  i+=bw+1;
 }
 g.strokeStyle='#ffb661';g.lineWidth=2;
 for(let i=0;i<w;i+=94){g.beginPath();g.moveTo(i,y+24);g.quadraticCurveTo(i+47,y-12,i+94,y+24);g.stroke();g.fillStyle='#131931';g.fillRect(i,y+24,7,19)}
 g.fillStyle='#ffe5af';g.fillRect(0,y+24,w,2);
 for(let i=0;i<w;i+=w/9){g.fillStyle='#040a16';g.fillRect(i,h*(wide?.31:.25),6,h*.1)}
 g.fillRect(0,h*(wide?.31:.25),w,7);g.fillStyle='#725447';g.fillRect(0,h*(wide?.31:.25),w,2);
 for(let i=.34*h;i<h;i+=12+(i/h)**2*34){g.fillStyle='#121727';g.fillRect(0,i,w,2)}
}
function lake(g,w,h){
 const y=Math.floor(h*(w>h?.27:.21)),sun=w*.68,sky=g.createLinearGradient(0,0,0,y);
 sky.addColorStop(0,'#263c60');sky.addColorStop(.64,'#d7a58e');sky.addColorStop(1,'#ffdc96');
 g.fillStyle=sky;g.fillRect(0,0,w,y);
 const glow=g.createRadialGradient(sun,y*.56,0,sun,y*.56,y*.54);
 glow.addColorStop(0,'#ffedc3');glow.addColorStop(1,'#ffae5900');
 g.fillStyle=glow;g.fillRect(0,0,w,y);
 g.fillStyle='#fff8d6';g.beginPath();g.arc(sun,y*.56,y*.082,0,tau);g.fill();
 for(let i=0;i<4;i++){
  g.fillStyle=['#aa8584','#786879','#43556a','#193949'][i];
  g.beginPath();g.moveTo(0,y);
  for(let x=0;x<=w;x+=2){
   const a=tau*x/w,crest=.52+.24*Math.cos(a*3+i)+.11*Math.sin(a*7-i)+.07*Math.sin(a*16+i);
   g.lineTo(x,y*(1-(.64-i*.14)*crest)-rnd()*(i+1));
  }
  g.lineTo(w,y);g.fill()
 }
 const water=g.createLinearGradient(0,y,0,h);
 water.addColorStop(0,'#9e9094');water.addColorStop(.12,'#285163');water.addColorStop(.45,'#102839');water.addColorStop(1,'#081522');
 g.fillStyle=water;g.fillRect(0,y,w,h-y);
 for(let i=0;i<2800;i++){
  const depth=rnd()**2,x=rnd()*w,shine=Math.abs(x-sun)<(depth+.14)*w*.16*rnd();
  g.fillStyle=shine?'#ffe9ab99':i%2?'#06162722':'#eedbc51a';
  g.fillRect(x,y+depth*h*.36,3+depth*32*rnd(),.8+depth*2);
 }
}
function felt(g,w,h,carom){
 const f=g.createRadialGradient(w*.47,h*.45,30,w*.5,h*.5,h*.6);
 f.addColorStop(0,carom?'#4792c8':'#229274');
 f.addColorStop(.54,carom?'#25649a':'#0b725d');f.addColorStop(1,carom?'#133b65':'#043735');
 g.fillStyle=f;g.fillRect(0,0,w,h);
 for(const at of [.25,.75]){
  const pool=g.createRadialGradient(.5*w,at*h,12,.5*w,at*h,.49*w);
  pool.addColorStop(0,'#d8ffe91c');pool.addColorStop(1,'#b5e6ff00');g.fillStyle=pool;g.fillRect(0,0,w,h)
 }
 const a=g.getImageData(0,0,w,h);
 for(let i=0;i<a.data.length;i+=4){const n=(rnd()-.5)*9;for(let j=0;j<3;j++)a.data[i+j]+=n}
 g.putImageData(a,0,0);
 // Fine woven threads with modest contrast, including on a close-up.
 for(let y=0;y<h;y+=3){
  g.fillStyle=y%6?'#00121904':'#e5ffff04';g.fillRect(0,y,w,1)
 }
 for(let x=0;x<w;x+=3){g.fillStyle='#001f2604';g.fillRect(x,0,1,h)}
 // Cushion contact and a warm pool of light over the playing surface.
 for(let i=0;i<4;i++){
  g.save();g.translate(w/2,h/2);g.rotate(i*Math.PI/2);
  const [a,b]=i%2?[h,w]:[w,h],edge=g.createLinearGradient(0,-b/2+30,0,-b/2+98);
  edge.addColorStop(0,'#00121ee0');edge.addColorStop(.25,'#00121e60');edge.addColorStop(1,'#00121e00');
  g.fillStyle=edge;g.fillRect(-a/2,-b/2,a,100);g.restore();
 }
 g.fillStyle='#ffffff29';if(!carom)g.fillRect(0,h*.75,w,1);
 g.textAlign='center';g.font='bold 28px Georgia';g.fillStyle='#00142a44';g.fillText('O J J U D A',w/2,h*.58);
 g.font='14px Georgia';g.fillText('B I L L I A R D S    C L U B',w/2,h*.6);
}
// Shared table-space strokes. One instanced draw in 3D, matching paths
// in the lightweight canvas. Coordinates depend on replay time only.
export function paintContacts(marks,stroke,low=false){
 const count=Math.min(marks.length,low?2:4);
 for(let j=0;j<count;j++){
  const {kind,x,z,angle,cut,energy,q,third}=marks[j];
  const strength=Math.sqrt(energy),fade=(1-q)**1.5*(.34+.66*strength)/(1+j*.33);
  const spread=q*(2-q),warm=0xffdf98,cool=0x85efff;
  const cs=Math.cos(angle),sn=Math.sin(angle);
  if(kind==='rail'){
   // A narrow compression band along the rail and a soft returning edge.
   const reach=.58+strength*1.34+spread*1.6,depth=Math.sin(Math.PI*q)*(.07+.28*strength);
   const color=third?warm:cool;
   stroke(x,z,1.51,angle+Math.PI/2,2*reach,.17+depth,color,third?1-q:fade);
   if(!low)for(const sign of [-1,1]){
    const d=sign*reach*.61,dist=.08+spread*(.45+strength);
    stroke(x+cs*dist-sn*d,z+sn*dist+cs*d,.12,angle+Math.PI/2-sign*.24,
      reach,.14,color,fade*.64)
   }
  }else if(kind==='land'){
   const ring=low?6:11,radius=.89+spread*(1.26+strength*3.5);
   for(let i=0;i<ring;i++){
    const a=(i+.5)*tau/ring;
    stroke(x+Math.cos(a)*radius,z+Math.sin(a)*radius,.09,a+Math.PI/2,
     radius*6.24/ring,.088+.17*strength,0x8adfff,fade*.84)
   }
   const n=low?5:9;
   for(let k=0;k<n;k++){
    const a=k*2.4,d=1+(.4+strength*2.7)*spread*(.5+k%4*.17);
    stroke(x+Math.cos(a)*d,z+Math.sin(a)*d,.22+q*(1-q)*(1+k%3)*strength,
     a,.14+.36*strength,.13,0xd4eeff,fade)
   }
  }else{
   // Light contacts stay pin-sized. Head-on impacts send out two arcs.
   // On a cut the streaks follow the incoming tangent.
   // A packed rack hides the first light inside the two touching balls.
   // Start just above their crowns and settle as the front row separates.
   const lift=marks[j].rackPriority===Number.MAX_VALUE?(1-q)**2:0;
   const radius=.19+.4*strength;
   stroke(x,z,1.34+(2*R+.14-1.34)*lift,angle+Math.PI/2,radius*2,radius,0xfff9de,fade);
   if(energy<.13)continue;
   if(Math.abs(cut)>.52){
    const n=low?2:5;
    for(let k=0;k<n;k++){
     const a=angle+Math.sign(cut)*(Math.PI/2+(k-(n-1)/2)*.19);
     const d=.34+spread*(1.15+strength*(1+k%3));
     stroke(x+Math.cos(a)*d,z+Math.sin(a)*d,1.39+q*.3+(2*R+.14-1.39)*lift,a,.38+strength*.63,.12,warm,fade)
    }
   }else{
    const n=low?5:9,r=.75+spread*(1.26+2.35*strength);
    for(const side of [0,Math.PI])for(let k=0;k<n;k++){
     const u=(k+.5)/n-.5,a=angle+side+1.7*u;
     stroke(x+r*Math.cos(a),z+r*Math.sin(a),1.22+(2*R+.24-1.22)*lift,a+Math.PI/2,r*1.81/n,
       .12+.11*strength,cool,fade*(1-2.8*u*u))
    }
   }
  }
 }
}
function contactRenderer(scene){
 let batch;
 const stamp=new T.Object3D(),color=new T.Color();
 function stroke(x,z,y,a,len,w,tint,alpha){
  if(alpha<.025||batch.count>=128)return;
  stamp.position.set(x,y,z);stamp.rotation.set(-Math.PI/2,0,-a);
  stamp.scale.set(len,w,1);stamp.updateMatrix();
  batch.setMatrixAt(batch.count,stamp.matrix);
  batch.setColorAt(batch.count++,color.setHex(tint).multiplyScalar(alpha))
 }
 return (marks,low,s)=>{
  if(!marks?.length&&!s.streak&&!s.turnback){if(batch)batch.visible=false;return}
  if(!batch){
   batch=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({
    transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending
   }),128);
   batch.frustumCulled=false;scene.add(batch)
  }
  batch.count=0;paintContacts(marks||[],stroke,low);
  paintImpulse(s.streak,s.turnback,stroke,low);
  batch.visible=batch.count>0;
  if(batch.visible)batch.instanceMatrix.needsUpdate=batch.instanceColor.needsUpdate=true
 }
}
function tint(p){
 if(!p.n)return ['#fff8d7','#ffc333','#ff6b18','#74faff','#9faaff'][p.light];
 return p.light===1?'#fff2c7':colors[p.n>8?p.n-8:p.n]
}
const colors=['#fffff6','#ffba05','#1555db','#df1820','#7431ab','#ff6c09','#00955c','#a30c30','#10101b'];
function enamel(g,n,carom,size){
 g.scale(size/512,size/512);
 g.fillStyle=carom?['ivory','#ffbc00','#da1521','#da1521'][n]:(n>8?'#fffbeb':colors[n]);g.fillRect(0,0,512,256);
 if(carom||!n)return;
 if(n>8){g.fillStyle=colors[n-8];g.fillRect(0,72,512,112)}
 for(const x of [128,384]){
  g.fillStyle='#ffffed';g.beginPath();g.arc(x,128,45,0,tau);g.fill();
  g.fillStyle='#10101a';g.textAlign='center';g.font='bold 61px Arial';g.fillText(n,x,149,72);
  if(n===6||n===9)g.fillRect(x-14,157,28,4)
 }
}
// One small screen-facing layer, allocated only for a selected pocket gag.
// Positions are projected from the active camera even when a replay is scrubbed.
function pocketArt(canvas){
 const visitors=document.getElementById('visitorArt'),orbit=document.getElementById('orbitArt');
 let layer,g;
 return (event,project)=>{
  if(!event){if(layer&&!layer.hidden)layer.hidden=true;return}
  const {q,kind,n,x,z,bx,bz}=event;
  const [u,v,radius]=project(x,z),[ballX,ballY]=project(bx,bz);
  if(!layer){
   layer=document.createElement('canvas');layer.setAttribute('aria-hidden','true');
   layer.width=layer.height=448;
   layer.style.cssText='position:fixed;inset:auto;left:0;top:0;pointer-events:none;width:224px;height:224px';
   canvas.after(layer);g=layer.getContext('2d')
  }
  const size=Math.min(3.0,Math.max(1.03,radius/8.5),innerWidth/188,innerHeight/178);
  const dir=u>innerWidth/2?-1:1;
  if(layer.hidden)layer.hidden=false;
  layer.style.transform='translate('+(u-112*size)+'px,'+(v-112*size)+'px) scale('+size+')';
  layer.style.transformOrigin='top left';
  // Only the overlay eases in. The ball in the WebGL/2D pass stays sharp.
  if(kind==='chick')focusArt(layer,clarity((q-.17)/.83),2.4/size);
  else focusArt(layer,1);
  g.setTransform(2,0,0,2,224,224);g.clearRect(-112,-112,224,224);
  if('filter' in g&&g.filter!=='none')g.filter='none';
  const clamp=a=>Math.max(0,Math.min(1,a));
  const circle=(x,y,w,h,color)=>{
   g.beginPath();g.ellipse(x,y,w,h,0,0,tau);g.fillStyle=color;g.fill()
  };
  function shade(x,y,w,h,a,b,c){
   const f=g.createRadialGradient(x-w*.32,y-h*.38,0,x,y,Math.max(w,h));
   f.addColorStop(0,a);f.addColorStop(.63,b);f.addColorStop(1,c);
   circle(x,y,w,h,f)
  }
  function aura(x,y,r,color,flatten=1){
   g.save();g.translate(x,y);g.scale(1,flatten);
   const f=g.createRadialGradient(0,0,0,0,0,r);
   f.addColorStop(0,color);f.addColorStop(1,color.slice(0,7)+'00');
   circle(0,0,r,r,f);g.restore()
  }
  function orb(x,y,r){
   if(r<.1)return;
   const f=g.createRadialGradient(x-r*.35,y-r*.44,0,x,y,r);
   f.addColorStop(0,'white');f.addColorStop(.47,colors[n>8?n-8:n]);f.addColorStop(1,n?'#281b2b':'#81839c');
   circle(x,y,r,r,f);
   if(n){circle(x,y,r*.5,r*.5,'ivory');g.font='bold '+r*.78+'px sans-serif';g.fillStyle='#111';g.textAlign='center';g.fillText(n,x,y+r*.27)}
  }
  g.save();
  const X=(ballX-u)/size,Y=(ballY-v)/size,R=radius/size;
  if(kind==='fire'||kind==='lightning'){
   if(orbit?.naturalWidth){
    const tile=orbit.naturalWidth/2,bolt=kind==='lightning',a=Math.atan2(Y,X);
    g.rotate(a);g.globalAlpha=.91*event.scale;
    const length=Math.min(97,Math.max(4.6*R,Math.hypot(X,Y)*1.8));
    const h=R*(bolt?5.3:4.4)*(1+.09*Math.sin(q*25));
    if(bolt&&Math.sin(q*21)<0)g.scale(1,-1);
    g.drawImage(orbit,bolt?tile+3:2,tile+3,tile-6,tile-6,R*.75,-h*.5,length,h);
    if(!bolt){
     g.rotate(.06*Math.sin(q*19));
     g.drawImage(orbit,tile+3,1,tile-6,tile-4,-1.22*R,-1.69*R,3.45*R,3.45*R)
    }
   }
  }else if(kind==='void'){
   const w=clarity(q);
   g.save();g.globalAlpha=w;g.scale(w,w);g.rotate(-.29);
   aura(0,0,53,'#7234ffbd',.7);
   if(orbit?.naturalWidth){
    const tile=orbit.naturalWidth/2;
    g.rotate(.36+.14*Math.sin(q*5));aura(0,0,61,'#ff863baa',.78);
    g.drawImage(orbit,1,1,tile-2,tile-2,-50,-49,100,100)
   }else{
   g.shadowColor='#934bff';g.shadowBlur=8;
   for(let i=0;i<15;i++){
    const a=i*2.4+q*(7+i*.14),r=17+i*1.62;
    g.beginPath();g.ellipse(0,0,r,r*.42,0,a,a+1.9+i%3);
    g.lineWidth=i<4?1.6:.65;
    g.strokeStyle=['#fff1cc','#ff9a84','#cdb4ff','#9485ff','#8472ee'][Math.floor(i/3)];g.stroke()
   }
   g.shadowBlur=0;circle(0,0,15,15,'#f7e6ff');circle(0,0,14,14,'#040315');
   g.beginPath();g.ellipse(0,0,20,7,0,0,Math.PI);g.lineWidth=1.7;g.strokeStyle='#fff9d2';g.stroke();
   }
   for(let i=0;i<18;i++){
    const f=(i*.618+q*2)%1,a=i*2.4+f*2,r=45-f*31;
    circle(r*Math.cos(a),r*.6*Math.sin(a),.68,.56,'#fff7fa')
   }
   g.restore();
   orb(X,Y,R*(1-T.MathUtils.smoothstep(q,.05,.83)))
  }else if(kind==='ufo'){
   const enter=T.MathUtils.smoothstep(q,0,.24),exit=T.MathUtils.smoothstep(q,.74,1);
   const lift=T.MathUtils.smoothstep(q,.24,.65);
   const dx=dir*((1-enter)*62+exit*66),dy=(v<Math.min(innerHeight/2,100*size+64)?1:-1)*(49+17*(1-enter)+25*exit);
   g.globalAlpha=enter*(1-exit);
   if(q>.17&&q<.71){
    g.save();g.globalAlpha*=T.MathUtils.smoothstep(q,.17,.27)*(1-T.MathUtils.smoothstep(q,.59,.71));
    aura(0,0,36,'#48ffdeac',.44);
    const beam=g.createLinearGradient(0,dy,0,0);
    beam.addColorStop(0,'#affffe');beam.addColorStop(1,'#42ffd644');
    g.fillStyle=beam;g.beginPath();g.moveTo(dx-6,dy);g.lineTo(-18,0);g.lineTo(18,0);g.lineTo(dx+6,dy);g.fill();
    for(let i=0;i<13;i++){
     const h=(q*4+i*.618)%1;
     circle(dx*h+Math.sin(i*4+q*8)*(14-10*h),dy*h,.6,1.2,'#dcfffd')
    }
    g.restore()
   }
   g.save();g.globalAlpha=1;orb(X*(1-lift),Y*(1-lift)+lift*dy,R*(1-lift*.85));g.restore();
   g.translate(dx,dy);g.rotate(.068*Math.sin(q*11));
   if('filter' in g&&clarity(q)<1)g.filter='blur('+((1-clarity(q))*6).toFixed(2)+'px)';
   if(visitors?.naturalWidth){
    const tile=visitors.naturalWidth/2;
    const lit=T.MathUtils.smoothstep(q,.23,.37)*(1-T.MathUtils.smoothstep(q,.63,.76));
    aura(0,6,38,'#34f7e993',.72);
    g.drawImage(visitors,1,1,tile-2,tile-2,-40,-46,80,80);
    g.globalAlpha*=lit;
    g.drawImage(visitors,tile+1,1,tile-2,tile-2,-38,-46,80,80);
    aura(0,10,17,'#adfffdcc',.7)
   }else{
   aura(0,3,35,'#41deffb0',.64);
   shade(0,-3,15,15,'#f3ffff','#5edfff','#15568a');
   shade(0,-3,13,13,'#75b7f7','#225187','#121c50');
   shade(0,-4,8,8,'#edffcf','#86efae','#2a927d');
   for(const side of [-1,1])circle(side*4,-5,1.7,3,'#102138');
   circle(-7,-12,3,1.4,'#ffffffbc');
   const hull=g.createLinearGradient(-25,0,25,0);
   ['#483b87','#e7f9ff','#929cce','#473985','#c1bafa'].forEach((c,i)=>hull.addColorStop(i/4,c));
   circle(0,4,26,8,'#202042');circle(0,1,26,7,hull);circle(0,4,23,4,'#343064');
   circle(0,10,11,1.5,'#abffff');aura(0,10,19,'#5ffaffab',.46);
   aura(0,3,23,'#8eeaff45',.32);
   for(let i=-2;i<3;i++)circle(8*i,5-i*i*.5,2,1.7,Math.sin(q*33+i)>0?'#fff38a':'#59faff')
   }
  }else if(q>=.17){
   const run=clamp((q-.39)/.61)**1.18,step=Math.sin(run*20);
   g.globalAlpha=clamp((1-q)*7);
   aura(dir*run*76,5,15,'#07132199',.32);
   aura(0,0,30,'#ffc840'+Math.round(170*(1-run)).toString(16).padStart(2,'0'),.65);
   g.scale(dir,1);g.translate(run*76,-6-10*Math.abs(step)-14*Math.sin(clamp((q-.17)*6)*Math.PI));
   const pop=clamp((q-.17)*10),land=.038*Math.cos(run*40);
   g.scale(pop*(1+land),pop*(1-land));
   if(visitors?.naturalWidth){
    const tile=visitors.naturalWidth/2;
    g.rotate(.09*step);
    g.drawImage(visitors,(step<0?tile:0)+1,tile+1,tile-2,tile-2,-25,-27,49,49)
   }else{
   for(let i of [-1,1])circle(4*i+i*step*4,10-Math.max(0,i*step)*4,4,2,'#f48c27');
   g.rotate(.085*step);
   shade(-10,-3,5,4,'#fffba3','#ffce30','#d37714');
   shade(0,0,12,10,'#fffeb2','#ffcd28','#ce6316');
   shade(4,-9,11,10,'#fffec7','#ffe046','#ed9320');
   circle(2,-18,3,4,'#ffdc44');circle(14,-7,5,2.8,'#f97c25');
   circle(8,-11,2,2.7,'#301c22');circle(8.6,-12,.8,.8,'white');circle(5,-6,2.6,1.4,'#ff9967');
   shade(-7,-1+step*4,7,4.7,'#fffdbc','#ffdc49','#e6981d')
   }
  }
  g.restore()
 }
}

// Perspective division mirrors points behind the eye. Preserve the
// visible screen position in front, and use lateral bearing in back.
export function cameraPan(lens,scratch,x,z){
 const p=scratch.set(x,R,z).applyMatrix4(lens.matrixWorldInverse);
 const side=p.z<0?p.applyMatrix4(lens.projectionMatrix).x:
  p.x/Math.max(Math.hypot(p.x,p.z),1e-6);
 return Number.isFinite(side)?T.MathUtils.clamp(side,-.9,.9):0
}

let software;
export function build(canvas,carom,allowRetry=false){
 software??=softwareRasterizer();
 const antialias=!software&&(globalThis.navigator?.deviceMemory??4)>=4&&(globalThis.navigator?.hardwareConcurrency??4)>=4;
 const gl=canvas.getContext("webgl2",{antialias,alpha:false})||canvas.getContext("webgl",{antialias,alpha:false});
 if(!gl||gl.isContextLost())return allowRetry?null:overhead(canvas,carom);
 const renderer=new T.WebGLRenderer({canvas,context:gl,antialias,alpha:false}),scene=new T.Scene(),camera=new T.PerspectiveCamera(32,1,.1,800);
 // Keep the inexpensive contact texture on every GPU. Use a second,
 // light-space pass for the moving cue and balls where memory permits.
 const castShadows=antialias&&renderer.capabilities.isWebGL2&&renderer.capabilities.maxTextureSize>=4096;
 renderer.shadowMap.enabled=castShadows;
 renderer.shadowMap.type=T.PCFSoftShadowMap;
 const anisotropy=software?1:Math.min(8,renderer.capabilities.getMaxAnisotropy());
 const cast=new T.Raycaster(),plane=new T.Plane(new V(0,1,0),-R);
 const mat=(color,opt={})=>new T.MeshPhongMaterial({color,...opt});
 function mesh(geo,m,x=0,y=0,z=0,parent=scene){
  const item=new T.Mesh(geo,m);item.position.set(x,y,z);parent.add(item);return item;
 }
 // Long rails have a rolled edge that reflects the overhead strips.
 function rail(x,z,length,angle){
  const section=new T.Shape();
  section.moveTo(-1.75,-.73);section.lineTo(1.75,-.73);section.lineTo(1.75,1.19);
  section.quadraticCurveTo(1.75,1.65,1.28,1.65);section.lineTo(-1.34,1.65);
  section.quadraticCurveTo(-1.75,1.65,-1.75,1.24);section.closePath();
  const geo=new T.ExtrudeGeometry(section,{depth:length,bevelEnabled:false,curveSegments:5});
  geo.translate(0,0,-length/2);
  const uv=geo.getAttribute('uv'),v=geo.getAttribute('position');
  for(let i=0;i<v.count;i++)uv.setXY(i,(v.getX(i)+1.75)/3.5,v.getZ(i)/length+.5);
  mesh(geo,wood,x,0,z).rotation.y=angle;
 }
 const unitBox=new T.BoxGeometry(),unitCylinder=new T.CylinderGeometry(1,1,1,software?16:48);
 function part(geometry,x,y,z,w,h,d,m){
  const item=mesh(geometry,m,x,y,z);item.scale.set(w,h,d);return item
 }
 const box=(x,y,z,w,h,d,m)=>part(unitBox,x,y,z,w,h,d,m);
 const cylinder=(x,y,z,r,h,m)=>part(unitCylinder,x,y,z,r,h,r,m);
 let city,day='night',keyLight;
 const sky=skyPass(T,scene,software||!antialias,()=>{dirty=true});
 const source=hallPlate(repaint);
 function repaint(){
  if(!city)return;
  const c=city.image;
  const g=c.getContext('2d'),h=c.width*9/16;
  g.save();g.beginPath();g.rect(0,0,c.width,h);g.clip();
  const frame=paintHall(g,c.width,h,day,source);
  g.restore();
  panels(g,h,c.width,c.height-h,finishFor(day),day);
  sky.select(city,day,frame);
  city.needsUpdate=true;dirty=true
 }
 let litPools,litAmount=0;
 const dome=new T.HemisphereLight(0xfff6df,0x65787b,1.15);scene.add(dome);
 let fill;
 // Broad warm key and cool fill, preserving the ball colors under white light.
 for(const [x,y,z,c,p] of [[-30,95,30,0xfff2d9,2.05],[56,47,-65,0xc8e1ff,.92],[0,65,-20,0xfff7e8,.38]]){
  const light=new T.DirectionalLight(c,p);light.position.set(x,y,z);scene.add(light);
  if(x===-30)keyLight=light;
  if(x===56)fill=light;
  if(castShadows&&x===-30){
   light.castShadow=true;
   light.shadow.mapSize.set(1024,1024);
   Object.assign(light.shadow.camera,{left:-59,right:59,top:59,bottom:-59,near:55,far:160});
   light.shadow.camera.updateProjectionMatrix();
   light.shadow.normalBias=.035;light.shadow.bias=-.00025;
  }
 }
 const brass=mat(0xdba967,{specular:0xffe2ba,shininess:63}),black=mat(0x131421),rubber=mat(carom?0x155c97:0x00625f),
 wood=mat(0xffffff,{map:texture(512,1024,g=>{
  g.scale(2,2);
  g.fillStyle='#381f20';g.fillRect(0,0,256,512);
  for(let i=0;i<340;i++){g.strokeStyle=rnd()>.5?'#fcc27e26':'#10030c40';g.beginPath();g.moveTo(i,0);g.bezierCurveTo(i-23,160,i+18,294,i,512);g.stroke()}
  const strip=g.createLinearGradient(0,0,256,0);
  for(const [p,c] of [[0,'#1f0c10aa'],[.09,'#f5b57951'],[.17,'#f4ac6700'],[.84,'#250a1255'],[1,'#ffc27442']])strip.addColorStop(p,c);
  g.fillStyle=strip;g.fillRect(0,0,256,512)
 },anisotropy),shininess:49,specular:0x734536}),ivory=mat(0xffefb2);
 box(0,-3.2,0,60,5.8,110,black);
 box(0,-5.92,0,59.5,.17,109.5,brass);
 // Tapered pedestals, foot plates and a soft footprint on the roof deck.
 for(const z of [-35,35]){
  box(0,-16.1,z,39,20.6,12,black);
  box(0,-25.77,z,40,.55,13,brass);
  box(0,-27,z,43,2,15,black);
  for(const sign of [-1,1]){
   box(0,-17.28,z+sign*6.05,34,12.6,.13,wood);
   box(0,-23.82,z+sign*6.1,34,.23,.15,brass);
   box(sign*19.62,-17.28,z,.25,12.4,8.8,wood);
   for(let j=-2;j<=2;j++)box(sign*19.77,-17.28,z+j*1.55,.11,12.4,.38,black)
  }
  box(0,-9.8,z,39.3,.4,12.3,brass);
 }
 for(const sign of [-1,1]){
  box(0,-4.36,sign*55.02,44,1.84,.09,wood);
  box(sign*30.02,-4.36,0,.09,1.84,94,wood);
  for(const i of [-1,0,1]){
   box(sign*30.1,-4.36,i*40,.12,.86,.86,brass).rotation.x=Math.PI/4;
   box(i*18,-4.36,sign*55.12,.86,.86,.12,brass).rotation.z=Math.PI/4
  }
 }box(0,-2.6,0,60.15,.22,110.15,brass);
 const cloth=mat(0xffffff,{map:texture(1024,2048,(...a)=>felt(...a,carom),anisotropy),specular:0x020306});
 box(0,-.2,0,55,.4,105,cloth).receiveShadow=castShadows;
 function palette(){
  const style=finishFor(day),mood=new T.Color(style.light);
  brass.color.setHex(style.metal);brass.specular.setHex(style.metal).multiplyScalar(.62);
  black.color.setHex(style.trim).multiplyScalar(.41);
  wood.color.setHex(style.wood);wood.specular.setHex(style.metal).multiplyScalar(.185);
  cloth.color.setHex(0xffffff).lerp(mood,.135);
  dome.color.setHex(0xfff6df).lerp(mood,.18);
  fill.color.setHex(0xdbe5ff).lerp(mood,.53);
  keyLight.color.setHex(halls[day].tint);keyLight.position.x=30*halls[day].side
 }
 palette();
 const yieldRail=cushionMesh(T,scene,carom,castShadows,software);
 for(const s of [-1,1]){
  rail(s*28.3,0,110,0);rail(0,s*53.3,53.2,Math.PI/2);
  box(s*26.7,1.53,0,.1,.12,103,brass);box(0,1.53,s*51.7,53,.12,.1,brass);
  box(s*29.82,1.64,0,.14,.05,109,brass);box(0,1.64,s*54.82,59,.05,.14,brass);
  for(const t of [-1,1]){
   box(s*28.3,1.66,t*53.25,3.6,.18,3.6,brass);
   cylinder(s*28.3,1.77,t*53.25,.41,.05,black);
   cylinder(s*28.3,1.82,t*53.25,.27,.06,brass);
  }
  for(let j=-3;j<=3;j++)if(j||carom)cylinder(s*28.15,1.66,j*12.5,.27,.08,ivory);
  for(let j=-1;j<=1;j++)cylinder(j*12.5,1.66,s*53.25,.27,.08,ivory)
 }
 const leather=mat(0x241817,{shininess:18,specular:0x715243});
 if(!carom){
  const dark=new T.MeshBasicMaterial({color:0x030409});
  const lipShape=new T.TorusGeometry(2.63,.24,software?8:14,software?32:64);
  const rimShape=new T.TorusGeometry(2.82,.085,software?8:12,software?32:72);
  for(const [x,z] of holes){
   const lip=mesh(lipShape,leather,x,.55,z);
   lip.rotation.x=Math.PI/2;
   cylinder(x,.08,z,2.94,.17,brass);
   const rim=mesh(rimShape,brass,x,.38,z);rim.rotation.x=Math.PI/2;
   cylinder(x,.22,z,2.68,.2,black);cylinder(x,.36,z,2.38,.18,dark)
  }
 }
 // Batch only fixed, opaque table trim. Keep the deforming cushions separate.
 if(renderer.capabilities.isWebGL2){
  const groups=new Map();
  for(const item of scene.children){
   if(!item.isMesh||item.material.transparent||item.receiveShadow)continue;
   // Cull high-detail pocket rings individually in close-up camera views.
   if(!software&&item.geometry!==unitBox&&item.geometry!==unitCylinder)continue;
   const id=item.geometry.id+'-'+item.material.id;
   if(!groups.has(id))groups.set(id,[]);
   groups.get(id).push(item)
  }
  for(const items of groups.values()){
   if(items.length<2)continue;
   const batch=new T.InstancedMesh(items[0].geometry,items[0].material,items.length);
   items.forEach((item,i)=>{item.updateMatrix();batch.setMatrixAt(i,item.matrix);scene.remove(item)});
   scene.add(batch)
  }
 }
 const shadow=new T.MeshBasicMaterial({transparent:true,depthWrite:false,map:texture(128,128,(g,w,h)=>{
  const f=g.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2);
  for(const [at,color] of [[0,'#00070aff'],[.19,'#000b14f6'],[.39,'#001020b3'],[.62,'#01111d42'],[1,'#00121800']])f.addColorStop(at,color);
  g.fillStyle=f;g.fillRect(0,0,w,h)
 })});
 const missionMarker=mesh(new T.TorusGeometry(2.9,.115,10,48),new T.MeshBasicMaterial({color:0xffd45b}),0,1.77,0);
 missionMarker.rotation.x=Math.PI/2;missionMarker.visible=false;
 const secondMarker=missionMarker.clone();scene.add(secondMarker);
 const zone=mesh(new T.RingGeometry(.91,1,64),new T.MeshBasicMaterial({color:0x72ecff,side:T.DoubleSide}));
 zone.rotation.x=-Math.PI/2;zone.visible=false;
 // On small GPUs use half-size labels. Plain carom balls have no label.
 const compact=(navigator.deviceMemory??4)<4||renderer.capabilities.maxTextureSize<4096;
 const labelSize=compact?512:1024;
 const models=[],sphere=new T.SphereGeometry(R,compact?36:56,compact?24:36);
 const movingSphere=software?new T.SphereGeometry(R,22,14):sphere;
 // One reusable batch for all contacts in the frame.
 let debris;
 const pose=new T.Object3D(),tone=new T.Color();
 const art=pocketArt(canvas);
 let actor,footprint,props,lagBall,staging=false;
 function walkOn({art,pose,progress,travel}){
  if(!actor){
   const sheet=new T.Texture(art);
   sheet.colorSpace=T.SRGBColorSpace;sheet.generateMipmaps=false;sheet.minFilter=T.LinearFilter;
   sheet.needsUpdate=true;sheet.repeat.set(.248,.496);
   actor=new T.Sprite(new T.SpriteMaterial({map:sheet,transparent:true,depthWrite:false,alphaTest:.012}));
   footprint=mesh(new T.PlaneGeometry(18,7),shadow.clone(),0,-27.94,0);
   footprint.rotation.x=-Math.PI/2;footprint.renderOrder=1;
   actor.renderOrder=2;actor.scale.set(49,65,1);actor.center.set(.5,.038);scene.add(actor)
  }
  actor.visible=true;const fade=T.MathUtils.clamp((travel-.36)/.30,0,1);
  actor.material.opacity=fade*fade*(3-2*fade);
  actor.material.map.offset.set(.001+pose%4*.25,pose<4?.502:.002);
  actor.position.set(-54+13*progress,-27.7,-42+25*progress);
  const u=travel,z=actor.position.z;
  footprint.visible=true;footprint.position.set(actor.position.x,-27.94,z);
  footprint.material.opacity=actor.material.opacity*.84;
  const dx=camera.position.x-look.x,dz=camera.position.z-look.z;
  const startAngle=-.63+.12*progress;
  const theta=nearest(startAngle,Math.atan2(dx,dz))*(1-u)+startAngle*u,dist=Math.hypot(dx,dz);
  const close=Math.max(129,55/camera.aspect)+10*(1-progress);
  const lead=22*Math.sin(Math.PI*u)*Math.min(1,2*camera.aspect);
  const subjectX=actor.position.x+1.6+Math.min(3,camera.aspect*3)*(1-progress)+lead;
  const radius=dist*(1-u)+close*u+18*u*(1-u);
  broadcast.aspect=camera.aspect;broadcast.fov=camera.fov*(1-u)+32*u;broadcast.zoom=camera.zoom**(1-u);broadcast.updateProjectionMatrix();
  broadcast.position.set(look.x*(1-u)+subjectX*u+radius*Math.sin(theta),camera.position.y*(1-u)+11*u+32*u*(1-u),
     look.z*(1-u)+z*u+radius*Math.cos(theta));
  broadcast.lookAt(look.x*(1-u)+subjectX*u,look.y*(1-u)+7*u,look.z*(1-u)+z*u);
  broadcast.projectionMatrix.elements[8]=camera.projectionMatrix.elements[8]*(1-u);
  broadcast.projectionMatrix.elements[9]=camera.projectionMatrix.elements[9]*(1-u);
  renderer.render(scene,broadcast)
 }
 const broadcast=new T.PerspectiveCamera(39,1,.15,800);
 let lens=camera,centerX=0,centerZ=0,audioClose=0;
 const flashes=[],contacts=contactRenderer(scene);
 let halo,plume;
 function glow(points=[]){
  flashes.forEach(m=>m.visible=false);
  points.forEach(({x,z,q,ember,cold,energy},i)=>{
   if(!flashes[i]){
    halo??=texture(96,96,g=>{
     const f=g.createRadialGradient(48,48,0,48,48,48);
     f.addColorStop(0,'#fffad9');f.addColorStop(.19,'#ffab3ab3');f.addColorStop(1,'#ff680000');
     g.fillStyle=f;g.fillRect(0,0,96,96)
    });
    const m=new T.Sprite(new T.SpriteMaterial({map:halo,blending:T.AdditiveBlending,depthWrite:false}));
    scene.add(m);flashes.push(m)
   }
   const m=flashes[i];m.visible=true;
   if(ember){
    plume??=texture(96,96,g=>{
     const f=g.createRadialGradient(48,48,0,48,48,48);
     f.addColorStop(0,'#ffffff');f.addColorStop(.32,'#ffffff99');f.addColorStop(1,'#ffffff00');
     g.fillStyle=f;g.fillRect(0,0,96,96)
    });
    m.material.map=plume;m.material.color.set(cold?0x399aff:0xff4c06);
    m.position.set(x,1.35,z);m.scale.setScalar(2.65*ember);m.material.opacity=.68*ember;
    return
   }
   m.material.map=halo;m.material.color.set(0xffffff);m.position.set(x,1.8,z);
   if(energy){
    // Keep both ball silhouettes visible after the short contact glint.
    m.scale.setScalar((2.8+4.2*q)*energy);
    m.material.opacity=(.42+.48*energy)*(1-q)**2
   }else{
    m.scale.setScalar(5+q*8);m.material.opacity=.9*(1-q)
   }
  })
 }
 const tongues=[];
 let flameMap;
 function flame(p,i){
  if(!tongues[i]){
   flameMap??=texture(96,128,g=>{
    for(let j=0;j<28;j++){
     const h=j/28;
     g.beginPath();g.moveTo(48,123-22*h);
     g.bezierCurveTo(4+33*h,89,57,58,28+20*h,3+72*h);
     g.bezierCurveTo(66,42+44*h,109-55*h,104,48,123-22*h);
     g.fillStyle=h<.38?'#ff400615':h<.77?'#ff9e1029':'#fff2ab57';g.fill()
    }
   });
   const m=new T.Sprite(new T.SpriteMaterial({map:flameMap,transparent:true,depthWrite:false,toneMapped:false}));
   tongues.push(m);scene.add(m)
  }
  const m=tongues[i];m.visible=true;
  m.position.set(p.x,p.y*.86,p.z);m.scale.set(p.size*1.38,p.size*1.52,1);
  m.material.opacity=Math.min(.94,p.size*.85);m.material.rotation=.46*Math.sin(p.angle*4+i)
 }
 function effects(list){
  tongues.forEach(m=>m.visible=false);
  let count=0;
  if(!list?.length){if(debris)debris.visible=false;return}
  if(!debris){
   debris=new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial({toneMapped:false}),80);
   debris.frustumCulled=false;scene.add(debris)
  }
  debris.visible=true;debris.count=0;
  list.forEach(p=>{
   if(p.flame){
    if(motionScale>.85||count<5)flame(p,count++);
    return
   }
   const i=debris.count++,w=p.n?.36:.105;
   pose.position.set(p.x,p.y,p.z);pose.rotation.set(0,-p.angle,p.n?p.angle*2:.28);
   pose.scale.set(p.n?.62:1.04,w,w*.84).multiplyScalar(p.size);
   pose.updateMatrix();debris.setMatrixAt(i,pose.matrix);
   debris.setColorAt(i,tone.set(tint(p)))
  });
  debris.instanceMatrix.needsUpdate=debris.instanceColor.needsUpdate=true
 }
 const finishLight=polish(T,carom);
 let labelBlend=1,staticCount=0;
 const paint=previewPaint();
 const rollOrigins=new WeakMap(),rollDelta=new T.Quaternion();
 function ball(n){
  const finish=new T.MeshStandardMaterial({
   map:carom||!n?null:texture(labelSize,labelSize/2,g=>enamel(g,n,carom,labelSize),anisotropy),
   color:carom?[0xfffff0,0xffbc00,0xda1521,0xda1521][n]:n?0xffffff:0xfffff0,
   roughness:.278,metalness:0
  });
  finishLight.coatBall(finish,n);
  const m=mesh(sphere,finish);
  m.castShadow=castShadows;
  m.quaternion.copy(camera.quaternion);
  const sh=mesh(new T.PlaneGeometry(4.05,4.05),shadow.clone());sh.rotation.x=-Math.PI/2;
  return {m,sh,n}
 }
 // Rebuild the two practice paths once per failed attempt, never per frame.
 let traceSource=null;
 const paths=[0xf8f5e8,0xffcb55,0x8ac0ff].map(color=>{
  const path=new T.Line(new T.BufferGeometry(),new T.LineDashedMaterial({color,dashSize:.75,gapSize:.6,transparent:true,opacity:.65,depthWrite:false}));
  path.visible=false;scene.add(path);return path;
 });
 function practicePaths(frames){
  paths.forEach((path,i)=>{
   path.visible=!!frames&&frames[0].length>i*3;
   if(!path.visible||frames===traceSource)return;
   const points=[],k=i*3;
   for(const f of frames){
    if(f[k+2])break;
    const prev=points.at(-1);
    if(!prev||Math.hypot(f[k]-prev.x,f[k+1]-prev.z)>.12)points.push(new V(f[k],.055,f[k+1]));
   }
   path.geometry.dispose();
   path.geometry=new T.BufferGeometry().setFromPoints(points);
   path.computeLineDistances();
  });
  traceSource=frames;
 }
 const maple=mat(0xffffff,{map:texture(128,512,(g,w,h)=>{
  const finish=g.createLinearGradient(0,0,0,h);
  for(const [p,c] of [[0,'#683825'],[.2,'#cc8a51'],[.55,'#ebbe84'],[1,'#fff1bd']])finish.addColorStop(p,c);
  g.fillStyle=finish;g.fillRect(0,0,w,h);
  for(let i=0;i<30;i++){
   g.strokeStyle=i%2?'#5a2e182c':'#ffead730';g.beginPath();g.moveTo(i*4,0);
   g.quadraticCurveTo(i*4+9,270,i*4,512);g.stroke()
  }
  for(let i=0;i<4;i++){
   g.fillStyle='#112631';g.strokeStyle='#d49b45';g.lineWidth=2;
   g.beginPath();g.moveTo(i*32,0);g.lineTo(i*32+16,148);g.lineTo(i*32+32,0);g.fill();g.stroke()
  }
 },anisotropy),shininess:62});
 const grip=mat(0xffffff,{map:texture(128,512,(g,w,h)=>{
  g.fillStyle='#202531';g.fillRect(0,0,w,h);
  g.strokeStyle='#b0c3c539';for(let i=0;i<512;i+=4){g.beginPath();g.moveTo(0,i);g.lineTo(w,i+4);g.stroke()}
  for(const y of [16,27,477,488]){g.fillStyle='#e4b770';g.fillRect(0,y,w,5)}
 },anisotropy)});
 const stick=new T.Group();scene.add(stick);
 for(const [i,[a,b,r1,r2]] of shaftParts.entries()){
  const m=[rubber,ivory,maple,brass,grip][i];
  const finish=m===maple||m===grip?m:m.clone();
  finish.transparent=true;
  if(i===0)mesh(leatherMesh(),finish,0,0,0,stick);
  else mesh(new T.CylinderGeometry(r2,r1,b-a,16),finish,0,(a+b)/2,0,stick)
 }
 for(const part of stick.children)part.castShadow=castShadows;
 const woodParts=stick.children.slice(),fibre=lightCue(T,cloth,maple),shaftDir=new V();
 const cueEffects=cueFX(T,scene,stick,texture),chargeClock=chargeMotion();
 const trackCamera=trackingLens(T);
 // Without multisampling, a subpixel cylinder can disappear between rows.
 // Shade the same centreline on a narrow strip, with a one-pixel feather.
 const smoothGuide=software&&renderer.capabilities.isWebGL2;
 let preparePrograms=true;
 function strip(color,opacity,radius,halfWidth){
  const width=2*(radius+1);
  const material=new T.MeshBasicMaterial({color,transparent:true,depthWrite:false,opacity});
  material.defines={USE_UV:''};
  material.onBeforeCompile=shader=>{
   shader.uniforms.guideSize={value:new T.Vector3(width,radius,halfWidth)};
   shader.fragmentShader='uniform vec3 guideSize;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
    vec2 offset=(vUv-.5)*guideSize.x;
    float distanceToPath=guideSize.y>0.?length(offset)-guideSize.y:offset.x;
    float pixel=max(length(vec2(dFdx(distanceToPath),dFdy(distanceToPath))),.0001);
    float edge=max(guideSize.z,.65*pixel);
    diffuseColor.a*=1.-smoothstep(edge-.65*pixel,edge+.65*pixel,abs(distanceToPath));
    #include <opaque_fragment>
   `)
  };
  return mesh(new T.PlaneGeometry(width,radius?width:1),material)
 }
 const ring=smoothGuide?strip(0xffffff,1,R-.0225,.0625):
  mesh(new T.RingGeometry(R-.085,R+.04,48),new T.MeshBasicMaterial({color:0xffffff,side:T.DoubleSide}));
 ring.rotation.x=-Math.PI/2;
 const obstruction=mesh(new T.RingGeometry(1.36,1.63,52),new T.MeshBasicMaterial({color:0xff705d,side:T.DoubleSide,depthWrite:false}));
 obstruction.rotation.x=-Math.PI/2;obstruction.visible=false;
 const arcGeometry=new T.BufferGeometry();
 const arcPoints=new T.BufferAttribute(new Float32Array(3*3604),3);
 arcGeometry.setAttribute('position',arcPoints);
 const arcLine=new T.Line(arcGeometry,new T.LineBasicMaterial({color:0xffdf93,transparent:true,opacity:.92}));
 arcLine.frustumCulled=false;arcLine.visible=false;scene.add(arcLine);
 const lines=[0xfff5df,0xffdc6a,0xa4f5fc].map((color,i)=>{
  const radius=i===0 ? .048 : .065,opacity=i===0 ? .78 : .91;
  return smoothGuide?strip(color,opacity,0,radius):
   mesh(new T.CylinderGeometry(radius,radius,1,8),new T.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false}))
 });
 // Gold identifies the incoming ball, cyan the contacted ball.
 const highlights=[0xffcd63,0x7cefff].map(color=>{
  const m=mesh(new T.RingGeometry(1.38,1.61,56),new T.MeshBasicMaterial({color,side:T.DoubleSide,depthWrite:false}));
  m.rotation.x=-Math.PI/2;m.visible=false;return m
 });
 const up=new V(0,1,0);
 function line(m,x,z,X,Z){
  const d=new V(X-x,0,Z-z);m.scale.y=d.length();m.position.set((x+X)/2,R,(z+Z)/2);
  if(smoothGuide)m.rotation.set(-Math.PI/2,Math.atan2(d.x,d.z),0,'YXZ');
  else m.quaternion.setFromUnitVectors(up,d.normalize())
 }
 let landscape,zoom=1,tilt=.998,goal=.998,dirty=true,panX=0,panY=0,middle=0;
 let yaw=0,heading=0,custom=false,fw,fh,offset,lastTime=0,zoomTween=null,focusY=0;
 let approachYaw=null,eyeMode=false,eyeMix=0,eyeTarget=0,eyeBall={x:0,z:27},eyeAim=0;
 const look=new V(),rollAxis=new V(),projected=new V();
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const orient=()=>landscape?Math.PI/2:0;
 function position(){
  const focus=approachYaw==null?yaw:yaw+(approachYaw-yaw)*T.MathUtils.smoothstep(eyeMix,0,.75);
  const p=framing(focus,tilt,camera.aspect,fw,fh,32),e=cueEye(eyeBall,eyeAim);
  const mix=eyeMix;
  const description=mix>.5?'큐 뒤 샷 시점':'3D 당구대';
  // A resize or context restoration also fits a hidden 3D camera.
  if(canvas.style.opacity!=='0'&&canvas.getAttribute('aria-label')!==description)canvas.setAttribute('aria-label',description);
  camera.fov=32+(landscape?55-32:58-32)*mix;
  camera.position.set(p.x+(e.x-p.x)*mix,p.y+(e.y-p.y)*mix,p.z+(e.z-p.z)*mix);
  look.set(e.tx*mix,e.ty*mix,e.tz*mix);
  // Give shallow marks and contact shadows enough depth precision on
  // devices that allocate a 16-bit depth surface. Preserve the low eye.
  camera.near=Math.min(6,Math.max(.12,(camera.position.y-4)*.10));
  camera.lookAt(look);camera.updateMatrixWorld();
  middle=p.mid*(1-mix)+offset;
  project()
 }
 function preset(mode,a,cue){
  zoomTween=null;
  const behind=mode==='cue';
  approachYaw=null;eyeMode=behind;eyeTarget=behind?1:0;
  if(behind){eyeBall={x:cue.x,z:cue.z};eyeAim=a}
  custom=mode!=='home';
  heading=nearest(yaw,behind?behindCue(a,cue,.91,camera.aspect,fw,fh):mode==='over'?yaw:orient());
  goal=behind?.91:mode==='over'?elevation(2):.998;
  zoom=1;panX=panY=0;
  if(reduced.matches){
   yaw=heading;tilt=goal;eyeMix=eyeTarget;position()
  }else project()
 }
 function orbit(dx,dy){
  zoomTween=null;
  approachYaw=null;eyeMode=false;eyeTarget=0;custom=true;
  heading=yaw-dx*Math.PI*2/Math.max(280,innerWidth);
  goal=elevation(tilt+dy*2.05/Math.min(innerWidth,innerHeight));
  yaw=heading;tilt=goal;position()
 }
 function animateZoom(next,x,y){
  if(reduced.matches){zoom=next;panX=x;panY=y;zoomTween=null;project();return}
  zoomTween={start:performance.now(),from:[zoom,panX,panY],to:[next,x,y]};
  dirty=true
 }
 const budgetForFrame=motionBudget();
 const updateShadows=motionShadows(renderer.shadowMap,scene.children);
 let motionScale=1,stalls=0,recovery=0,constrained=false;
 // On persistent GPU stalls, reduce only moving frames. Aiming stays sharp.
 function movingScale(time,active){
  const normal=budgetForFrame(time,active);
  if(!active){stalls=recovery=0;return 1}
  const elapsed=time-lastTime;
  stalls=elapsed>54&&elapsed<700?stalls+1:0;
  recovery=elapsed>0&&elapsed<21?recovery+1:0;
  if(stalls>=5)constrained=true;
  if(recovery>=90)constrained=false;
  if(software)return constrained ? .58 : .7;
  return constrained?Math.min(.58,normal):normal
 }
 function project(updateResolution=true){
  const limit=1.15*(zoom-1);
  panX=T.MathUtils.clamp(panX,-limit,limit);panY=T.MathUtils.clamp(panY,-limit,limit);
  camera.zoom=zoom;camera.updateProjectionMatrix();
  camera.projectionMatrix.elements[8]=-panX;camera.projectionMatrix.elements[9]=middle*zoom-panY;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  const ratio=motionScale*Math.min(devicePixelRatio,zoom>1.35?3:2,Math.sqrt((zoom>1.35?3450000:2450000)/(innerWidth*innerHeight)));
  if(updateResolution&&Math.abs(renderer.getPixelRatio()-ratio)>.015)resolution(innerWidth,innerHeight);
  dirty=true
 }
 function resolution(w,h){
  const budget=zoom>1.35?3450000:2450000;
  const maxDpr=zoom>1.35?3:2;
  const ratio=motionScale*Math.min(devicePixelRatio,maxDpr,Math.sqrt(budget/(w*h)));
  // setPixelRatio also resizes; submit a single buffer resize instead.
  if(Math.abs(renderer.getPixelRatio()-ratio)>.015)renderer.setDrawingBufferSize(w,h,ratio);
  else renderer.setSize(w,h,false)
 }
 function fit(){
  const w=innerWidth,h=innerHeight;if(!w||!h)return;
  let anchor=null;
  if(zoom>1.01&&landscape!==undefined){
   cast.setFromCamera({x:0,y:focusY},camera);
   anchor=cast.ray.intersectPlane(plane,new V())
  }
  zoomTween=null;
  const previous=landscape;landscape=w>h;camera.zoom=1;
  if(previous!==landscape&&!custom)yaw=heading=orient();
  if(!city){
   seed=27;city=texture(compact?832:1664,compact?612:1224,()=>{});repaint()
  }
  resolution(w,h);
  camera.aspect=w/h;camera.updateProjectionMatrix();
  const side=sideControls(w,h);fw=side?Math.max(.35,(w-208)/w):.96;
  const topEdge=document.querySelector('header').getBoundingClientRect().bottom+10;
  const bottomEdge=document.querySelector('footer').getBoundingClientRect().top-10;
  fh=side?.94:Math.max(.22,(bottomEdge-topEdge)/h);
  offset=side?0:(topEdge+bottomEdge-h)/h;
  focusY=-offset;
  position();
  if(anchor){
   anchor.project(camera);
   panX-=anchor.x;panY+=focusY-anchor.y;project()
  }
 }
 fit();
 // A loss during setup can precede the first visible frame. Do not
 // install callbacks on a table that the player cannot use.
 if(gl.isContextLost()){
  renderer.dispose();
  return allowRetry?null:overhead(canvas,carom)
 }
 addEventListener('resize',fit);
 // Three.js restores its buffers; force an idle table to be redrawn too.
 canvas.addEventListener('webglcontextrestored',()=>{fit();dirty=true});
 return {
  clearEffect:()=>art(null),orbit,preset,
  finishCue(i){maple.color.setHex([0xffffff,0x78fce6,0xe8aaff,0xffd459][i]);grip.color.setHex([0xffffff,0x6effd6,0xd792ff,0xffbd53][i]);dirty=true},
  venue(next){
   const key=hallKey(next);
   if(day===key)return;
   day=key;palette();repaint()
  },
  eye:()=>eyeMode||approachYaw!=null&&eyeMix>.55,
  manual:()=>custom||eyeMode||(zoomTween?.to[0]??zoom)>1.01,
  cueOffset(ball){
   const p=projected.set(ball.x,R,ball.z).project(camera);
   return [p.x*50,-p.y*50]
  },
  get audioClose(){return audioClose},
  audioDepth(x,z){
   const eye=lens.position;
   return Math.hypot(x-eye.x,R-eye.y,z-eye.z)-Math.hypot(eye.x-centerX,eye.y-R,eye.z-centerZ)
  },
  audioPan(x,z){return cameraPan(lens,projected,x,z)},
  angles(){return [Math.round((yaw*180/Math.PI%360+360)%360)%360,Math.round(tilt*180/Math.PI)]},
  point(x,y){cast.setFromCamera({x:x*2/innerWidth-1,y:1-y*2/innerHeight},camera);return cast.ray.intersectPlane(plane,new V())},
  zoom(f,x,y,dx,dy){
   zoomTween=null;
   const next=T.MathUtils.clamp(zoom*f,1,6),factor=next/zoom;
   panX=panX*factor+(x*2/innerWidth-1)*(1-factor)+2*dx/innerWidth;
   panY=panY*factor+(1-y*2/innerHeight)*(1-factor)-2*dy/innerHeight;
   zoom=next;project();return zoom
  },
  zoomLevel:()=>zoomTween?.to[0]??zoom,
  focus(next,x,z){
   const previous=[zoom,panX,panY];
   zoom=T.MathUtils.clamp(next,1,6);panX=panY=0;project(false);
   if(zoom>1){
    const p=new V(x,R,z).project(camera);
    panX=-p.x;
    const top=document.querySelector('header').getBoundingClientRect().bottom;
    const bottom=document.querySelector('footer').getBoundingClientRect().top;
    const aimY=sideControls(innerWidth,innerHeight)?0:1-(top+bottom)/innerHeight;
    panY=aimY-p.y;project(false)
   }
   const destination=[zoom,panX,panY];
   [zoom,panX,panY]=previous;project(false);
   animateZoom(...destination)
  },
  home(){animateZoom(1,0,0)},

  draw(s,a,p,guide,changed,stroke=null,contact=[0,0],eyeActive=false,freezeEye=false,playing=false,ambience=true,onBell){
   const t=performance.now(),dt=Math.min(40,t-lastTime);
   const scale=movingScale(t,(playing||!!s.closing||s.arrivalProgress!=null||!!s.stage||!!s.opening)&&!document.hidden);lastTime=t;
   if(scale!==motionScale&&innerWidth&&innerHeight){
    updateShadows(scale);
    motionScale=scale;resolution(innerWidth,innerHeight);dirty=true
   }
   if(zoomTween){
    const tween=zoomTween,f=Math.min(1,(t-tween.start)/160),smooth=1-(1-f)**3;
    [zoom,panX,panY]=tween.from.map((v,i)=>v+(tween.to[i]-v)*smooth);
    if(f===1)zoomTween=null;
    project()
   }
   let eyeChanged=false;
   if(!eyeMode){
    eyeTarget=!custom&&zoom===1&&!zoomTween&&!reduced.matches?s.sight?.behind||0:0;
    if(eyeTarget>0){
     const c=s.balls[s.cue||0];
     if(approachYaw==null||eyeAim!==a||c.x!==eyeBall.x||c.z!==eyeBall.z){
      eyeBall={x:c.x,z:c.z};eyeAim=a;
      approachYaw=nearest(yaw,behindCue(a,c,.91,camera.aspect,fw,fh));eyeChanged=true
     }
    }else if(eyeMix===0)approachYaw=null
   }
   if(eyeMode){
    eyeTarget=eyeActive?1:0;
    const c=s.balls[s.cue||0];
    if(eyeActive&&!freezeEye&&c&&!c.out&&(Math.abs(c.x-eyeBall.x)+Math.abs(c.z-eyeBall.z)>.0001||Math.abs(a-eyeAim)>.00001)){
     eyeBall={x:c.x,z:c.z};eyeAim=a;heading=nearest(yaw,behindCue(a,c,.91,camera.aspect,fw,fh));eyeChanged=true
    }
   }
   const k=reduced.matches?1:1-Math.exp(-dt/95);
   const step=(a,b)=>Math.abs(b-a)<.001||k===1?b:a+(b-a)*k;
   if(goal!==tilt||heading!==yaw||eyeMix!==eyeTarget||eyeChanged){
    yaw=step(yaw,heading);tilt=step(tilt,goal);eyeMix=step(eyeMix,eyeTarget);position()
   }
   if(sky.step(t,ambience&&!reduced.matches&&!document.hidden&&!software&&!compact&&!constrained&&
    !playing&&!zoomTween&&!eyeChanged&&goal===tilt&&heading===yaw&&eyeMix===eyeTarget,playing,motionScale,onBell,camera))dirty=true;
   if(!changed&&!dirty)return;
   if(s.stage)props??=presentation(T,scene,{wood,metal:brass,maple,trim:black,ivory,key:keyLight,dome,fill});
   props?.prepare(s);
   // Restore the same resting rotations even when the opening was skipped
   // halfway through a lag or rolling rack.
   if(staging&&!s.stage)for(const {m} of models){
    if(m.userData.atRest)m.quaternion.copy(m.userData.atRest);
    m.position.y=0
   }
   staging=!!s.stage;
   const aimed=guide&&!s.block?previewGuide(s,a,contact,p):null;
   const final=!reduced.matches&&s.matchLight&&(guide?matchPools(s,aimed,holes):litPools);
   const mark=!reduced.matches&&s.sight?.target;
   const goalLight=final?1:mark?.46:0;
   if(final)litPools=final;
   else if(mark)litPools=[mark.x,mark.z,mark.x,mark.z];
   const level=reduced.matches?0:step(litAmount,goalLight);
   litAmount=level;
   if(!level)litPools=null;
   const reflections=sky.bind(1-.34*level);
   dirty=level!==goalLight;
   if(traceSource!==s.trace)practicePaths(s.trace);
   glow(s.flares);effects(s.particles);contacts(s.marks,motionScale<=.85,s);yieldRail(s.marks);
   const radius=s.embedded?1.1:R;
   const lag=s.stage?.name==='lag';
   if(models[1]?.m.userData.matchFinish&&!lag){
    const yellow=models[1].m;
    yellow.material=yellow.userData.matchFinish;
    delete yellow.userData.matchFinish
   }
   const idling=guide&&!s.rollFrames;
   labelBlend=idling?step(labelBlend,1):s.rollFrames&&!reduced.matches?Math.max(0,1-s.rollTime/5):0;
   if(idling&&labelBlend<1)dirty=true;
   paint(models,s.rollPreview);
   let origins;
   if(s.rollFrames){
    origins=rollOrigins.get(s.rollFrames);
    if(!origins){origins=[];rollOrigins.set(s.rollFrames,origins)}
   }
   // While charging, the shaft moves but the rack usually stays fixed.
   // Check actual coordinates so a hand placement still updates its neighbours.
   const relight=!idling||staticCount!==s.balls.length||s.balls.some((b,i)=>{
    const model=models[i];
    return !model||model.n!==b.n||model.m.visible===!!b.out||!b.out&&(
     model.m.position.x!==b.x||model.m.position.z!==b.z||model.m.position.y!==radius||!!b.height||!!b.drop)
   });
   staticCount=idling?s.balls.length:0;
   s.balls.forEach(({x,z,out,n,drop=0,height=0},i)=>{
    if(models[i]&&models[i].n!==n){
     const {m,sh}=models[i];scene.remove(m,sh);m.material.map?.dispose();m.material.dispose();sh.geometry.dispose();sh.material.dispose();models[i]=null;
    }
    const {m,sh}=models[i]??=ball(n);
    if(staging)m.userData.atRest??=m.quaternion.clone();
    else if(m.userData.atRest)delete m.userData.atRest;
    if(lag&&i===1&&!carom&&!m.userData.matchFinish){
     if(!lagBall){
      lagBall=new T.MeshStandardMaterial({color:0xffbc00,roughness:.278});
      finishLight.coatBall(lagBall,0)
     }
     m.userData.matchFinish=m.material;m.material=lagBall
    }
    if(software)m.geometry=scale<1?movingSphere:sphere;
    m.visible=sh.visible=!out;
    if(origins&&(!origins[i]||origins[i].n!==n))origins[i]={n,q:m.quaternion.clone()};
    if(out)return;
    const dx=x-m.position.x,dz=z-m.position.z,d=Math.hypot(dx,dz);
    if(origins){
     rollDelta.fromArray(tapeRoll(s.rollFrames,i,s.rollTime,s.rollWorld,radius,i===(s.cue||0)?s.rollSpin:null)).normalize();
     m.quaternion.copy(origins[i].q).premultiply(rollDelta)
    }else if(m.position.y&&d>.0001&&d<10)m.rotateOnWorldAxis(rollAxis.set(dz,0,-dx).normalize(),d/radius);
    m.scale.setScalar(radius/R*(1-drop*.31));m.position.set(x,radius+height-drop*1.62,z);sh.visible=drop<.24;
    if(relight)finishLight.nearby(m.material.userData.surface,s.balls,i,radius,colors);
    const stray=(.14*radius+height)/95;
    sh.position.set(x-stray*keyLight.position.x,.03,z-stray*keyLight.position.z);
    const contactShadow=ballShadow(height,drop);
    sh.material.opacity=contactShadow.opacity;
    sh.scale.setScalar(contactShadow.scale*radius/R)
   });
   models.forEach(({m,sh},i)=>{if(i>=s.balls.length)m.visible=sh.visible=false});
   for(let i=0;i<highlights.length;i++){
    const b=s.focus?.markers[i],m=highlights[i];
    m.visible=!!b&&!s.gapView;
    if(b)m.position.set(b.x,.13,b.z)
   }
   zone.visible=!!s.missionZone;
   if(zone.visible){const [x,z,r]=s.missionZone;zone.position.set(x,.065,z);zone.scale.setScalar(r)}
   missionMarker.visible=!s.shotView&&!!s.missionPocket&&s.winner===null;
   if(missionMarker.visible)missionMarker.position.set(s.missionPocket[0],.62,s.missionPocket[1]);
   secondMarker.visible=missionMarker.visible&&!!s.secondPocket;
   if(secondMarker.visible)secondMarker.position.set(s.secondPocket[0],.62,s.secondPocket[1]);
   arcLine.visible=false;
   const follow=s.follow;
   obstruction.visible=!!(guide&&s.block);
   if(obstruction.visible)obstruction.position.set(s.block.x,.19,s.block.z);
   stick.visible=guide||stroke!==null||!!follow;
   ring.visible=lines[0].visible=guide;lines[1].visible=lines[2].visible=false;
   if(stick.visible){
    const tip=tipPose(follow?.origin??s.balls[s.cue||0],follow?.angle??a,follow?.contact??contact,s.embedded);
    const d=shaftDir.set(tip.dx,tip.dy,tip.dz);
    const back=s.block?.withdraw??((follow?.gap??stroke??(1.53+p*9+(s.feather||0)))-1.06);
    stick.position.set(tip.x,tip.h,tip.z).addScaledVector(d,back);
    stick.quaternion.setFromUnitVectors(up,d);
    for(const part of woodParts){
     part.material.opacity=s.block?.83:follow?.opacity??1;
     part.castShadow=castShadows&&part.material.opacity>.63
    }
   }
   finishLight.sync(city,stick,shaftDir,s.block?.83:follow?.opacity??1,labelBlend,1-.33*level,reflections,sky.windowUV);
   const motion=chargeClock(s);
   fibre(stick,shaftDir,s,litPools,litAmount,motion);
   if(guide&&s.block){
    // Give the player an orientation cue but never draw a playable trajectory
    // or a real shaft through an object ball.
    const c=s.balls[s.cue||0],dx=Math.sin(a),dz=-Math.cos(a);
    ring.visible=false;
    lines[0].material.color.setHex(0xff8166);
    line(lines[0],c.x+dx*1.24,c.z+dz*1.24,c.x+dx*4.1,c.z+dz*4.1)
   }else if(guide){
    const c=s.balls[s.cue||0],{q,object,cue,stop,path}=aimed;
    const end=!s.online&&stop||q;
    ring.material.color.set(end===q?0xfffdf0:0xffb34a);
    lines[0].material.color.set(end===q?0xfff5df:0xffbf6a);
    ring.position.set(end.x,R+(end.h||0),end.z);
    if(path){
     lines[0].visible=false;arcLine.visible=true;
     path.forEach(({x,h,z},i)=>arcPoints.setXYZ(i,x,R+h,z));
     arcGeometry.setDrawRange(0,path.length);arcPoints.needsUpdate=true
    }else line(lines[0],c.x,c.z,end.x,end.z);
    if(object){lines[1].visible=true;line(lines[1],...object)}
    if(cue){lines[2].visible=true;line(lines[2],...cue)}
   }
   cueEffects(s,camera,motion);
   if(s.flightReplay&&!s.gapView&&!guide&&s.rollFrames){
    const j=(s.cue||0)*3,i=Math.floor(s.rollTime);
    const begin=Math.max(0,i-22),end=Math.min(s.rollFrames.length-1,i+5);
    let count=0;
    for(let k=begin;k<=end;k++){
     const f=s.rollFrames[k];
     if(s.rollWorld?!f[j+2]:f[j+2])break;
     arcPoints.setXYZ(count++,s.rollWorld?f[j]/10-25:f[j],R+(f.height||0),s.rollWorld?f[j+1]/10-50:f[j+1])
    }
    arcLine.visible=count>1&&(s.focus||!reduced.matches);
    arcGeometry.setDrawRange(0,count);arcPoints.needsUpdate=true
   }
   if(actor)actor.visible=footprint.visible=false;
   // Queue programs together before the first draw. Alternating shader
   // setup and drawing can stall once per material on a cold context.
   if(preparePrograms){
    preparePrograms=false;
    renderer.compile(scene,camera)
   }
   if(s.arrivalProgress!=null&&s.arrivalProgress<1){
    // Pull back from the actual cue ball to the user's own camera and framing.
    const u=s.arrivalProgress,v=1-u,c=s.balls[s.cue||0];
    const yawEnd=Math.atan2(camera.position.x-look.x,camera.position.z-look.z);
    const angle=yawEnd-.81*v;
    const radius=12*Math.pow(Math.hypot(camera.position.x-look.x,camera.position.z-look.z)/12,u);
    const pan=u*u*u;
    const x=c.x+(look.x-c.x)*pan,z=c.z+(look.z-c.z)*pan;
    broadcast.aspect=camera.aspect;broadcast.zoom=camera.zoom**u;
    // Match the cue diameter of the portrait film, including on short, wide screens.
    const openingFov=2*Math.atan(Math.tan(16*Math.PI/180)/Math.min(1,camera.aspect*16/9))*180/Math.PI;
    broadcast.fov=openingFov*v+camera.fov*u;broadcast.updateProjectionMatrix();
    broadcast.projectionMatrix.elements[8]=camera.projectionMatrix.elements[8]*u;
    broadcast.projectionMatrix.elements[9]=camera.projectionMatrix.elements[9]*u;
    broadcast.position.set(x+Math.sin(angle)*radius,5*Math.pow(camera.position.y/5,u),z+Math.cos(angle)*radius);
    broadcast.lookAt(x,R*v+look.y*u,z);broadcast.updateMatrixWorld();
    // Follow the cue in screen space while changing depth and bearing.
    projected.set(c.x,R,c.z).project(camera);
    const destX=projected.x*u,destY=projected.y*u;
    projected.set(c.x,R,c.z).project(broadcast);
    broadcast.projectionMatrix.elements[8]+=projected.x-destX;
    broadcast.projectionMatrix.elements[9]+=projected.y-destY;
    broadcast.projectionMatrixInverse.copy(broadcast.projectionMatrix).invert();
    renderer.render(scene,broadcast)
   }else if(s.closing&&!reduced.matches){
    const view=closingView(camera,look,s.closing);
    broadcast.aspect=camera.aspect;broadcast.zoom=view.zoom;broadcast.fov=view.fov;
    broadcast.updateProjectionMatrix();
    broadcast.projectionMatrix.elements[8]=view.dx;broadcast.projectionMatrix.elements[9]=view.dy;
    broadcast.projectionMatrixInverse.copy(broadcast.projectionMatrix).invert();
    broadcast.position.set(view.x,view.y,view.z);broadcast.lookAt(view.tx,view.ty,view.tz);
    renderer.render(scene,broadcast)
   }else if(s.opening){
    walkOn(s.opening)
   }else if(s.stage){
    props.shot(s,camera,broadcast);
    renderer.render(scene,broadcast)
   }else if(s.gapView){
    trackCamera(camera,broadcast,s.gapView,s.embedded?1.1:R);
    renderer.render(scene,broadcast)
   }else if(s.shotView?.kind==='jump'){
    jumpLens(broadcast,camera.aspect,s.shotView,s.balls[s.shotView.ci]);
    renderer.render(scene,broadcast)
   }else if(s.shotView){
    const {x,z,bearing,cut,phase=.5,flight}=s.shotView;
    const side=flight&&cut===0;
    const back=bearing+Math.PI+(side?Math.PI/2:cut===0?.34:cut===1?-1.16:1.7);
    const scale=Math.max(1,.70/camera.aspect),reach=side?23/Math.min(1,camera.aspect):[19+7*phase,37-6*phase,13-9*phase][cut]*scale;
    broadcast.aspect=camera.aspect;broadcast.zoom=1;broadcast.fov=39;broadcast.updateProjectionMatrix();
    broadcast.position.set(x+Math.sin(back)*reach,side?5.5*scale:[8+8*phase,25-4*phase,40+8*phase][cut]*scale,z+Math.cos(back)*reach);
    broadcast.lookAt(x,side?2:.8,z);renderer.render(scene,broadcast)
   }else if(s.kick&&!reduced.matches){
    const m=camera.projectionMatrix.elements,offset=m[9];
    // A two- to three-pixel impulse on a phone. Keep the stored view intact.
    m[9]+=s.kick*Math.min(.013,15/innerHeight);
    try{renderer.render(scene,camera)}finally{m[9]=offset}
   }else renderer.render(scene,camera)
   // Use the displayed shot for sound and screen effects without moving the aim camera.
   const focus=s.gapView||s.shotView;
   lens=focus?broadcast:camera;
   // Only the rendered near miss, never the pocket or a highlight cut.
   audioClose=s.gapView?.kind==='gap'?s.gapView.blend:0;
   centerX=focus?focus.x*(focus.blend??1):0;
   centerZ=focus?focus.z*(focus.blend??1):0;
   art(s.tricks?.[0]??s.wake,(x,z)=>{
    const p=projected.set(x,R,z).project(lens);
    const sx=(1+p.x)*innerWidth/2,sy=(1-p.y)*innerHeight/2;
    const depth=-projected.set(x,R,z).applyMatrix4(lens.matrixWorldInverse).z;
    return [sx,sy,R*innerHeight*lens.projectionMatrix.elements[5]/(2*Math.max(1,depth))]
   })
  }
 }
}

// Travel along the flight line without touching the aim camera. A fixed
// perpendicular bearing keeps the landing and the clearance readable.
export function jumpLens(lens,aspect,view,cue){
 const {x,z,ux,uz,height}=view;
 const along=((cue.x-x)*ux+(cue.z-z)*uz)*.72;
 const cx=x+ux*along,cz=z+uz*along,cy=1.12+height*.42;
 const reach=Math.max(16,19/aspect,(height+3.6)*2.2);
 lens.aspect=aspect;lens.fov=39;lens.zoom=1;lens.updateProjectionMatrix();
 lens.position.set(cx-uz*reach,cy+reach*.135,cz+ux*reach);
 lens.lookAt(cx,cy,cz);lens.updateMatrixWorld()
}

// Limit the impulse to two CSS pixels on the overhead table.
function overheadKick(s,height,manual,reduced){
 if(!s.kick||manual||reduced||s.shotView||s.opening||s.arrivalProgress!=null)return 0;
 return Math.max(-2,Math.min(2,s.kick*Math.min(.004*height,3)))
}
export function overhead(canvas,carom){
 const art=pocketArt(canvas);
 const g=canvas.getContext('2d'),bg=document.createElement('canvas');
 const markers=flatMarkers(T),pullClock=chargeMotion();
 const el=id=>document.getElementById(id);
 canvas.setAttribute('aria-label','2D 당구대');
 el('cueView').textContent='샷 방향';
 el('panel').querySelector('b').textContent='OJJUDA　/　2D';
 const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
 let reel=null,restAngle=0;
 let w,h,dpr,ox,oy,base,z=1,rot=0,px=0,py=0,day='night',dirty=true;
 let plate=null,stamp=null;
 const source=deckArt(repaint);
 function repaint(){
  const g=bg.getContext('2d');
  floorPlan(g,day,bg.width,source(day));stamp=null;dirty=true
 }
 function fit(){
  w=innerWidth;h=innerHeight;
  if(!w||!h)return;
  dpr=Math.min(devicePixelRatio,2,Math.sqrt(2400000/(w*h)));
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  const side=sideControls(w,h);
  const top=side?6:document.querySelector('header').getBoundingClientRect().bottom+6;
  const bottom=side?h-6:document.querySelector('footer').getBoundingClientRect().top-6;
  const width=side?w-210:w-12,height=bottom-top;
  ox=w/2;oy=(top+bottom)/2;restAngle=rot=width>height?Math.PI/2:0;
  base=Math.max(.5,rot?Math.min(width/112,height/62):Math.min(width/62,height/112));
  z=1;px=py=0;dirty=true;
  bg.width=bg.height=1024;
  repaint()
 }
 fit();addEventListener('resize',fit);
 let wood='#edc386';
 function point(x,y){
  const a=(x-ox-px)/(base*z),b=(y-oy-py)/(base*z);
  return {x:a*Math.cos(rot)+b*Math.sin(rot),z:b*Math.cos(rot)-a*Math.sin(rot)}
 }
 function focus(next,x,y){
  z=next;px=-base*z*(x*Math.cos(rot)-y*Math.sin(rot));
  py=-base*z*(x*Math.sin(rot)+y*Math.cos(rot));dirty=true
 }
 function circle(x,y,r,c){g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,tau);g.fill()}
 function line(x,y,u,v,width,c){
  g.strokeStyle=c;g.lineWidth=width;g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke()
 }
 // Keep one full-resolution copy for a fixed overhead shot. Moving
 // cameras and cushion deformations always use the original drawing.
 function surface(s,kick){
  const fixed=s.rollFrames&&!s.shotView&&!s.opening&&s.arrivalProgress==null&&!s.marks?.length;
  const key=fixed?[base,z,rot,px,py,s.missionPocket,s.secondPocket,s.missionZone].join('|'):null;
  if(key&&key===stamp&&!plate.isContextLost?.()){
   g.save();g.resetTransform();g.drawImage(plate.canvas,0,kick*dpr);g.restore();
   return
  }
  g.drawImage(bg,-150,-150,300,300);
  g.fillStyle='#372420';g.beginPath();g.roundRect(-30,-55,60,110,3);g.fill();
  g.strokeStyle='#d9ac69';g.lineWidth=.22;g.stroke();
  g.fillStyle=carom?'#163d63':'#07433b';g.fillRect(-27,-52,54,104);
  const cloth=g.createRadialGradient(0,-8,2,0,0,58);
  cloth.addColorStop(0,carom?'#4396ca':'#168c73');cloth.addColorStop(1,carom?'#1a527d':'#08513e');
  g.fillStyle=cloth;g.fillRect(-25,-50,50,100);flatCushion(g,s.marks,cloth);
  for(const sign of [-1,1]){
   for(let k=-3;k<=3;k++)if(k||carom)circle(sign*28.4,k*12.5,.31,'ivory');
   for(let k=-1;k<=1;k++)circle(k*12.5,sign*53.5,.31,'ivory')
  }
  if(!carom)for(const [x,y] of holes){
   const goal=[s.missionPocket,s.secondPocket].some(p=>p?.[0]===x&&p[1]===y);
   circle(x,y,2.96,goal?'#ffdc53':'#ad8752');circle(x,y,goal?2.34:2.7,'#080e12')
  }
  if(s.missionZone){
   const [x,y,r]=s.missionZone;
   g.beginPath();g.arc(x,y,r,0,tau);g.strokeStyle='#72ecff';g.lineWidth=.22;g.stroke();
  }
  if(kick||!key||g.isContextLost?.())return;
  if(!plate){
   plate=document.createElement('canvas').getContext('2d');
   if(!plate)return;
   plate.canvas.addEventListener('contextlost',()=>{stamp=null});
   plate.canvas.addEventListener('contextrestored',()=>{stamp=null;dirty=true})
  }
  if(plate.isContextLost?.())return;
  if(plate.canvas.width!==canvas.width)plate.canvas.width=canvas.width;
  if(plate.canvas.height!==canvas.height)plate.canvas.height=canvas.height;
  plate.globalCompositeOperation='copy';plate.drawImage(canvas,0,0);stamp=key
 }
 return {
  clearEffect:()=>art(null),flat:true,eye:()=>false,point,zoomLevel:()=>z,angles:()=>[Math.round(rot*360/tau),90],
  cueOffset:({x,z:y})=>[100*((ox+px+base*z*(x*Math.cos(rot)-y*Math.sin(rot)))/w-.5),
    100*((oy+py+base*z*(x*Math.sin(rot)+y*Math.cos(rot)))/h-.5)],
  audioDepth:(x,y)=>reel?-((x-reel.x)*reel.sin+(y-reel.z)*reel.cos):-(x*Math.sin(rot)+y*Math.cos(rot)),
  audioPan(x,y){
   const offset=reel?reel.ratio*((x-reel.x)*reel.cos-(y-reel.z)*reel.sin):px+base*z*(x*Math.cos(rot)-y*Math.sin(rot));
   return Math.max(-.9,Math.min(.9,2*offset/w))
  },
  finishCue(i){wood=['#edc386','#66edd4','#d5a6ff','#ffcf49'][i];dirty=true},
  venue(next){
   day=hallKey(next);
   repaint()
  },focus,home(){focus(1,0,0)},
  preset(mode,a,c){fit();if(mode==='cue'){rot=-a;focus(2,c.x,c.z)}},
  orbit(dx){const c=point(ox,oy);rot+=dx*.007;focus(z,c.x,c.z)},
  zoom(f,x,y,dx,dy){
   const next=Math.max(1,Math.min(6,z*f)),r=next/z;
   px=r*px+(1-r)*(x-ox)+dx;py=r*py+(1-r)*(y-oy)+dy;z=next;
   if(z===1)px=py=0;dirty=true;return z
  },
  draw(s,a,p,guide,changed,stroke,contact=[0,0]){
   if(!dirty&&!changed)return;dirty=false;
   const motion=pullClock(s);
   g.setTransform(dpr,0,0,dpr,0,0);g.fillStyle='#08121b';g.fillRect(0,0,w,h);
   reel=null;
   const view=s.shotView;
   if(view?.kind==='jump'){
    // Project the original heights onto the vertical plane of flight.
    const {x,z,ux,uz,ci,other,height}=view,ball=s.balls[ci],r=s.embedded?1.1:R;
    const along=(a,b)=>(a-x)*ux+(b-z)*uz,pan=along(ball.x,ball.z)*.72;
    const ratio=Math.min((sideControls(w,h)?w-208:w)/14,h/(height+7));
    g.drawImage(bg,0,0,w,h);
    reel={x:x+pan*ux,z:z+pan*uz,ratio,cos:ux,sin:-uz};
    art(null);
    g.translate(ox-pan*ratio,oy+(height*.42+r)*ratio);g.scale(ratio,ratio);
    const left=pan-w/ratio,width=2*w/ratio;
    const band=(top,bottom,stops)=>{
     const paint=g.createLinearGradient(0,top,0,bottom);
     for(const [at,color] of stops)paint.addColorStop(at,color);
     g.fillStyle=paint;g.fillRect(left,top,width,bottom-top)
    };
    band(0,h/ratio,[[0,'#1a2430'],[.36,'#101925'],[1,'#050b11']]);
    band(0,1.16,[[0,carom?'#619eca':'#39b497'],[.12,carom?'#317bb3':'#1f896e'],[.8,carom?'#18446a':'#135447'],[1,'#081d27']]);
    line(left,0,left+width,0,.048,'#bdede3');
    band(1.16,3.7,[[0,'#301c16'],[.025,'#d6a66d'],[.07,'#704233'],[.32,'#452820'],[.79,'#2c1616'],[.95,'#17151a'],[1,'#070b11']]);
    for(const z of [1.45,3.25])line(left,z,left+width,z,.03,'#ae754b');
    for(let i=-3;i<=3;i++){
     const dx=i*6;
     if(Math.abs(dx-pan)>w/ratio)continue;
     g.save();g.translate(dx,2.35);g.scale(1.55,1);g.rotate(Math.PI/4);
     g.fillStyle='#bf925f';g.fillRect(-.16,-.16,.32,.32);
     g.fillStyle='#43261c';g.fillRect(-.09,-.09,.18,.18);g.restore()
    }
    for(const j of [other,ci]){
     const b=s.balls[j],dx=along(b.x,b.z),lift=b.height||0;
     g.save();g.translate(dx,.035);g.scale(1+lift*.1,.14);
     const shadow=g.createRadialGradient(0,0,0,0,0,1.5);
     shadow.addColorStop(0,'#031916d9');shadow.addColorStop(1,'#03191600');
     g.globalAlpha=1/(1+lift);circle(0,0,1.5,shadow);g.restore()
    }
    g.save();g.strokeStyle='#ffdd91b0';g.lineWidth=.05;g.setLineDash([.25,.24]);g.beginPath();
    const k=ci*3;
    for(let i=view.begin;i<=view.finish;i++){
     const f=s.rollFrames[i];
     const a=s.rollWorld?f[k]/10-25:f[k],b=s.rollWorld?f[k+1]/10-50:f[k+1];
     g.lineTo(along(a,b),-r-(f.height||0))
    }
    g.stroke();g.restore();
    for(const j of [other,ci]){
     const b=s.balls[j],dx=along(b.x,b.z),dy=-r-(b.height||0);
     const f=g.createRadialGradient(dx-.36,dy-.45,.07,dx,dy,r);
     f.addColorStop(0,'#ffffff');f.addColorStop(.32,carom?(b.n===0?'ivory':b.n===1?'#ffbd27':'#cf3234'):colors[b.n>8?b.n-8:b.n]);
     f.addColorStop(.72,b.n?'#362646':'#c2c9ba');f.addColorStop(1,'#303336');
     circle(dx,dy,r,f);
     if(!carom&&b.n){
      if(b.n>8){g.save();g.clip();g.fillStyle='ivory';g.fillRect(dx-r,dy-r,r*2,.46);g.fillRect(dx-r,dy+r-.46,r*2,.46);g.restore()}
      circle(dx,dy,.58,'ivory');g.fillStyle='#12161b';g.font='bold .8px Arial';g.textAlign='center';g.fillText(b.n,dx,dy+.27)
     }
    }
    return
   }
   // Translate the cloth and its balls together for this draw only.
   // The cached surface, pointer conversion and saved aim stay at rest.
   const kick=overheadKick(s,h,z!==1||rot!==restAngle||px!==0||py!==0,reduced?.matches);
   const rotation=view?[Math.PI+view.bearing,view.bearing+.5,view.bearing-Math.PI/2][view.cut]:rot;
   if(s.arrivalProgress!=null&&s.arrivalProgress<1){
    const u=s.arrivalProgress,v=1-u,c=s.balls[s.cue||0];
    const ratio=(base*z)**u*(Math.min(w,h)/7)**v;
    const sx=ox+px+base*z*(c.x*Math.cos(rot)-c.z*Math.sin(rot));
    const sy=oy+py+base*z*(c.x*Math.sin(rot)+c.z*Math.cos(rot));
    g.translate(sx*u+w*.5*v,sy*u+h*.5*v);
    g.scale(ratio,ratio);g.rotate(rot-.46*v);g.translate(-c.x,-c.z)
   }else if(s.opening){
    const {travel:u}=s.opening;
    const ratio=base*z*(1-u)+w*.022*u;
    g.translate(ox+px*(1-u),(oy+py)*(1-u)+h*.57*u+ratio*50*.21*u);
    g.scale(ratio,ratio*(1-.79*u));g.rotate(rot*(1-u)-.14*u*(1-u)*4)
   }else if(view){
    const u=view.phase??.5;
    const ratio=Math.min(w,h)/[19+4*u,41-7*u,46+8*u][view.cut];
    reel={x:view.x,z:view.z,ratio,sin:Math.sin(rotation),cos:Math.cos(rotation)};
    g.translate(ox,oy);g.scale(ratio,ratio);g.rotate(rotation);g.translate(-view.x,-view.z)
   }else{g.translate(ox+px,oy+py+kick);g.scale(base*z,base*z);g.rotate(rot)}
   art(s.tricks?.[0]??s.wake,(x,z)=>{
    const m=g.getTransform();
    return [(m.a*x+m.c*z+m.e)/dpr,(m.b*x+m.d*z+m.f)/dpr,Math.hypot(m.a,m.b)*R/dpr]
   });
   surface(s,kick);
   if(s.focus)s.focus.markers.forEach((b,i)=>{
    g.beginPath();g.arc(b.x,b.z,1.5,0,tau);g.lineWidth=.25;
    g.strokeStyle=i?'#7cefff':'#ffcd63';g.stroke()
   });
   if(s.trace)for(let k=0;k<s.trace[0].length;k+=3){
    g.beginPath();g.setLineDash([.8,.55]);g.strokeStyle=k===6?'#8ac0ff':k?'#ffde86':'#ffffffa0';g.lineWidth=.12;
    for(const f of s.trace){if(f[k+2])break;g.lineTo(f[k],f[k+1])}
    g.stroke();g.setLineDash([])
   }
   const c=s.balls[s.cue||0];
   if(guide&&s.block){
    g.save();g.beginPath();g.arc(s.block.x,s.block.z,1.5,0,tau);
    g.strokeStyle='#ff705d';g.lineWidth=.27;g.stroke();
    const dx=Math.sin(a),dz=-Math.cos(a);
    line(c.x+dx*1.24,c.z+dz*1.24,c.x+dx*4.1,c.z+dz*4.1,.16,'#ff8166');
    g.restore()
   }else if(guide){
    const {q,object,cue,stop,path}=previewGuide(s,a,contact,p),end=!s.online&&stop||q;
    if(path){
     g.beginPath();g.moveTo(c.x,c.z);for(const point of path)g.lineTo(point.x,point.z);
     g.lineWidth=.14;g.strokeStyle='#ffdf93';g.stroke()
    }else line(c.x,c.z,end.x,end.z,.12,end===q?'#ffffeb':'#ffbf6a');
    g.beginPath();g.arc(end.x,end.z,R,0,tau);g.stroke();
    if(object)line(...object,.14,'#ffdc66');
    if(cue)line(...cue,.14,'#a4f5fc')
   }
   if(guide||stroke!=null||s.follow){
    // Project the 3D tip and shaft onto the cloth, including raised cues.
    const f=s.follow,tip=tipPose(f?.origin??c,f?.angle??a,f?.contact??contact,s.embedded);
    const gap=s.block?.withdraw??((f?.gap??stroke??(1.53+p*9+(s.feather||0)))-1.06);
    const x=tip.x+tip.dx*gap,y=tip.z+tip.dz*gap;
    const u=x+tip.dx*30,v=y+tip.dz*30;
    g.save();g.lineCap='round';g.globalAlpha=f?.opacity??1;
    if(motion)flatCharge(g,x,y,tip,s,motion);
    // Canvas adds a round cap in front of the path. Start at its
    // projected centre so it doesn't extend past the 3D leather.
    const cx=x+tip.dx*leather,cz=y+tip.dz*leather;
    line(cx+.1,cz+.12,u+.1,v+.12,.68,'#001e273f');
    line(x+tip.dx*.55,y+tip.dz*.55,u,v,.54,wood);
    line(cx,cz,x+tip.dx*.55,y+tip.dz*.55,2*leather,'#638ca9');g.restore()
   }
   const ballOrigin=b=>{
    g.translate(b.x,b.z);
    if(s.opening){const u=s.opening.travel;g.rotate(-rot*(1-u)+.14*u*(1-u)*4);g.scale(1,1/(1-.79*u));g.translate(0,-.78*u)}
   };
   // Draw every shadow before any ball. A shadow cannot rotate with the
   // painted label or darken a neighboring ball that was drawn first.
   for(const b of s.balls){
    if(b.out)continue;
    const cast=ballShadow(b.height,b.drop);
    if(!cast.visible)continue;
    g.save();ballOrigin(b);g.translate(cast.x,cast.z);
    g.scale(cast.scale,cast.scale);g.globalAlpha=cast.opacity;
    const f=g.createRadialGradient(0,0,0,0,0,2.2);
    f.addColorStop(0,'#000f16ef');f.addColorStop(.27,'#000f16c0');f.addColorStop(.53,'#000f1669');f.addColorStop(1,'#00000000');
    circle(0,0,2.2,f);g.restore()
   }
   const ballRadius=s.embedded?1.1:R;
   for(let j=0;j<s.balls.length;j++){
    const b=s.balls[j];
    if(b.out)continue;
    g.save();ballOrigin(b);
    // Jump height is screen-up, independently of the label's roll angle.
    g.rotate(-rotation);g.translate(0,-(b.height||0)*.26);g.rotate(b.roll||0);
    const size=ballRadius/R*(1-(b.drop||0)*.94);g.scale(size,size);
    circle(0,0,R,carom?['ivory','#ffc840','#db2724','#db2724'][b.n]:colors[b.n>8?b.n-8:b.n]);
    g.clip();
    if(!carom&&b.n>8){g.fillStyle='ivory';g.fillRect(-R,-R,2*R,.48);g.fillRect(-R,.64,2*R,.48)}
    if(s.stage?.name!=='lag'&&!carom&&b.n){circle(0,0,.64,'ivory');g.fillStyle='#111';g.font='bold 1px Arial';g.textAlign='center';g.fillText(b.n,0,.35)}
    if(!b.n||(carom||s.stage?.name==='lag')&&b.n===1){
     const turn=s.rollFrames&&tapeRoll(s.rollFrames,j,s.rollTime,s.rollWorld,ballRadius,j===(s.cue||0)?s.rollSpin:null);
     markers(g,b.n,s.rollFrames,turn,R,rotation,s.rollPreview)
    }
    // Keep the overhead lamp stationary while the painted stripe rolls.
    if(b.roll)g.rotate(-b.roll);
    const light=g.createRadialGradient(-.4,-.48,0,0,0,R);
    light.addColorStop(0,'#ffffffbb');light.addColorStop(.25,'#ffffff00');light.addColorStop(.68,'#00000000');light.addColorStop(1,'#00000072');
    circle(0,0,R,light);
    if(b.drop)circle(0,0,R,'rgba(0,5,12,'+b.drop+')');
    g.restore()
   }
   if(s.stage){
    flatRack(g,s);
    g.save();g.setTransform(dpr,0,0,dpr,0,0);
    if(s.opening){
     const {art,pose,progress}=s.opening;
     const height=Math.min(h*.79,w*1.32)*(.90+.10*progress),width=height*.75;
     g.drawImage(art,pose%4*384,pose<4?0:512,384,512,w*(.5-(1-progress)*.11)-width/2,(h-height)*.30,width,height)
    }
    flatCeremony(g,s,w,h);g.restore()
   }
   if(s.chalk)flatStrike(g,s.chalk,rotation);
   if(s.marks?.length||s.streak||s.turnback){
    g.save();g.globalCompositeOperation='lighter';g.lineCap='round';
    const strokeMark=(x,z,y,a,len,width,color,alpha)=>{
     const dx=Math.cos(a)*len/2,dz=Math.sin(a)*len/2;
     g.globalAlpha=alpha;
     line(x-dx,z-dz,x+dx,z+dz,width,'#'+color.toString(16).padStart(6,'0'))
    };
    paintContacts(s.marks||[],strokeMark,true);
    paintImpulse(s.streak,s.turnback,strokeMark,true);
    g.restore()
   }
   for(const {x,z,q,ember,cold,energy} of s.flares||[]){
    if(ember){
     const r=2.4*ember,f=g.createRadialGradient(x,z,0,x,z,r);
     f.addColorStop(0,cold?'#399affaa':'#ff4c06bb');f.addColorStop(1,cold?'#399aff00':'#ff4c0600');
     g.save();g.globalCompositeOperation='lighter';circle(x,z,r,f);g.restore();continue
    }
    const r=energy?(1.4+2.1*q)*energy:2.5+q*4,f=g.createRadialGradient(x,z,0,x,z,r);
    f.addColorStop(0,'#fff9cc');f.addColorStop(.25,'#ffae4bb5');f.addColorStop(1,'#ff700000');
    g.save();g.globalAlpha=energy?(.42+.48*energy)*(1-q)**2:1-q;g.globalCompositeOperation='lighter';circle(x,z,r,f);g.restore()
   }
   for(const p of s.particles||[]){
    g.save();g.translate(p.x,p.z);g.rotate(p.angle);g.scale(p.size,p.size);
    if(p.flame){
     const f=g.createRadialGradient(0,0,0,0,0,1);
     f.addColorStop(0,'#ffffbb');f.addColorStop(.36,'#ff9e15');f.addColorStop(1,'#ff390000');
     g.rotate(.25*Math.sin(p.x+p.z));g.scale(1.35,.69);circle(0,0,1,f);g.restore();continue
    }
    g.fillStyle=tint(p);
    if(!p.n){g.shadowColor=p.light>2?'#58caff':'#ff8d26';g.shadowBlur=4}
    const w=p.n?.32:.13;
    g.beginPath();g.moveTo(p.n?-.56:-1.2,0);g.lineTo(0,-w);
    g.lineTo(.66,0);g.lineTo(-.18,w);g.closePath();g.fill();g.restore()
   }
  }
 }
}
