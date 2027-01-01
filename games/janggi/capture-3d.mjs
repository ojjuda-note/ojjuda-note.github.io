import {linkArmy,makeArmy} from './army.mjs?v=20270102-jg28';
import {skies} from './battle-skies.mjs?v=20270102-jg28';
// Shared camera and renderer for the seven capture vignettes. Dimensions are
// in board units. Static geometry stays on the GPU, including the cut faces of
// the victim. The CPU only uploads transforms and materials for each instance.
const TAU=2*Math.PI;
const {sin,cos}=Math;

export const lensSource=`
uniform vec4 focus;     // target xyz, zoom
uniform vec4 camera;    // cos/sin of inclination, cos/sin of azimuth
uniform vec4 lens;      // perspective, grade, width, height
uniform vec4 fire;
vec3 rightAxis(){return vec3(camera.zw,0.);}
vec3 upAxis(){return vec3(camera.w*camera.x,-camera.z*camera.x,camera.y);}
vec3 eyeAxis(){return vec3(-camera.w*camera.y,camera.z*camera.y,camera.x);}
vec4 projectPoint(vec3 p){
 vec3 q=p-focus.xyz;
 float depth=dot(q,eyeAxis());
 return vec4(dot(q,rightAxis())*focus.w/178.,dot(q,upAxis())*focus.w/197.,
  -depth/576.,1.-depth*lens.x);
}
vec3 grade(vec3 color,vec3 p){
 float heat=fire.w*pow(max(0.,1.-distance(p,fire.xyz)/65.),3.);
 color+=heat*vec3(1.,.43,.09);
 vec2 ndc=gl_FragCoord.xy/lens.zw-.5;
 vec3 shaded=pow(max(color,vec3(0.)),vec3(1.09,1.13,1.18));
 float shade=1.-.57*smoothstep(.06,.50,dot(ndc,ndc));
 return mix(color,shade*shaded,lens.y);
}`;
// gl_FragCoord is unavailable in the vertex shader.
export const projectionSource=lensSource.slice(0,lensSource.indexOf('vec3 grade'));

export function setupLens(gl,program){
 const get=name=>gl.getUniformLocation(program,name);
 const focus=get('focus'),camera=get('camera'),lens=get('lens'),fire=get('fire');
 return ({x=178,y=197,z=0,zoom=1,pitch=17*Math.PI/180,yaw=0,depth=0,mix=0,flash}={})=>{
  gl.uniform4f(focus,x,y,z,zoom);
  gl.uniform4f(camera,cos(pitch),sin(pitch),cos(yaw),sin(yaw));
  gl.uniform4f(lens,depth,mix,gl.drawingBufferWidth,gl.drawingBufferHeight);
  gl.uniform4f(fire,flash?.[0]||0,flash?.[1]||0,flash?.[2]||0,flash?.[3]||0);
 };
}

const vs=`#version 300 es
precision highp float;
precision highp int;
${projectionSource}
layout(location=0) in vec3 coord;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 i;
layout(location=3) in vec4 j;
layout(location=4) in vec4 k;
layout(location=5) in vec4 tint;
layout(location=6) in vec4 props;
uniform int objectType;
uniform bool shadow;
uniform float seconds;
out vec3 pt;
out vec3 dir;
out vec3 local;
flat out vec4 paint;
flat out vec4 detail;

void main(){
 vec3 v=coord,materialNormal=normal;
 if(objectType==3){
  float x=coord.x,z=coord.z,drop=1.-x;
  float a=x*4.4+seconds*7.1+z*.53;
  float b=x*7.8+seconds*10.6-z*1.22;
  float w=.093*sin(a)+.024*sin(b);
  v.y+=drop*w;
  v.z+=drop*(.057*cos(x*4.8+seconds*6.4)-.032);
  // Analytical fabric normal. The edge at the flagpole cannot slide.
  materialNormal=vec3(w-drop*(.4092*cos(a)+.1872*cos(b)),1.,
    -drop*(.04929*cos(a)-.02928*cos(b)));
 }
 vec3 center=vec3(i.w,j.w,k.w);
 mat3 m=mat3(i.xyz,j.xyz,k.xyz);
 local=objectType==3?coord:v;
 paint=tint;
 detail=props;
 if(objectType==2){
  vec2 r=vec2(v.x*i.x,v.y*j.y);
  float c=cos(props.w),s=sin(props.w);
  pt=center+rightAxis()*(c*r.x-s*r.y)+upAxis()*(s*r.x+c*r.y);
  dir=eyeAxis();
 }else{
  pt=m*v+center;
  dir=normalize(mat3(cross(m[1],m[2]),cross(m[2],m[0]),cross(m[0],m[1]))*materialNormal);
 }
 if(shadow){
  pt.xy+=vec2(.34,.45)*max(.1,pt.z);
  pt.z=.19;
 }
 gl_Position=objectType==4?vec4(coord.xy,.99998,1.):projectPoint(pt);
}`;

