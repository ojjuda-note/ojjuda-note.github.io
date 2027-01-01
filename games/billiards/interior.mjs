import {lounge,paddedSeat} from './millwork.mjs?v=1';
// Coordinates use the same units and origin as the cushions. The floor,
// feet and walls stay in world space for the player and broadcast cameras.
export const floorY=-28,halfWidth=105,halfLength=124;
const profiles={
 // finish, rail metal, timber, room light, window trim, floor tint, gloss
 night:['parquet',0xc7a370,0xbfcde1,0x6d93dc,0x252732,0x788ab0,.35],
 lake:['plank',0xc9a67a,0xffdfc2,0xffce87,0x483428,0xe1be9b,.19],
 grand:['stone',0xd7a558,0xaf8c89,0xffad5a,0x302320,0x8a7365,.58],
 hotel:['parquet',0xc7904e,0xffbd94,0xffa451,0x532a23,0xb87c59,.38],
 roof:['plank',0xe4bb83,0xc8c4cd,0x9caee9,0x272936,0x675a61,.28],
 orbit:['stone',0xa9bed1,0x87a3c5,0x89caff,0x263645,0x7899b1,.47],
 abyss:['stone',0x7eb6c6,0x79abd4,0x40c9e7,0x102c39,0x4ca8bf,.48],
 rain:['stone',0xb2a08e,0x92a9cc,0x88adf4,0x1b2538,0x7291b7,.68],
 lodge:['parquet',0xe1af6f,0xffca96,0xff9b41,0x523327,0xc7896a,.29],
 hanok:['plank',0xc59c67,0xf6ca99,0xffdd9c,0x73412b,0xe4ba8d,.18]
};
export function finishFor(key){
 const [floor,metal,wood,light,trim,tint,gloss]=profiles[key]??profiles.night;
 return {floor,metal,wood,light,trim,tint,gloss}
}
export function deckArt(refresh,create=typeof Image==='undefined'?null:()=>new Image()){
 let pending,current;
 return key=>{
  const request=finishFor(key).floor;
  if(current===request)return pending?.naturalWidth?pending:null;
  current=request;
  if(!create)return null;
  const image=pending=create();image.decoding='async';
  image.onload=()=>{if(pending===image)refresh()};
  image.src='./'+request+'.webp?v=1';return null
 }
}
const css=n=>'#'+n.toString(16).padStart(6,'0');
// Physical grain scale. Mirrored joins avoid any jump at tile borders.
export function floorPlan(g,key,size,art){
 const {floor,tint,metal,light}=finishFor(key);
 const stone=floor==='stone',space=key==='orbit',palace=key==='grand'||key==='hotel';
 g.save();g.scale(size/300,size/300);g.translate(150,150);
 g.fillStyle=stone?'#252730':'#382622';g.fillRect(-150,-150,300,300);
 if(art){
  const span=stone?150:75;
  const count=150/span;
  for(let i=-count;i<count;i++)for(let j=-count;j<count;j++){
   g.save();g.translate((i+(i&1))*span,(j+(j&1))*span);g.scale(i&1?-1:1,j&1?-1:1);
   g.drawImage(art,0,0,span+.07,span+.07);g.restore()
  }
 }
 g.globalCompositeOperation='multiply';g.fillStyle=css(tint);g.fillRect(-150,-150,300,300);
 g.globalCompositeOperation='source-over';
 if(stone){
  g.fillStyle=css(tint)+'1e';g.fillRect(-150,-150,300,300);
  const spacing=space?24:30;
  for(let i=-6;i<7;i++){
   const a=spacing*i+spacing/2;
   for(let j=0;j<2;j++){
    g.rotate(Math.PI/2);g.fillStyle='#02051098';g.fillRect(a,-150,.21,300);
    g.fillStyle='#c8d4e332';g.fillRect(a+.2,-150,.22,300)
   }
  }
 }
 // Recessed metalwork framing the table, with a separate heel line.
 g.strokeStyle=css(metal)+'89';
 for(const d of [0,1.4]){
  g.lineWidth=d?.16:.31;
  g.beginPath();g.roundRect(-44-d,-70-d,88+2*d,140+2*d,space?8:1.2);g.stroke()
 }
 for(const sx of [-1,1])for(const sz of [-1,1]){
  g.save();g.scale(sx,sz);
  if(palace||key==='hanok'){
   g.strokeStyle=css(metal)+'c4';g.lineWidth=.3;g.beginPath();
   g.moveTo(44,50);g.lineTo(44,59);g.lineTo(38,59);g.lineTo(38,64);g.lineTo(33,64);
   g.lineTo(33,70);g.lineTo(24,70);g.stroke();
   g.save();g.translate(41.2,66.8);g.rotate(Math.PI/4);g.strokeRect(-1.3,-1.3,2.6,2.6);g.restore()
  }
  if(space||key==='abyss'){
   g.fillStyle=css(light)+'ce';g.fillRect(44,21,1.4,26);g.fillRect(14,70,13,1.4);
   for(let i=0;i<3;i++)g.fillRect(44,51+i*2.7,1.4,1.5)
  }
  g.restore()
 }
 // Indirect light through the windows, falling off across the floor.
 g.save();g.rotate(key==='hanok'?-.41:-.28);
 for(let i=-4;i<=4;i++){
  const day=key==='lake'||key==='hanok',x=i*32;
  const glow=g.createLinearGradient(x,-121,x,day?55:-9);
  glow.addColorStop(0,css(light)+(day?'71':'36'));glow.addColorStop(1,css(light)+'00');
  g.fillStyle=glow;g.fillRect(x-14,-121,28,178)
 }
 g.restore();
 const pool=g.createRadialGradient(0,0,10,0,0,137);
 pool.addColorStop(0,'#ffe8bd16');pool.addColorStop(.52,'#07102622');pool.addColorStop(1,'#020715ac');
 g.fillStyle=pool;g.fillRect(-150,-150,300,300);
 // Diffuse shadow of the apron and firm contacts at each pedestal.
 function shadow(x,z,w,h,b,a){
  for(let i=12;i>0;i--){
   const p=b*i/12;
   g.fillStyle='rgba(1,4,10,'+a/12+')';
   g.beginPath();g.roundRect(x-w/2-p,z-h/2-p,w+2*p,h+2*p,p+.23);g.fill()
  }
 }
 shadow(0,115,68,18,6,2.8);
 if(!outside(key))for(const s of [-1,1])for(const t of [-1,1])shadow(s*97,t*63,18,54,6,2.4);
 shadow(1,-3,53,102,16,1.28);
 for(const z of [-35,35]){
  shadow(1,z-1,41,15,7,1.5);
  shadow(0,z,43,15,1.7,3)
 }
 g.restore()
}

