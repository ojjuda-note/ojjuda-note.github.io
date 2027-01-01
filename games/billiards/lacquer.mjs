import {wallUV} from './interior.mjs?v=1';
// Sample the venue already bound as the background, plus reflections of
// the ceiling rack, the real cue and the nearest ball. One pass per ball.
const varyings=`
 varying vec3 surfacePoint;
 varying vec3 pigmentAxis;
`;
const coat=wallUV+`
 uniform vec4 hallProjection;
 uniform sampler2D hallMap;
 uniform sampler2D horizonMap;
 uniform float horizonBand;
 uniform vec4 cueStart;
 uniform vec3 cueAxis;
 uniform vec4 neighbour;
 uniform vec3 bounceColour;
 uniform vec3 baize;
 uniform float ballLift;
 uniform float aimLabels;
 uniform float spotted;
 uniform float houseLight;
`;
const inlay=`
 #ifdef USE_MAP
  // Upright number for aiming. Keep the resting mesh still. Moving balls
  // and every replay use the original UVs including the two printed discs.
  vec2 printUv=vMapUv;
  float diskRadius=1.;
  if(aimLabels>.0){
   vec3 eye=normalize(vViewPosition),right=normalize(cross(vec3(0.,1.,0.),eye));
   vec3 n=normalize(vNormal);
   vec2 p=vec2(dot(n,right),dot(n,cross(eye,right)));
   diskRadius=length(p);
   vec2 face=vec2(.25,.5)+p*(1.+.20*dot(p,p))*vec2(.157,.315);
   vec4 upright=texture2D(map,face);
   diffuseColor*=aimLabels>=1.?upright:mix(texture2D(map,printUv),upright,aimLabels);
  }else{
   diffuseColor*=texture2D(map,printUv);
  }
 #else
  if(spotted>.0){
   // Six flush inlays on three perpendicular axes, fixed to the resin.
   vec3 p=normalize(pigmentAxis);
   vec3 v=abs(vec3(dot(p,vec3(.707107,0.,.707107)),
    dot(p,vec3(-.408248,.816497,.408248)),dot(p,vec3(.57735,.57735,-.57735))));
   float pole=max(max(v.x,v.y),v.z);
   float disk=smoothstep(.9957,.9981,pole);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.49,.011,.012),disk);
  }
 #endif
`;
const mirror=`
 vec3 eye=normalize(vViewPosition);
 vec3 reflected=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
 vec3 worldNormal=inverseTransformDirection(normal,viewMatrix);
 float edge=1.-clamp(dot(eye,normal),0.,1.);
 float fresnel=.037+.58*edge*edge*edge*edge;
 float low=clamp(-worldNormal.y,0.,1.);
 float contact=1.-.74*smoothstep(.7,1.,low)/(1.+ballLift*1.45);
 float altitude=smoothstep(-.12,.45,reflected.y);
 vec3 view=projectHall(surfacePoint,reflected,hallProjection);
 vec2 skyUv=view.xy;
 vec3 room=texture2D(hallMap,hallTexel(view)).rgb;
 vec4 movingLight=texture2D(horizonMap,vec2(skyUv.x,1.-(1.-skyUv.y)/max(.01,horizonBand)));
 if(view.z==0.)room=mix(room,movingLight.rgb,movingLight.a*(1.-smoothstep(.90,1.,abs(skyUv.x*2.-1.))));
 vec3 felt=baize*(.5+.6*low);
 vec3 reflection=mix(felt,mix(room,vec3(.13,.165,.21),altitude*.55),smoothstep(-.15,.06,reflected.y));
 float horizon=1.-smoothstep(.014,.056,abs(reflected.y-.05));
 reflection+=horizon*vec3(.28,.16,.08);
 // Project the world ray onto three pairs of long luminaires. Their
 // separation and foreshortening vary along the length of the table.
 vec2 hit=surfacePoint.xz+reflected.xz*((36.-surfacePoint.y)/max(.18,reflected.y));
 float strip=abs(abs(hit.x)-6.4);
 float rows=abs(hit.y-32.*clamp(floor(hit.y/32.+.5),-1.,1.));
 float panel=smoothstep(.2,.33,reflected.y)*(1.-smoothstep(9.4,12.,rows));
 float tube=panel*(1.-smoothstep(1.,2.25,strip));
 float halo=panel*(1.-smoothstep(1.,5.,strip));
 float window=pow(max(0.,dot(reflected,normalize(vec3(-.86,.39,-.38)))),34.);
 float kicker=pow(max(0.,dot(reflected,normalize(vec3(.82,.43,-.51)))),112.);
 reflection+=vec3(.67,.84,1.)*(.74+1.25*altitude)*window;
 reflection+=vec3(.6,.79,1.)*kicker*4.7;
 reflection+=vec3(1.,.96,.87)*(tube*14.+halo*2.7)*houseLight;
 if(neighbour.w>0.){
  vec3 toOther=neighbour.xyz-surfacePoint;
  float along=dot(toOther,reflected);
  float d=length(toOther-along*reflected)/neighbour.w;
  float other=(1.-smoothstep(.88,1.07,d))*step(.01,along);
  reflection=mix(reflection,bounceColour*(1.13-.77*d*d),other);
  contact*=1.-.48*(1.-smoothstep(1.,2.3,length(toOther)/neighbour.w));
 }
 if(cueStart.w>0.){
  // Closest positive ray to the finite shaft. Use its actual taper,
  // ferrule, leather tip and joint, even when the bridge is raised.
  vec3 delta=cueStart.xyz-surfacePoint;
  float b=dot(reflected,cueAxis),c=dot(delta,reflected);
  float u=clamp((b*c-dot(delta,cueAxis))/max(.0001,1.-b*b),0.,55.);
  vec3 q=delta+cueAxis*u;
  float along=dot(q,reflected);
  float width=.24+.009*min(u,30.)+.0052*max(u-30.,0.);
  float radius=length(q-along*reflected);
  float feather=min(.26,.04+.012*max(0.,along));
  float shadow=(1.-smoothstep(width-feather,width+feather,radius))*step(.005,along);
  vec3 stick=u<.34?vec3(.02,.17,.2):u<1.2?vec3(.94,.83,.68):
    u<29.?vec3(.73,.43,.16):vec3(.034,.038,.063);
  reflection=mix(reflection,stick*1.55,shadow*cueStart.w);
  contact*=1.-shadow*cueStart.w*.37;
 }
 // Limit tiny point-source glints before they can burn through a digit.
 vec3 spec=totalSpecular/(1.+totalSpecular*2.4);
 vec3 bounce=felt*low*.39/(1.+ballLift*.52);
 vec3 base=(totalDiffuse*(.84+.116*altitude)+bounce+totalEmissiveRadiance)*contact;
 outgoingLight=mix(base,reflection,fresnel)+spec*.67;
 outgoingLight+=vec3(.81,.91,1.)*(edge*edge*.054+.04*window);
 // Keep the black ink legible even when a ceiling strip crosses it.
 #ifdef USE_MAP
  float ink=(1.-smoothstep(.035,.26,max(max(diffuseColor.r,diffuseColor.g),diffuseColor.b)))
    *(1.-smoothstep(.42,.56,diskRadius));
  outgoingLight=mix(outgoingLight,base+.005,ink*aimLabels*.985);
 #endif
 vec3 hot=max(outgoingLight-.82,vec3(0.));
 outgoingLight=min(outgoingLight,vec3(.82))+.18*hot/(.18+hot);
 #include <opaque_fragment>
`;
export function polish(T,carom){
 const shared={
  hallMap:{value:null},horizonMap:{value:null},horizonBand:{value:1},hallProjection:{value:new T.Vector4()},cueStart:{value:new T.Vector4(0,0,0,0)},cueAxis:{value:new T.Vector3()},
  baize:{value:new T.Color(carom?0x2f83bb:0x147b67)},aimLabels:{value:0},houseLight:{value:1}
 };
 function coatBall(material,n){
  const surface=material.userData.surface={
   neighbour:{value:new T.Vector4(0,0,0,0)},bounceColour:{value:new T.Color()},
   ballLift:{value:0},spotted:{value:Number(n===0||carom&&n===1)}
  };
  material.onBeforeCompile=shader=>{
   Object.assign(shader.uniforms,shared,surface);
   shader.vertexShader=varyings+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    surfacePoint=(modelMatrix*vec4(transformed,1.)).xyz;
    pigmentAxis=normal;
   `);
   shader.fragmentShader=(varyings+coat+shader.fragmentShader)
    .replace('#include <map_fragment>',inlay)
    .replace('#include <opaque_fragment>',mirror);
  }
 }
 function sync(map,stick,axis,opacity,labels,lights,motion,project){
  if(project)shared.hallProjection.value.copy(project);
  shared.horizonMap.value=motion?.overlay??motion??null;
  shared.horizonBand.value=motion?.band?.value??1;
  shared.hallMap.value=map;
  shared.cueStart.value.copy(stick.position);
  shared.cueStart.value.w=stick.visible?opacity:0;
  shared.cueAxis.value.copy(axis);
  shared.aimLabels.value=labels;
  shared.houseLight.value=lights
 }
 // Cull distant balls on the CPU. No history or physics state is mutated.
 function nearby(surface,balls,index,radius,colours){
  const b=balls[index],near=surface.neighbour.value,h=b.height||0;
  surface.ballLift.value=h;
  near.w=0;
  let best=64;
  for(let i=0;i<balls.length;i++){
   const a=balls[i];
   if(i===index||a.out||a.drop)continue;
   const d=(a.x-b.x)**2+(a.z-b.z)**2+((a.height||0)-h)**2;
   if(d>=best)continue;
   best=d;near.set(a.x,radius+(a.height||0),a.z,radius);
   const ink=carom?(a.n===1?0xffbc00:a.n===0?0xfffff0:0xda1521):colours[a.n>8?a.n-8:a.n];
   surface.bounceColour.value.set(ink)
  }
 }
 return {coatBall,sync,nearby}
}

// Orthographic projection of the same paint in the low-power renderer.
export function flatMarkers(T){
 const axes=[new T.Vector3(1,0,1),new T.Vector3(-1,2,1),new T.Vector3(1,1,-1)];
 for(const axis of axes)axis.normalize();
 const mark=new T.Vector3(),spin=new T.Quaternion(),last=[new T.Quaternion(),new T.Quaternion()];
 const origins=new WeakMap();
 return (g,n,frames,turn,r,rotation,preview)=>{
  let orientation=last[n];
  if(turn){
   if(!origins.has(frames))origins.set(frames,last.map(q=>q.clone()));
   orientation=spin.fromArray(turn).normalize().multiply(origins.get(frames)[n]);
   if(!preview)last[n].copy(orientation);
  }
  g.save();g.rotate(rotation);g.fillStyle='#ad2926';
  for(const axis of axes){
   mark.copy(axis).applyQuaternion(orientation);
   if(mark.y<0)mark.negate();
   if(mark.y<.06)continue;
   g.beginPath();g.ellipse(mark.x*r,mark.z*r,.088*r*mark.y,.088*r,Math.atan2(mark.z,mark.x),0,2*Math.PI);g.fill()
  }
  g.restore()
 }
}
