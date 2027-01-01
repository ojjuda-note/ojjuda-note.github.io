import {windStrike} from './panorama.mjs?v=3';
import {halfLength,architecture,deckSurface,elevations,windowMap,wallUV} from './interior.mjs?v=1';
import {halls,sceneryClock} from './halls.mjs?v=1';
import {environment,loadPlanet} from './scenery.mjs?v=1';

// Render behind opaque geometry, before the glass, shadows and cloth
// overlays. The full panorama stays resident. Only a small RGBA layer can
// change between frames. The lacquer samples this pair of textures too.
export function skyPass(T,scene,low,refresh){
 const canvas=document.createElement('canvas');
 const g=canvas.getContext('2d');
 const uniforms={base:{value:null},motion:{value:null},windowUV:{value:new T.Vector4()},light:{value:1}};
 const material=new T.ShaderMaterial({
  depthWrite:true,depthTest:true,toneMapped:false,uniforms,
  vertexShader:`
   varying vec3 surface;
   void main(){
    surface=(modelMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
  fragmentShader:`
   varying vec3 surface;
   uniform vec4 windowUV;
   `+wallUV+`
   uniform sampler2D base;
   uniform sampler2D motion;
   uniform float light;
   void main(){
    vec3 view=roomView(cameraPosition,surface-cameraPosition,surface,windowUV);
    vec2 coord=view.xy;
    vec4 layer=view.z>0.?vec4(0.):texture2D(motion,coord);
    vec3 plate=texture2D(base,hallTexel(view)).rgb;
    float edge=smoothstep(.80,1.,abs(2.*coord.x-1.));
    float cut=smoothstep(.012,.055,coord.y)*(1.-smoothstep(.95,1.,coord.y));
    vec3 plateColour=mix(plate,layer.rgb,layer.a*layer.a*cut);
    gl_FragColor=vec4(mix(vec3(.004,.007,.013),light*plateColour,cut*(1.-edge*.77)),1.);
    #include <colorspace_fragment>
   }`
 });
 const panes=elevations.map(([,r])=>{
  const panel=new T.Mesh(new T.PlaneGeometry(2*r,166),material);
  panel.position.y=55;panel.renderOrder=990;
  return panel
 });
 const frameSet=architecture(T,scene,panes);
 const finish=deckSurface(T,scene,uniforms,refresh);
 scene.background=new T.Color(0x08121b);
 scene.onBeforeRender=(_,__,camera)=>frameSet.show(camera);
 const clock=sceneryClock();
 let rect,place,activeTime=0,lastTime=0,dirty=true,painted=0;
 const clapper=new T.Vector3();
 function select(map,key,frame){
  const width=map.image.width,height=frame?.h||width*9/16;
  const w=key==='orbit'?(width>height?896:416):width>height?632:328,h=Math.round(w*height/width);
  if(canvas.width!==w||canvas.height!==h||!uniforms.motion.value){
   uniforms.motion.value?.dispose();
   canvas.width=w;canvas.height=h;
   const m=uniforms.motion.value=new T.CanvasTexture(canvas);
   m.colorSpace=T.SRGBColorSpace;
   m.generateMipmaps=false;m.minFilter=T.LinearFilter
  }
  uniforms.base.value=map;
  uniforms.windowUV.value.fromArray(windowMap(key,frame,halls[key].focus,halls[key].center));
  if(key!==place){frameSet.furnish(key);finish(key)}
  if(key!==place){
   if(key==='orbit')loadPlanet(()=>{if(place==='orbit')dirty=true});
   activeTime=0;lastTime=painted=0
  }
  rect=frame;place=key;dirty=true
 }
 function step(t,on,playing,quality,ring,camera){
  const awake=on&&!low&&rect&&quality===1;
  const due=clock(t,awake,playing);
  const span=lastTime?t-lastTime:0;
  lastTime=awake?t:0;
  if(awake)activeTime+=Math.max(0,Math.min(span,125))*.001;
  if(!dirty&&!due)return false;
  if(awake&&place==='hanok'&&camera&&ring){
   const x=windStrike(painted,activeTime),uv=uniforms.windowUV.value;
   if(x!=null){
    clapper.set((x-uv.x)/uv.z,(1-180/540-uv.y)/uv.w,-halfLength).project(camera);
    if(Math.abs(clapper.x)<.975&&Math.abs(clapper.y)<.84&&Math.abs(clapper.z)<1)ring(clapper.x)
   }
  }
  painted=activeTime;
  if(rect)environment(g,place,activeTime,rect);
  else g.clearRect(0,0,canvas.width,canvas.height);
  uniforms.motion.value.needsUpdate=true;
  dirty=false;return true
 }
 function bind(light){
  uniforms.light.value=light;
  return uniforms.motion.value
 }
 return {select,step,bind,windowUV:uniforms.windowUV.value}
}
