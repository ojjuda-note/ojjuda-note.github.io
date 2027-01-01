// Draw only the distant part of the room. All distances are fractions of
// the panorama, never table units. The ball shader samples the same still.
const {sin,cos,PI}=Math,turn=PI*2;
const frac=n=>n-Math.floor(n);
const rand=i=>frac(sin(i*137.71+4.31)*985.76);
export const halls=['night','lake','grand','roof','rain','orbit','abyss','lodge','hotel','hanok'];
export const hallName=id=>id===true?'lake':halls.includes(id)?id:'night';
const skies=['night','roof','rain'];
export const skyline=id=>skies.includes(id);
function tools(g,w,h){
 const band=h*(w>h?.31:.15);
 function grad(a,b,...colors){
  const f=g.createLinearGradient(0,a,0,b);
  colors.forEach((c,j)=>f.addColorStop(j/(colors.length-1),c));return f
 }
 function rect(x,y,a,b,c){g.fillStyle=c;g.fillRect(x,y,a,b)}
 function dot(x,y,a,b,c,angle=0){
  g.fillStyle=c;g.beginPath();g.ellipse(x,y,a,b,angle,0,turn);g.fill()
 }
 function glow(x,y,r,c){
  const f=g.createRadialGradient(x,y,0,x,y,r);
  f.addColorStop(0,c);f.addColorStop(1,c.slice(0,7)+'00');
  dot(x,y,r,r,f)
 }
 function line(x,y,X,Y,c,d=1){
  g.strokeStyle=c;g.lineWidth=d;g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.stroke()
 }
 function polygon(points,c){
  g.fillStyle=c;g.beginPath();for(const [x,y] of points)g.lineTo(x,y);g.closePath();g.fill()
 }
 return {band,grad,rect,dot,glow,line,polygon}
}
export function backdrop(g,w,h,id,original){
 const {band:b,grad,rect,dot,glow,line,polygon}=tools(g,w,h);
 g.save();
 if(skyline(id)){
  original.night(g,w,h);
  if(id==='rain'){
   rect(0,0,w,h,'#0d274183');
   for(let j=0;j<68;j++)glow(rand(j)*w,b*(.74+rand(j+30)*.62),b*rand(j+2)*.13,j%2?'#ffc1815d':'#92daff62');
   for(const x of [.055,.945])rect(w*x,0,w*.016,h,'#0e182a')
  }
  if(id==='roof'){
   rect(0,0,w,h,'#55295636');
   for(let j=0;j<11;j++)rect(w*j/10,b*.93,5,h*.2,'#0f111e');
   rect(0,b*.92,w,7,'#100f1b');rect(0,b*.92,w,2,'#efb884');
   for(let j=0;j<46;j++){
    const x=(j+.5)*w/46,y=b*(.51+.12*Math.sin(j*PI/23));
    line(x-w/46,y-1,x,y,'#332636',2);glow(x,y,16,'#ffc88699');dot(x,y,3,4,'#ffe9a2')
   }
  }
 }else if(id==='grand')original.grand(g,w,h);
 else if(id==='lake')original.lake(g,w,h);
 else if(id==='orbit'){
  rect(0,0,w,h,grad(0,h*.43,'#080d29','#1c2149','#080d1d'));
  for(let i=0;i<680;i++){
   const r=.5+rand(i+7)**6*2;
   dot(w*rand(i),h*rand(i+1)*.6,r,r,i%3?'#a2cbff':'#ffeabd')
  }
  const x=w*.56,y=b*.73,r=b*.6;
  glow(x,y,r*1.42,'#6fcdff9c');
  const globe=g.createRadialGradient(x+r*.48,y-r*.6,0,x,y,r);
  for(const [f,c] of [[0,'#98f0ff'],[.45,'#317cbb'],[.85,'#0e2958'],[.98,'#13356b'],[1,'#74e6ff']])globe.addColorStop(f,c);
  dot(x,y,r,r,globe);
  for(const side of [-1,1]){
   const edge=w*(side===1?1:0),d=-side*w;
   polygon([[edge,0],[edge+.18*d,0],[edge+.08*d,b*1.35],[edge+.08*d,h],[edge,h]],'#15233b');
   line(edge+.18*d,0,edge+.08*d,b*1.35,'#83dfff',6)
  }
 }else if(id==='abyss'){
  rect(0,0,w,h,grad(0,h*.55,'#3eafbb','#07547a','#082940','#031221'));
  for(let j=0;j<27;j++){
   const x=w*rand(j),d=w*(rand(j+1)*.09);
   polygon([[x,0],[x+d,0],[x-.15*w,b*2]],grad(0,b*2,'#abffff28','#b3ffff00'))
  }
  for(let j=0;j<400;j++){
   const r=rand(j+9)*2+.5;dot(rand(j)*w,rand(j+1)*h*.62,r,r,'#caffff4c')
  }
 }else if(id==='hotel'){
  rect(0,0,w,h,grad(0,h*.5,'#20182a','#75432a','#261423','#100f1c'));
  for(let j=0;j<9;j++){
   rect(w*j/8,0,6,h*.44,'#d49b6670');rect(w*j/8+7,0,4,h*.44,'#331c1d')
  }
  for(const k of [.27,.73]){
   const x=k*w;
   glow(x,b*.58,b*.5,'#ffb64183');line(x,0,x,b*.58,'#ffd282',3);
   for(let i=-9;i<=9;i++){
    const y=b*(.53+.16*cos(i*.26)),u=x+b*.053*i;
    line(u,b*.35,u,y,'#ffc47398',2);
    dot(u,y,4,8,'#fff6cd');glow(u,y,17,'#ffcc61b0')
   }
  }
 }else{
  const snow=id==='lodge';
  rect(0,0,w,h,grad(0,b*2,snow?'#233d68':'#5a6675',snow?'#dab2aa':'#ffd8a1','#132239'));
  glow(w*.28,b*.61,b*.4,'#fff3b1b0');dot(w*.28,b*.61,b*.11,b*.11,'#fff4ce');
  for(let j=0;snow&&j<25;j++){
   const x=w*rand(j),y=b*(.36+rand(j+30)*.62),size=b*rand(j+2)*.84;
   polygon([[x-size,b*1.5],[x,y],[x+size,b*1.5]],snow?'#34466a':'#364f54');
   polygon([[x,y],[x+.2*size,y+.2*(1.5*b-y)],[x+.045*size,y+.13*b],[x-.09*size,y+.19*b]],snow?'#fff0de':'#708775')
  }
  if(!snow)for(let k=0;k<4;k++){
   g.beginPath();g.moveTo(0,b*1.3);
   for(let i=0;i<=w;i+=2){
    const a=turn*i/w;g.lineTo(i,b*(.73+k*.11+.13*sin(2*a+k)+.07*cos(5*a-k)+.015*rand(i)))
   }
   g.lineTo(w,b*1.3);g.fillStyle=['#967978','#64717a','#395762','#23424b'][k];g.fill()
  }
  for(let j=0;j<65;j++){
   const x=w*rand(j),y=b*(.76+rand(j+21)*.5);
   for(let k=0;k<4;k++)polygon([[x,y+k*20],[x-18-k*6,y+k*20+45],[x+18+k*6,y+k*20+45]],snow?'#1d293d':'#163338')
  }
  if(!snow){
   for(let j=0;j<24;j++){
    const x=w*j/23;
    rect(x,0,7,b*.38,'#382024');rect(x,b*.36,7,b*.08,'#47847a')
   }
   rect(0,b*.31,w,8,'#55242a');rect(0,b*.35,w,5,'#cc9751')
  }
  for(let j=0;j<5;j++){
   const x=w*j/4;rect(x-9,0,18,h,'#2f1920');rect(x-7,0,3,h,'#9a6140')
  }
  rect(0,b,w,h,'#241622');rect(0,b,w,5,'#c68753')
 }
 if(id==='lodge'||id==='hotel'){
  rect(w*.42,b*.51,w*.16,b*.55,'#422731');rect(w*.437,b*.58,w*.126,b*.42,'#170f13');
  rect(w*.4,b*.49,w*.2,11,'#daa15c');glow(w*.5,b*.93,b*.5,'#f67021c4')
 }
 if(id!=='grand')rect(0,b*1.08,w,h,grad(b*1.08,b*2.08,'#09111e00','#0a142590','#09111e'));
 g.restore()
}

