// A painted folding screen behind the procession. Everything except the
// falling petals, lanterns and fireworks is painted once per performance.
import {ramp,mix,rnd,sides} from './scene-math.mjs?v=20270102-jg28';

const {PI,sin,cos,pow,exp,max,min}=Math;
const tau=2*PI;
export function paper(canvas){
 // Small pictures benefit from software rasterization on first use.
 // Dense mobile canvases need GPU compositing for overlapping bursts.
 const ctx=canvas.getContext('2d',{willReadFrequently:canvas.width<712});
 ctx.setTransform(canvas.width/356,0,0,canvas.height/394,0,0);
 return ctx;
}
function rect(c,x,y,w,h,fill){
 c.fillStyle=fill;c.fillRect(x,y,w,h);
}
function stroke(c,a,b,x,y,color,w=.5){
 c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.moveTo(a,b);c.lineTo(x,y);c.stroke();
}
function wash(c,stops){
 const paint=c.createLinearGradient(0,0,0,394);
 for(const [offset,color] of stops)paint.addColorStop(offset,color);
 return paint;
}
function disc(c,x,y,r,color){
 c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,tau);c.fill();
}
export function glow(c,x,y,r,ink){
 const g=c.createRadialGradient(x,y,0,x,y,r);
 g.addColorStop(0,ink+'fa');g.addColorStop(.16,ink+'87');g.addColorStop(.49,ink+'35');g.addColorStop(1,ink+'00');
 rect(c,x-r,y-r,2*r,2*r,g);
}
function lantern(c,x,y,s){
 c.save();c.translate(x,y);c.scale(s,s);
 glow(c,0,0,10,'#ff8e30');
 c.fillStyle='#ff9939';c.beginPath();c.ellipse(0,0,2.08,2.76,0,0,tau);c.fill();
 rect(c,-1.43,-2.98,2.86,.58,'#7c3920');rect(c,-1.37,2.55,2.74,.62,'#7c3920');
 rect(c,-.24,3.12,.48,1.89,'#ffb84a');
 rect(c,-1.24,-1.71,2.48,3.62,'#fff3a5');c.restore();
}

function gate(c,x,y,s,night,levels=2){
 c.save();c.translate(x,y);c.scale(s,s);
 const roof=night?'#151329':'#502f43',edge=night?'#9e7271':'#efb57c';
 const frame=night?'#532136':'#784141';
 function tier(size){
  c.save();c.scale(size,size);
  rect(c,-27,-13,54,13,frame);
  for(let i=-2;i<=2;i++){
   rect(c,i*10-3.81,-10.5,7.62,9.8,roof);
   for(let j=-2;j<=2;j++)rect(c,i*10+j*1.44-.44,-7.7,.88,5.2,night?'#ffba63':'#d78c59');
   rect(c,i*10-3.87,-5,7.74,.58,roof);
  }
  for(const yy of [-1.24,-10.7,-12.5])rect(c,-28,yy,56,.77,'#b05d38');
  for(let k=-6;k<=6;k++){
   rect(c,4.9*k-1.32,-14.6,2.64,3.05,'#341d30');
   rect(c,4.9*k-.77,-13.11,1.54,.92,edge);
  }
  c.fillStyle=roof;c.strokeStyle=edge;c.lineWidth=.45;
  c.beginPath();c.moveTo(-43,-20.9);
  c.bezierCurveTo(-33,-17.9,-30,-18.7,-18,-26);
  c.quadraticCurveTo(0,-24.4,18,-26);
  c.bezierCurveTo(30,-18.7,33,-17.9,43,-20.9);
  c.bezierCurveTo(35,-11.1,-35,-11.1,-43,-20.9);c.fill();c.stroke();
  for(let k=-14;k<=14;k++){
   const z=k/14;
   stroke(c,k*1.32,-24.2-z*z,k*2.6,-14.72-3.31*z*z,night?'#37263e':'#714356',.6);
  }
  for(const side of sides){
   c.beginPath();c.moveTo(0,-25);c.quadraticCurveTo(side*20,-24.85,side*22,-27.9);
   c.lineWidth=1.35;c.stroke();
   for(let i=0;i<4;i++)disc(c,side*(24+i*3),-24+i*1.42,1-i*.11,roof);
   stroke(c,side*38.1,-18.3,side*43.1,-22.23,roof,1.2);
   if(night)lantern(c,side*28,-9,.78);
  }
  rect(c,-5,-13.62,10,4.95,'#271728');
  for(let k=-1;k<=1;k++)rect(c,k*2.2-.59,-12.21,1.27,2.02,edge);
  c.restore();
 }
 rect(c,-37,0,74,11,night?'#221b35':'#834f50');
 for(const i of [-1,0,1]){
  rect(c,i*20-5,6,10,5,roof);disc(c,i*20,6,5,roof);
  if(night)glow(c,i*20,10,12,'#f48247');
 }
 tier(1);
 if(levels>1){c.translate(0,-12.5);tier(.804)}
 c.restore();
}

