import {gust} from './panorama.mjs?v=3';
// Positions are measured in each backplate's 960 x 540 design space.
// No step below reads or advances the table simulation.
const {sin,cos,PI,abs,pow,max,min}=Math;
const fract=x=>x-Math.floor(x),tau=PI*2;
const rand=i=>fract(sin(i*163.841+41.631)*7493.142);
const clamp=x=>max(0,min(1,x));
function disc(g,x,y,r,c){
 g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,tau);g.fill()
}
function line(g,x,y,u,v,c,d){
 g.lineWidth=d;g.strokeStyle=c;g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke()
}
function halo(g,x,y,r,c,a=1){
 const grad=g.createRadialGradient(x,y,0,x,y,r);
 grad.addColorStop(0,c);grad.addColorStop(.38,c+'70');grad.addColorStop(.79,c+'11');grad.addColorStop(1,c+'00');
 const was=g.globalAlpha;g.globalAlpha*=clamp(a);g.fillStyle=grad;g.fillRect(x-r,y-r,2*r,2*r);g.globalAlpha=was
}
function glint(g,x,y,k){
 if(k<.025)return;
 const a=g.globalAlpha;
 g.globalAlpha*=k;halo(g,x,y,12,'#ffdf8d',.55);
 line(g,x-k*6,y,x+k*6,y,'#ffe9ab',1);
 line(g,x,y-k*8,x,y+k*8,'#fff9d7',1.4);
 disc(g,x,y,1.5,'#fff');g.globalAlpha=a
}
function traffic(g,t,x,X,y,Y){
 for(let i=0;i<24;i++){
  let a=fract(rand(i)+t*(.018+.02*rand(i+7))),side=i%2?1:-1;
  if(side<0)a=1-a;
  const u=x+(X-x)*a,v=y+(Y-y)*a+(side<0?3:0),colour=side>0?'#ffe9b9':'#ff5939';
  line(g,u-side*4,v,u,v,colour,1.8);
  if(i%3===1)halo(g,u,v,6,colour,.62)
 }
}
function skyline(g,t){
 g.save();g.scale(1,.34);
 for(let i=0;i<5;i++){
  const x=fract(.21*i+t*.005)*1380-210;
  halo(g,x,(100+20*i+sin(i*1.1)*28)/.34,214,'#f1b7c9',.14)
 }
 g.restore();
 traffic(g,t,0,960,341,339);
 for(let i=0;i<68;i++){
  const x=955*rand(i),y=302+rand(i+90)*31;
  g.globalAlpha=pow(clamp(.47+.53*sin(t*(.33+rand(i))+i)),3);
  g.fillStyle=i%3?'#ffd29a':'#c3eeff';g.fillRect(x,y,2.4,2.4)
 }
 g.globalAlpha=1;
 for(const [x,y] of [[136,213],[786,259],[136,229]])halo(g,x,y,6,'#ff6432',pow(max(0,cos(t*3.5)),4));
 water(g,t,355,488,154,false)
}
function water(g,t,top,x,range,sun){
 for(let i=0;i<68;i++){
  const y=rand(i+10),v=top+154*y,wide=y*11+2;
  const u=(i%3?x+(rand(i*13)-.5)*range:rand(i*11)*960)+sin(i+t)*wide;
  g.globalAlpha=clamp(.29+.32*sin(t*(2.4-y)+rand(i*7)*tau))*(1-y*.84);
  g.fillStyle=sun?'#fff5cd':i%3?'#ffd598':'#8bbce5';g.fillRect(u,v,wide,1+2*y)
 }
 g.globalAlpha=1
}
function leaf(g,x,y,angle,d,c){
 g.save();g.translate(x,y);g.rotate(angle);g.scale(d,d);
 g.fillStyle=c;g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(9,-6,20,0);g.quadraticCurveTo(8,5,0,0);g.fill();g.restore()
}
function lake(g,t){
 water(g,t,316,257,149,true);
 halo(g,259,163,84,'#fff0b2',.225+.063*sin(t*.9));
 for(let i=0;i<5;i++){
  const x=fract(t/52+.34)*1200-40-i*21,y=183+abs(i-2)*11+sin(t*.86+i)*3;
  const wing=sin(t*5+i)*5;
  g.lineWidth=1.8;g.strokeStyle='#1f323caa';g.beginPath();g.moveTo(x-9,y+wing);
  g.quadraticCurveTo(x-3,y-3,x,y+1.5);g.quadraticCurveTo(x+4,y-3,x+9,y+wing);g.stroke()
 }
 for(let i=0;i<8;i++){
  const a=fract(t/(20+i)+rand(i)),x=816-396*a+37*sin(a*8+i),y=a*439-6;
  g.globalAlpha=clamp(min(1,(1-a)*5));
  leaf(g,x,y,1.4+1.7*sin(a*19+i),(.7+.32*cos(i*2))*abs(sin(a*5+i)),i%3?'#577631':'#ccb758')
 }
 g.globalAlpha=1
}
// Soft volumetric beams. The falloff is elliptical at every depth.
function beam(g,x,y,width,length,angle,c,alpha){
 g.save();g.translate(x,y);g.rotate(angle);g.scale(width,length);
 halo(g,0,0,1,c,alpha);g.restore()
}
function arena(g,t){
 for(let i=0;i<3;i++){
  const x=196+i*288,k=.32*sin(.39*t+i*1.63);
  beam(g,x,64,82,172,k,'#ffdda2',.30);
  beam(g,x,0,34,96,k,'#fffad2',.35)
 }
 // An occasional phone moves just behind the brass rail.
 for(const [i,x,y] of [[0,155,65],[1,362,71],[2,708,69],[3,835,60]]){
  const beat=cos(t*.63+i*2.17);
  if(beat<.3)continue;
  g.save();g.translate(x+sin(t+i)*3,y-8*beat);
  g.rotate(.064*sin(t*2+i));g.globalAlpha=clamp((beat-.3)*5);
  g.fillStyle='#19181b';g.fillRect(-9,-3,18,6);
  g.fillStyle='#9fc6da';g.fillRect(-7,-2,14,4);
  g.scale(1,.39);halo(g,0,-5,34,'#cdeeff',pow(beat,24)*.78);g.restore()
 }
 // Camera on the near side of the rail, panning across the cloth.
 const x=217+31*sin(t*.42),y=101+1.2*cos(t);
 g.save();g.translate(x,y);g.scale(.85,.34);
 line(g,0,0,-28,68,'#262a2f',6);line(g,0,0,26,69,'#0d1117',6);line(g,0,0,-3,71,'#161921',6);
 line(g,0,0,-29,68,'#837858',1.5);
 g.rotate(-.1+.08*sin(t*.9));
 g.fillStyle='#10151a';g.fillRect(-25,-34,47,42);g.fillRect(-17,-39,17,5);
 g.fillStyle='#2f3841';g.fillRect(-22,-31,39,3);g.fillRect(-33,-25,9,17);
 line(g,-25,2,-49,14,'#0a0d12',4);
 const d=18+sin(t*.55)*9;
 g.fillStyle='#30363b';g.fillRect(19,-24,d,22);g.fillStyle='#131822';g.fillRect(19+d,-26,10,26);
 g.fillStyle='#111820';g.fillRect(27+d,-31,10,35);disc(g,34+d,-13,6,'#51737d');
 disc(g,-14,-21,3,'#ff4d31');g.restore()
}
function hearth(g,t,x,y,s){
 const flame=1+.08*sin(t*3.6)+.04*cos(t*9);
 g.save();g.translate(x,y);g.scale(s,s);g.globalCompositeOperation='lighter';
 halo(g,0,-12,134,'#f79039',.12+.033*cos(t*3)+.022*sin(t*8));
 for(let i=0;i<11;i++){
  const X=(rand(i)-.5)*53,h=(13+rand(i+3)*22)*flame+7*cos(t*8+i),drift=7*sin(t*4+i);
  g.globalAlpha=.25+.1*cos(t*3+i);g.fillStyle=i%2?'#ff8c19':'#ffec76';
  g.beginPath();g.moveTo(X-4,0);g.bezierCurveTo(X-12,-16,X+drift*2,-12,X+drift,-h);
  g.bezierCurveTo(X+7,-13,X+9,-6,X+4,0);g.fill()
 }
 g.globalAlpha=1;
 for(let i=0;i<8;i++){
  const p=fract(t*.38+rand(i));
  disc(g,(rand(i+3)-.5)*50+sin(t+i)*3,-p*42,1.32*(1-p),'#ffe685')
 }
 g.restore()
}
function hotel(g,t){
 hearth(g,t,246,372,1);
 for(let i=0;i<30;i++){
  const a=rand(i)*2-1;
  glint(g,480+115*a,14+(1-abs(a))*(25+rand(i+11)*57),pow(max(0,sin(t*1.32+i)),11))
 }
 // Separate foreground hems hang from the tiebacks.
 for(const x of [500,704,923]){
  const u=sin(t*1.18+x)*5+1.8*sin(t*2.4+x),y=304;
  const velvet=g.createLinearGradient(x-20,0,x+17,0);
  for(const [z,c] of [[0,'#320710'],[.28,'#75202c'],[.45,'#41111a'],[.82,'#641923'],[1,'#270b13']])velvet.addColorStop(z,c);
  g.fillStyle=velvet;g.beginPath();g.moveTo(x-6,y);g.quadraticCurveTo(x-9,y+43,x-18+u,y+87);
  g.quadraticCurveTo(x+u,y+95,x+17+u,y+87);g.quadraticCurveTo(x+8,y+45,x+5,y);g.fill();
  line(g,x,y+1,x+u*.4,y+23,'#e5b768',2.5)
 }
}
function roof(g,t){
 const a=fract(t/38+.22),x=1070*a-37,y=166-a*89;
 if(x>239){
  g.save();g.translate(x,y);g.rotate(-.084);
  line(g,-12,0,12,0,'#dedfee',2.3);line(g,-8,-4,-4,0,'#91abcf',1.7);
  line(g,-3,-4,2,0,'#dbecff',1.6);line(g,-4,5,1,0,'#edffff',2);
  halo(g,12,0,8,'#f3ffff',.65);halo(g,-9,-3,7,'#ff4d47',pow(max(0,cos(t*3.88)),4));g.restore()
 }
 for(let i=0;i<12;i++){
  const u=40+i*11;
  leaf(g,u,112-3*i,1.1+sin(i+t*1.6)*.21,.72+.4*abs(cos(i)),i%3?'#3e5918':'#85852e')
 }
 traffic(g,t,120,412,316,309);
 for(const [u,v] of [[845,450],[896,440]])halo(g,u,v,43,'#ffa236',.22+.07*sin(t*3.1+u));
 for(let i=0;i<8;i++){
  const p=fract(t*.094+rand(i)),s=650-810*p;
  if(s>226)continue;
  leaf(g,s,138+32*sin(5*p+i)+p*78,8*p+cos(i),.44+.28*sin(9*p),'#a29442')
 }
}