const fs=`#version 300 es
precision highp float;
precision highp int;
${lensSource}
uniform sampler2D noiseMap;
uniform sampler2D glyphs;
uniform int objectType;
uniform bool shadow;
uniform int finish;
uniform bool field;
uniform float seconds;
in vec3 pt;
in vec3 dir;
in vec3 local;
flat in vec4 paint;
flat in vec4 detail;
out vec4 pixel;

float noise(vec2 t){return texture(noiseMap,t).r;}
vec3 hills(){
 vec2 uv=gl_FragCoord.xy/lens.zw;
 float py=uv.y;
 float x=uv.x+camera.w*.146+focus.x*.00076;
 vec3 dusk=mix(vec3(1.,.756,.459),vec3(.405,.322,.354),smoothstep(.45,1.,py));
 vec2 sun=vec2(.794,.872);
 float d=length((uv-sun)*vec2(.93,1.));
 dusk+=vec3(.49,.26,.071)*exp(-d*10.);
 dusk=mix(vec3(1.,.948,.753),dusk,smoothstep(.046,.05,d));
 float cloud=noise(vec2(x*.036,py*.41))*.58+noise(vec2(x*.12,py*.78))*.26;
 dusk+=vec3(.16,.125,.078)*cloud;
 // Paper-cut ridges recede into the warm horizon behind the edge of the board.
 vec3 color=dusk;
 for(int i=0;i<4;i++){
  float a=float(i),k=x+.42*a+.25;
  float line=.73-.107*a+.108*sin(k*7.3+.02*a)+.042*sin(k*18.+a)+.019*sin(k*37.28)+.007*sin(k*82.);
  line+=.022*noise(vec2(k*.14,.2*a));
  vec3 ink=mix(vec3(.61,.42,.324),vec3(.162,.13,.139),a*.292);
  ink+=max(0.,line-py)*.26;
  color=mix(color,ink,1.-smoothstep(line-.004,line+.004,py));
 }
 color+=.023*noise(gl_FragCoord.xy/251.);
 return color;
}
${skies}
void main(){
 if(shadow){
  if(!field&&(pt.x<6.||pt.x>350.||pt.y<6.||pt.y>388.))discard;
  pixel=vec4(.09,.046,.026,.32*detail.y);
  return;
 }
 if(objectType==2){
  float d=length(local.xy);
  if(d>1.)discard;
  float alpha=1.-smoothstep(.04,1.,d);
  vec3 col=paint.rgb;
  if(detail.z<.5){
   // Embers have a white-hot core and an additive-looking warm halo.
   col=mix(col,vec3(1.,.98,.75),pow(1.-d,3.));
   alpha=pow(1.-d,1.8);
  }else if(detail.z<1.5){
   vec2 p=local.xy*.021+paint.r*.38+detail.w;
   float a=noise(p)+.52*noise(p*2.7)+.25*noise(p*5.9);
   alpha*=smoothstep(.14,1.44,a);
   col*=.58+.49*a;
  }else if(detail.z<2.5){
   alpha=(1.-smoothstep(.016,.116,abs(d-.84)))*(.55+.45*noise(local.xy*.04));
  }else{
   alpha=pow(1.-d,2.);
  }
  pixel=vec4(col,alpha*detail.y);
  return;
 }
 vec3 n=normalize(dir);
 vec3 base=paint.rgb;
 float metal=paint.a;
 float rough=.5;
 if(objectType==1){
  // A matching piece of the original top face remains on each splinter.
  float id=detail.z;
  vec2 uv=(vec2(mod(id,4.),floor(id/4.))+.5+local.xy*.5)*.25;
  vec3 ink=id<7.?vec3(.025,.14,.39):vec3(.62,.03,.04);
  float mark=texture(glyphs,uv).r;
  vec2 a=abs(local.xy);
  float edge=max(max(a.x,a.y),dot(a,vec2(.707107)));
  float line=1.-smoothstep(.018,.045,abs(edge-.775));
  float fibre=noise(local.xy*vec2(.023,.34));
  base=finish==1?vec3(.80,.95,.88):vec3(.95,.79,.54);
  if(finish==2){
   base=vec3(.059,.125,.21);
   ink=id<7.?vec3(.35,1.,1.):vec3(1.,.476,.495);
  }
  if(finish==3)base=vec3(.987,.89,.71);
  if(finish==4)base=local.z>.997?vec3(.982,.99,.972):ink*1.42;
  if(local.z>.997)base=mix(base,ink,max(line,smoothstep(.06,.59,mark)));
  else base*=.52+.4*fibre;
  metal=finish==0?.08:finish==1?.35:finish==4?.16:.24;
  rough=finish==1||finish==4?.19:.54;
  if(finish==1&&local.z<.997)base+=vec3(.08,.17,.13)*pow(fibre,3.);
  if(finish==2&&local.z<.997)base+=ink*.34;
 }else if(objectType==3){
  if(!gl_FrontFacing)n=-n;
  float fibre=noise(local.xz*vec2(.14,.077));
  rough=.49+.18*fibre;
  base*=.93+.1*fibre;
  if(detail.z==-2.){
   // Unbleached silk. Keep the whites below clipping so its folds remain
   // visible in the wide sunlit shot as well as the close shot.
   vec2 uv=abs(local.xz);
   float rim=smoothstep(.905,.968,max(uv.x,uv.y));
   float seam=1.-smoothstep(.009,.026,abs(max(uv.x,uv.y)-.886));
   base=mix(vec3(.804,.795,.75),vec3(.62,.54,.423),.35*rim+.62*seam);
   base*=.97+.054*fibre;
   rough=.49;
  }else if(detail.z>=0.){
   // Woven insignia use the same calligraphy as the actual king. Ensure
   // it stays upright on both sides when the pennant turns in the wind.
   // The flag mesh winds clockwise in the +X right, +Z up view.
   vec2 q=vec2(local.x*1.59*(gl_FrontFacing?-1.:1.),-local.z);
   float r=length(q);
   vec2 cell=vec2(mod(detail.z,4.),floor(detail.z/4.));
   float stamp=texture(glyphs,(cell+.5+clamp(q*.56,-.485,.485))*.25).r;
   float fleck=1.-smoothstep(.024,.066,abs(r-.78));
   float embroidery=max(smoothstep(.14,.56,stamp)*(1.-smoothstep(.66,.75,r)),fleck);
   base=mix(base,vec3(1.,.842,.405),embroidery);
   metal=mix(metal,.59,embroidery);
  }
 }else if(objectType==4){
  if(lens.y>.001){
   vec2 st=gl_FragCoord.xy/lens.zw;
   float horizon=.5+.5*camera.x*lens.y*focus.w/(197.*max(.0001,lens.x)*camera.y);
   vec3 backdrop=eraSky(st);
   if(field)backdrop=mix(haze(),backdrop,smoothstep(horizon-.018,horizon+(finish==2?.046:.115),st.y));
   if(field&&st.y<horizon){
    float distanceToSky=horizon-st.y;
    // Intersect each camera ray with the stage floor at z=0. Lock the
    // sand, footprints and cast shadows in the same space during the pan.
    vec2 plane=(2.*st-1.)*vec2(178.,197.)/focus.w;
    float depth=(-focus.z-camera.y*plane.y)/max(.014,camera.x-camera.y*plane.y*lens.x);
    vec2 soil=focus.xy+(rightAxis().xy*plane.x+upAxis().xy*plane.y)*(1.-depth*lens.x)+eyeAxis().xy*depth;
    float dune=noise(soil*vec2(.00018,.00034));
    float grit=.45*noise(soil*.0026)+.30*noise(soil*.014)+.25*noise(soil*.051);
    float rill=noise(soil*vec2(.00033,.0034)+.0016*dune);
    float grain=.47*grit+.31*dune+.22*rill;
    vec3 dust=mix(vec3(.455,.254,.131),vec3(1.,.793,.481),grain);
    dust+=vec3(.056,.043,.022)*smoothstep(.55,.89,dune);
    backdrop=mix(haze(),eraFloor(dust,grain,soil,rill,seconds),smoothstep(0.,.22,distanceToSky));
   }
   pixel=vec4(grade(backdrop,pt),field?1.:lens.y);
   return;
  }
  float taper=smoothstep(145.,350.,distance(pt.xy,vec2(178.,197.)));
  base=mix(vec3(.156,.079,.046),vec3(.048,.028,.027),taper);
  base+=noise(pt.xy*vec2(.001,.022))*.032;
 }else{
  float grain=noise((local.xy+local.z*.16)*vec2(.089,.17));
  // Smooth skin and enamel. Stronger grain is reserved for dark timber.
  float wood=1.-smoothstep(.1,.32,base.b+metal);
  base*=1.+(.051+.081*wood)*(grain-.5);
  rough=.33+.19*grain;
 }
 vec3 v=normalize(eyeAxis()-(pt-focus.xyz)*lens.x);
 vec3 a=normalize(vec3(-.48,-.64,1.));
 vec3 b=normalize(vec3(.76,-.46,.34));
 vec3 tint=finish==2?vec3(.836,.964,1.):finish==1?vec3(1.,1.,.94):finish==4?vec3(.99,.99,.95):vec3(1.,.943,.83);
 float light=max(0.,dot(n,a)),back=max(0.,dot(n,b));
 float rim=pow(max(0.,1.-abs(dot(v,n))),3.);
 float highlight=pow(max(0.,dot(n,normalize(a+v))),mix(140.,27.,rough));
 float top=pow(max(0.,dot(n,normalize(b+v))),47.);
 vec3 delta=reflect(-v,n);
 float sky=.58*smoothstep(.10,.28,delta.z)+.39*smoothstep(.80,.97,delta.z);
 float band=1.-smoothstep(.025,.18,abs(delta.z-.36));
 vec3 coat=mix(vec3(1.),base,metal);
 float ao=.68+.32*smoothstep(.0,9.,pt.z);
 vec3 color=base*(.55+.69*light*tint+.29*back)*ao;
 color+=coat*metal*(.47*sky+.56*band-.23);
 color+=mix(.13,1.35,metal)*tint*(highlight+.46*top);
 color+=(.05+.23*metal)*rim*(finish==2?vec3(.24,.83,1.63):vec3(1.,.84,.59));
 if(finish==2)color+=vec3(.043,.138,.254)*back*(.42+metal);
 color+=base*detail.x;
 if(objectType==3&&detail.z==-2.){
  float fold=.5+.5*dot(n,normalize(vec3(-.71,.13,.65)));
  color=base*(.928+.253*fold)+.043*light;
 }
 pixel=vec4(grade(color,pt),detail.y);
}`;

