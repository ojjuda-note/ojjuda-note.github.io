import {trackAt} from './rewind.mjs?v=20270102-jg29';
import {tapeFilter} from './tape-filter.mjs?v=20270102-jg28';
import {boardMap,finishId} from './table-finishes.mjs?v=20270101-film1';
import {frameAt} from './cinema-time.mjs?v=20270102-jg29';
// Native WebGL 2. The SVG above the canvas remains the sole hit map and
// accessibility tree. One board unit is one unit of its 356 × 394 viewBox.
// The orthographic camera looks down at 17 degrees from the normal.
import {createStage,primeStage,projectionSource,lensSource,setupLens} from './capture-3d.mjs?v=20270102-jg28';
import {captureFrame,signalFrame} from './capture-motion.mjs?v=20270102-jg29';
export {sequence,story,variants} from './capture-motion.mjs?v=20270102-jg29';

const COS = Math.cos(17 * Math.PI / 180);
const PIECES = 'KAEHRCPkaehrcp';
const LETTERS = '楚士象馬車包卒漢士象馬車包兵';
const N = 128;

const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in float part;
layout(location=3) in vec4 origin; // x, y, height above board, radius
uniform highp int finish;
layout(location=4) in vec4 detail; // atlas cell, tilt, opacity, impact
uniform sampler2D glyphs;
${projectionSource}
out vec3 world;
out vec3 surface;
out vec2 local;
out vec2 uv;
out float wall;
flat out float kind;
flat out vec4 stone;
void main(){
 kind=part;
 stone=detail;
 world=point;
 surface=normal;
 local=point.xy;wall=point.z;
 uv=(vec2(mod(detail.x,4.),floor(detail.x/4.))+.5+point.xy*.5)*.25;
 if(part>=3.){
  float radius=origin.w;
  float thickness=(.49*radius+1.2)*(finish==2?.92:finish==4?1.09:1.);
  vec3 p=point*vec3(radius,radius,thickness);
  if(part==3.&&finish==4){
   // Injection moulded base with a projecting foot and rounded top bevel.
   p.xy*=1.+.037*(1.-smoothstep(.12,.49,point.z));
   p.z+=.17*(1.-point.z);
  }
  if(part==4.){
   // The engraving is a depth displacement, backed by a finer relief normal.
   p.z-=.57*textureLod(glyphs,uv,1.5).r;
  }
  float c=cos(detail.y),s=sin(detail.y);
  mat2 tilt=mat2(c,s,-s,c);
  p.yz=tilt*p.yz;
  surface.yz=tilt*surface.yz;
  world=origin.xyz+p;
  if(part==6.){
   world=vec3(origin.xy+point.xy*radius+vec2(.22,.35)*(origin.z+thickness),.10);
   stone.y=origin.z;
  }
  if(part==7.)world=vec3(origin.xy+point.xy*radius,.14);
 }
 gl_Position=projectPoint(world);
}`;

const fragment = `#version 300 es
precision highp float;
uniform sampler2D wood;
uniform sampler2D glyphs;
uniform sampler2D noiseMap;
uniform highp int finish;
${lensSource}
in vec3 world;
in vec3 surface;
in vec2 local;
in vec2 uv;
in float wall;
flat in float kind;
flat in vec4 stone;
out vec4 pixel;