// Transparent strip covering just the horizon. Render at reduced resolution.
// The game clock controls the cadence, including a static pose in 2D.
// Two clappers under the eaves. A short gust pushes one to its rim.
// Both the painted pose and the one-shot sound use the idle panorama clock.
export function gust(t,side){
 const age=(t+33-(side>0?2.6:17.8))%33;
 return age<1.65?Math.cos(age*13)*Math.exp(-2.65*age):
  age>32.56?(.5+.5*Math.cos((33-age)*PI/.44)):0
}
export function windStrike(before,after){
 if(!(after>before)||after-before>.126)return;
 for(const side of [1,-1]){
  const at=side>0?2.6:17.8;
  if(Math.floor((before-at)/33)<Math.floor((after-at)/33))return side>0?.32:.68
 }
}
export function atmosphere(g,w,h,id,t){
 const {band:b,dot,line,rect,glow,polygon,grad}=tools(g,w,h);
 const xAt=(i,s)=>frac(i*.618+s)*w;
 g.save();
 if(skyline(id)){
  for(let j=0;j<5;j++){
   const x=xAt(j,t*.007),y=b*(.16+.085*j);
   dot(x,y,w*.19,b*.06,'#ffe4eb0d',-.05)
  }
  const road=b*.9;
  for(let j=0;j<16;j++){
   const x=xAt(j,t*(j%2?.029:-.046)),y=road+(j%2?1:-2);
   const c=j%2?'#ff6546':'#ffecbd';
   glow(x,y,6,c+'99');line(x,y,x+3,y,c,1.3);
   dot(x,b*(.73+rand(j)*.11),1.3,1,'rgba(255,222,159,'+(.44+.41*sin(j*15+t))+')')
  }
  if(id==='roof'){
   const x=xAt(2,t*.022),y=b*.46;
   polygon([[x-10,y-3],[x-6,y],[x,y],[x-3,y-4],[x+4,y],[x+11,y+1],[x+1,y+2],[x-6,y+5],[x-4,y+2],[x-8,y+1]],'#e7ded2');
   glow(x-8,y,3,'#ff5748');
   for(let j=0;j<6;j++){
    const a=t*1.2+j;dot(xAt(j,t*.09),b*(.58+.16*sin(a)),4,1.3,'#e29862',a)
   }
  }
  if(id==='rain'){
   for(let j=0;j<96;j++){
    const y=frac(rand(j)+t*(.18+.25*rand(j+13)))*b*1.8,x=rand(j+2)*w-y*.08;
    line(x,y,x+1,y-4-rand(j+8)*12,'#adcefa56',.8);dot(x,y,.9,1.3,'#e8f4ffb3')
   }
   const flash=Math.max(0,1-Math.abs(t%16-9)*1.7);
   if(flash)rect(0,0,w,b*1.7,grad(0,b*1.7,'rgba(189,214,255,'+flash*.13+')','#b8daff00'))
  }
 }else if(id==='lake'){
  for(let j=0;j<87;j++){
   const x=j%2?w*(.68+.14*(rand(j)-.5)):w*rand(j),a=t*1.7+j;
   const y=b*(.89+rand(j+1)*.65)+1.5*sin(a);
   dot(x+sin(a)*3,y,2+4*(1+cos(a)),.74,j%2?'#ffe7a09a':'#e7feff5c')
  }
  for(let j=0;j<4;j++){
   const x=w*frac(.33+.034*j+t*.028),y=b*(.57+.07*sin(j+t*.5)),f=sin(t*5+j)*3;
   for(const d of [-1,1])line(x,y,x+d*5,y-2+f,'#233047',1.4)
   dot(xAt(2*j,t*.023),b*(.83+.15*sin(t+j)),5,2,'#9b6234',t+j)
  }
 }else if(id==='grand'){
  for(const k of [.21,.79]){
   const x=k*w;
   polygon([[x,0],[x+sin(t*.37)*w*.17-42,b*1.6],[x+sin(t*.37)*w*.17+42,b*1.6]],grad(0,b*1.6,'#fff2ba34','#ffeab400'));
   const u=w*(k<.5?.12:.88),y=b*.87;
   for(const d of [-1,1])line(u,y,u+10*d,y+22,'#080912',2);
   g.save();g.translate(u,y);g.rotate(.1*sin(t));
   rect(-10,-10,20,10,'#101520');rect(-8,-8,9,4,'#496276');dot(7,-9,1.6,1.6,'#ff5746');
   const d=k<.5?1:-1;polygon([[9*d,-8],[16*d,-12],[16*d,0],[9*d,-2]],'#151727');g.restore()
  }
 }else if(id==='orbit'){
  const x=w*.56,y=b*.73,r=b*.6;
  g.save();g.beginPath();g.arc(x,y,r,0,turn);g.clip();
  for(let j=0;j<320;j++){
   const a=turn*rand(j)+t*(j%4?.09:.14),z=(rand(j+2)-.5)*1.83,k=Math.sqrt(1-z*z);
   if(cos(a)<=0||j%4&&sin(a*3-t*.27+z*4)+cos(z*6)<.51)continue;
   dot(x+r*k*sin(a),y+r*z,r*.113*cos(a),r*(j%4?.058:.017),j%4?'#79c39ecc':'#e4faff72',-.29)
  }
  g.restore();
  const q=frac(t*.12+.19)*5;
  if(q<1)line(w*(.14+.32*q),b*(.33+.48*q),w*(.09+.32*q),b*(.26+.48*q),'#c1f7ffae',1.5);
  for(let j=0;j<38;j++){
   const x=rand(j)*w,y=b*rand(j+1);
   if(Math.hypot(x-w*.56,y-b*.73)>r)glow(x,y,2.6+1.4*sin(j+t),'#e6ffffdc')
  }
 }else if(id==='abyss'){
  const x=xAt(2,-.019*t),y=b*(.57+.06*sin(t));
  polygon([[x-48,y],[x-30,y-6],[x-5,y-8],[x+6,y-24],[x+6,y-7],[x+33,y],[x+47,y-13],[x+41,y],[x+48,y+10],[x+32,y+3],[x,y+8],[x+4,y+16],[x-15,y+7]],'#06284473');
  for(let j=0;j<17;j++){
   const u=w*frac(t*.043+.55+.23*rand(j)),v=b*(.68+.23*rand(j+1)+.03*sin(t*2+j));
   dot(u,v,6,2.3,'#073654');polygon([[u-4,v],[u-9,v-3],[u-9,v+3]],'#073654')
  }
  for(const j of [0,1]){
   const u=w*(j?.82:.19)+8*sin(t+j),v=b*(.72+.09*cos(t+j*3));
   glow(u,v,24,'#8cddff79');dot(u,v,11+sin(t*3),7,'#afecff9c');
   for(let k=-3;k<=3;k++)line(u+2*k,v+1,u+3*k+3*sin(t+k),v+20+4*cos(k),'#ceffff8b')
  }
 }else if(id==='hanok'){
  for(const d of [-1,1]){
   const x=w*(d>0?.19:.8),end=x+sin(t*.79)*6;
   const cx=w*(d>0?.32:.68),cy=b*.58;
   line(cx,b*.3,cx,cy,'#522f25',1);
   polygon([[cx-6,cy+4],[cx-4,cy-3],[cx,cy-6],[cx+4,cy-3],[cx+6,cy+4]],'#346253');
   line(cx-6,cy+4,cx+6,cy+4,'#f4bd6c',1.2);
   const sway=sin(t*1.9+d)*2+gust(t,d)*d*7;
   line(cx,cy+4,cx+sway,cy+15,'#653729',.8);dot(cx+sway,cy+16,4,1.8,'#d87057',sway*.07);
   line(x,b*1.3,end,b*.21,'#264633',3);
   for(let j=0;j<12;j++)dot(end+d*8*sin(j),b*(.37+.06*j),12,2.1,'#31533f',sin(j+.32*t))
  }
  for(let j=0;j<16;j++)dot(xAt(j,.017*t),b*frac(rand(j)+.14*t),3.6,1.7,'#ffe1e0',t+j)
 }else{
  const mid=w*.5,base=b*.94;
  glow(mid,base,b*.44,'#ff691788');
  for(let j=0;j<10;j++){
   const x=mid+w*(j-4.5)*.009,a=4*t+j,tip=x+sin(a)*3;
   const height=b*(.12+.14*sin(j*13.5+a*.21)**2)*(1-.38*Math.abs(j-4.5)/4.5);
   polygon([[x-4,base],[x-5,base-height*.33],[tip,base-height],[x+4,base-height*.4],[x+3,base]],
    grad(base-height,base,'#ff5116','#ffb517','#fff4ad'));
   dot(x,base-height*.23,1.8,height*.2,'#fff1ae');
   dot(x+cos(a)*2,base-b*(.2+.14*frac(a*.11)),.74,.81,'#ffaf52')
  }
  for(const d of [-1,1]){
   line(mid+d*25,base+2,mid-d*15,base+6,'#371b17',5);
   line(mid+d*25,base,mid-d*15,base+4,'#e57531',1)
  }
  if(id==='lodge'){
   for(let j=0;j<86;j++){
    const x=xAt(j,t*.015)+sin(j+t)*4,y=b*frac(rand(j)+t*(.08+.13*rand(j+8)));
    if(y<b*.48||Math.abs(x-w*.5)>w*.1)dot(x,y,1.25,1.25,'#fffaf5c9')
   }
  }else for(const d of [-1,1]){
   for(let j=0;j<9;j++){
    const x=(d===1?0:w)+d*j*w*.016;
    polygon([[x,0],[x+d*w*.02,0],[x+sin(t+j)*3,b*1.37],[x-d*9,b*1.37]],j%2?'#6a2c38':'#411b30')
   }
   for(let j=0;j<9;j++)glow(w*((d===1?.27:.73)+.06*sin(j)),b*(.6+.08*cos(j)),5+3*sin(t*2+j),'#fffac6be')
  }
 }
 g.restore()
}