// Four inward facing elevations. A view outside the building looks
// through the near elevation, like taking a side off a model.
export const elevations=[
 [0,halfWidth,halfLength],[Math.PI/2,halfLength,halfWidth],
 [Math.PI,halfWidth,halfLength],[-Math.PI/2,halfLength,halfWidth]
];
export function elevationVisible(heading,radius,{x,y,z}){
 const depth=x*Math.sin(heading)+z*Math.cos(heading);
 return depth>-radius+5&&!(y>42&&depth<-.52*radius)
}
export function architecture(T,scene,panes){
 const unit=new T.BoxGeometry(),cushion=paddedSeat(T),metal=new T.MeshPhongMaterial({specular:0x553d2a,shininess:30});
 const facing=elevations.map(([yaw,radius,distance],i)=>{
  const group=new T.Group();
  group.position.set(-distance*Math.sin(yaw),0,-distance*Math.cos(yaw));
  group.rotation.y=yaw;
  const glass=panes[i];
  group.add(glass);scene.add(group);
  const pieces=new T.InstancedMesh(unit,metal,218);pieces.frustumCulled=false;
  const seats=new T.InstancedMesh(cushion,metal,64);seats.frustumCulled=false;
  group.add(pieces,seats);
  return {group,pieces,seats,glass,yaw,radius,distance}
 });
 // Downward-facing ceiling. From above, the top of the room is open
 // to the broadcast camera. A roof terrace remains open to the sky.
 const ceiling=new T.Mesh(new T.PlaneGeometry(2*halfWidth,2*halfLength),
  new T.MeshPhongMaterial({specular:0x15131a,shininess:12}));
 ceiling.position.y=53;ceiling.rotation.x=Math.PI/2;scene.add(ceiling);
 const coffer=new T.InstancedMesh(unit,metal,35);
 coffer.frustumCulled=false;scene.add(coffer);
 let roof=false;
 const pose=new T.Object3D(),tint=new T.Color();
 function furnish(key){
  const {wood,light,trim,metal}=finishFor(key);
  const terrace=key==='roof',tank=key==='abyss'||key==='orbit',open=key==='grand'||key==='hanok'||key==='hotel'||key==='lodge';
  roof=terrace;
  ceiling.material.color.setHex(trim).multiplyScalar(.37);
  coffer.count=0;
  for(let i=-3;i<=3;i++)for(const cross of [true,false]){
   const n=i*(cross?32:29);
   for(const inlay of [false,true]){
    pose.position.set(cross?0:n,inlay?51.65:52.42,cross?n:0);
    pose.scale.set(cross?210:inlay?.31:2.6,inlay?.18:1.36,!cross?248:inlay?.31:2.6);
    pose.updateMatrix();
    coffer.setMatrixAt(coffer.count,pose.matrix);
    coffer.setColorAt(coffer.count++,tint.setHex(inlay?metal:trim).multiplyScalar(inlay?.66:.59))
   }
  }
  coffer.instanceMatrix.needsUpdate=coffer.instanceColor.needsUpdate=true;
  for(const [i,{radius,pieces,seats}] of facing.entries()){
   const club=i===2||(!outside(key)&&i!==0);
   pieces.count=seats.count=0;
   function box(x,y,z,w,h,d,col,scale=1,mesh=pieces){
    pose.position.set(x,y,z);pose.scale.set(w,h,d);pose.updateMatrix();
    mesh.setMatrixAt(mesh.count,pose.matrix);mesh.setColorAt(mesh.count,tint.setHex(col).multiplyScalar(scale));mesh.count++
   }
   // Stone or timber wainscot, deep baseboard, sill and its warm reveal.
   const sill=club?-19:terrace?-21:open?-17:tank?-9:-11;
   const width=radius*2;
   box(0,(floorY+sill)/2,1,width,sill-floorY,2,trim,.82);
   box(0,floorY+1,2,width,2,1,trim,.52);
   box(0,floorY+2.1,2.8,width,.23,.24,metal,.65);
   box(0,sill,1.6,width,1.4,4.2,trim);
   box(0,sill+.86,1.75,width,.29,4.24,metal);
   box(0,sill-.8,2.5,width,.34,.78,light,1.4);
   if(!terrace||club){
    box(0,65,2,width,24,5,trim);
    box(0,52.3,3,width,.83,7,metal,.59);
    box(0,51,3,width,1.6,5.7,trim,.8);
    box(0,50,3,width,.46,5.8,light,1.6);
    for(let i=-4;i<=4;i++){
     const x=radius*i/5;
     box(x,sill-4.1,2.2,.43,6.3,.52,metal,.4)
    }
   }
   if(club)lounge(box,radius,finishFor(key),key,i===2,seats);
   const divisions=club?[.99]:terrace?[.4,.8,1]:open?[.72,.985]:tank?[.55,.94]:[.41,.80,.985];
   for(const s of [-1,1])for(const k of divisions){
    const x=s*radius*k,high=terrace&&!club?4.45:52,W=terrace?1.1:open?4.7:tank?4.1:2.25;
    const H=high-sill;
    box(x,sill+H/2,1.64,W,H,3.1,trim);
    box(x,sill+H/2,3.19,W*.63,H,.43,tank?light:wood,.21);
    box(x-s*W*.39,sill+H/2,3.34,.19,H,.19,metal,.73);
    if(tank&&!club){
     box(x,sill+H/2,3.5,.42,H*.72,.24,light,1.45);
     for(const h of [.1,.9])box(x,sill+H*h,3.26,W+.6,1.24,.96,metal,.54)
    }
    if(!club&&!terrace&&!tank&&k>.6&&key!=='grand'){
     box(x,21,3.73,3.5,14,1.4,metal,.47);
     box(x,21,4.8,2.3,11,1.2,light,1.56);
     for(const y of [15.4,26.6])box(x,y,4.8,2.8,.47,1.8,metal)
    }
   }
   if(!club&&(terrace||key==='night'||key==='rain')){
    box(0,4.1,1.17,width,1.11,1.45,trim);
    box(0,4.82,1.17,width,.26,1.59,metal);
    box(0,3.43,1.18,width,.18,1.5,light,.73)
   }
   if(!club&&!terrace&&!open&&!tank)box(0,38,1,width,.94,1.57,trim);
   for(const mesh of [pieces,seats]){
    mesh.visible=mesh.count>0;
    if(mesh.visible){mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true}
   }
  }
 }
 function show(camera){
  ceiling.visible=coffer.visible=!roof&&camera.position.y<51;
  for(const {group,yaw,distance} of facing)group.visible=elevationVisible(yaw,distance,camera.position)
 }
 return {furnish,show}
}