function geometry(){
 const meshes={};
 function make(key,type=0){
  const vertices=[],indices=[];
  const add=(p,n)=>{vertices.push(...p,...n);return vertices.length/6-1};
  const quad=(a,b,c,d)=>indices.push(a,b,c,a,c,d);
  const face=(a,b,c,d)=>{
   const q=b.map((x,i)=>x-a[i]),r=c.map((x,i)=>x-a[i]);
   const n=[q[1]*r[2]-r[1]*q[2],q[2]*r[0]-r[2]*q[0],q[0]*r[1]-r[0]*q[1]];
   if(d)quad(add(a,n),add(b,n),add(c,n),add(d,n));
   else indices.push(add(a,n),add(b,n),add(c,n));
  };
  return meshes[key]={vertices,indices,add,quad,face,type};
 }
 const box=make('box');
 for(let i=0;i<3;i++)for(const s of [-1,1]){
  const point=(u,v)=>[s,u*s,v].map((_,j)=>[s,u*s,v][(3+j-i)%3]);
  box.face(point(-1,-1),point(1,-1),point(1,1),point(-1,1));
 }
 // Asymmetric swept hull with a sharp nose and chamfered chines.
 const skiff=make('skiff');
 const rings=[[-1,.52,.64],[-.65,1,.93],[-.18,.92,1],[.54,.47,.56],[1,.087,.081]];
 const plate=(i,j)=>{
  const [x,w,h]=rings[i],theta=(j+.5)*TAU/8;
  return [x,w*cos(theta),h*sin(theta)];
 };
 for(let j=0;j<8;j++){
  skiff.face([-1,0,0],plate(0,j+1),plate(0,j));
  for(let i=0;i<4;i++)skiff.face(plate(i,j),plate(i,j+1),plate(i+1,j+1),plate(i+1,j));
  skiff.face([1,0,0],plate(4,j),plate(4,j+1));
 }
 // Revolution about the local x axis. The profile is a list of x/r pairs.
 function lathe(name,profile,count=18,smooth=false){
  const {add,quad}=make(name);
  for(let l=1;l<profile.length;l++){
   const [x,r]=profile[l-1],[y,t]=profile[l];
   const vertex=(a,b,angle,h)=>add([a,b*cos(angle),b*sin(angle)],
    h?[a,b*cos(angle),b*sin(angle)]:[r-t,(y-x)*cos(angle),(y-x)*sin(angle)]);
   for(let j=0;j<count;j++){
    const a=j*TAU/count,b=(j+1)*TAU/count;
    quad(vertex(x,r,a,smooth),vertex(x,r,b,smooth),vertex(y,t,b,smooth),vertex(y,t,a,smooth));
   }
  }
 }
 lathe('axle',[[-1,0],[-1,.92],[-.93,1],[.93,1],[1,.92],[1,0]]);
 lathe('shaft',[[-1,0],[-1,1],[1,1],[1,0]],9);
 lathe('prism',[[-1,0],[-.42,.77],[.23,1],[.91,.15],[1,0]],5);
 lathe('chiplet',[[-1,0],[-.83,.94],[.63,1],[.97,.6],[1,0]],7,true);
 lathe('spike',[[-1,0],[-1,1],[.98,.02],[1,0]],10);
 lathe('ball',Array.from({length:11},(_,j)=>[-cos(j*Math.PI/10),sin(j*Math.PI/10)]),16,true);
 lathe('hoop',Array.from({length:9},(_,j)=>[.062*sin(j*TAU/8),.94+.06*cos(j*TAU/8)]),28);
 lathe('barrel',[[-1,0],[-.99,.54],[-.90,.93],[-.79,1],[-.37,.99],[.20,.83],
  [.78,.71],[.9,.86],[1,.85],[1,.56],[.87,.55],[.24,.55],[.24,0]],26);
 lathe('helm',[[-1,.0],[-.96,.8],[-.9,1],[-.76,1],[.12,.97],[.55,.75],[.88,.41],[1,.04]]);
 const flag=make('flag',3);
 for(let i=0;i<20;i++)for(let j=0;j<4;j++){
  const x=i*.1-1,z=j*.5-1;
  flag.face([x,0,z],[x,0,z+.5],[x+.1,0,z+.5],[x+.1,0,z]);
 }
 make('cloud',2).face([-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0]);
 make('ground',4).face([-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0]);
 const breaks=[];
 const edge=(i,k)=>{
  const a=(i+.5)*Math.PI/4;
  return [cos(a)*k,sin(a)*k];
 };
 const outer=[],inner=[];
 for(let i=0;i<8;i++){
  const a=edge(i,1),b=edge(i+1,1),f=.27+.35*(.5+.5*sin(i*34.417));
  outer.push(a,a.map((x,j)=>x+f*(b[j]-x)));inner.push(edge(i,.34+.13*sin(i*73.33)));
 }
 function chip(points){
  const id='chip'+breaks.length;
  const {face}=make(id,1);
  const n=points.length;
  const centroid=[0,1].map(i=>points.reduce((sum,p)=>sum+p[i],0)/n);
  breaks.push({id,x:centroid[0],y:centroid[1]});
  const bottom=points.map(p=>[...p,0]),top=points.map(p=>[...p,1]);
  for(let i=0;i<n;i++){
   const j=(i+1)%n;
   face(bottom[i],bottom[j],top[j],top[i]);
   face([...centroid,1],top[i],top[j]);face([...centroid,0],bottom[j],bottom[i]);
  }
 }
 for(let i=0;i<8;i++){
  const a=inner[i],b=inner[(i+1)%8],c=outer[2*i+1];
  chip([a,outer[2*i],c]);chip([a,c,outer[(2*i+2)%16],b]);chip([[.04,-.02],a,b]);
 }
 return {meshes,breaks};
}