// Orthographic ray / sphere intersections are invariant. Cache longitude,
// latitude, sun and atmosphere once. Only the spin changes per frame.
export function planetGrid(d,n){
 const pixels=[],u=[],v=[],light=[],rim=[];
 for(let j=0;j<d;j++)for(let i=0;i<d;i++){
  const x=(2*i+1)/d-1,y=1-(2*j+1)/d,z2=1-x*x-y*y;
  if(z2<=0)continue;
  const z=Math.sqrt(z2),k=clamp(.69*x+.62*y+.37*z);
  pixels.push((j*d+i)*4);
  u.push(Math.floor(n*(.5+Math.atan2(x,z)/tau)));
  v.push(Math.floor(n/2*(.5-Math.asin(y)/PI))*n);
  light.push(.04+1.07*pow(k,.65));
  rim.push((.14+.86*k)*pow(1-z,2.7))
 }
 return {pixel:new Uint32Array(pixels),u:new Uint16Array(u),v:new Uint32Array(v),light:new Float32Array(light),rim:new Float32Array(rim)}
}
let globe,earth;
export function loadPlanet(ready){
 if(globe||typeof Image==='undefined')return;
 if(!earth){
  earth=new Image();earth.decoding='async';
  earth.onload=()=>{
   if(!earth.naturalWidth)return;
   const map=document.createElement('canvas'),n=1024,d=204;
   map.width=n;map.height=n/2;
   const g=map.getContext('2d');
   g.drawImage(earth,0,0,n,n/2);
   const tex=g.getImageData(0,0,n,n/2).data;
   map.width=map.height=d;
   const frame=g.createImageData(d,d),p=frame.data;
   const {pixel,u,v,light,rim}=planetGrid(d,n);
   let last=-1;
   globe=t=>{
    const offset=Math.floor(fract(t/102+.273)*n);
    if(last!==offset){
     for(let i=0;i<pixel.length;i++){
      const a=pixel[i],m=4*(v[i]+((u[i]+offset)&(n-1))),c=light[i],b=rim[i];
      p[a]=tex[m]*c+123*b;
      p[a+1]=tex[m+1]*c+173*b+3;
      p[a+2]=tex[m+2]*c+248*b+14;
      p[a+3]=255
     }
     g.putImageData(frame,0,0);last=offset
    }
    return map
   };
   earth=null
  };
  earth.onerror=()=>{earth=null};
  earth.src='./earth.webp?v=1'
 }
 if(ready)earth.addEventListener('load',ready,{once:true})
}
function orbit(g,t,frame){
 for(let i=0;i<122;i++){
  const x=130+693*rand(i+11),y=446*rand(i*7);
  g.globalAlpha=.54+.42*sin(i+t*(.7+rand(i+7)));
  disc(g,x,y,.4+rand(i)*.83,i%3?'#b7ddff':'#fff5b5')
 }
 g.globalAlpha=1;
 const u=fract((t+2)/14);
 if(u<.15){
  const a=u/.15,x=720-a*291,y=64+a*142;
  g.globalAlpha=sin(a*PI)*.88;
  const c=g.createLinearGradient(x,y,x+92,y-45);
  c.addColorStop(0,'#fff');c.addColorStop(1,'#96d4ff00');
  line(g,x,y,x+92,y-45,c,1.9);halo(g,x,y,8,'#dbf4ff',.8);g.globalAlpha=1
 }
 const wide=frame.world,x=wide?396:350,y=wide?181:232,r=wide?78:111;
 g.save();g.translate(x,y);g.rotate(.39);g.scale(r/122,r/122);
 const air=g.createRadialGradient(0,0,120,0,0,145);
 air.addColorStop(0,'#61bbffbc');air.addColorStop(.23,'#3084f458');air.addColorStop(1,'#004bff00');
 disc(g,0,0,145,air);
 if(globe)g.drawImage(globe(t),-122,-122,244,244);
 else{
  const shade=g.createRadialGradient(68,-51,0,0,0,122);
  shade.addColorStop(0,'#7abbef');shade.addColorStop(.46,'#18518b');shade.addColorStop(.98,'#031123');shade.addColorStop(1,'#265179');
  disc(g,0,0,122,shade)
 }
 g.lineWidth=2;g.strokeStyle='#88edff';g.beginPath();g.arc(0,0,122,-1.84,.28);g.stroke();
 g.restore()
}
function reef(g,t){
 g.save();g.beginPath();g.rect(0,0,960,521);g.clip();
 // Caustic shafts rotate by a few degrees with surface waves.
 for(let i=0;i<4;i++){
  const x=168+i*50+8*sin(t*.67+i);
  beam(g,x,66,14+i*7,208,-.41+.06*cos(t+i),'#d5fdff',.24+.023*i)
 }
 g.save();g.translate(1110-fract(t/46+.4)*1280,174+10*sin(t*.48));
 g.scale(1+.06*sin(t),1);
 g.fillStyle='#06294789';g.beginPath();g.moveTo(-78,-1);
 g.bezierCurveTo(-74,-10,-41,-14,-22,-13);g.lineTo(1,-36);g.lineTo(4,-13);
 const tail=95+12*sin(t*2);
 g.quadraticCurveTo(46,-9,70,-3);g.lineTo(tail,-34);g.lineTo(83,-1);g.lineTo(tail-4,18);g.lineTo(69,5);
 g.lineTo(-4,12);g.lineTo(6,28);g.lineTo(-33,11);g.quadraticCurveTo(-68,11,-78,-1);g.fill();g.restore();
 for(let i=0;i<30;i++){
  const z=rand(i*13),x=fract(t*.035+.1*(rand(i)-.5)+.145+z*.16)*1090-60,y=262+99*(rand(i+3)-.5)+23*sin(t*.71+z*9);
  g.save();g.translate(x,y);g.scale(.4+.79*z,.33+.46*z);
  g.fillStyle=z>.5?'#91cacecc':'#114b65cc';g.beginPath();g.moveTo(10,0);
  g.quadraticCurveTo(4,-8,-8,-1);g.lineTo(-11-4*sin(t*8+i),-6);g.lineTo(-12-4*sin(t*8+i),6);
  g.lineTo(-8,1);g.quadraticCurveTo(5,7,10,0);g.fill();
  disc(g,6,0,1.12,'#192e40');g.restore()
 }
 for(let i=0;i<3;i++){
  const k=sin(t*2.45+i),x=289+176*i+21*cos(t*.43+i),y=462-370*fract(t/(38-i*3)+i*.29+.22)+6*k;
  g.save();g.translate(x,y);g.scale(.57+.24*i,.57+.24*i);
  g.globalAlpha=.74*clamp((y-86)/68)*clamp((456-y)/43);
  halo(g,0,0,43,'#8affef',.4);g.fillStyle='#c1fff384';
  g.beginPath();g.ellipse(0,0,19+k*4,18-k*4,0,PI,tau);g.fill();
  for(let j=-3;j<=3;j++){
   g.beginPath();g.moveTo(j*5,0);g.bezierCurveTo(j*4+10*k,13,j*6-sin(t*2+i)*10,19,j*3+cos(t*1.6+i)*7,32+cos(j)*10);
   g.lineWidth=1.3;g.strokeStyle='#a3fff397';g.stroke()
  }
  g.restore()
 }
 g.restore()
}
function rain(g,t){
 for(let i=0;i<99;i++){
  const p=fract(t/(4+rand(i)*15)+rand(i*13)),x=934*rand(i+4)+8*sin(3*p+i)+3*sin(40*p),y=625*p-39;
  const r=1+rand(i*53)*2.3;
  line(g,x,y,x+1,y-r*max(1,8*sin(i+t)),'#bfeaff45',r*.41);
  disc(g,x,y,r,'#061b3399');disc(g,x-.6,y-1,r*.42,'#e5f7ffc9')
 }
 // A single soft, slow flash confined to the cloud layer.
 const a=fract((t+8)/16);
 if(a>.1)return;
 const c=sin(a*10*PI);
 g.save();g.globalAlpha=c*c*.52;halo(g,572,122,190,'#deebff',.8);
 g.beginPath();g.moveTo(610,65);
 for(const [x,y] of [[584,126],[601,126],[551,190],[566,188],[514,283],[551,201],[538,205],[589,135],[576,137]])g.lineTo(x,y);
 g.fillStyle='#edfaff';g.fill();g.restore()
}
function lodge(g,t){
 // Clip flakes to the glass, including the uprights and mullion.
 g.save();g.beginPath();
 for(const [x,X,y,Y] of [[48,219,132,366],[250,320,147,361],[337,482,159,354],[499,610,172,347],[624,664,179,345]]){
  g.rect(x,y+8,X-x,Y-y-11)
 }
 g.clip();
 for(let i=0;i<178;i++){
  const z=rand(i),x=50+rand(i*9)*604+11*sin(t*.71+i),y=130+242*fract(t*(.07+z*.12)+rand(i+4));
  g.globalAlpha=.21+z*.66;disc(g,x,y,.65+1.16*z,'#f4fbff')
 }
 g.restore();hearth(g,t,831,322,1.55);
 halo(g,809,392,150,'#fc9833',.12+.042*sin(t*5))
}
export const bellTime=t=>Math.sin(tau*(t-.45)/18);
function courtyard(g,t){
 for(let j=0;j<3;j++){
  const x=132+j*19,k=8*sin(t*1.52+j*.45)+5*cos(t*.65);
  g.beginPath();g.moveTo(x,342);g.quadraticCurveTo(x+9,230,x+32+k,92);
  g.lineWidth=4.5;g.strokeStyle=j%2?'#436115':'#677629';g.stroke();
  for(let i=0;i<21;i++){
   const u=rand(i+j*19),a=.6*sin(t*1.42+u*5)+.4*cos(i);
   leaf(g,x+(k+31)*u,278-178*u,a+(i%2?0:PI),1+rand(i),['#40541a','#778627','#5f7824'][i%3])
  }
 }
 for(const side of [1,-1]){
 const strike=gust(t,side)*side;
 g.save();g.translate(side>0?307.2:652.8,117);g.rotate(.085*bellTime(t)*side+.02*sin(t*2)+.084*strike);
 line(g,0,0,0,83,'#4d2817',1.5);
 const brass=g.createLinearGradient(-15,0,15,0);
 for(const [n,c] of [[0,'#2f3325'],[.38,'#e2b864'],[.77,'#785224'],[1,'#291e1c']])brass.addColorStop(n,c);
 g.fillStyle=brass;g.beginPath();g.moveTo(-16,58);g.quadraticCurveTo(-7,50,-9,38);g.bezierCurveTo(-8,23,8,23,9,38);
 g.quadraticCurveTo(7,50,16,58);g.fill();g.translate(12*strike,0);disc(g,0,63,4,'#644626');
 g.translate(0,82);g.rotate(.38*sin(1.45*t)*side+.31*strike);g.fillStyle=brass;
 g.beginPath();g.ellipse(0,6,12,6,0,0,tau);g.fill();g.beginPath();g.moveTo(9,6);g.lineTo(18,-2);g.lineTo(18,13);g.fill();
 g.restore()
 }
 for(let i=0;i<26;i++){
  const u=fract(t/(12+rand(i)*6)+rand(i*8)),x=731+189*(rand(i+1)-.5)-405*u+25*cos(18*u+i);
  const y=70+sin(i)*31+381*u;
  g.globalAlpha=clamp(10*min(u,1-u));leaf(g,x,y,1.7*sin(i+u*12)+u*8,.17+.38*abs(cos(i+u*13)),i%2?'#fff4f4':'#ffd6e5')
 }
 g.globalAlpha=1
}
const paint={night:skyline,lake,grand:arena,hotel,roof,orbit,abyss:reef,rain,lodge,hanok:courtyard};
export function environment(g,key,t,rect){
 const {x,y,width,height,w,h}=rect;
 const W=g.canvas.width,H=g.canvas.height;
 g.save();g.setTransform(W/w,0,0,H/h,0,0);g.clearRect(0,0,w,h);
 g.translate(x,y);g.scale(width/960,height/540);
 paint[key](g,t,rect);g.restore()
}