// Intersection with the real window plane or one continuous distant
// cylinder. The view through adjacent windows has one horizon and one
// copy of every landmark. xy is the local view; z selects an atlas tile.
export const wallUV=`
 vec3 roomView(vec3 p,vec3 d,vec3 q,vec4 mapping){
  bool side=abs(q.x)>104.98;
  bool end=q.z>123.98;
  if(end||(side&&mapping.z>0.)){
   float u=end?.5-q.x/210.:.5+sign(q.x)*q.z/248.;
   return vec3(u,(q.y+19.)/71.,end?1.:2.);
  }
  if(mapping.z>0.)return vec3(mapping.xy+vec2(q.x,q.y)*mapping.zw,0.);
  // Project the exterior far beyond the glazing, not onto its mullions.
  vec3 v=d/max(length(d.xz),.0001);
  float b=dot(p.xz,v.xz);
  float travel=sqrt(max(0.,b*b+44100.-dot(p.xz,p.xz)))-b;
  vec3 r=p+travel*v;
  float u=.5-atan(r.x,-r.z)*mapping.z;
  return vec3(u,mapping.y+r.y*mapping.w,0.);
 }
 vec3 projectHall(vec3 p,vec3 d,vec4 mapping){
  vec2 stride=d.xz;
  vec2 edge=vec2(105.,124.)*mix(vec2(-1.),vec2(1.),step(vec2(0.),stride));
  vec2 hit=abs(edge-p.xz)/max(abs(stride),vec2(.0001));
  return roomView(p,d,p+min(hit.x,hit.y)*d,mapping);
 }
 vec2 hallTexel(vec3 view){
  vec2 uv=clamp(view.xy,vec2(.003,.012),vec2(.997,.988));
  if(view.z==0.)return vec2(uv.x,(uv.y*13.+4.)/17.);
  return vec2(.5*(uv.x+view.z-1.),uv.y*4./17.);
 }
`;
export function outside(key){
 return key==='night'||key==='lake'||key==='rain'||key==='roof'||key==='abyss'
}
export function windowMap(key,frame,focus,center){
 const aspect=frame?.aspect||16/9;
 // The skyline is level with the player's eye. The indoor artwork
 // instead sits on the wall opposite the brass club emblem.
 if(outside(key)){
  const scale=(key==='night'?.48:.44)/210;
  return [.5,1-focus-5.15*scale,-1/5.12,scale]
 }
 const span=key==='grand'?256:key==='orbit'?252:269;
 const mid=Math.max(.47,Math.min(.53,center)),height=span/aspect;
 return [mid,1-focus-5.15/height,1/span,1/height]
}
export function deckSurface(T,scene,uniforms,refresh){
 const canvas=document.createElement('canvas');
 canvas.width=canvas.height=1280;
 const finish=new T.CanvasTexture(canvas);
 finish.colorSpace=T.SRGBColorSpace;finish.anisotropy=2;
 const floor=new T.Mesh(new T.PlaneGeometry(300,300),new T.ShaderMaterial({
  uniforms:{...uniforms,finish:{value:finish},gloss:{value:.35}},
  vertexShader:`
   varying vec3 worldP;
   varying vec2 grain;
   void main(){
    grain=uv;worldP=(modelMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(worldP,1.);
   }`,
  fragmentShader:`
   uniform sampler2D base;
   uniform sampler2D finish;
   uniform float light;
   uniform float gloss;
   uniform vec4 windowUV;
   varying vec2 grain;
   varying vec3 worldP;
   `+wallUV+`
   void main(){
    vec3 d=normalize(worldP-cameraPosition);
    vec3 window=projectHall(worldP,vec3(d.x,-d.y,d.z),windowUV);
    vec3 colour=texture2D(finish,grain).rgb;
    vec3 reflection=texture2D(base,hallTexel(window),3.25).rgb;
    vec2 gap=abs(worldP.xz)-vec2(30.,55.);
    float occlusion=smoothstep(-6.,16.,max(gap.x,gap.y));
    float edge=max(abs(worldP.x)/105.,abs(worldP.z)/124.);
    float cover=1.-smoothstep(.87,1.09,edge);
    float fresnel=pow(1.-abs(d.y),2.);
    float inside=step(.05,window.y)*(1.-smoothstep(.81,.995,window.y));
    colour+=reflection*gloss*occlusion*fresnel*inside;
    gl_FragColor=vec4(mix(vec3(.002,.005,.011),colour*light,cover),1.);
    #include <colorspace_fragment>
   }`
 }));
 floor.rotation.x=-Math.PI/2;floor.position.y=floorY;scene.add(floor);
 let current;
 const source=deckArt(paint);
 function paint(){
  const g=canvas.getContext('2d');
  if(g?.scale)floorPlan(g,current,canvas.width,source(current));
  finish.needsUpdate=true;refresh?.()
 }
 return key=>{
  if(current===key)return;
  current=key;
  floor.material.uniforms.gloss.value=finishFor(key).gloss;
  paint()
 }
}