// Affine transform in column order. The three column lengths are the local
// half-dimensions. Rotation preserves the parent origin, including wheel hubs.
export class Pose {
 constructor(p=[0,0,0],x=[1,0,0],y=[0,1,0],z=[0,0,1]){
  this.p=p;this.x=x;this.y=y;this.z=z;
 }
 at(x,y=0,z=0){
  const a=this.x,b=this.y,c=this.z,d=this.p;
  return [d[0]+a[0]*x+b[0]*y+c[0]*z,d[1]+a[1]*x+b[1]*y+c[1]*z,d[2]+a[2]*x+b[2]*y+c[2]*z];
 }
 move(x,y=0,z=0){return new Pose(this.at(x,y,z),this.x,this.y,this.z)}
 scale(x,y=x,z=x){return new Pose(this.p,mult(this.x,x),mult(this.y,y),mult(this.z,z))}
 roll(a){return new Pose(this.p,this.x,rot(this.y,this.z,a),rot(this.z,this.y,-a))}
 pitch(a){return new Pose(this.p,rot(this.x,this.z,a),this.y,rot(this.z,this.x,-a))}
 yaw(a){return new Pose(this.p,rot(this.x,this.y,a),rot(this.y,this.x,-a),this.z)}
}
const mult=(v,s)=>[v[0]*s,v[1]*s,v[2]*s];
function rot(u,v,a){
 const c=cos(a),s=sin(a);
 return [c*u[0]+s*v[0],c*u[1]+s*v[1],c*u[2]+s*v[2]];
}