float grain(vec2 st){return texture(noiseMap,st).r-.5;}
float octagon(vec2 p){p=abs(p);return max(max(p.x,p.y),dot(p,vec2(.70710678)));}
void main(){
 if(kind==6.){
  // Soft contact and directional shadows separate as a piece rises.
  float d=octagon(local);
  float h=stone.y/14.;
  float penumbra=.24+.28*h;
  float shadow=(1.-smoothstep(.89-penumbra,1.04+penumbra,d))*.33/(1.+h);
  float contact=(1.-smoothstep(.7,1.10,octagon(local+vec2(.12,.2))))*.28/(1.+4.*h);
  pixel=vec4(.16,.08,.025,(contact+shadow)*stone.z);
  return;
 }
 if(kind==7.){
  float t=stone.w,d=length(local);
  float ring=(1.-smoothstep(.012,.063,abs(d-(.90+.72*t))))*(1.-t);
  pixel=vec4(1.,.93,.65,ring*.93);
  return;
 }
 bool jade=finish==1,cyber=finish==2,classic=finish==3,plastic=finish==4;
 vec3 n=normalize(surface);
 vec3 v=normalize(eyeAxis()-(world-focus.xyz)*lens.x);
 vec3 light=normalize(vec3(-.53,-.72,1.15));
 vec3 h=normalize(light+v);
 vec3 albedo;
 vec3 ink=stone.x<7. ? vec3(.035,.212,.491) : vec3(.61,.036,.062);
 vec3 neon=stone.x<7.?vec3(.26,.955,1.):vec3(1.,.432,.435);
 vec3 emit=vec3(0.);
 if(cyber)ink=neon;
 if(classic)ink=stone.x<7.?vec3(.031,.166,.345):vec3(.55,.013,.045);
 if(plastic)ink=stone.x<7.?vec3(.02,.19,.52):vec3(.657,.027,.061);
 float gloss=.065;
 float power=36.;
 float alpha=1.;
 if(kind<.5){
  albedo=texture(wood,world.xy/vec2(356.,394.)).rgb;
  float fine=grain(world.xy*vec2(.012,.13));
  albedo+=fine*.023;
  gloss=cyber?.012:classic?.047:plastic?.115:.033;
  if(cyber)albedo*=vec3(.83,.955,1.01);
  if(classic)albedo*=vec3(.95,.94,.96);
 }else if(kind<2.5){
  albedo=kind==2.?vec3(.92,.68,.31):vec3(.45,.246,.124);
  albedo+=grain(world.xy*vec2(.009,.12))*.08;
  gloss=kind==2.?.42:.18;
  if(cyber){
   albedo=vec3(.058,.119,.19);
   if(kind==2.)emit=vec3(.194,.765,.98);
  }else if(classic){
   albedo=kind==2.?vec3(.94,.751,.422):vec3(.22,.079,.077);
  }else if(plastic){
   albedo=kind==2.?vec3(.91,.99,.92):vec3(.137,.47,.433);
   power=88.;gloss=.316;
  }
 }else{
  alpha=stone.z;
  float phase=stone.x*.215;
  vec2 st=local+phase;
  if(cyber){
   // Anodised metal, black glass inset and separate emissive side band.
   float r=octagon(local);
   albedo=mix(vec3(.022,.062,.129),vec3(.092,.165,.246),.36+.47*r);
   albedo+=grain(vec2(st.x*.042,st.y*.38))*.037;
   gloss=.066;power=92.;
   if(kind==3.){
    float strip=1.-smoothstep(.075,.15,abs(wall-.471));
    emit=neon*(strip*.92+.29*smoothstep(.79,1.,wall));
    albedo+=vec3(.064,.09,.11);
   }
   if(kind==4.)emit+=neon*.19*smoothstep(.59,.824,r);
  }else if(classic){
   float grainLine=grain(vec2(st.x*.015,st.y*.27));
   float shell=grain(st*.027)+.34*grain(st*.079);
   albedo=vec3(.994,.902,.732)+.055*shell+.028*grainLine;
   gloss=.181;power=61.;
   if(kind==3.){
    float thread=1.-smoothstep(.053,.124,abs(wall-.58));
    albedo=mix(vec3(.52,.168,.078),vec3(.99,.725,.261),thread);
    if(wall>.83)albedo=vec3(.94,.736,.385);
    gloss=.37;
   }
  }else if(plastic){
   // White recessed enamel with a coloured skirt and mould parting line.
   albedo=vec3(.969,.99,.962)-.146*smoothstep(.32,.79,octagon(local));
   gloss=.239;power=111.;
   if(kind==3.){
    albedo=mix(ink*1.36,vec3(.997),.75*smoothstep(.75,1.,wall));
    albedo+=.175*(1.-smoothstep(.035,.079,abs(wall-.23)));
    gloss=.62;power=51.;
   }
  }else if(jade){
   float cloud=grain(st*.014)+.42*grain(st*.044)+.18*grain(st*.125);
   float vein=smoothstep(.31,.55,cloud);
   albedo=mix(vec3(.65,.835,.765),vec3(.94,.995,.898),.53+cloud*.77);
   albedo-=vec3(.13,.07,.08)*vein;
   albedo+=vec3(.035,.075,.065)*(1.-max(0.,n.z));
   gloss=.225;power=96.;
  }else{
   float y=st.y+.08*sin(st.x*2.+phase)+st.x*.16;
   float fiber=grain(vec2(st.x*.017,y*.42));
   float swirl=grain(vec2(st.x*.008,y*.085));
   albedo=vec3(.966,.824,.627)+(.11*swirl+.055*fiber)*vec3(.56,.96,1.);
   gloss=.135;power=54.;
  }
  if(kind==3.&&finish<=1)albedo*=jade?vec3(.71,.88,.83):vec3(.88,.76,.59);
  if(kind==5.){
   albedo=ink;gloss=.11;
   if(cyber){albedo*=.11;emit=neon;}
   if(classic){albedo=vec3(.71,.44,.158);gloss=.31;}
   if(plastic)gloss=.25;
  }
  if(kind==4.){
   vec2 texel=1./vec2(textureSize(glyphs,0));
   float mark=texture(glyphs,uv).r;
   float edge=texture(glyphs,uv+texel*1.65).r-texture(glyphs,uv-texel*1.65).r;
   n=normalize(n+vec3(edge*.44,edge*.48,0.));
   float paint=smoothstep(.062,.591,mark);
   albedo=mix(albedo,ink*(.88+edge*.23),paint);
   if(cyber){
    emit+=neon*(paint*.98+.17*abs(edge));
    albedo*=1.-.94*paint;
   }
   gloss=mix(gloss,.023,paint);
   albedo+=vec3(.119,.094,.071)*max(0.,-edge)*(1.-mark);
  }
 }
 float lambert=max(0.,dot(n,light));
 float rim=pow(1.-max(.0,dot(n,v)),3.);
 vec3 key=vec3(1.,.984,.96)*lambert;
 vec3 color=albedo*(vec3(.49,.49,.50)+.67*key);
 vec3 reflectDir=reflect(-v,n);
 float windowLight=smoothstep(.71,.92,dot(reflectDir,normalize(vec3(-.45,-.61,.92))));
 float shine=pow(max(0.,dot(n,h)),power);
 color+=vec3(1.,.987,.914)*gloss*(shine+.24*windowLight+.72*rim);
 if(plastic||cyber||classic){
  // Wide reflected skylight, strongest on the bevels. No idle animation.
  float strip=dot(reflectDir,vec3(.62,.56,.61))+(kind<2.5?dot(world.xy,vec2(.0013,.001)):local.x*.19+local.y*.24);
  float panel=(1.-smoothstep(.0,.028,abs(strip-.97)))+.45*(1.-smoothstep(0.,.27,abs(strip-.802)));
  color+=vec3(.81,.942,1.)*panel*gloss*(plastic?.68:.477);
 }
 pixel=vec4(grade(color+emit,world),alpha);
}`;

function surface(width,height){
 if(typeof document==='undefined')return new OffscreenCanvas(width,height).getContext('2d',{alpha:false});
 const image=document.createElement('canvas');
 image.width=width;image.height=height;
 return image.getContext('2d',{alpha:false});
}

function atlas(){
 const ctx=surface(4*N,4*N);
 ctx.fillStyle='#000';ctx.fillRect(0,0,4*N,4*N);
 ctx.fillStyle='#fff';
 ctx.font='800 92px "Noto Serif CJK KR","Batang","Songti SC","Malgun Gothic","Noto Sans CJK KR",serif';
 ctx.textAlign='left';
 for(let i=0;i<LETTERS.length;i++){
  const glyph=LETTERS[i],m=ctx.measureText(glyph);
  const w=m.actualBoundingBoxLeft+m.actualBoundingBoxRight;
  const h=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent;
  const scale=Math.min(1.28,71/Math.max(w,h,1));
  ctx.save();
  ctx.translate((i%4+.5)*N,((i>>2)+.5)*N);
  ctx.scale(scale,scale);
  const x=m.actualBoundingBoxLeft-w/2,y=m.actualBoundingBoxAscent-h/2;
  if(glyph==='士'||glyph==='卒'||glyph==='兵'){
   ctx.strokeStyle='#fff';ctx.lineJoin='round';ctx.lineWidth=glyph==='士'?2.35:1.05;
   ctx.strokeText(glyph,x,y);
  }
  ctx.fillText(glyph,x,y);
  ctx.restore();
 }
 return ctx.canvas;
}

function randomStream(){
 let seed=932;
 return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}

// Each mesh shares vertices across the triangles of a face. Separate vertices
// on the bevels keep the octagon's eight broad planes optically distinct.
class Mesh {
 data=[];
 indices=[];
 vertex(x,y,z,nx,ny,nz,kind){
  this.data.push(x,y,z,nx,ny,nz,kind);
  return this.data.length/7-1;
 }
 quad(a,b,c,d){this.indices.push(a,b,c,a,c,d)}
 strip(a,b,part,nz){
  for(let i=0;i<a.length;i++){
   const j=(i+1)%a.length;
   const dx=a[j][0]-a[i][0],dy=a[j][1]-a[i][1];
   const n=Math.sqrt(Math.max(0,1-nz*nz))/Math.hypot(dx,dy);
   const v=p=>this.vertex(...p,dy*n,-dx*n,nz,part);
   this.quad(v(a[i]),v(a[j]),v(b[j]),v(b[i]));
  }
 }
}

function slab(){
 const mesh=new Mesh();
 function outline(inset,z){
  const points=[];
  for(let i=0;i<4;i++){
   const cx=i===0||i===3?344:12,cy=i<2?382:12;
   for(let j=0;j<=8;j++){
    const angle=(i+j/8)*Math.PI/2;
    const r=12-inset;
    points.push([cx+r*Math.cos(angle),cy+r*Math.sin(angle),z]);
   }
  }
  return points;
 }
 let ring=outline(2.4,-12);
 for(const [inset,z,part,nz] of [
  [.8,-10,1,.05],[.8,-2.8,1,0],[2,-1,1,.73],[3.5,-.6,1,.95],
  [4.6,-.5,2,1],[6,-.45,1,1],[6.85,0,0,.84]
 ]){
  const next=outline(inset,z);
  mesh.strip(ring,next,part,nz);ring=next;
 }
 const center=mesh.vertex(178,197,0,0,0,1,0);
 const edge=ring.map(p=>mesh.vertex(...p,0,0,1,0));
 for(let i=0;i<edge.length;i++)mesh.indices.push(center,edge[i],edge[(i+1)%edge.length]);
 return mesh;
}

function counter(resolution){
 const mesh=new Mesh();
 const oct=(r,z)=>Array.from({length:8},(_,i)=>{
  const a=Math.PI*(i+.5)/4;
  return [r*Math.cos(a),r*Math.sin(a),z];
 });
 let ring=oct(.91,0);
 const base=ring.map(p=>mesh.vertex(...p,0,0,-1,3));
 for(let i=1;i<7;i++)mesh.indices.push(base[0],base[i+1],base[i]);
 for(const [radius,z,part,nz] of [
  [.985,.11,3,-.38],[1,.18,3,-.14],[1,.79,3,0],
  [.987,.88,3,.27],[.947,.975,3,.72],[.914,1.01,4,.96],
  [.882,1.01,4,1],[.863,.97,5,.69],[.817,.97,5,1],[.802,1,5,.8],
  [.78,1,4,1]
 ]){
  const next=oct(radius,z);mesh.strip(ring,next,part,nz);ring=next;
 }
 // Tessellated octagonal cap. Include the corner rows exactly so the cap
 // cannot separate from the rim, even in close-up.
 const a=.78*Math.cos(Math.PI/8),corner=.78*Math.sin(Math.PI/8);
 const rows=[-corner,corner];
 for(let j=0;j<=resolution;j++)rows.push(a*(2*j/resolution-1));
 rows.sort((x,y)=>x-y);
 let prev;
 for(const y of rows){
  const half=Math.min(a,a*Math.SQRT2-Math.abs(y)),curr=[];
  for(let i=0;i<=resolution;i++){
   curr.push(mesh.vertex(half*(2*i/resolution-1),y,1,0,0,1,4));
   if(prev&&i)mesh.quad(prev[i-1],prev[i],curr[i],curr[i-1]);
  }
  prev=curr;
 }
 return mesh;
}

function plane(part){
 const mesh=new Mesh(),r=part===6?1.9:1.78;
 for(const [x,y] of [[-r,-r],[r,-r],[r,r],[-r,r]])mesh.vertex(x,y,0,0,0,1,part);
 mesh.quad(0,1,2,3);
 return mesh;
}

function compile(gl){
 const program=gl.createProgram();
 for(const [type,text] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
  const shader=gl.createShader(type);
  gl.shaderSource(shader,text);gl.compileShader(shader);
  gl.attachShader(program,shader);gl.deleteShader(shader);
 }
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
  const problem=gl.getProgramInfoLog(program)+' '+gl.getAttachedShaders(program).map(s=>gl.getShaderInfoLog(s)).join(' ');
  gl.deleteProgram(program);throw Error(problem);
 }
 gl.useProgram(program);
 return program;
}

function resources(gl){
 const program=compile(gl),buffers=[],arrays=[],textures=[];
 const buffer=()=>{const b=gl.createBuffer();buffers.push(b);return b};
 function upload(name,unit,source){
  const handle=gl.createTexture();
  textures.push(handle);
  gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,handle);
  gl.uniform1i(gl.getUniformLocation(program,name),unit);
  if(source)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
  else{
   const rand=randomStream();
   const noise=Uint8Array.from({length:256*256},()=>rand()*256);
   gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,256,256,0,gl.RED,gl.UNSIGNED_BYTE,noise);
  }
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  return handle;
 }
 upload('glyphs',0,atlas());
 upload('noiseMap',1,null);
 let finish,wood;
 function theme(style){
  gl.useProgram(program);
  if(finish===style)return;
  if(wood)gl.deleteTexture(textures.pop());
  wood=upload('wood',2,boardMap(style,surface,randomStream()));
  gl.uniform1i(gl.getUniformLocation(program,'finish'),finishId(style));
  finish=style;
 }
 const lens=setupLens(gl,program);
 let stage,ticket;
 function prime(crowd=false){
  if(stage)return Promise.resolve(true);
  // The battlefield and massed soldiers are exclusive to rank promotions.
  ticket??=primeStage(gl,crowd);
  return ticket.ready;
 }
 const instance=buffer();
 gl.bindBuffer(gl.ARRAY_BUFFER,instance);
 gl.bufferData(gl.ARRAY_BUFFER,8*4*40,gl.DYNAMIC_DRAW);
 const field=(slot,n,stride,offset)=>{
  gl.enableVertexAttribArray(slot);
  gl.vertexAttribPointer(slot,n,gl.FLOAT,false,stride*4,offset*4);
 };
 function load(mesh,instanced){
  const vao=gl.createVertexArray();arrays.push(vao);
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(mesh.data),gl.STATIC_DRAW);
  field(0,3,7,0);field(1,3,7,3);field(2,1,7,6);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,buffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(mesh.indices),gl.STATIC_DRAW);
  if(instanced){
   gl.bindBuffer(gl.ARRAY_BUFFER,instance);
   field(3,4,8,0);field(4,4,8,4);
   gl.vertexAttribDivisor(3,1);gl.vertexAttribDivisor(4,1);
  }
  const count=mesh.indices.length;
  return size=>{
   gl.bindVertexArray(vao);
   if(instanced)gl.drawElementsInstanced(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,0,size);
   else gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,0);
  };
 }
 const board=load(slab(),false),shadows=load(plane(6),true);
 const stones=load(counter((navigator.hardwareConcurrency||4)<=4?18:30),true);
 const splash=load(plane(7),true);
 const materials=new Float32Array(8*40);
 gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
 gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
 gl.clearColor(0,0,0,0);
 function draw(items,ring,shot,time){
  gl.useProgram(program);lens(shot?.camera);
  gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT|gl.STENCIL_BUFFER_BIT);
  if(shot?.camera.field){
   stage.draw(shot.camera,time,finishId(finish));
   return;
  }
  board();
  gl.bindBuffer(gl.ARRAY_BUFFER,instance);
  for(let i=0;i<items.length;i++)materials.set(items[i],i*8);
  gl.bufferSubData(gl.ARRAY_BUFFER,0,materials,0,items.length*8);
  gl.enable(gl.BLEND);gl.depthMask(false);
  shadows(items.length);
  gl.depthMask(true);gl.disable(gl.BLEND);
  stones(items.length);
  if(ring){
   gl.enable(gl.BLEND);
   materials.set(ring,0);gl.bufferSubData(gl.ARRAY_BUFFER,0,materials,0,8);
   splash(1);gl.disable(gl.BLEND);
  }
  gl.bindVertexArray(null);
  if(shot)stage.draw(shot.camera,time,finishId(finish));
 }
 function stageFrame(direct,elapsed){
  stage??=createStage(gl,ticket);
  stage.clear();
  const shot=direct(stage);
  draw(shot.items,null,shot,elapsed/1000);
  return shot;
 }
 function battle(pose,elapsed){
  const frame=frameAt(pose.motion.film,elapsed);
  if(frame.rest){
   draw([...pose.items,pose.moving]);
   return {};
  }
  return stageFrame(scene=>frame.cue?signalFrame(scene,pose,frame.cue,frame.pose,finish):
   captureFrame(scene,pose,frame.pose,finish),elapsed);
 }
 let filter;
 function retrace(elapsed,track){
  filter??=tapeFilter(gl);
  filter.draw(elapsed,track);
 }
 function dispose(){
  filter?.dispose();
  stage?.dispose();ticket?.dispose();
  arrays.forEach(a=>gl.deleteVertexArray(a));
  buffers.forEach(b=>gl.deleteBuffer(b));
  textures.forEach(t=>gl.deleteTexture(t));
  gl.useProgram(null);gl.deleteProgram(program);
 }
 return {draw,theme,dispose,battle,stageFrame,retrace,prime};
}

function piece(x,y,p){
 const radius=38*(p.toUpperCase()==='K' ? .49 : /[AP]/i.test(p) ? .36 : .43);
 return [x,y,0,radius,PIECES.indexOf(p),0,1,0];
}
function capturePose(svg,motion){
 const tiles=new Map();
 for(const tile of svg.querySelectorAll('circle[data-i]')){
  tiles.set(Number(tile.dataset.i),[+tile.getAttribute('cx'),+tile.getAttribute('cy')]);
 }
 const move=motion?.moves?.[0];
 const items=[];
 let moving;
 for(const node of svg.querySelectorAll('.bd-pc')){
  const sq=Number(node.dataset.sq);
  const item=piece(...tiles.get(sq),node.dataset.piece);
  if(move?.t===sq)moving=item;
  else items.push(item);
 }
 if(motion?.rewind){
  const frames=motion.rewind.map(({before,f,t,pass})=>{
   const rest=[];
   for(let i=0;i<before.length;i++){
    if(before[i]&&(pass||i!==f&&i!==t))rest.push(piece(...tiles.get(i),before[i]));
   }
   if(pass)return {rest};
   const from=tiles.get(f),to=tiles.get(t);
   const active=piece(...from,before[f]);
   const captured=before[t]?piece(...to,before[t]):null;
   return {rest,from,to,active,captured};
  });
  return {items,motion,frames};
 }
 if(!moving||!tiles.has(move.f))return {items};
 const from=tiles.get(move.f),to=tiles.get(move.t);
 const victim=motion.cap?piece(...to,motion.cap.p):null;
 return {items,moving,from,to,victim,motion};
}

// World-space motion, not a screen transform. The tilt and contact shadow
// follow the same clock as the audio, even if the host replaces its DOM.
export function sampleMotion(t){
 const u=Math.min(1,Math.max(0,t/.8)),settle=Math.max(0,(t-.8)/.2);
 return {
  travel:u*u*(3-2*u),
  lift:13*4*u*(1-u)+1.25*Math.sin(settle*Math.PI)*(1-settle),
  tilt:.084*Math.sin(u*2*Math.PI),
  impact:settle
 };
}

export function paint(view,pose,now,caption){
 const {items,from,to,moving,victim,motion}=pose;
 if(motion?.rewind&&motion.endsAt>now){
  const elapsed=Math.max(0,motion.duration+now-motion.endsAt);
  const track=trackAt(motion.rewind,elapsed,motion.duration);
  const {rest,from,to,active,captured}=pose.frames[track.i];
  const live=rest.slice();
  if(active){
   const move=active.slice();
   move[0]=from[0]+(to[0]-from[0])*track.travel;
   move[1]=from[1]+(to[1]-from[1])*track.travel;
   move[2]=13*track.height;
   move[5]=.096*Math.sin(Math.PI*2*track.travel);
   if(captured&&track.restore>.016){
    const returned=captured.slice();
    returned[3]*=track.restore;returned[5]=.13*(1-track.restore);live.push(returned);
   }
   live.push(move);
  }
  view.draw(live);view.retrace(elapsed,track);
  return true;
 }
 if(!moving||!Number.isFinite(motion?.endsAt)||motion.endsAt<=now){
  view.draw(moving?[...items,moving]:items);caption(null);return false;
 }
 const film=motion.film,elapsed=Math.max(0,motion.duration+now-motion.endsAt);
 if(film&&(film.shot||elapsed>=film.action)){
  caption(view.battle(pose,elapsed));
  return true;
 }
 const t=Math.min(1,elapsed/(film?.action||motion.duration));
 const {travel,lift,tilt,impact}=sampleMotion(t);
 const live=items.slice();
 let ring;
 if(victim&&motion.plain&&t<.8)live.push(victim);
 else if(victim&&!motion.plain&&t<.86){
  const progress=Math.max(0,(t-.62)/.24);
  const hit=victim.slice();
  hit[0]+=(to[0]>=from[0]?1:-1)*progress*4;
  hit[3]*=1-.97*progress*progress;
  hit[5]=-.11*progress;
  live.push(hit);
 }
 const m=moving.slice();
 m[0]=from[0]+(to[0]-from[0])*travel;
 m[1]=from[1]+(to[1]-from[1])*travel;
 if(!motion.plain){m[2]=lift;m[5]=tilt}
 live.push(m);
 if(victim&&!motion.plain&&!motion.landing&&!film&&impact>0&&t<1){ring=m.slice();ring[7]=impact}
 view.draw(live,ring);
 return t<1;
}

let active,threadFailed=false;

export function createProjection(canvas){
 const gl=canvas.getContext('webgl2',{alpha:true,depth:true,stencil:true,antialias:true,
  powerPreference:'low-power',preserveDrawingBuffer:false,premultipliedAlpha:true});
 if(!gl)throw Error('WebGL 2 unavailable');
 try{return {gl,renderer:resources(gl)}}catch(error){
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  throw error;
 }
}

function createView(){
 const canvas=document.createElement('canvas');
 canvas.className='jg-scene';
 canvas.setAttribute('aria-hidden','true');
 let svg,pose,frame=0,closed=false,skip,seal,story;
 let gl,renderer,worker,version=0,first=true,deadline,ready,finish;
 let width=0,height=0,prepared,confirm;
 if(!threadFailed&&canvas.transferControlToOffscreen&&typeof Worker==='function'&&typeof OffscreenCanvas==='function'){
  try{
   worker=new Worker(new URL('./render-worker.mjs?v=20270102-jg29',import.meta.url),{type:'module',name:'janggi-3d'});
   const buffer=canvas.transferControlToOffscreen();
   worker.onmessage=receive;
   worker.onerror=event=>{event.preventDefault();retry()};
   worker.onmessageerror=retry;
   worker.postMessage({type:'canvas',canvas:buffer},[buffer]);
   canvas.style.visibility='hidden';
   canvas.dataset.renderer='worker';
  }catch(error){
   worker?.terminate();threadFailed=true;
   return createView();
  }
 }else{
  ({gl,renderer}=createProjection(canvas));
  canvas.dataset.renderer='webgl2';
  canvas.dataset.depth=String(gl.getParameter(gl.DEPTH_BITS));
 }
 function reveal(){
  if(closed||!svg?.isConnected)return;
  first=false;
  clearTimeout(deadline);
  svg.style.setProperty('--jg-projection',String(COS));
  svg.classList.add('jg-projected');
  canvas.style.visibility='visible';
  finish?.(true);finish=null;
 }
 // A preview waits for both programs before starting the audio and action
 // clocks. A playable board only requests the work; it never awaits it.
 function prime(){
  if(closed)return Promise.resolve(false);
  if(prepared)return prepared;
  if(!worker)return prepared=renderer.prime();
  prepared=new Promise(resolve=>{
   const limit=setTimeout(()=>confirm?.(false),8000);
   confirm=ok=>{clearTimeout(limit);resolve(ok);confirm=null};
  });
  try{worker.postMessage({type:'prime'})}catch{confirm(false)}
  return prepared;
 }
 function receive({data}){
  if(closed)return;
  if(data.type==='primed'){confirm?.(data.ok);return}
  if(data.type==='unavailable'){retry();return}
  if(data.version!==version||!svg?.isConnected)return;
  if(data.type==='ready'){
   canvas.dataset.depth=String(data.depth);
   canvas.dataset.glError=String(data.error);
   reveal();
  }else if(data.type==='caption')caption(data.data);
 }
 function retry(){
  if(closed)return;
  const target=svg,motion=pose?.motion,pending=finish;
  finish=null;threadFailed=true;
  close();
  if(!target?.isConnected){pending?.(false);return}
  const result=project(target,motion);
  if(pending)Promise.resolve(result).then(pending);
  else if(!result)target.dispatchEvent(new Event('jg-projection-lost'));
 }
 function removeCut(){
  skip?.remove();seal?.remove();story?.remove();
  skip=seal=story=null;
  if(svg?.classList.contains('jg-filming')){
   svg.classList.remove('jg-filming');svg.removeAttribute('inert');
  }
 }
 function caption(shot){
  if(!shot){removeCut();return}
  if(!skip){
   svg.classList.add('jg-filming');svg.setAttribute('inert','');
   skip=document.createElement('button');
   skip.type='button';skip.className='jg-skip';
   skip.innerHTML='<span>건너뛰기 ▸</span>';
   skip.addEventListener('click',event=>{
    event.stopPropagation();
    const current=pose.motion;
    if(!current)return;
    current.endsAt=0;
    removeCut();draw();current.skip?.();
   });
   seal=document.createElement('span');
   seal.className='jg-seal';seal.setAttribute('role','status');
   story=document.createElement('span');story.className='jg-cut-title';
   svg.after(skip,seal,story);
  }
  if(shot.title&&seal.textContent!==shot.title){
   seal.textContent=shot.title;seal.dataset.cue=shot.label;
  }
  const line=shot.speech||shot.story||'';
  if(story.textContent!==line)story.textContent=line;
  if(story.classList.contains('jg-command')!==!!shot.speech)story.classList.toggle('jg-command',!!shot.speech);
  story.style.opacity=String(shot.fade||0);
  seal.style.opacity=String(shot.alpha||0);
  seal.style.setProperty('--jg-stamp',String(shot.label==='escape'?1:1.36-(shot.alpha||0)*.36));
 }
 const resize=new ResizeObserver(()=>{
  if(svg?.isConnected&&size())draw();
 });
 const removals=new MutationObserver(()=>{
  if(!canvas.isConnected||!svg?.isConnected)close();
 });
 function size(){
  const ratio=Math.min(window.devicePixelRatio||1,2.5);
  const next=Math.min(1536,Math.max(1,Math.round(svg.clientWidth*ratio)));
  if(width===next)return false;
  width=next;height=Math.round(width*394/356);
  if(!worker){canvas.width=width;canvas.height=height}
  return true;
 }
 function draw(){
  cancelAnimationFrame(frame);frame=0;
  if(closed||!canvas.isConnected)return;
  if(worker){
   const m=pose.motion;
   // Do not clone game objects, callbacks, the board history or player data.
   const motion=m&&{duration:m.duration,endsAt:m.endsAt,film:m.film,stone:m.stone,cap:m.cap,rewind:m.rewind,plain:m.plain,landing:m.landing};
   try{
    worker.postMessage({type:'draw',version:++version,width,height,pose:{...pose,motion},
     origin:performance.timeOrigin,finish:svg.dataset.surface});
   }catch{retry()}
   return;
  }
  try{
   if(paint(renderer,pose,performance.now(),caption))frame=requestAnimationFrame(draw);
  }catch(error){
   lost();
   console.warn('장기 3D 장면을 표시하지 못해 기본 판으로 돌아갑니다.',error);
  }
 }
 function attach(target,motion){
  if(svg!==target){
   removeCut();
   svg?.classList.remove('jg-projected');
   resize.disconnect();svg=target;
   svg.before(canvas);
   resize.observe(svg);
   removals.observe(document.body,{childList:true,subtree:true});
  }
  if(worker&&first&&!ready){
   ready=new Promise(resolve=>{finish=resolve});
   deadline=setTimeout(retry,7500);
  }
  if(!worker)renderer.theme(svg.dataset.surface);
  pose=capturePose(svg,motion);
  // Input is already locked during the approach to a check. Expose the
  // skip control immediately, even before the first caption arrives.
  if(motion?.film&&motion.endsAt>performance.now()&&!skip)caption({});
  size();draw();
  if(worker){
   if(!first)reveal();
   return ready;
  }
  if(closed||gl.isContextLost()){close();return false}
  reveal();
  return true;
 }
 function lost(){
  if(closed)return;
  const target=svg;
  close();
  if(target?.isConnected)target.dispatchEvent(new Event('jg-projection-lost'));
 }
 function close(){
  if(closed)return;
  closed=true;removeCut();
  clearTimeout(deadline);
  finish?.(false);finish=null;
  confirm?.(false);
  cancelAnimationFrame(frame);
  resize.disconnect();removals.disconnect();
  svg?.classList.remove('jg-projected');
  canvas.removeEventListener('webglcontextlost',lost);
  canvas.remove();
  if(worker){
   // Let the worker delete buffers and release its context even if the
   // user changes games mid-frame. Bound cleanup if a driver has stalled.
   const task=worker,timer=setTimeout(()=>task.terminate(),1200);
   task.onerror=task.onmessageerror=null;
   task.onmessage=({data})=>{
    if(data.type==='closed'||data.type==='unavailable'){clearTimeout(timer);task.terminate()}
   };
   try{task.postMessage({type:'close'})}catch{clearTimeout(timer);task.terminate()}
  }else{
   renderer.dispose();
   if(!gl.isContextLost())gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  if(active?.close===close)active=null;
 }
 canvas.addEventListener('webglcontextlost',lost);
 return {attach,close,prime};
}

export function project(svg,motion,prepare=false){
 if(!svg?.isConnected||svg.dataset.surface==='flat')return false;
 try{
  active??=createView();
  const view=active;
  const attached=view.attach(svg,motion);
  if(!prepare||!attached)return attached;
  const ready=Promise.resolve(attached).then(shown=>shown&&active===view&&svg.isConnected&&view.prime());
  return prepare==='preview'?ready:attached;
 }catch{
  active?.close();
  return false;
 }
}