function ridge(c,k,night){
 const shades=night?['#a15f71','#724566','#453258','#251d3b']:['#e49376','#cb7974','#95536a','#5f4058'];
 c.fillStyle=shades[k];c.beginPath();c.moveTo(0,250);
 for(let x=0;x<=356;x++){
  const u=x*.026+k*2.51;
  const edge=23*sin(u)+5*sin(u*3.7)+2*sin(u*7.31)+1.5*rnd(x+k*356);
  const y=160+16*k+28*sin(x*PI/356)+edge*(1-k*.107);
  c.lineTo(x,y);
 }
 c.lineTo(356,250);c.fill();
}

function tiles(c,night){
 const top=232;
 const paint=night?
  [[.58,'#38263e'],[.655,'#543248'],[.77,'#34273b'],[1,'#080c1f']]:
  [[.58,'#edb280'],[.67,'#d28565'],[.792,'#ab6459'],[1,'#3f2133']];
 rect(c,0,top,356,394-top,wash(c,paint));
 const shade=night?'#1010218f':'#6734488e';
 for(let i=-20;i<=20;i++)stroke(c,178+11*i,top,178+78*i,396,shade,.68);
 for(let z=0;z<165;z=1.3*z+3){
  stroke(c,0,top+z,356,top+z,shade,.64);
  stroke(c,0,top+z+.72,356,top+z+.72,'#ffdb9c4c',.46);
 }
 for(let i=0;i<1480;i++){
  const y=top+145*rnd(282+i),pos=(y-top)/145;
  const x=rnd(i*9.83)*357;
  const distance=min(...[32,92,178,264,324].map(a=>Math.abs(a-x)));
  if(distance<1+19*pos+rnd(i)*4){
   c.globalAlpha=(1-pos)*rnd(i+8)*.58;
   rect(c,x,y,(1+14*pos)*rnd(i+42),.25+.9*pos,night?'#ff8c4f':'#ffde88');
  }
 }
 c.globalAlpha=1;
}

export function courtyard(canvas,night){
 const c=paper(canvas);
 rect(c,0,0,356,394,wash(c,night?[
  [0,'#060e27'],[.21,'#102445'],[.36,'#444270'],[.524,'#b96a68'],[.61,'#ffbc69']
 ]:[
  [0,'#202444'],[.17,'#704766'],[.331,'#e4837c'],[.47,'#ffca84'],[.585,'#fff3ae']
 ]));
 c.save();c.globalCompositeOperation='screen';
 for(let i=1;i<=230;i++){
  const r=rnd(i*7.4);
  const x=rnd(i*56.01)*356,y=13+123*rnd(i*14.33);
  c.globalAlpha=(.13+.81*r)*(night?.79:.38);
  if(r>.963)glow(c,x,y,3.66,'#ffce78');
  disc(c,x,y,.125+r*.546,'#fff4d9');
 }
 c.restore();
 for(let i=0;i<67;i++){
  const y=102+103*rnd(i*2.883);
  c.fillStyle=night?'#ffdba608':'#ffda9717';
  c.beginPath();c.ellipse(356*rnd(i),y,6+rnd(i*1.58)*53,.5+2.34*rnd(i*6.04),-.04,0,tau);c.fill();
 }
 for(let i=0;i<4;i++){
  ridge(c,i,night);
  if(i===0&&!night){
   glow(c,242,143,116,'#ffe286');disc(c,242,143,24.8,'#fff8bd');
  }
 }
 for(let i=-1;i<=1;i++)gate(c,178+122*i,216,i===0?1.34:.75,night);
 rect(c,0,223,356,10,night?'#221a30':'#7a4350');
 for(let i=0;i<72;i++)rect(c,i*5,220,4.1,5,night?'#221a30':'#7a4350');
 for(const x of [0,92,264,356])gate(c,x,227,.65,night,1);
 tiles(c,night);
 rect(c,0,212,356,55,wash(c,[[.535,'#ffce7900'],[.587,night?'#ff99523d':'#ffde7c8f'],[.68,'#ffc57700']]));
 for(const s of sides){
  for(let i=0;i<7;i++){
   const x=178+s*(44+i*10.43),y=231+i*1.34;
   stroke(c,x,y,x,y-13,'#532234',.92);
   lantern(c,x,y-11,.61);
  }
  for(const [distance,y,scale] of [[146,248,1],[176,272,1.49]]){
   const x=178+s*distance;
   rect(c,x-4*scale,y-2,8*scale,2,'#362234');
   rect(c,x-2*scale,y-27*scale,4*scale,25*scale,'#342239');
   rect(c,x-4*scale,y-25*scale,8*scale,12*scale,'#dfa16b');
   for(const side of sides)rect(c,x+side*4*scale-1,y-25*scale,2,12*scale,'#592738');
   rect(c,x-6*scale,y-27*scale,12*scale,2*scale,'#352135');
   lantern(c,x,y-19*scale,1.97*scale);
  }
 }
 const edge=c.createRadialGradient(178,210,88,178,196,258);
 edge.addColorStop(0,'#0b091a00');edge.addColorStop(1,'#110b29a8');
 rect(c,0,0,356,394,edge);
 rect(c,0,305,356,89,wash(c,[[.774,'#130e1c00'],[1,'#120d1cba']]));
}