export function batchCapacity(key){
 if(key==='cloud')return 320;
 if(key==='ball'||key==='box')return 288;
 if(key==='shaft'||key==='axle')return 208;
 return key==='chiplet'?88:key.startsWith('chip')?1:112;
}

function linkStage(gl){
 const program=gl.createProgram();
 for(const [type,source] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
  const shader=gl.createShader(type);
  gl.shaderSource(shader,source);gl.compileShader(shader);
  gl.attachShader(program,shader);gl.deleteShader(shader);
 }
 gl.linkProgram(program);
 return program;
}

// Request both links before querying either status. A cold driver can take
// hundreds of milliseconds to compile the sky and the distant army. Keep
// meshes and instance buffers lazy, and let interactive play continue.
export function primeStage(gl,crowd=true){
 const queue=new Map();
 let timer,finish,asyncLink,fence,polls=0;
 const ready=new Promise(resolve=>{finish=resolve});
 function dispose(){
  clearTimeout(timer);
  if(fence){gl.deleteSync(fence);fence=null}
  for(const program of queue.values())gl.deleteProgram(program);
  queue.clear();
  finish(false);
 }
 function poll(){
  try{
   if(gl.isContextLost()||++polls>400){dispose();return}
   if(fence){
    if(gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED){
     timer=setTimeout(poll,16);
     return;
    }
    gl.deleteSync(fence);fence=null;
   }
   for(const program of queue.values()){
    if(asyncLink&&!gl.getProgramParameter(program,asyncLink.COMPLETION_STATUS_KHR)){
     timer=setTimeout(poll,16);
     return;
    }
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)){dispose();return}
   }
   finish(true);
  }catch{dispose()}
 }
 function take(key){
  const program=queue.get(key);
  queue.delete(key);
  return program;
 }
 try{
  asyncLink=gl.getExtension('KHR_parallel_shader_compile');
  queue.set('scene',linkStage(gl));
  if(crowd)queue.set('army',linkArmy(gl,projectionSource));
  if(!asyncLink)fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
  gl.flush();
  timer=setTimeout(poll,16);
 }catch{dispose()}
 return {ready,take,dispose};
}
export function createStage(gl,ticket){
 const program=ticket?.take('scene')??linkStage(gl);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
  const message=gl.getProgramInfoLog(program)+' '+gl.getAttachedShaders(program).map(s=>gl.getShaderInfoLog(s)).join('\n');
  gl.deleteProgram(program);
  throw Error(message||'Missing Janggi capture shader');
 }
 gl.useProgram(program);
 const lens=setupLens(gl,program);
 let army=null;
 const uniform=key=>gl.getUniformLocation(program,key);
 const field=uniform('field');
 const type=uniform('objectType'),shadow=uniform('shadow'),finish=uniform('finish'),seconds=uniform('seconds');
 gl.uniform1i(uniform('glyphs'),0);gl.uniform1i(uniform('noiseMap'),1);
 const {meshes,breaks}=geometry();
 const buffer=gl.createBuffer(),verts=gl.createBuffer(),indices=gl.createBuffer();
 const vao=gl.createVertexArray();
 gl.bindVertexArray(vao);
 const raw=[],idx=[];
 const stride=20;
 for(const [key,shape] of Object.entries(meshes)){
  const first=raw.length/6,offset=idx.length*2;
  raw.push(...shape.vertices);
  idx.push(...shape.indices.map(i=>i+first));
  const capacity=batchCapacity(key);
  meshes[key]={offset,count:shape.indices.length,type:shape.type,size:0,data:new Float32Array(capacity*stride)};
 }
 gl.bindBuffer(gl.ARRAY_BUFFER,verts);
 gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(raw),gl.STATIC_DRAW);
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);
 gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(idx),gl.STATIC_DRAW);
 for(let i=0;i<2;i++){
  gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,24,i*12);
 }
 gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
 gl.bufferData(gl.ARRAY_BUFFER,320*stride*4,gl.DYNAMIC_DRAW);
 for(let i=2;i<=6;i++){
  gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,4,gl.FLOAT,false,stride*4,(i-2)*16);
  gl.vertexAttribDivisor(i,1);
 }
 gl.bindVertexArray(null);
 const groups=Object.values(meshes);
 function put(key,pose,color,metal=0,glow=0,alpha=1,variant=-1,angle=0){
  const group=meshes[key];
  if(alpha<=0||group.size*stride>=group.data.length)return;
  const {p,x,y,z}=pose,arr=group.data;
  let n=(group.size++)*stride;
  arr[n++]=x[0];arr[n++]=x[1];arr[n++]=x[2];arr[n++]=p[0];
  arr[n++]=y[0];arr[n++]=y[1];arr[n++]=y[2];arr[n++]=p[1];
  arr[n++]=z[0];arr[n++]=z[1];arr[n++]=z[2];arr[n++]=p[2];
  arr[n++]=(color>>16&255)/255;arr[n++]=(color>>8&255)/255;arr[n++]=(color&255)/255;
  arr[n++]=metal;arr[n++]=glow;arr[n++]=alpha;arr[n++]=variant;arr[n]=angle;
 }
 function puff(p,w,h,color,opacity,type=0,angle=0){
  put('cloud',new Pose(p).scale(w,h,1),color,0,0,opacity,type,angle);
 }
 function draw(view,time,stone){
  if(view.field&&!army)army=makeArmy(gl,projectionSource,setupLens,ticket?.take('army'));
  gl.useProgram(program);lens(view);
  gl.uniform1i(field,view.field?1:0);
  gl.uniform1i(finish,stone);gl.uniform1f(seconds,time);
  gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  const render=(item,flat=false)=>{
   if(!item.size)return;
   gl.uniform1i(type,item.type);gl.uniform1i(shadow,flat?1:0);
   gl.bufferSubData(gl.ARRAY_BUFFER,0,item.data,0,item.size*stride);
   gl.drawElementsInstanced(gl.TRIANGLES,item.count,gl.UNSIGNED_SHORT,item.offset,item.size);
  };
  gl.enable(gl.BLEND);
  render(meshes.ground);
  if(view.field&&view.field[2]<.72){
   army.draw(view,stone);
   gl.useProgram(program);gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  }
  // The contact plane must be shaded once per pixel. Depth alone is not
  // reliable here because every wheel, spoke and rivet is coplanar.
  gl.enable(gl.STENCIL_TEST);gl.depthMask(false);
  gl.stencilFunc(gl.EQUAL,0,0xff);gl.stencilOp(gl.KEEP,gl.KEEP,gl.INCR);
  for(const group of groups)if(group.type===0||group.type===1||group.type===3)render(group,true);
  gl.disable(gl.STENCIL_TEST);gl.depthMask(true);
  for(const group of groups)if(group.type!==2&&group.type!==4)render(group);
  gl.depthMask(false);
  render(meshes.cloud);
  gl.depthMask(true);gl.disable(gl.BLEND);gl.bindVertexArray(null);
 }
 function clear(){for(const g of groups)g.size=0}
 function dispose(){
  army?.dispose();gl.deleteVertexArray(vao);
  for(const b of [buffer,verts,indices])gl.deleteBuffer(b);
  gl.deleteProgram(program);
 }
 return {put,puff,clear,draw,dispose,breaks};
}