// One background draw, with a small transparent texture above the panorama.
// No additional animation loop, uploads of the full panorama or live physics.
export function horizon(T,scene){
 const still={value:null},overlay={value:null},uvBox={value:new T.Vector4()},shade={value:1},band={value:1};
 const material=new T.ShaderMaterial({
  depthWrite:false,depthTest:true,
  uniforms:{still,overlay,uvBox,shade,band},
  vertexShader:`
   varying vec2 pos;
   uniform vec4 uvBox;
   void main(){
    pos=uv*uvBox.zw+uvBox.xy;
    gl_Position=vec4(position.xy,1.,1.);
   }`,
  fragmentShader:`
   varying vec2 pos;
   uniform sampler2D still,overlay;
   uniform float shade,band;
   void main(){
    vec3 base=texture2D(still,pos).rgb;
    float y=1.-(1.-pos.y)/band;
    if(y>0.){
     vec4 light=texture2D(overlay,vec2(pos.x,y));
     base=mix(base,light.rgb,light.a*smoothstep(0.,.12,y));
    }
    gl_FragColor=vec4(base*shade,1.);
    #include <colorspace_fragment>
   }`
 });
 const plane=new T.Mesh(new T.PlaneGeometry(2,2),material);
 plane.frustumCulled=false;plane.renderOrder=1000;scene.add(plane);
 const strip=document.createElement('canvas'),g=strip.getContext('2d');
 const texture=overlay.value=new T.CanvasTexture(strip);
 texture.colorSpace=T.SRGBColorSpace;texture.wrapS=T.RepeatWrapping;
 texture.generateMipmaps=false;texture.minFilter=T.LinearFilter;
 let id,last=-Infinity,phase=0,wasLive=false;
 function paint(){
  g.clearRect(0,0,strip.width,strip.height);
  atmosphere(g,strip.width,strip.width*still.value.image.height/still.value.image.width,id,phase);
  texture.needsUpdate=true
 }
 return {
  overlay:texture,band,
  set(map,key){
   id=key;still.value=map;
   const wide=map.image.width>map.image.height;
   strip.width=wide?1024:512;
   strip.height=wide?244:232;
   band.value=strip.height*map.image.width/(strip.width*map.image.height);
   last=-Infinity;phase=0;wasLive=false;paint()
  },
  sync(amount){
   const {offset,repeat}=still.value;
   uvBox.value.set(offset.x,offset.y,repeat.x,repeat.y);shade.value=amount
  },
  tick(now,active,ring){
   if(!active){wasLive=false;return false}
   if(!wasLive){last=now;wasLive=true;return false}
   if(now-last<80)return false;
   const prev=phase;
   phase+=Math.min(125,now-last)*.001;last=now;paint();
   if(id==='hanok'&&ring){
    const x=windStrike(prev,phase);
    if(x!=null){
     const {offset,repeat}=still.value;
     const u=frac(x-offset.x)/repeat.x;
     if(u<=1)ring(2*u-1)
    }
   }
   return true
  }
 }
}