export function glint(c,x,y,r,color='#fff5b8'){
 if(r<.14)return;
 c.save();c.translate(x,y);glow(c,0,0,r*1.8,'#ffb945');
 c.fillStyle=color;c.beginPath();
 for(let j=0;j<8;j++){
  const u=r*(j%2?.119:j%4?.76:1);
  c.lineTo(u*cos(j*.785398),u*sin(j*.785398));
 }
 c.fill();c.restore();
}

// Times are fractions of the complete performance, shared with the foley.
export const salvos=[
 [.161,55,88,42,'#ffb74f'],[.246,302,104,47,'#ff956e'],[.408,182,87,104,'#ffbc49'],
 [.493,65,67,65,'#ffcf64'],[.539,291,78,57,'#f67c62'],[.665,25,129,43,'#ffae59'],
 [.772,310,71,67,'#ffcf66'],[.817,52,74,59,'#ff7955']
];

function burst(c,t,[at,x,y,r,ink]){
 const age=(t-at)*7.8;
 if(age<-.59||age>1.86)return;
 c.save();c.globalCompositeOperation='lighter';
 if(age<0){
  const f=ramp(age,-.59,.035);
  const px=x-14*(1-f)*sin(x),py=mix(221,y,f);
  const k=c.createLinearGradient(px,py,px,py+35);
  k.addColorStop(0,'#fff2a8f6');k.addColorStop(1,ink+'00');
  stroke(c,px,py,px,py+27,k,1);
  glint(c,px,py,3.44);
 }else{
  c.globalAlpha=exp(-age*5);
  glow(c,x,y,r*1.44,ink);glow(c,x,y,r*.74,'#fff8bd');
  for(let i=0;i<71;i++){
   const a=i*2.399963+at*6;
   const reach=r*(.43+.66*rnd(x+i*1.7));
   const duration=.686+1.16*rnd(i*7.1+y);
   if(age>=duration)continue;
   const tail=max(0,age-.046-.159*age);
   const head=(1-exp(-2.89*age))*reach,end=(1-exp(-2.89*tail))*reach;
   const dx=cos(a),dy=sin(a);
   const px=x+head*dx,py=y+head*dy+age*age*18;
   const decay=1-ramp(age,duration*.37,duration);
   c.globalAlpha=.73*decay;
   stroke(c,x+end*dx,y+end*dy+tail*tail*18,px,py,ink,.48+.77*decay);
   c.globalAlpha=decay*(.79+.205*sin(i+39*age));
   disc(c,px,py,.51+decay*.48,i%4?ink:'#fff5dd');
   if(i%7===1)glint(c,px,py,3.64*decay);
  }
 }
 c.restore();
}

function fall(c,t,night,blue){
 const colors=night?['#fff6a6','#ffb12d','#ffdf71',blue?'#95ddff':'#ff9272']:['#fff4da','#ffc9af','#ff9983'];
 const count=night?92:32;
 c.save();
 for(let i=1;i<=count;i++){
  const age=t-(night?.379:.227)-rnd(i*.816)*(night?.79:.667);
  if(age<0||age>.734)continue;
  const h=rnd(i*7.91),u=37*age+i;
  const y=-5+(night?774:543)*(1+h*.48)*age;
  const x=356*rnd(i)+19*sin(12*age+5*i)+age*(night?22:91);
  if(y>379||x>358||x<-4)continue;
  c.save();c.translate(x,y);c.rotate(i+age*9.4);
  c.globalAlpha=(.42+.43*h)*(1-ramp(y,307,377))*(1-.655*ramp(y,161,202)*(1-ramp(y,265,288)));
  if(night)rect(c,-1,-2,.47+2.77*Math.abs(sin(u)),3+h*2,colors[i%4]);
  else{
   c.fillStyle=colors[i%3];c.beginPath();c.ellipse(0,0,1.92+.96*sin(u),3.22+h,0,0,tau);c.fill();
  }
  c.restore();
 }
 c.restore();
}

function dawn(c,t){
 c.save();
 const rise=ramp(t,.255,.65);
 c.globalAlpha=.11+.366*rise;c.globalCompositeOperation='screen';
 glow(c,242,143,107,'#ffce73');
 c.globalAlpha=.41*rise;glow(c,232,147,55,'#ffe7af');
 c.globalCompositeOperation='source-over';
 c.globalAlpha=.58*rise;
 for(let i=0;i<7;i++){
  const x=t*173-36-i*8,y=174-t*57+sin(i*2)*4.8+i;
  const flap=sin(t*37+i)*2.12;
  for(const s of sides){
   c.strokeStyle='#573546';c.lineWidth=.68;
   c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+s*1.25,y-1.4,x+s*3.1,y-.3-flap);c.stroke();
  }
 }
 c.restore();
}

export function illuminate(c,t,up,side){
 if(up)for(const salvo of salvos)burst(c,t,salvo);
 else dawn(c,t);
 fall(c,t,up,side==='c');
}
